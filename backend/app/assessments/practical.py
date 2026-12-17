from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.ai.client import AIClient, ProviderError
from app.ai.prompts import ARGUMENT
from app.imports.jobs import Row
from app.interviews.contracts import Config, Grade, Reason
from app.models import Assessment, CriterionResult, Interview
from app.simulation.plc import DETAILS, POINTS, ZONES, transfer

LIMITS = {"measurements": 30, "diagnosis": 30, "reasoning": 25, "transfer": 15}
REQUIRED = {"sensor": {"B1", "I0.0"}, "link": {"B1", "I0.0"}, "drive": {"I0.0", "Q0.0"}}


def reasoning(
    client: AIClient, ctx: Config, answer: Row, events: list[Row]
) -> tuple[int | None, Row]:
    manual = {
        "message_ids": [answer["id"]],
        "mode": "manual",
        "note": "Аргументация сохранена для проверки преподавателем.",
    }
    if client.provider not in ("openai", "compatible"):
        return None, manual

    def unavailable() -> Reason:
        raise ProviderError("Нет модели")

    try:
        r = client.call(
            "argument-v1",
            ARGUMENT,
            {
                "skill": ctx.skill,
                "diagnosis": answer,
                "observations": events,
                "criteria": ctx.criteria,
            },
            Reason,
            unavailable,
        )
        if r.message_id == answer["id"] and r.quote in answer["text"]:
            return r.points, {
                "message_ids": [r.message_id],
                "quote": r.quote,
                "note": r.feedback,
                "mode": "llm",
            }
    except ProviderError:
        pass
    return None, manual


def evaluate(
    db: Session, session: Interview, ctx: Config, events: list[Row], messages: list[Row]
) -> None:
    answers = [m for m in messages if m["sender"] == "student"]
    diagnosis = next(m for m in answers if m["phase"] == "diagnosis")
    extra = answers[-1]
    hints = [m for m in messages if m.get("hint_level")]
    errors: list[str] = []
    recommendations: list[str] = []
    marked: dict[str, tuple[int | None, Row]] = {}
    marked["reasoning"] = reasoning(
        AIClient(db, session.project_id), ctx, diagnosis, events
    )
    used: dict[str, str] = {}
    for e in events:
        if e["action"] == "measure":
            used.setdefault(e["component"], e["id"])
    missing = [k for k in POINTS if k not in used] if ctx.template else []
    if session.fault:
        correct = session.fault == diagnosis["zone"]
        needed = REQUIRED[session.fault]
        covered = needed.issubset(used)
        cited = {
            e["component"]
            for e in events
            if e["action"] == "measure" and e["id"] in diagnosis["event_ids"]
        }
        localization = (
            0
            if not correct
            else 5
            if not covered
            else 20
            if not needed.issubset(cited)
            else 30
        )
        marked["measurements"] = (
            len(used) * 10,
            {
                "event_ids": list(used.values()),
                "note": "По 10 баллов за каждую уникальную точку B1, I0.0 и Q0.0.",
            },
        )
        marked["diagnosis"] = (
            localization,
            {
                "event_ids": diagnosis["event_ids"],
                "message_ids": [diagnosis["id"]],
                "note": DETAILS[session.fault],
            },
        )
        if not correct:
            errors.append("Выбранная зона не объясняет показания стенда.")
        elif not covered:
            errors.append(
                "Зона выбрана верно, но не хватает измерений для её локализации."
            )
        elif localization < 30:
            errors.append("К диагнозу не прикреплены обе ключевые проверки.")
        if missing:
            recommendations.append(
                "При следующей попытке проверьте " + ", ".join(missing) + "."
            )
        if localization < 30:
            recommendations.append(
                "Сопоставьте и приложите показания " + " и ".join(sorted(needed)) + "."
            )
        if session.fault == "link":
            recommendations.append(
                "Различайте потерю сигнала на линии и отказ входного канала. Данных для выбора конкретной детали недостаточно."
            )
        expected = transfer(diagnosis["zone"])[1]
        passed = expected == extra["zone"]
        marked["transfer"] = (
            15 if passed else 0,
            {
                "message_ids": [extra["id"]],
                "note": "Для дополнительной ситуации верная зона — "
                + ZONES[expected].lower()
                + ".",
            },
        )
        if not passed:
            errors.append("В дополнительной ситуации выбран другой участок.")
            recommendations.append(
                "Проследите цепочку от датчика до двигателя для нового набора показаний."
            )
    else:
        for code in ("measurements", "diagnosis", "transfer"):
            marked[code] = (
                None,
                {
                    "note": "Текстовый режим. Автоматические баллы по этому критерию не выставляются."
                },
            )
    if hints:
        recommendations.append("Повторите диагностику самостоятельно, без подсказок.")
    if not ctx.template:
        recommendations.append(
            "Сопоставьте свой план проверки с критериями практического задания вместе с преподавателем."
        )
    if not recommendations:
        recommendations.append(
            "Для закрепления сравните ход проверки с другим вариантом задачи."
        )
    result = Assessment(
        session_id=session.id,
        score=sum(points or 0 for points, _ in marked.values()),
        report={
            "missing": missing,
            "errors": errors,
            "recommendations": recommendations,
            "hint_ids": [m["id"] for m in hints],
            "independence": "С подробной помощью"
            if any(m["hint_level"] == 3 for m in hints)
            else "С подсказками"
            if hints
            else "Самостоятельно",
            "solution": ZONES[session.fault] if session.fault else None,
            "reviewed": False,
        },
    )
    db.add(result)
    db.flush()
    for code, (points, evidence) in marked.items():
        db.add(
            CriterionResult(
                assessment_id=result.id,
                code=code,
                maximum=LIMITS[code],
                points=points,
                evidence=evidence,
            )
        )


def report(
    db: Session, s: Interview, grade: Grade | None = None, teacher: UUID | None = None
) -> Row:
    a = db.scalar(select(Assessment).where(Assessment.session_id == s.id))
    if not a or s.phase != "completed":
        raise HTTPException(409, "Завершите собеседование")
    criteria = list(
        db.scalars(select(CriterionResult).where(CriterionResult.assessment_id == a.id))
    )
    if grade and teacher:
        if a.report.get("reviewed"):
            raise HTTPException(409, "Работа уже проверена")
        item = next(r for r in criteria if r.code == "reasoning")
        item.evidence = {
            **item.evidence,
            "initial": item.points,
            "mode": "teacher",
            "note": grade.note,
        }
        item.points = grade.points
        a.score = sum(r.points or 0 for r in criteria)
        a.report = {**a.report, "reviewed": True, "teacher_id": str(teacher)}
        db.flush()
    return {
        **a.report,
        "score": a.score,
        "assessed_max": sum(r.maximum for r in criteria if r.points is not None),
        "criteria": {
            r.code: dict(points=r.points, maximum=r.maximum, **r.evidence)
            for r in criteria
        },
    }
