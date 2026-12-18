"""One-shot, transactional jury datasets. Run locally with python jury.py /path/to/ukpk.pdf."""

import hashlib
import json
import logging
import os
import re
import sys
from datetime import UTC, datetime, timedelta
from pathlib import Path
from uuid import UUID

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.analytics import router
from app.analytics.engine import execute
from app.auth.dependencies import DEMO_USER, identity
from app.config import settings
from app.db import engine, session
from app.imports.jobs import write_job
from app.main import app
from app.models import College, Member, Profile, Project, Vacancy
from app.schemas import VacancyIn
from app.simulation.plc import transfer

logging.disable(logging.INFO)
data = Path(__file__).resolve().parent.parent / "data"
college = UUID("17649ea8-2813-446c-9099-340cab64d001")
pdf_url = "https://ukpk.kz/wp-content/uploads/2025/10/07140100-Автоматизация-и-управление-технологическими-процессами.pdf"
titles = [
    "Русский язык",
    "Русская литература",
    "Казахский язык",
    "Иностранный язык",
    "История Казахстана",
    "Всемирная история",
    "Математика",
    "Информатика",
    "Физика",
    "Химия",
    "Биология",
    "География",
    "Графика и проектирование",
    "Начальная военная и технологическая подготовка",
    "Физическая культура",
    "Глобальные компетенции",
    "Развитие и совершенствование физических качеств",
    "Применение информационно-коммуникационных и цифровых технологий",
    "Применение базовых знаний экономики и основ предпринимательства",
    "Применение основ социальных наук для социализации и адаптации в обществе и трудовом коллективе",
    "Выполнение слесарно-сборочных работ по ремонту и монтажу контрольно-измерительных приборов и механизмов",
    "Эксплуатация и техническое обслуживание приборов и средств автоматики",
    "Сборка, ремонт и регулировка контрольно-измерительных приборов и систем автоматики",
    "Пуско-наладка электронных приборов контроля и измерения",
    "Осуществление автоматизации технологических процессов с соблюдением охраны труда",
    "Планирование и организация работ по техническому обслуживанию и ремонту КИПиА",
    "Разработка и моделирование несложных систем автоматизации технологических процессов",
]


def call(path, body=None, method=None, files=None):
    res = client.request(
        method or ("POST" if body is not None or files else "GET"),
        path,
        json=body,
        files=files,
    )
    if res.status_code >= 400:
        raise RuntimeError(path, res.status_code, res.text[:300])
    return res.json()


def project(name, about):
    p = Project(
        college_id=college, title=name, description=about, created_at=datetime.now(UTC)
    )
    db.add(p)
    db.commit()
    return "projects/" + str(p.id)


def upload(p, filename, content, kind="documents"):
    b = call(
        p + "/" + kind, files={"file": (filename, content, "application/octet-stream")}
    )
    if b["status"] != "review_required":
        raise ValueError(b["message"], b["report"])
    return b


def confirm(p, b, program):
    return call(p + "/imports/" + b["id"] + "/confirm", {"program": program})[
        "payload"
    ]["program_id"]


def analysis(p, pid, demo):
    run = call(p + "/analyses", {"program_id": pid, "complete": demo, "demo": demo})[
        "id"
    ]
    state = call(p + "/analyses/" + run)
    if state["status"] != "completed":
        raise RuntimeError(state["error"])
    print(
        "analysis",
        state["program_title"],
        len(call("analyses/" + run + "/skills")),
        flush=True,
    )
    return run


def real(pdf):
    assert (
        hashlib.sha256(pdf).hexdigest()
        == "4eba6ad75636f1df2900f100213d5cb5340e6a8321e32c6434308896ae9edef2"
    )
    p = project(
        "Реальные публикации · КИПиА и АСУ ТП",
        "Историческая выборка. Программа ГККП «Политехнический колледж», Шымкент, № 071401-015-2598-24. "
        + pdf_url,
    )
    records = json.loads((data / "vacancies-real.json").read_text()) + json.loads(
        (data / "jury-vacancies.json").read_text()
    )
    for rec in records:
        rec["source_url"] = rec["source_url"].replace("www.qsamruk.kz", "qsamruk.kz")
    b = upload(
        p,
        "sources.json",
        json.dumps(records, ensure_ascii=False).encode(),
        "vacancies/import",
    )
    assert b["report"]["new"] == len(records), b["report"]
    call(p + "/imports/" + b["id"] + "/confirm", {})
    b = upload(p, "07140100 • Политехнический колледж Шымкента.pdf", pdf)
    parts = call(p + "/documents/" + b["document_id"])["fragments"]
    modules = []
    for f in parts:
        if f["page"] < 4 or not f["cells"]:
            continue
        for row in f["cells"][1:]:
            if len(row) != 8:
                continue
            code = re.match(r"(ООД|ООМ|ПМ)\s*\d+", row[1])
            if code:
                modules.append(
                    {
                        "title": titles[len(modules)],
                        "code": code[0],
                        "total_hours": int(row[5]),
                        "description": "",
                        "outcomes": [],
                        "evidence_fragment_id": f["id"],
                    }
                )
            if not modules or (not code and (row[0] or row[5])):
                continue
            m = modules[-1]
            m["description"] += " " + " ".join(row[2].split())
            for t in re.split(r"(?=РО\s*\d+\.\d+)", " ".join(row[3].split())):
                match = re.match(r"(РО\s*\d+\.\d+)\.?\s*(.*)", t)
                if match:
                    m["outcomes"].append(
                        {
                            "code": match[1],
                            "description": match[2].strip(),
                            "evidence_fragment_id": f["id"],
                        }
                    )
                elif t and m["outcomes"]:
                    m["outcomes"][-1]["description"] += " " + t
    assert (
        len(modules) == 27
        and modules[-1]["outcomes"][2]["description"].strip()
        == "Осуществлять программирование промышленных контроллеров."
    ), modules[-1]
    print("PDF", len(modules), sum(len(m["outcomes"]) for m in modules), flush=True)
    pid = confirm(
        p,
        b,
        {
            "code": "07140100",
            "title": "Автоматизация и управление технологическими процессами (по профилю) · Шымкент",
            "description": "ГККП «Политехнический колледж», Шымкент. Реестр 071401-015-2598-24 от 05.07.2024. ПМ 7 и РО 7.3 — с. 14. "
            + pdf_url,
            "qualification": "3W07140101 Слесарь по обслуживанию и ремонту контрольно-измерительных приборов и автоматики, 4S07140102 Техник-электромеханик",
            "modules": modules,
        },
    )
    analysis(p, pid, False)


def program(p, name, subject, outcome):
    text = f"""Программа: {name}
Квалификация: Техник
Всего часов: 72
Модуль 1: {subject} (72 часа)
Теория: 52
Практика: 16
Аттестация: 4
РО 1.1: {outcome}"""
    b = upload(p, name + ".txt", text.encode())
    pid = confirm(p, b, b["payload"]["program"])
    return pid, call(p + "/programs/" + pid + "/modules")["modules"][0]["id"]


def exercise(p, vid, student=None):
    global actor
    a = call(
        p + "/interview-assignments",
        {"version_id": vid, "student_id": str(student) if student else None},
    )
    if student:
        return
    for k in range(3):
        s = call("interview-assignments/" + a["id"] + "/sessions", {})
        url = "interview-sessions/" + s["id"]

        def act(path="messages", **kwargs):
            nonlocal s
            s = call(url + "/" + path, dict(revision=s["revision"], **kwargs))

        act(intent="begin", text="Готов начать")
        act(text="Предполагаю, что сигнал с датчика не поступает на вход ПЛК.")
        if k == 1:
            act("hints", level=2)
        from uuid import uuid4

        for point in ["B1", "I0.0", "Q0.0"][: 2 if k == 1 else 3]:
            act("events", request_id=str(uuid4()), action="measure", component=point)
        act(
            intent="conclude",
            text="Сравню сигнал датчика с входом при удерживаемой команде START.",
        )
        v = [e["result"]["value"] for e in s["events"]]
        z = "sensor" if not v[0] else "link" if not v[1] else "drive"
        why = {
            "sensor": "Объект есть, а B1 и вход неактивны. Начну проверку с формирования сигнала.",
            "link": "B1 активен, но I0.0 равен нулю. Нужно проверить линию и приём сигнала, конкретный дефект не доказан.",
            "drive": "Вход активен. Проверю привод и наличие команды на выходе."
            if k == 1
            else "Вход и выход активны, а двигатель стоит. Проверю исполнительный участок.",
        }
        act(
            intent="diagnose",
            text=why[z],
            zone=z,
            event_ids=[e["id"] for e in s["events"]][: 1 if k == 0 else 3],
        )
        new = transfer(z)[1]
        act("complete", text=why[new], zone=new)
        print("attempt", call(url + "/assessment")["score"], flush=True)


def demo(student):
    p = project(
        "ДЕМО · Диагностика ПЛК",
        "Учебный сценарий. Все вакансии, программы, решения методиста и попытки синтетические.",
    )
    fixture = json.loads((data / "demo.json").read_text())
    topics = [
        "Диагностика ПЛК. Подключение ПЛК.",
        "Программирование ПЛК. Настройка HMI.",
        "Калибровка датчиков. Обслуживание КИПиА.",
        "Настройка SCADA. Диагностика АСУ ТП.",
        "Настройка Modbus. Подключение датчиков.",
        "Программирование ПЛК в TIA Portal. Обслуживание SCADA.",
    ]
    for i in range(72):
        title, exp, _ = fixture["jobs"][i % 13]
        company = fixture["employers"][i % 7]
        city = ["Атырау", "Кульсары", "Макат", "Атырау"][i % 4]
        date = datetime.now(UTC) - timedelta(days=i % 27, hours=i % 11)
        job = Vacancy(is_demo=True, project_id=UUID(p.split("/")[1]), created_at=date)
        body = VacancyIn(
            title=title,
            experience=exp,
            employer=company,
            city=city,
            region="Атырауская область",
            published_at=date.date(),
            external_id=f"DEMO-{i + 1:03}",
            source="demo",
            raw_text=f"Учебная вакансия № {i + 1} · {title} · {company}.\n"
            + topics[i % 6]
            + "\n"
            + topics[(i + 1 + i // 6 % 5) % 6],
            description="Синтетические данные. Учебная производственная линия.",
            employment_type="Полная занятость",
        )
        write_job(db, job, body, imported=True)
    db.commit()
    for args in [
        ("Метрология и КИПиА", "Измерительные приборы", "Калибровка датчиков"),
        ("АСУ ТП и диспетчеризация", "Мониторинг производства", "Настройка SCADA"),
    ]:
        analysis(p, program(p, *args)[0], True)
    pid, mid = program(
        p,
        "Промышленная автоматизация · Линия 1",
        "Контроллеры конвейера",
        "Подключение ПЛК",
    )
    run = analysis(p, pid, True)

    def review(run):
        matches = call("analyses/" + run + "/matches")
        ms = [m for m in matches if m["market_evidence"]["skill"] == "Диагностика ПЛК"]
        assert ms, [m["market_evidence"]["skill"] for m in matches[:8]]
        for m in ms:
            call(
                "matches/" + m["id"] + "/review",
                {
                    "status": "confirmed",
                    "comment": "Учебное подтверждение по материалам тренажёра.",
                },
            )
        return ms[0]["result_id"]

    rid = review(run)
    root = p + "/curriculum/proposals"
    item = call(root, {"result_id": rid, "module_id": mid})
    path = root + "/" + item["id"]
    plan = item["proposal"]
    plan.update(practice_cap=16, qualified=True, equipped=True, qualification="Техник")
    for t in plan["topics"]:
        practice = t["category"] == "practice"
        t.update(
            minimum=12 if practice else t["before"],
            max_cut=4 if practice else 0,
            protected=not practice,
            mandatory=True,
        )
    call(
        path, {"revision": item["revision"], "proposal": plan, "optimize": True}, "PUT"
    )
    for i, step in enumerate(["submit", "comment", "approve"], 2):
        item = call(
            path + "/review",
            {
                "revision": i,
                "action": step,
                "comment": "Учебное согласование. Проверены бюджет часов и диагностические действия.",
            },
        )
    exercise(p, item["approved_version_id"])
    if student:
        exercise(p, item["approved_version_id"], student)
    analysis(p, pid, True)
    pid, mid = program(
        p,
        "Промышленная автоматизация · Линия 2",
        "Управление конвейером",
        "Подключение ПЛК",
    )
    rid = review(analysis(p, pid, True))
    print("live candidate", rid, mid)


if __name__ == "__main__":
    settings.ai_provider = "local"
    settings.ai_embedding_dir = ""
    actor = (
        DEMO_USER if settings.auth_mode == "demo" else UUID(os.environ["JURY_EDITOR"])
    )
    student = UUID(os.environ["JURY_STUDENT"]) if os.getenv("JURY_STUDENT") else None
    with (
        engine.begin() as conn,
        Session(conn, join_transaction_mode="create_savepoint") as db,
        TestClient(app, base_url="http://testserver/api/v1/") as client,
    ):
        if db.get(College, college):
            sys.exit("Jury data already installed")
        db.add(College(id=college, name="Qadam · Защита", region="Казахстан"))
        db.flush()
        for uid, role, name in [
            (actor, "editor", "Методист Qadam"),
            (student, "student", "Студент Qadam"),
        ]:
            if uid:
                if not db.get(Profile, uid):
                    db.add(Profile(id=uid, name=name))
                    db.flush()
                db.add(Member(user_id=uid, college_id=college, role=role))
        db.commit()
        app.dependency_overrides[identity] = lambda: actor
        app.dependency_overrides[session] = lambda: db
        router.launch = lambda rid: execute(db, rid)
        real(Path(sys.argv[1]).read_bytes())
        demo(student)
