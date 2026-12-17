from uuid import UUID

from fastapi import APIRouter, HTTPException
from sqlalchemy import select

from app.auth.dependencies import User, get_project
from app.db import DB
from app.imports.jobs import prepare, preview, write_job
from app.models import Project, Vacancy
from app.resources import find, listing
from app.schemas import VacancyIn, VacancyOut

router = APIRouter(prefix="/projects/{project_id}/vacancies", tags=["vacancies"])


@router.get("", response_model=list[VacancyOut])
def index(project_id: UUID, db: DB, user: User) -> list[Vacancy]:
    return listing(Vacancy, project_id, db, user)


@router.post("", response_model=VacancyOut, status_code=201)
def create(
    project_id: UUID, body: VacancyIn, db: DB, user: User, confirm_similar: bool = False
) -> Vacancy:
    get_project(project_id, db, user, write=True)
    return persist(Vacancy(project_id=project_id), body, db, confirm_similar)


@router.get("/{item_id}", response_model=VacancyOut)
def read(project_id: UUID, item_id: UUID, db: DB, user: User) -> Vacancy:
    return find(Vacancy, project_id, item_id, db, user)


@router.put("/{item_id}", response_model=VacancyOut)
def replace(
    project_id: UUID, item_id: UUID, body: VacancyIn, db: DB, user: User
) -> Vacancy:
    return persist(find(Vacancy, project_id, item_id, db, user, write=True), body, db)


@router.delete("/{item_id}", status_code=204)
def remove(project_id: UUID, item_id: UUID, db: DB, user: User) -> None:
    db.delete(find(Vacancy, project_id, item_id, db, user, write=True))
    db.commit()


def persist(
    item: Vacancy, body: VacancyIn, db: DB, confirm_similar: bool = False
) -> Vacancy:
    db.scalar(select(Project.id).where(Project.id == item.project_id).with_for_update())
    row = body.model_dump(exclude_unset=True)
    if item.id:
        row = {**{k: getattr(item, k) for k in VacancyIn.model_fields}, **row}
    if item.is_demo:
        row["source"] = "manual"
    try:
        clean = prepare(row)
        if item.is_demo:
            clean.source = "demo"
        else:
            candidate = preview(
                db,
                item.project_id,
                [clean.model_dump(mode="json")],
                "manual",
                normalized=True,
                exclude=item.id,
            )[0]
            if candidate["state"] in ("update", "duplicate", "error"):
                raise HTTPException(
                    409,
                    "В проекте уже есть вакансия с таким идентификатором, ссылкой или текстом",
                )
            if candidate["state"] == "review" and not item.id and not confirm_similar:
                raise HTTPException(
                    409,
                    "Совпадают работодатель, должность и регион. Подтвердите добавление отдельной вакансии.",
                )
        write_job(db, item, clean)
        db.commit()
        db.refresh(item)
        return item
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
