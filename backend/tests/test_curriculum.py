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


def test_interview_from_version(client, db, gap):
    from uuid import uuid4

    from test_interviews import begin, post, start

    from app.models import Profile

    path, d = generate(client, gap)
    assert client.put(path, json=valid(d)).status_code == 200
    decision(client, path, 2, "submit")
    vid = decision(client, path, 3, "approve").json()["approved_version_id"]
    p = gap[0].removesuffix("/curriculum")
    route = p + "/interview-assignments"
    student, other = uuid4(), uuid4()
    for who in [student, other]:
        db.add(Profile(id=who, name="Студент"))
        db.flush()
        db.add(Member(user_id=who, college_id=DEMO_COLLEGE, role="student"))
    db.commit()
    opt = client.get(p + "/interview-options").json()
    assert len(opt["students"]) >= 2
    ctx = opt["tasks"][0]["context"]
    assert (
        ctx["template"] == "plc_conveyor_diagnostics"
        and ctx["sources"]
        and ctx["outcome_id"]
    )
    assert ctx["module_id"] == gap[1]["module_id"] and ctx["version"] == 2
    body = {"version_id": vid, "student_id": str(student)}
    aid = client.post(route, json=body).json()["id"]
    assert client.post(f"interview-assignments/{aid}/sessions").status_code == 404
    app.dependency_overrides[identity] = lambda: student
    assert (
        client.get(p).status_code == 404
        and client.post(route, json=body).status_code == 404
    )
    assert client.get("projects").json()[0]["id"] == p.split("/")[-1]
    url = start(client, aid)
    begin(client, url)
    app.dependency_overrides[identity] = lambda: other
    assert client.get("projects").json() == [] and client.get(route).json() == []
    assert client.get(url).status_code == 404
    assert (
        client.post(
            url + "/messages", json={"revision": 2, "text": "чужой"}
        ).status_code
        == 404
    )
    app.dependency_overrides[identity] = lambda: DEMO_USER
    assert client.get(url).status_code == 404
    app.dependency_overrides[identity] = lambda: student
    post(client, url, text="план")
    post(client, url, text="вывод", intent="conclude")
    post(client, url, text="без доказательств", intent="diagnose", zone="link")
    post(client, url, "complete", text="вывод", zone="sensor")
    app.dependency_overrides[identity] = lambda: other
    assert client.get(url + "/assessment").status_code == 404
    app.dependency_overrides[identity] = lambda: DEMO_USER
    mark = {"points": 10, "note": "Нет ссылок"}
    graded = client.post(url + "/assessment/review", json=mark).json()
    assert graded["reviewed"] and graded["assessed_max"] == 100
    assert client.post(url + "/assessment/review", json=mark).status_code == 409


def test_text_interview_without_supported_equipment(client, gap):
    from test_interviews import begin, post, start

    path, item = generate(client, gap)
    change = valid(item)
    change["proposal"]["content"]["assignment"] = (
        "Диагностировать ПЛК насосной установки и обосновать вывод."
    )
    assert client.put(path, json=change).status_code == 200
    decision(client, path, 2, "submit")
    vid = decision(client, path, 3, "approve").json()["approved_version_id"]
    prefix = gap[0].removesuffix("/curriculum")
    task = client.post(
        prefix + "/interview-assignments", json={"version_id": vid, "level": "advanced"}
    ).json()
    assert task["context"]["template"] is None
    url = start(client, task["id"])
    begin(client, url)
    assert (
        client.post(
            url + "/events",
            json={
                "action": "measure",
                "component": "B1",
                "request_id": str(uuid4()),
                "revision": 2,
            },
        ).status_code
        == 409
    )
    post(client, url, text="Проверю условия запуска")
    post(client, url, text="Сравню наблюдения", intent="conclude")
    post(client, url, text="Недостаточно данных", intent="diagnose")
    completed = post(client, url, "complete", text="Потребуется замена прибора")
    assert completed["events"] == [] and completed["template_version"] is None
    report = client.get(url + "/assessment").json()
    assert report["assessed_max"] == 0 and report["solution"] is None
    assert all(item["points"] is None for item in report["criteria"].values())
