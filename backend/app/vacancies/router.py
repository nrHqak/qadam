from uuid import UUID

from fastapi import APIRouter

from app.auth.dependencies import User, get_project
from app.db import DB
from app.models import Vacancy
from app.resources import find, listing, save
from app.schemas import VacancyIn, VacancyOut

router = APIRouter(prefix="/projects/{project_id}/vacancies", tags=["vacancies"])


@router.get("", response_model=list[VacancyOut])
def index(project_id: UUID, db: DB, user: User) -> list[Vacancy]:
    return listing(Vacancy, project_id, db, user)


@router.post("", response_model=VacancyOut, status_code=201)
def create(project_id: UUID, body: VacancyIn, db: DB, user: User) -> Vacancy:
    get_project(project_id, db, user, write=True)
    return save(Vacancy(project_id=project_id), body, db)


@router.get("/{item_id}", response_model=VacancyOut)
def read(project_id: UUID, item_id: UUID, db: DB, user: User) -> Vacancy:
    return find(Vacancy, project_id, item_id, db, user)


@router.put("/{item_id}", response_model=VacancyOut)
def replace(
    project_id: UUID, item_id: UUID, body: VacancyIn, db: DB, user: User
) -> Vacancy:
    return save(find(Vacancy, project_id, item_id, db, user, write=True), body, db)


@router.delete("/{item_id}", status_code=204)
def remove(project_id: UUID, item_id: UUID, db: DB, user: User) -> None:
    db.delete(find(Vacancy, project_id, item_id, db, user, write=True))
    db.commit()
