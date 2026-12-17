from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.dependencies import get_project
from app.config import settings
from app.curriculum.contracts import Assignment
from app.imports.jobs import Row
from app.models import (
    Change,
    Interview,
    InterviewAssignment,
    Member,
    Profile,
    Project,
    SimulationTemplate,
    Skill,
    Version,
)
from app.simulation.plc import KEY

from .contracts import Config, Create


def member(db: Session, pid: UUID, user: UUID) -> Member:
    obj = db.scalar(
        select(Member)
        .join(Project, Project.college_id == Member.college_id)
        .where(Project.id == pid, Member.user_id == user)
    )
    if not obj:
        raise HTTPException(404, "Проект не найден")
    return obj


def assigned(db: Session, aid: UUID, user: UUID) -> InterviewAssignment:
    a = db.scalar(
        select(InterviewAssignment).where(
            InterviewAssignment.id == aid, InterviewAssignment.student_id == user
        )
    )
    if not a:
        raise HTTPException(404, "Задание не найдено")
    member(db, a.project_id, user)
    return a


def training() -> Config:
    return Config(
        title="Остановка учебного конвейера",
        skill="Диагностика ПЛК",
        program=None,
        module=None,
        level="basic",
        template=KEY,
        task="Выявите участок отказа конвейера и обоснуйте вывод измерениями.",
        objectives=[
            "Локализовать участок отказа без необоснованной замены компонентов."
        ],
        criteria=["Последовательность проверки", "Связь вывода с наблюдениями"],
        sources=[],
        demo=True,
        skill_id=None,
        outcome_id=None,
        evidence_ids=[],
        module_id=None,
        version=None,
        analysis_id=None,
    )


def resolve(db: Session, pid: UUID, v: Version, index: int) -> Config:
    if index < 0 or index >= len(v.assignments):
        raise HTTPException(404, "Задание не найдено в версии")
    task = Assignment.model_validate(v.assignments[index])
    if task.curriculum_version_id != v.id:
        raise HTTPException(409, "Контракт относится к другой версии")
    module = next(
        (
            m
            for m in v.snapshot["modules"]
            if any(o["id"] == str(task.learning_outcome_id) for o in m["outcomes"])
        ),
        None,
    )
    skill = db.scalar(
        select(Skill).where(Skill.id == task.skill_id, Skill.project_id == pid)
    )
    if not module or not skill:
        raise HTTPException(409, "Проверьте связь задания с модулем и компетенцией")
    # Inherited tasks may have been proposed in an earlier approved version.
    history = db.scalars(
        select(Change)
        .join(Version, Version.id == Change.approved_version_id)
        .where(
            Change.project_id == pid,
            Change.status == "approved",
            Version.program_id == v.program_id,
            Version.number <= v.number,
            Change.basis["skill_id"].astext == str(skill.id),
        )
        .order_by(Version.number.desc())
    )
    origin = next(
        (
            c
            for c in history
            if c.basis.get("evidence_ids") == [str(i) for i in task.evidence_ids]
        ),
        None,
    )
    if not origin:
        raise HTTPException(409, "Не удалось проверить происхождение задания")
    sources = [
        {
            "id": m["vacancy_id"],
            "title": m["title"],
            "employer": m["employer"],
            "url": m.get("source_url"),
            "quote": q["quote"],
            "fragment_id": q["fragment_id"],
        }
        for m in origin.basis["market"]
        for q in m["quotes"]
        if q["fragment_id"] in origin.basis["evidence_ids"]
    ]
    ok = (
        skill.action == "diagnose"
        and skill.object == "ПЛК"
        and task.simulation_template_id in (None, KEY)
        and (
            "конвейер"
            in (task.scenario_title + " " + task.scenario_description).lower()
            or task.simulation_template_id == KEY
        )
    )
    return Config(
        title=task.scenario_title,
        skill=skill.name,
        program=v.snapshot["title"],
        module=module["title"],
        level="basic",
        template=KEY if ok else None,
        task=task.scenario_description,
        objectives=task.learning_objectives,
        criteria=list(task.evaluation_rubric),
        sources=sources,
        demo=origin.basis["demo"],
        skill_id=skill.id,
        outcome_id=task.learning_outcome_id,
        evidence_ids=task.evidence_ids,
        module_id=module["id"],
        version=v.number,
        analysis_id=origin.analysis_id,
    )


def approved(db: Session, pid: UUID, vid: UUID | None = None) -> list[Version]:
    query = (
        select(Version)
        .join(Change, Change.approved_version_id == Version.id)
        .where(
            Version.project_id == pid,
            Change.project_id == pid,
            Change.status == "approved",
        )
    )
    if vid:
        query = query.where(Version.id == vid)
    return list(db.scalars(query.order_by(Version.number.desc())))


def options(db: Session, pid: UUID, user: UUID) -> Row:
    project = get_project(pid, db, user, write=True)
    people = [
        {"id": p.id, "name": p.name}
        for p in db.scalars(
            select(Profile)
            .join(Member, Profile.id == Member.user_id)
            .where(Member.college_id == project.college_id, Member.role == "student")
            .order_by(Profile.name)
        )
    ]
    tasks = [
        {"version_id": v.id, "index": i, "context": resolve(db, pid, v, i)}
        for v in approved(db, pid)
        for i in range(len(v.assignments))
    ]
    return {"students": people, "tasks": tasks, "demo": settings.auth_mode == "demo"}


def create(db: Session, pid: UUID, user: UUID, body: Create) -> InterviewAssignment:
    get_project(pid, db, user, write=True)
    target = body.student_id or user
    if target != user and member(db, pid, target).role != "student":
        raise HTTPException(422, "Выберите студента колледжа")
    if (
        body.demo
        and not body.version_id
        and settings.auth_mode == "demo"
        and target == user
    ):
        ctx = training()
    else:
        versions = (
            approved(db, pid, body.version_id)
            if body.version_id and not body.demo
            else []
        )
        if not versions:
            raise HTTPException(404, "Требуется утверждённая версия этого проекта")
        ctx = resolve(db, pid, versions[0], body.index)
    ctx.level = body.level
    template = (
        db.scalar(
            select(SimulationTemplate)
            .where(SimulationTemplate.key == ctx.template)
            .order_by(SimulationTemplate.version.desc())
            .limit(1)
        )
        if ctx.template
        else None
    )
    if ctx.template and not template:
        raise HTTPException(409, "Шаблон не установлен")
    obj = InterviewAssignment(
        project_id=pid,
        creator_id=user,
        student_id=target,
        version_id=body.version_id,
        template_id=template.id if template else None,
        context=ctx.model_dump(mode="json"),
    )
    db.add(obj)
    db.commit()
    db.refresh(obj)
    return obj


def listing(db: Session, pid: UUID, user: UUID) -> list[Row]:
    who = member(db, pid, user)
    staff = who.role in ("admin", "editor")
    query = (
        select(InterviewAssignment, Profile.name)
        .join(Profile, Profile.id == InterviewAssignment.student_id)
        .where(InterviewAssignment.project_id == pid)
    )
    if not staff:
        query = query.where(InterviewAssignment.student_id == user)
    result = []
    for a, name in db.execute(query.order_by(InterviewAssignment.created_at.desc())):
        mine = a.student_id == user
        attempts = select(Interview).where(
            Interview.assignment_id == a.id,
            Interview.user_id == a.student_id,
            Interview.project_id == pid,
        )
        if not mine:
            attempts = attempts.where(Interview.status == "completed")
        result.append(
            {
                "id": a.id,
                "version_id": a.version_id,
                "context": a.context,
                "student": name,
                "mine": mine,
                "created_at": a.created_at,
                "sessions": [
                    {"id": s.id, "status": s.status, "created_at": s.created_at}
                    for s in db.scalars(attempts.order_by(Interview.created_at.desc()))
                ],
            }
        )
    return result
