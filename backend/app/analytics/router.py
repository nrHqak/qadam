from datetime import datetime
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select

from app.ai.contracts import Strict
from app.ai.prompts import VERSION
from app.auth.dependencies import User, get_project
from app.config import settings
from app.db import DB
from app.models import AnalysisResult, AnalysisRun, Program, Skill, SkillMatch
from app.resources import find

from .engine import launch
from .inputs import Filters, Row, sample
from .scoring import recalculate

router = APIRouter(tags=["Skill Intelligence"])
path = "/projects/{project_id}/analyses"


class Output(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    project_id: UUID


class Summary(Output):
    created_at: datetime
    program_id: UUID | None
    program_title: str | None
    parameters: Row
    status: str
    stage: str
    progress: int
    error: str | None
    model: str
    provider: str
    prompt_version: str
    methodology: str
    embedding_model: str | None
    is_stale: bool
    metrics: Row


class Detail(Summary):
    diagnostics: Row
    versions: Row


class Result(Output):
    skill_id: UUID
    run_id: UUID
    name: str
    category: str
    count: int
    demand: float
    coverage: float | None
    gap: float | None


class CatalogItem(Output):
    canonical_name: str | None
    name: str
    description: str | None
    aliases: list[str]
    action: str | None
    object: str | None
    category: str | None
    parent_skill_id: UUID | None


class Match(Output):
    analysis_version: UUID | None = None
    result_id: UUID
    vacancy_skill_id: UUID
    outcome_skill_id: UUID | None
    module_id: UUID | None
    similarity_score: float | None
    coverage_level: float | None
    market_evidence: Row
    curriculum_evidence: Row | None
    explanation: str
    review_status: str
    reviewer_id: UUID | None
    comment: str | None
    requires_confirmation: bool


class Review(Strict):
    status: Literal["confirmed", "rejected"]
    coverage_level: float | None = Field(None, ge=0, le=1, multiple_of=0.25)
    comment: str | None = Field(None, max_length=1500)


@router.post(path, status_code=202, response_model=Summary)
def start(
    project_id: UUID, body: Filters, db: DB, user: User, background: BackgroundTasks
) -> Summary:
    get_project(project_id, db, user, write=True)
    program = (
        find(Program, project_id, body.program_id, db, user)
        if body.program_id
        else None
    )
    if not sample(db, project_id, body):
        raise HTTPException(422, "Нет вакансий по заданным фильтрам")
    run = AnalysisRun(
        project_id=project_id,
        program_id=body.program_id,
        program_title=program.title if program else None,
        parameters=body.model_dump(mode="json"),
        versions={},
        user_id=user,
        provider=settings.ai_provider,
        model=settings.effective_model,
        embedding_model="multilingual-e5-small / ONNX int8"
        if settings.ai_embedding_dir
        else None,
        prompt_version=VERSION,
        methodology="qadam-1.0",
        stage="В очереди",
        status="queued",
    )
    db.add(run)
    db.commit()
    response = Summary.model_validate(run)
    background.add_task(launch, run.id)
    return response


@router.get(path, response_model=list[Summary])
def history(project_id: UUID, db: DB, user: User) -> list[AnalysisRun]:
    get_project(project_id, db, user)
    return list(
        db.scalars(
            select(AnalysisRun)
            .where(AnalysisRun.project_id == project_id)
            .order_by(AnalysisRun.created_at.desc(), AnalysisRun.id)
        )
    )


def access(analysis_id: UUID, db: DB, user: User, write: bool = False) -> AnalysisRun:
    run = db.get(AnalysisRun, analysis_id)
    if not run:
        raise HTTPException(404, "Анализ не найден")
    get_project(run.project_id, db, user, write=write)
    return run


@router.get(path + "/{analysis_id}", response_model=Detail)
def detail(project_id: UUID, analysis_id: UUID, db: DB, user: User) -> AnalysisRun:
    run = access(analysis_id, db, user)
    if run.project_id != project_id:
        raise HTTPException(404, "Анализ не найден")
    return run


@router.get("/projects/{project_id}/skills", response_model=list[CatalogItem])
def catalog(project_id: UUID, db: DB, user: User) -> list[Skill]:
    get_project(project_id, db, user)
    return list(
        db.scalars(
            select(Skill).where(Skill.project_id == project_id).order_by(Skill.name)
        )
    )


@router.get("/analyses/{analysis_id}/skills", response_model=list[Result])
def results(analysis_id: UUID, db: DB, user: User) -> list[AnalysisResult]:
    run = access(analysis_id, db, user)
    return list(
        db.scalars(
            select(AnalysisResult)
            .where(
                AnalysisResult.run_id == run.id,
                AnalysisResult.project_id == run.project_id,
            )
            .order_by(AnalysisResult.demand.desc(), AnalysisResult.name)
        )
    )


@router.get("/analyses/{analysis_id}/analytics")
def analytics(analysis_id: UUID, db: DB, user: User) -> Row:
    run = access(analysis_id, db, user)
    return {**run.metrics, "is_stale": run.is_stale, "status": run.status}


def view(m: SkillMatch, rid: UUID) -> Match:
    result = Match.model_validate(m)
    result.analysis_version = rid
    return result


@router.get("/analyses/{analysis_id}/matches")
def matches(
    analysis_id: UUID, db: DB, user: User, result_id: UUID | None = None
) -> list[Match]:
    run = access(analysis_id, db, user)
    q = (
        select(SkillMatch)
        .join(AnalysisResult)
        .where(AnalysisResult.run_id == run.id, SkillMatch.project_id == run.project_id)
    )
    if result_id:
        q = q.where(SkillMatch.result_id == result_id)
    return [view(m, run.id) for m in db.scalars(q.order_by(SkillMatch.id))]


def lookup(
    match_id: UUID, db: DB, user: User, write: bool = False
) -> tuple[SkillMatch, AnalysisRun]:
    record = db.execute(
        select(SkillMatch, AnalysisResult.run_id)
        .join(AnalysisResult)
        .where(SkillMatch.id == match_id)
    ).first()
    if not record:
        raise HTTPException(404, "Сопоставление не найдено")
    return record[0], access(record[1], db, user, write)


@router.get("/matches/{match_id}")
def read_match(match_id: UUID, db: DB, user: User) -> Match:
    item, run = lookup(match_id, db, user)
    return view(item, run.id)


@router.post("/matches/{match_id}/review")
def review(match_id: UUID, body: Review, db: DB, user: User) -> Match:
    item, run = lookup(match_id, db, user, True)
    db.refresh(run, with_for_update=True)
    db.refresh(item)
    if run.is_stale or run.status != "completed":
        raise HTTPException(409, "Нужен актуальный завершённый анализ")
    if body.status == "confirmed" and "coverage_level" in body.model_fields_set:
        level = body.coverage_level
        if level is not None and (
            (level == 0 and not run.diagnostics["complete"])
            or (level > 0 and not item.curriculum_evidence)
        ):
            raise HTTPException(
                422, "Нужны материалы программы, для нуля нужен полный комплект"
            )
        item.coverage_level = level
    item.comment = body.comment
    item.review_status = body.status
    item.reviewer_id = user
    recalculate(db, run)
    db.commit()
    return view(item, run.id)


class DuplicateReview(Strict):
    status: Literal["confirmed", "rejected"]


@router.post("/analyses/{analysis_id}/duplicates/{index}/review")
def review_duplicate(
    analysis_id: UUID, index: int, body: DuplicateReview, db: DB, user: User
) -> Row:
    run = access(analysis_id, db, user, True)
    db.refresh(run, with_for_update=True)
    items: list[Row] = list(run.diagnostics.get("duplicates", []))
    if not 0 <= index < len(items):
        raise HTTPException(404, "Пара не найдена")
    pair = items[index]
    if run.is_stale or run.status != "completed" or pair["status"] != "pending_review":
        raise HTTPException(409, "Пара уже проверена или анализ устарел")
    if body.status == "confirmed":
        catalog = {
            str(s.id): s
            for s in db.scalars(
                select(Skill)
                .where(Skill.project_id == run.project_id)
                .order_by(Skill.id)
                .with_for_update()
            )
        }
        parent = catalog.get(pair["first_id"])
        child = catalog.get(pair["second_id"])
        if (
            not parent
            or not child
            or child == parent
            or parent.parent_skill_id
            or child.parent_skill_id
            or parent.category != child.category
            or parent.action != child.action
            or any(s.parent_skill_id == child.id for s in catalog.values())
        ):
            raise HTTPException(409, "Каталог изменился. Повторите анализ.")
        child.parent_skill_id = parent.id
    items[index] = {**pair, "status": body.status, "reviewer_id": str(user)}
    run.diagnostics = {**run.diagnostics, "duplicates": items}
    db.commit()
    return items[index]
