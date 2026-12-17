import io
import json
from unittest.mock import patch
from uuid import UUID

import pymupdf
import pytest
from docx import Document

from app.models import Member, VacancySkill
from app.seed import DEMO_COLLEGE, DEMO_USER


@pytest.fixture
def project(client):
    return "projects/" + client.get("projects").json()[0]["id"]


def send(client, path, file, content, mime="application/octet-stream"):
    result = client.post(path, files={"file": (file, content, mime)})
    assert result.status_code == 200, result.text
    return result.json()


def confirm(client, project, b, body=None):
    result = client.post(project + "/imports/" + b["id"] + "/confirm", json=body or {})
    assert result.status_code == 200, result.text
    return result.json()


def test_csv_json(client, project):
    csv = "title;employer;region;raw_text;published_at;source_url;experience\nТехник;A;Атырауская обл.;<p>Текст</p>;12.11.2026;https://a.kz/x/?utm_campaign=a;Без опыта\n;X;;;;;"
    path = project + "/vacancies/import"
    batch = send(client, path, "jobs.csv", csv)
    assert batch["report"]["errors"] == 1 and batch["report"]["new"] == 1, batch
    done = confirm(client, project, batch)
    assert done["report"]["imported"] == 1
    assert confirm(client, project, batch) == done
    assert send(client, path, "jobs.csv", csv)["report"]["duplicates"] == 1
    job = client.get(project + "/vacancies").json()[0]
    assert job["experience"] == "none" and job["region"] == "Атырауская область"
    assert job["published_at"] == "2026-11-12" and job["imported_at"]
    assert job["raw_text"] == "<p>Текст</p>"
    assert job["source_url"] == "https://a.kz/x/?utm_campaign=a" and not job["is_demo"]
    row = {
        "title": "Техник",
        "employer": "A",
        "region": "Атырау",
        "raw_text": " ТЕКСт ",
    }

    def load(data):
        return send(client, path, "v.json", json.dumps([data]))

    assert load(row)["report"]["duplicates"] == 1
    row["raw_text"] = "other"
    pending = load(row)
    assert pending["report"]["review"] == 1
    assert confirm(client, project, pending)["report"]["skipped"] == 1
    row["source_url"] = "https://a.kz/x"
    update = load(row)
    assert update["payload"]["rows"][0]["state"] == "update"
    assert (
        confirm(client, project, update, {"decisions": {"1": "update"}})["report"][
            "updated"
        ]
        == 1
    )
    assert load(row)["report"]["duplicates"] == 1
    assert (
        client.get(project + "/imports/" + batch["id"]).json()["payload"]["rows"][0][
            "state"
        ]
        == "imported"
    )


def test_manual_text_version(client, project, db):
    path = project + "/vacancies"
    b = client.post(
        path + "/import",
        data={"raw_text": "Вакансия: Наладчик\nКомпания: A\nОбязанности: Монтаж"},
    ).json()
    confirm(client, project, b)
    item = client.get(path).json()[0]
    assert item["responsibilities"] == "Монтаж"
    assert item["experience"] is None
    evidence = client.get(project + "/analysis-input").json()
    assert next(v for v in evidence["vacancies"] if v["vacancy_id"] == item["id"])[
        "document_fragments"
    ]
    link = db.query(VacancySkill).first()
    db.add(
        VacancySkill(
            project_id=UUID(project.split("/")[1]),
            vacancy_id=UUID(item["id"]),
            skill_id=link.skill_id,
        )
    )
    db.commit()
    changed = client.put(
        path + "/" + item["id"],
        json={"title": "B", "employer": "A", "raw_text": "Updated"},
    ).json()
    assert changed["source_version"] != item["source_version"]
    assert db.query(VacancySkill).filter_by(vacancy_id=UUID(item["id"])).one().is_stale


def test_docx_review(client, project):
    doc = Document()
    doc.add_heading("Программа: Электроника", level=1)
    t = doc.add_table(rows=2, cols=5)
    for i, values in enumerate(
        [
            [
                "Модуль",
                "Часы",
                "Результат обучения",
                "Критерии",
                "Практические задания",
            ],
            ["ПЛК", "36", "Монтаж", "Точность", "Собрать схему"],
        ]
    ):
        for j, v in enumerate(values):
            t.cell(i, j).text = v
    buf = io.BytesIO()
    doc.save(buf)
    batch = send(client, project + "/documents", "p.docx", buf.getvalue())
    assert batch["status"] == "review_required", batch
    path = project + "/documents/" + batch["document_id"]
    data = client.get(path).json()
    assert data["fragments"][1]["cells"][1][0] == "ПЛК"
    assert client.get(path + "/original").content == buf.getvalue()
    program = batch["payload"]["program"]
    unit = program["modules"][0]
    assert unit["outcomes"][0]["practical_tasks"] == "Собрать схему"
    unit["practice_hours"] = 12
    saved = confirm(client, project, batch, {"program": program})
    pid = saved["payload"]["program_id"]
    route = project + "/programs/" + pid + "/modules"
    current = client.get(route).json()
    assert current["modules"][0]["practice_hours"] == 12
    result = current["modules"][0]["outcomes"][0]
    assert result["evidence_fragment_id"] == data["fragments"][1]["id"]
    result["description"] = "Новое описание"
    updated = client.put(route, json=current)
    assert updated.status_code == 200, updated.text
    assert updated.json()["version"] != current["version"]
    assert client.put(route, json=current).status_code == 409
    assert any(
        o["learning_outcome_id"] == result["id"] and o["text"] == "Новое описание"
        for o in client.get(project + "/analysis-input").json()["outcomes"]
    )


def test_pdf_scan_and_txt(client, project):
    doc = pymupdf.open()
    doc.new_page()
    path = project + "/documents"
    blank = send(client, path, "blank.pdf", doc.tobytes())
    assert "OCR" in blank["message"]
    confirm(
        client,
        project,
        blank,
        {"program": {"title": "Test", "modules": [{"title": "Module"}]}},
    )
    doc.new_page().insert_text((20, 40), "Module 1: Automation\nOutcome 1: Measure")
    b = send(client, path, "sample.pdf", doc.tobytes())
    assert b["status"] == "review_required", b
    assert client.get(path + "/" + b["document_id"]).json()["fragments"][0]["page"] == 2
    assert (
        b["payload"]["program"]["modules"][0]["outcomes"][0]["description"] == "Measure"
    )
    txt = "Программа: Тест\nМодуль 1: Автоматика (24 часа)\nПрактика: 12\nРО 1: Настройка\nКритерии: точность"
    draft = send(client, path, "p.txt", txt)["payload"]["program"]
    assert draft["modules"][0]["total_hours"] == 24
    assert draft["modules"][0]["outcomes"][0]["assessment_criteria"] == "точность"


@pytest.mark.parametrize("name", ["x.docx", "x.pdf", "x.exe", "x.txt"])
def test_corrupt(client, project, name):
    assert (
        send(client, project + "/documents", name, b"\xff\x00bad")["status"] == "failed"
    )


def test_rights(client, db, project):
    b = send(client, project + "/documents", "p.txt", "hello")
    other = (
        "projects/"
        + client.post(
            "projects", json={"college_id": str(DEMO_COLLEGE), "title": "Other"}
        ).json()["id"]
    )
    assert client.get(other + "/documents/" + b["document_id"]).status_code == 404
    assert client.get(other + "/imports/" + b["id"]).status_code == 404
    assert (
        client.post(other + "/imports/" + b["id"] + "/confirm", json={}).status_code
        == 404
    )
    db.get(Member, (DEMO_COLLEGE, DEMO_USER)).role = "viewer"
    db.commit()
    assert (
        client.post(project + "/documents", files={"file": ("x.txt", "A")}).status_code
        == 403
    )
    assert (
        client.post(
            project + "/vacancies/import", data={"raw_text": "test"}
        ).status_code
        == 403
    )
    assert (
        client.post(project + "/imports/" + b["id"] + "/confirm", json={}).status_code
        == 403
    )


def test_external(client, project):
    path = project + "/vacancies/import-url"
    with patch("app.imports.enbek.fetch", side_effect=TimeoutError) as fetch:
        for url in (
            "http://127.0.0.1",
            "https://www.enbek.kz@localhost/ru/vacancy/test~1",
            "https://www.enbek.kz/ru/vacancy/../test~1",
        ):
            assert client.post(path, json={"url": url}).json()["status"] == "failed"
        fetch.assert_not_called()
        assert (
            client.post(
                path, json={"url": "https://www.enbek.kz/ru/vacancy/test~1"}
            ).json()["status"]
            == "failed"
        )
        fetch.assert_called_once()


def test_manual_duplicate_guard(client, project):
    path = project + "/vacancies"
    job = {
        "title": "Регулировщик",
        "employer": "A",
        "region": "Атырау",
        "raw_text": "Задача 1",
        "source_url": "https://example.com/one?utm_source=t",
    }
    assert client.post(path, json=job).status_code == 201
    job["raw_text"] = "Задача 2"
    job["source_url"] = "https://www.example.com/one/"
    assert client.post(path + "?confirm_similar=true", json=job).status_code == 409
    del job["source_url"]
    assert client.post(path, json=job).status_code == 409
    assert client.post(path + "?confirm_similar=true", json=job).status_code == 201


def test_external_id_and_stale_preview(client, project):
    path = project + "/vacancies"
    row = {
        "title": "I",
        "employer": "A",
        "external_id": "11",
        "source": "Test",
        "raw_text": "Text A",
    }

    def load():
        return send(client, path + "/import", "j.json", json.dumps([row]))

    created = confirm(client, project, load())
    id = created["payload"]["rows"][0]["vacancy_id"]
    row["raw_text"] = "Text B"
    b = load()
    assert b["payload"]["rows"][0]["state"] == "update"
    assert (
        client.put(
            path + "/" + id, json={"title": "Expert", "employer": "A"}
        ).status_code
        == 200
    )
    result = client.post(
        project + "/imports/" + b["id"] + "/confirm",
        json={"decisions": {"1": "update"}},
    )
    assert result.status_code == 409
    assert client.get(path + "/" + id).json()["title"] == "Expert"


def test_bulk_limit_and_ssrf(client, project):
    import socket

    path = project + "/vacancies/import"
    assert (
        send(client, path, "jobs.json", b"[" + b" " * 2100000 + b"]")["status"]
        == "failed"
    )
    assert send(client, path, "jobs.json", b"{bad")["status"] == "failed"
    with (
        patch(
            "socket.getaddrinfo",
            return_value=[
                (socket.AF_INET, socket.SOCK_STREAM, 6, "", ("127.0.0.1", 443))
            ],
        ),
        patch("httpx.AsyncClient") as http,
    ):
        assert (
            client.post(
                path + "-url", json={"url": "https://www.enbek.kz/ru/vacancy/job~2"}
            ).json()["status"]
            == "failed"
        )
        http.assert_not_called()


def test_pdf_table(client, project):
    pdf = pymupdf.open()
    page = pdf.new_page()
    for x in (30, 180, 330):
        page.draw_line((x, 50), (x, 130))
    for y in (50, 90, 130):
        page.draw_line((30, y), (330, y))
    for x, y, label in [
        (40, 75, "Module"),
        (190, 75, "Hours"),
        (40, 115, "Sensors"),
        (190, 115, "32"),
    ]:
        page.insert_text((x, y), label)
    batch = send(client, project + "/documents", "grid.pdf", pdf.tobytes())
    original = client.get(project + "/documents/" + batch["document_id"]).json()
    table = next(f for f in original["fragments"] if f["kind"] == "table")
    assert table["page"] == 1 and table["cells"][1] == ["Sensors", "32"]
    assert table["document_id"] == batch["document_id"]


def test_wrong_evidence_rolls_back(client, project, db):
    path = project + "/documents"
    first = send(client, path, "a.txt", "Программа: Тест\nМодуль 1: A")
    second = send(client, path, "b.txt", "Программа: Другая\nМодуль 1: B")
    data = first["payload"]["program"]
    data["modules"][0]["evidence_fragment_id"] = second["payload"]["program"][
        "modules"
    ][0]["evidence_fragment_id"]
    before = client.get(project + "/programs").json()
    response = client.post(
        project + "/imports/" + first["id"] + "/confirm", json={"program": data}
    )
    assert response.status_code == 409
    # The fixture shares the session across requests. Simulate request teardown.
    db.rollback()
    assert client.get(project + "/programs").json() == before
    assert (
        client.get(project + "/imports/" + first["id"]).json()["status"]
        == "review_required"
    )
