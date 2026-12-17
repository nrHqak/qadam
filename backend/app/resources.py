from typing import TypeVar
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.dependencies import get_project
from app.models import Program, Vacancy
from app.schemas import Input

T = TypeVar("T", Vacancy, Program)


def listing(model: type[T], project_id: UUID, db: Session, user: UUID) -> list[T]:
    get_project(project_id, db, user)
    return list(
        db.scalars(
            select(model)
            .where(model.project_id == project_id)
            .order_by(model.created_at.desc(), model.id)
        )
    )


def find(
    model: type[T],
    project_id: UUID,
    item_id: UUID,
    db: Session,
    user: UUID,
    *,
    write: bool = False,
) -> T:
    get_project(project_id, db, user, write=write)
    item = db.scalar(
        select(model).where(model.id == item_id, model.project_id == project_id)
    )
    if item is None:
        raise HTTPException(404, "Запись не найдена")
    return item


def save(item: T, body: Input, db: Session) -> T:
    for field, value in body.model_dump().items():
        setattr(item, field, value)
    db.add(item)
    db.commit()
    db.refresh(item)
    return item
