from uuid import UUID

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict
from sqlalchemy import func, select

from app.auth.dependencies import User, get_project
from app.db import DB
from app.models import Batch, Document, Module, Outcome, Skill, VacancySkill

router = APIRouter(prefix="/projects/{project_id}", tags=["catalog"])


class ModuleOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    program_id: UUID
    title: str


class Catalog(BaseModel):
    documents: int
    outcomes: int
    pending: int
    modules: list[ModuleOut]
    skills: list[str]
    links: dict[UUID, list[str]]


@router.get("/catalog")
def catalog(project_id: UUID, db: DB, user: User) -> Catalog:
    get_project(project_id, db, user)
    modules = db.scalars(
        select(Module).where(Module.project_id == project_id).order_by(Module.title)
    )
    skills = db.scalars(
        select(Skill.name).where(Skill.project_id == project_id).order_by(Skill.name)
    )
    links: dict[UUID, list[str]] = {}
    for vacancy_id, name in db.execute(
        select(VacancySkill.vacancy_id, Skill.name)
        .join(Skill)
        .where(VacancySkill.project_id == project_id, VacancySkill.is_stale.is_(False))
        .order_by(Skill.name)
    ):
        links.setdefault(vacancy_id, []).append(name)
    return Catalog(
        documents=db.scalar(
            select(func.count())
            .select_from(Document)
            .where(Document.project_id == project_id, Document.kind != "vacancy")
        )
        or 0,
        outcomes=db.scalar(
            select(func.count())
            .select_from(Outcome)
            .where(Outcome.project_id == project_id)
        )
        or 0,
        pending=db.scalar(
            select(func.count())
            .select_from(Batch)
            .where(Batch.project_id == project_id, Batch.status == "review_required")
        )
        or 0,
        modules=[ModuleOut.model_validate(m) for m in modules],
        skills=list(skills),
        links=links,
    )
