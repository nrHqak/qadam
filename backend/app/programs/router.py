from uuid import UUID

from fastapi import APIRouter

from app.auth.dependencies import User, get_project
from app.db import DB
from app.models import Program
from app.resources import find, listing, save
from app.schemas import ProgramIn, ProgramOut

router = APIRouter(prefix="/projects/{project_id}/programs", tags=["programs"])


@router.get("", response_model=list[ProgramOut])
def index(project_id: UUID, db: DB, user: User) -> list[Program]:
    return listing(Program, project_id, db, user)


@router.post("", response_model=ProgramOut, status_code=201)
def create(project_id: UUID, body: ProgramIn, db: DB, user: User) -> Program:
    get_project(project_id, db, user, write=True)
    return save(Program(project_id=project_id), body, db)


@router.get("/{item_id}", response_model=ProgramOut)
def read(project_id: UUID, item_id: UUID, db: DB, user: User) -> Program:
    return find(Program, project_id, item_id, db, user)


@router.put("/{item_id}", response_model=ProgramOut)
def replace(
    project_id: UUID, item_id: UUID, body: ProgramIn, db: DB, user: User
) -> Program:
    from app.imports.education import save_structure, structure

    item = find(Program, project_id, item_id, db, user, write=True)
    db.refresh(item, with_for_update=True)
    draft = structure(db, item).model_copy(update=body.model_dump(exclude_unset=True))
    save_structure(db, item, draft)
    db.commit()
    db.refresh(item)
    return item


@router.delete("/{item_id}", status_code=204)
def remove(project_id: UUID, item_id: UUID, db: DB, user: User) -> None:
    db.delete(find(Program, project_id, item_id, db, user, write=True))
    db.commit()
