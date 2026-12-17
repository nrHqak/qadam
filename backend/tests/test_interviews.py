from uuid import UUID, uuid4

import pytest
from sqlalchemy import select

from app.ai.client import AIClient, ProviderError
from app.config import settings
from app.models import Interview, SimulationTemplate
from app.simulation import plc


def start(client, aid):
    result = client.post(f"interview-assignments/{aid}/sessions")
    assert result.status_code == 200, result.text[:160]
    return "interview-sessions/" + result.json()["id"]


@pytest.fixture
def lab(client, monkeypatch):
    monkeypatch.setattr(settings, "auth_mode", "demo")
    monkeypatch.setattr(settings, "ai_provider", "local")
    path = (
        "projects/" + client.get("projects").json()[0]["id"] + "/interview-assignments"
    )
    aid = client.post(path, json={"demo": True}).json()["id"]
    return aid


def post(client, url, path="messages", **body):
    body["revision"] = client.get(url).json()["revision"]
    if path == "events":
        body["request_id"] = str(uuid4())
    res = client.post(url + "/" + path, json=body)
    assert res.status_code == 200, res.text[:150]
    return res.json()


def begin(client, url):
    post(client, url, text="Начинаем", intent="begin")
    post(client, url, text="Подозреваю датчик")


@pytest.mark.parametrize(
    ("fault", "readings"),
    [("sensor", [0, 0, 0]), ("link", [1, 0, 0]), ("drive", [1, 1, 1])],
)
def test_lab(client, db, lab, monkeypatch, fault, readings):
    catalog = plc.Catalog.model_validate(db.scalar(select(SimulationTemplate)).catalog)
    assert plc.signals(catalog.scenarios[fault]) == dict(
        zip(["START", *plc.POINTS, "M1"], [1, *readings, 0], strict=True)
    )
    assert plc.signals(catalog.scenarios[fault], False)["Q0.0"] == 0
    with monkeypatch.context() as m:
        m.setattr(plc, "choose", lambda *_: fault)
        url = start(client, lab)
    assert url == start(client, lab)
    initial = client.get(url).json()
    assert not {"state", "fault", "solution", "catalog"} & initial.keys()
    assert initial["events"] == [] and initial["phase"] == "introduction"
    assert client.get(url + "/assessment").status_code == 409
    assert (
        client.post(
            url + "/complete", json={"revision": 0, "text": "готово", "zone": fault}
        ).status_code
        == 409
    )
    begin(client, url)
    for level in [1, 2, 3]:
        assert (
            post(client, url, "hints", level=level)["messages"][-1]["hint_level"]
            == level
        )
    for action, component in [
        ("inspect", "M1"),
        ("start", "START"),
        ("monitor", "PLC"),
    ]:
        post(client, url, "events", component=component, action=action)
    for point, value in zip(plc.POINTS, readings, strict=True):
        view = post(client, url, "events", action="measure", component=point)
        observation = view["events"][-1]
        assert (
            observation["result"]["value"] == value
            and observation["state_version"] == 1
        )
        question = view["messages"][-1]
        assert observation["id"] in question["referenced_event_ids"]
        if point == "B1" and value:
            assert "B1 активен" in question["message"]
        if point == "I0.0" and fault == "link":
            assert "расхождение" in question["message"]
    assert view == client.get(url).json()
    compared = post(client, url, "events", component="I0.0", action="compare")
    assert (
        compared["events"][-1]["id"] in compared["messages"][-1]["referenced_event_ids"]
    )
    assert compared["messages"][-1]["message"] != question["message"]
    contradiction = post(client, url, text=f"B1 = {1 - readings[0]}")
    assert "отличие" in contradiction["messages"][-1]["message"]
    post(client, url, "events", component="B1", action="measure")
    post(client, url, text="Проверил точки", intent="conclude")
    post(
        client,
        url,
        text="Это следует из измерений",
        intent="diagnose",
        zone=fault,
        event_ids=[e["id"] for e in view["events"]],
    )
    completed = post(
        client, url, "complete", text="На новом стенде", zone=plc.transfer(fault)[1]
    )
    assert completed["phase"] == "completed"
    report = client.get(url + "/assessment").json()
    assert report["score"] == report["assessed_max"] == 75
    assert (
        len(report["hint_ids"]) == 3
        and report["criteria"]["reasoning"]["points"] is None
    )
    assert len(report["criteria"]["measurements"]["event_ids"]) == 3
    assert (
        client.post(
            url + "/assessment/review", json={"points": 25, "note": "да"}
        ).status_code
        == 403
    )
    repeat = start(client, lab)
    assert (
        repeat != url and db.get(Interview, UUID(repeat.split("/")[-1])).fault != fault
    )


def test_invalid_events(client, lab):
    url = start(client, lab)
    route = url + "/events"
    body = {
        "request_id": str(uuid4()),
        "action": "measure",
        "component": "B1",
        "revision": 0,
    }
    assert client.post(route, json=body).status_code == 409
    begin(client, url)
    assert client.post(route, json=body).status_code == 409
    body["revision"] = 2
    assert client.post(route, json={**body, "result": 1}).status_code == 422
    assert client.post(route, json={**body, "component": "M1"}).status_code == 422
    assert (
        client.post(
            route, json={**body, "action": "compare", "component": "I0.0"}
        ).status_code
        == 409
    )
    first = client.post(route, json=body).json()
    assert len(first["events"]) == 1
    assert client.post(route, json=body).json() == first
    assert client.post(route, json={**body, "component": "Q0.0"}).status_code == 409
    assert (
        client.post(
            url + "/messages",
            json={"text": "тест", "revision": 3, "event_ids": [str(uuid4())]},
        ).status_code
        == 422
    )


@pytest.mark.parametrize("mode", ["outage", "invalid", "valid"])
def test_guess(client, lab, monkeypatch, mode):
    monkeypatch.setattr(settings, "ai_provider", "compatible")
    monkeypatch.setattr(plc, "choose", lambda *_: "link")

    def remote(self, system, payload, schema):
        assert "fault" not in str(payload) and "scenarios" not in str(payload)
        if mode == "outage":
            raise ProviderError("offline")
        if "options" in payload:
            return (
                payload["options"][0]
                if mode == "valid"
                else {**payload["options"][0], "phase": "completed"}
            )
        return {
            "points": 11,
            "message_id": payload["diagnosis"]["id"],
            "quote": "Мой ответ" if mode == "valid" else "Ложная цитата",
            "feedback": "Уточните причины",
        }

    monkeypatch.setattr(AIClient, "remote", remote)
    url = start(client, lab)
    begin(client, url)
    assert client.get(url).json()["messages"][-1]["mode"] == (
        "llm" if mode == "valid" else "local"
    )
    post(client, url, text="продолжить")
    post(client, url, text="завершить", intent="conclude")
    post(client, url, text="Мой ответ без измерений", intent="diagnose", zone="link")
    post(client, url, "complete", text="догадка", zone="link")
    report = client.get(url + "/assessment").json()
    assert (
        report["criteria"]["diagnosis"]["points"] == 5 and len(report["missing"]) == 3
    )
    assert report["criteria"]["reasoning"]["points"] == (
        11 if mode == "valid" else None
    )
