from copy import deepcopy
from io import BytesIO
from uuid import UUID, uuid4

import httpx
import pytest
from docx import Document
from sqlalchemy import update
from sqlalchemy.exc import DBAPIError

from app.analytics import router
from app.analytics.engine import execute
from app.auth.dependencies import identity
from app.config import settings
from app.main import app
from app.models import Member, Version
from app.seed import DEMO_COLLEGE, DEMO_USER


@pytest.fixture
def gap(client, db, monkeypatch):
    monkeypatch.setattr(settings, "ai_provider", "local")
    monkeypatch.setattr(settings, "ai_embedding_dir", "")
    monkeypatch.setattr(router, "launch", lambda rid: execute(db, rid))
    p = "projects/" + client.get("projects").json()[0]["id"]
    assert (
        client.post(
            p + "/vacancies",
            json={
                "title": "Техник",
                "employer": "Пример",
                "raw_text": "Диагностика ПЛК. Подключение ПЛК.",
            },
        ).status_code
        == 201
    )
    text = """Программа: Курс
Квалификация: Техник
Всего часов: 72
Модуль 1: Автоматика (72 часа)
Теория: 52
Практика: 16
Аттестация: 4
РО 1.1: Подключение ПЛК"""
    batch = client.post(
        p + "/documents", files={"file": ("course.txt", text, "text/plain")}
    ).json()
    pid = client.post(
        p + "/imports/" + batch["id"] + "/confirm",
        json={"program": batch["payload"]["program"]},
    ).json()["payload"]["program_id"]
    source = p + "/programs/" + pid + "/modules"
    before = client.get(source).json()
    rid = client.post(
        p + "/analyses", json={"program_id": pid, "complete": True}
    ).json()["id"]
    root = p + "/curriculum"
    assert client.get(root).json()["candidates"] == []
    ms = client.get("analyses/" + rid + "/matches").json()
    m = next(m for m in ms if m["market_evidence"]["skill"] == "Диагностика ПЛК")
    assert (
        client.post(
            "matches/" + m["id"] + "/review", json={"status": "confirmed"}
        ).status_code
        == 200
    )
    assert len(client.get(root).json()["candidates"]) == 1
    return (
        root,
        {"result_id": m["result_id"], "module_id": before["modules"][0]["id"]},
        source,
        before,
    )


def generate(client, gap, **extra):
    path = gap[0] + "/proposals"
    res = client.post(path, json={**gap[1], **extra})
    assert res.status_code == 201, res.text[:300]
    data = res.json()
    assert data["simulation"]["errors"]
    return path + "/" + data["id"], data


def valid(data):
    p = deepcopy(data["proposal"])
    p.update(practice_cap=16, qualified=True, equipped=True, qualification="Техник")
    for t in p["topics"]:
        practice = t["category"] == "practice"
        t.update(
            minimum=12 if practice else t["before"],
            max_cut=4 if practice else 0,
            protected=not practice,
            mandatory=True,
        )
    return {"revision": data["revision"], "proposal": p, "optimize": True}


def decision(client, path, rev, action, comment=""):
    return client.post(
        path + "/review", json={"revision": rev, "action": action, "comment": comment}
    )


def test_approve_contract_export(client, gap, db):
    root, _, source, before = gap
    path, d = generate(client, gap)
    assert d["basis"]["mode"] == "template"
    assert decision(client, path, 1, "submit").status_code == 422
    preview = Document(BytesIO(client.get(path + "/export").content))
    assert "ЧЕРНОВИК" in preview.paragraphs[1].text
    res = client.put(path, json=valid(d))
    assert res.status_code == 200, res.text
    sim = res.json()["simulation"]
    assert sim["errors"] == [] and sim["closed"] == 1
    assert sim["baseline"] == 25 and sim["projected"] == 75
    assert (
        sim["hours"]["remaining"]["practice"] == 12
        and sum(sim["hours"]["after"].values()) == 72
    )
    assert client.put(path, json=valid(d)).status_code == 409
    assert decision(client, path, 2, "submit").status_code == 200
    assert decision(client, path, 3, "comment", "Проверено").status_code == 200
    assert client.get(source).json() == before
    res = decision(client, path, 4, "approve")
    assert res.status_code == 200, res.text[:200]
    item = res.json()
    assert item["status"] == "approved" and len(item["history"]) == 5
    vid = item["approved_version_id"]
    new = client.get(source).json()
    assert new != before
    assert (
        client.get(root + "/versions/" + d["version_id"]).json()["snapshot"] == before
    )
    assert client.get(root + "/versions/" + vid).json()["snapshot"] == new
    task = client.get(root + "/versions/" + vid + "/assignments").json()[0]
    assert task["learning_outcome_id"] == new["modules"][0]["outcomes"][-1]["id"]
    assert (
        task["curriculum_version_id"] == vid
        and task["simulation_template_id"] is None
        and sum(task["evaluation_rubric"].values()) == 100
    )
    assert decision(client, path, 5, "approve").status_code == 409
    assert client.put(path, json=valid(item)).status_code == 409
    doc = Document(BytesIO(client.get(path + "/export").content))
    text = " ".join(x.text for x in doc.paragraphs)
    assert (
        "Утверждено, версия 2" in text
        and "Диагностика ПЛК" in text
        and "Критерии оценивания" in text
        and doc.tables[0].rows[-1].cells[2].text == "72"
    )
    with pytest.raises(DBAPIError), db.begin_nested():
        db.execute(update(Version).where(Version.id == UUID(vid)).values(snapshot={}))


def test_hours_constraints(client, gap):
    path, d = generate(client, gap)
    request = valid(d)
    p = request["proposal"]
    p["topics"][1]["protected"] = True
    sim = client.post(path + "/simulate", json=request).json()["simulation"]
    assert any("Не хватает" in msg for msg in sim["errors"])
    request["optimize"] = False
    p["topics"][1]["after"] = 12
    assert any(
        "защищённая" in msg
        for msg in client.post(path + "/simulate", json=request).json()["simulation"][
            "errors"
        ]
    )
    p["topics"][1].update(protected=False, minimum=15)
    assert any(
        "восстановите" in msg
        for msg in client.post(path + "/simulate", json=request).json()["simulation"][
            "errors"
        ]
    )
    p["topics"][1].update(minimum=12, priority=5)
    assert client.post(path + "/simulate", json=request).json()["simulation"]["errors"]
    p["topics"][1]["priority"] = 1
    p["kind"] = "hours"
    sim = client.post(path + "/simulate", json=request).json()["simulation"]
    assert sim["projected"] == sim["baseline"] and not sim["errors"]
    p["kind"] = "practice"
    p["content"]["criteria"] = "Знание устройства PLC и описание принципа работы."
    assert (
        client.post(path + "/simulate", json=request).json()["simulation"]["level"]
        == 0.75
    )
    p["content"]["evidence_ids"] = [str(uuid4())]
    assert client.put(path, json=request).status_code == 422


def test_conflict_review(client, gap):
    _, _, source, before = gap
    path, d = generate(client, gap)
    assert client.put(path, json=valid(d)).status_code == 200
    assert decision(client, path, 2, "submit").status_code == 200
    assert (
        decision(client, path, 3, "request_changes", "Уточнить время").json()["status"]
        == "changes_requested"
    )
    assert decision(client, path, 4, "submit").status_code == 200
    before["modules"][0]["title"] = "Изменено"
    assert client.put(source, json=before).status_code == 200
    assert decision(client, path, 5, "approve").status_code == 409
    assert client.get(gap[0]).json()["changes"][0]["conflict"]
    assert client.get(source).json()["modules"][0]["title"] == "Изменено"


def test_isolation(client, gap, db):
    path, d = generate(client, gap)
    other = client.post(
        "projects", json={"college_id": str(DEMO_COLLEGE), "title": "Other"}
    ).json()["id"]
    root = f"projects/{other}/curriculum"
    assert client.get(root + "/proposals/" + d["id"]).status_code == 404
    assert client.get(root + "/versions/" + d["version_id"]).status_code == 404
    assert client.post(root + "/proposals", json=gap[1]).status_code == 409
    db.get(Member, (DEMO_COLLEGE, DEMO_USER)).role = "viewer"
    db.commit()
    assert client.put(path, json=valid(d)).status_code == 403
    assert decision(client, path, 1, "submit").status_code == 403
    app.dependency_overrides[identity] = uuid4
    assert client.get(path + "/export").status_code == 404


def test_provider_failure(client, gap, monkeypatch):
    from pydantic import SecretStr

    monkeypatch.setattr(settings, "ai_provider", "openai")
    monkeypatch.setattr(settings, "ai_api_key", SecretStr("test"))

    def refused(url, **kw):
        assert kw["json"]["response_format"]["json_schema"]["strict"]
        return httpx.Response(401, request=httpx.Request("POST", url))

    monkeypatch.setattr("app.ai.client.httpx.post", refused)
    _, item = generate(client, gap)
    assert item["basis"]["mode"] == "template"


def test_new_module_and_competing_draft(client, gap):
    a, x = generate(client, gap, kind="new_module")
    b, y = generate(client, gap)
    for path, item in [(a, x), (b, y)]:
        assert client.put(path, json=valid(item)).status_code == 200
        assert decision(client, path, 2, "submit").status_code == 200
    assert decision(client, a, 3, "approve").status_code == 200
    assert decision(client, b, 3, "approve").status_code == 409
    assert [u["total_hours"] for u in client.get(gap[2]).json()["modules"]] == [68, 4]


def test_reject_replace_and_grounding(client, gap):
    path, d = generate(client, gap)
    plan = valid(d)
    plan["proposal"]["outcome_id"] = str(uuid4())
    assert client.put(path, json=plan).status_code == 404
    plan = valid(d)
    plan["proposal"]["content"]["rationale"] = "Придуманная вакансия [42]"
    assert any(
        "[1]" in s
        for s in client.post(path + "/simulate", json=plan).json()["simulation"][
            "errors"
        ]
    )
    other, item = generate(client, gap, replaces=d["id"])
    assert client.get(path).json()["status"] == "superseded"
    assert client.put(other, json=valid(item)).status_code == 200
    assert decision(client, other, 2, "submit").status_code == 200
    assert (
        decision(client, other, 3, "reject", "Нужна иная работа").json()["status"]
        == "rejected"
    )
    assert client.get(gap[2]).json() == gap[3]


def test_allocations_persist_and_review_again(client, gap, db):
    path, d = generate(client, gap)
    assert client.put(path, json=valid(d)).status_code == 200
    assert decision(client, path, 2, "submit").status_code == 200
    vid = decision(client, path, 3, "approve").json()["approved_version_id"]
    saved = client.get(gap[0] + "/versions/" + vid).json()
    allocation = saved["allocations"][gap[1]["module_id"]]
    assert [t["after"] for t in allocation] == [52, 12, 4, 4]
    assert allocation[0]["protected"] and allocation[-1]["minimum"] is None
    db.expire_all()
    rid = client.post(
        gap[0].removesuffix("/curriculum") + "/analyses",
        json={"program_id": saved["program_id"], "complete": True},
    ).json()["id"]
    assert client.get("analyses/" + rid + "/analytics").json()["alignment"] == 75
    links = client.get("analyses/" + rid + "/matches").json()
    m = next(x for x in links if x["market_evidence"]["skill"] == "Подключение ПЛК")
    assert decision_review(client, m["id"]).status_code == 200
    next_path, item = generate(client, gap, result_id=m["result_id"])
    assert item["proposal"]["topics"] == allocation
    plan = valid(item)
    plan["proposal"]["topics"][0]["protected"] = False
    assert any(
        "утверждённой" in msg
        for msg in client.post(next_path + "/simulate", json=plan).json()["simulation"][
            "errors"
        ]
    )


def decision_review(client, mid):
    return client.post("matches/" + mid + "/review", json={"status": "confirmed"})
