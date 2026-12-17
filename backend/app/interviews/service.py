from datetime import UTC, datetime
from typing import cast
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.ai.client import AIClient
from app.assessments.practical import evaluate
from app.imports.jobs import Row
from app.models import (
    Interview,
    InterviewAssignment,
    InterviewMessage,
    SimulationEvent,
    SimulationTemplate,
)
from app.simulation import plc

from . import library
from .coach import ask, visible
from .contracts import Answer, Config, Event, Finish, Hint


def messages(db: Session, s: Interview) -> list[Row]:
    return [
        {
            **m.body,
            "phase": m.phase,
            "id": str(m.id),
            "position": m.position,
            "sender": m.sender,
        }
        for m in db.scalars(
            select(InterviewMessage)
            .where(InterviewMessage.session_id == s.id)
            .order_by(InterviewMessage.position)
        )
    ]


def events(db: Session, s: Interview) -> list[Row]:
    return [
        {
            "id": str(e.id),
            "position": e.position,
            "action": e.action,
            "component": e.component,
            "state_version": e.state_version,
            "result": e.result,
            "created_at": e.created_at.isoformat(),
        }
        for e in db.scalars(
            select(SimulationEvent)
            .where(SimulationEvent.session_id == s.id)
            .order_by(SimulationEvent.position)
        )
    ]


def get(
    db: Session, sid: UUID, user: UUID, lock: bool = False, teacher: bool = False
) -> tuple[Interview, InterviewAssignment]:
    q = select(Interview).where(
        Interview.id == sid, Interview.assignment_id.is_not(None)
    )
    s = db.scalar(q.with_for_update() if lock else q)
    if s:
        who = library.member(db, s.project_id, user)
        if s.user_id == user or (
            teacher and who.role in ("editor", "admin") and s.status == "completed"
        ):
            a = db.get(InterviewAssignment, s.assignment_id)
            if a and a.project_id == s.project_id and a.student_id == s.user_id:
                return s, a
    raise HTTPException(404, "Попытка не найдена")


def view(db: Session, s: Interview, a: InterviewAssignment) -> Row:
    return {
        "id": s.id,
        "assignment_id": a.id,
        "project_id": a.project_id,
        "version_id": a.version_id,
        "context": a.context,
        "phase": s.phase,
        "revision": s.revision,
        "status": s.status,
        "template_version": s.template_version,
        "events": events(db, s),
        "messages": messages(db, s),
    }


def check(s: Interview, rev: int) -> None:
    if s.status != "active" or rev != s.revision:
        raise HTTPException(409, "Попытка завершена или изменена. Обновите состояние.")


def add(db: Session, s: Interview, sender: str, body: Row) -> None:
    db.add(
        InterviewMessage(
            session_id=s.id,
            sender=sender,
            phase=s.phase,
            position=s.state.get("sequence", 0) + 1,
            body=body,
        )
    )
    s.state = {**s.state, "sequence": s.state.get("sequence", 0) + 1}
    db.flush()


def question(db: Session, s: Interview, a: InterviewAssignment, level: int = 0) -> None:
    client = AIClient(db, s.project_id)
    body = ask(
        client,
        Config.model_validate(a.context),
        s.phase,
        events(db, s),
        messages(db, s),
        level,
    )
    add(db, s, "interviewer", body)


def save(db: Session, s: Interview, a: InterviewAssignment) -> Row:
    s.revision += 1
    db.flush()
    response = view(db, s, a)
    db.commit()
    return response


def start(db: Session, aid: UUID, user: UUID) -> Row:
    a = library.assigned(db, aid, user)
    db.refresh(a, with_for_update=True)
    previous = db.scalar(
        select(Interview)
        .where(Interview.assignment_id == a.id, Interview.user_id == user)
        .order_by(Interview.created_at.desc(), Interview.updated_at.desc())
        .limit(1)
    )
    if previous and previous.status == "active":
        return view(db, previous, a)
    template = db.get(SimulationTemplate, a.template_id) if a.template_id else None
    fault = (
        plc.choose(
            plc.Catalog.model_validate(template.catalog),
            previous.fault if previous else None,
        )
        if template
        else None
    )
    s = Interview(
        created_at=datetime.now(UTC),
        project_id=a.project_id,
        user_id=user,
        assignment_id=a.id,
        template_version=template.version if template else None,
        fault=fault,
        state={"start": True, "version": 1} if template else {},
    )
    db.add(s)
    db.flush()
    question(db, s, a)
    db.flush()
    response = view(db, s, a)
    db.commit()
    return response


def event(db: Session, s: Interview, a: InterviewAssignment, body: Event) -> Row:
    old = db.scalar(
        select(SimulationEvent).where(
            SimulationEvent.session_id == s.id,
            SimulationEvent.request_id == body.request_id,
        )
    )
    if old:
        if old.action != body.action or old.component != body.component:
            raise HTTPException(
                409, "Этот идентификатор уже относится к другой проверке"
            )
        return view(db, s, a)
    check(s, body.revision)
    if s.phase not in ("investigation", "follow_up", "diagnosis") or not s.fault:
        raise HTTPException(409, "Измерения недоступны на этом этапе")
    template = db.get(SimulationTemplate, a.template_id)
    if not template or template.version != s.template_version:
        raise HTTPException(409, "Не найдена версия стенда")
    log = events(db, s)
    result = plc.observe(
        plc.Catalog.model_validate(template.catalog),
        cast(plc.Zone, s.fault),
        body.action,
        body.component,
        visible(log),
    )
    db.add(
        SimulationEvent(
            session_id=s.id,
            position=len(log) + 1,
            action=body.action,
            component=body.component,
            result=result,
            state_version=s.state["version"],
            request_id=body.request_id,
        )
    )
    db.flush()
    if body.action in ("measure", "compare") and s.phase != "diagnosis":
        s.phase = "follow_up"
        question(db, s, a)
    return save(db, s, a)


def references(db: Session, s: Interview, ids: list[UUID]) -> list[str]:
    allowed = {e["id"] for e in events(db, s)}
    attached = list(dict.fromkeys(str(i) for i in ids))
    if not set(attached) <= allowed:
        raise HTTPException(422, "Выберите наблюдения из этой попытки")
    return attached


def answer(db: Session, s: Interview, a: InterviewAssignment, body: Answer) -> Row:
    check(s, body.revision)
    transitions = {
        ("introduction", "begin"): "hypothesis",
        ("hypothesis", "answer"): "investigation",
        ("investigation", "answer"): "follow_up",
        ("follow_up", "answer"): "follow_up",
        ("follow_up", "conclude"): "diagnosis",
        ("diagnosis", "diagnose"): "transfer",
    }
    phase = transitions.get((s.phase, body.intent))
    if not phase or bool(body.zone) != (s.phase == "diagnosis" and bool(s.fault)):
        raise HTTPException(409, "Проверьте этап и диагностическую зону")
    if s.phase in ("introduction", "hypothesis") and body.event_ids:
        raise HTTPException(422, "Сначала проведите измерение")
    add(
        db,
        s,
        "student",
        {
            "text": body.text,
            "zone": body.zone,
            "event_ids": references(db, s, body.event_ids),
        },
    )
    s.phase = phase
    question(db, s, a)
    return save(db, s, a)


def hint(db: Session, s: Interview, a: InterviewAssignment, body: Hint) -> Row:
    check(s, body.revision)
    if s.phase not in ("hypothesis", "investigation", "follow_up", "diagnosis"):
        raise HTTPException(409, "Подсказки на этом этапе недоступны")
    question(db, s, a, body.level)
    return save(db, s, a)


def complete(db: Session, s: Interview, a: InterviewAssignment, body: Finish) -> Row:
    check(s, body.revision)
    if s.phase != "transfer" or bool(body.zone) != bool(s.fault):
        raise HTTPException(409, "Сначала разберите дополнительную ситуацию")
    add(
        db,
        s,
        "student",
        {
            "text": body.text,
            "zone": body.zone,
            "event_ids": references(db, s, body.event_ids),
        },
    )
    evaluate(db, s, Config.model_validate(a.context), events(db, s), messages(db, s))
    s.status = s.phase = "completed"
    return save(db, s, a)
