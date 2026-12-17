from uuid import UUID

from fastapi import APIRouter
from sqlalchemy import select

from app.auth.dependencies import User, authorize, get_project
from app.config import settings
from app.db import DB
from app.models import College, InterviewAssignment, Member, Profile, Project
from app.schemas import Account, CollegeOut, Input, NewProject, ProjectOut

router = APIRouter(tags=["projects"])


@router.get("/me")
def account(db: DB, user: User) -> Account:
    profile = db.get(Profile, user)
    colleges = db.execute(
        select(College, Member.role)
        .join(Member)
        .where(Member.user_id == user)
        .order_by(College.name)
    )
    return Account(
        id=user,
        name=profile.name if profile else "Пользователь",
        demo=settings.auth_mode == "demo",
        colleges=[
            CollegeOut(id=c.id, name=c.name, region=c.region, role=r)
            for c, r in colleges
        ],
    )


@router.get("/projects", response_model=list[ProjectOut])
def projects(db: DB, user: User) -> list[Project]:
    return list(
        db.scalars(
            select(Project)
            .join(Member, Member.college_id == Project.college_id)
            .where(
                Member.user_id == user,
                (Member.role != "student")
                | Project.id.in_(
                    select(InterviewAssignment.project_id).where(
                        InterviewAssignment.student_id == user
                    )
                ),
            )
            .order_by(Project.created_at.desc(), Project.id)
        )
    )


@router.post("/projects", response_model=ProjectOut, status_code=201)
def create(body: NewProject, db: DB, user: User) -> Project:
    authorize(db.get(Member, (body.college_id, user)), write=True)
    project = Project(**body.model_dump())
    db.add(project)
    db.commit()
    return project


@router.get("/projects/{project_id}", response_model=ProjectOut)
def read(project_id: UUID, db: DB, user: User) -> Project:
    return get_project(project_id, db, user)


@router.put("/projects/{project_id}", response_model=ProjectOut)
def replace(project_id: UUID, body: Input, db: DB, user: User) -> Project:
    project = get_project(project_id, db, user, write=True)
    project.title = body.title
    project.description = body.description
    db.commit()
    db.refresh(project)
    return project


@router.delete("/projects/{project_id}", status_code=204)
def remove(project_id: UUID, db: DB, user: User) -> None:
    db.delete(get_project(project_id, db, user, admin=True))
    db.commit()
