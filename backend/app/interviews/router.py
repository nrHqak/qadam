from uuid import UUID

from fastapi import APIRouter, HTTPException

from app.assessments.practical import report
from app.auth.dependencies import User, get_project
from app.db import DB
from app.imports.jobs import Row

from . import library, service
from .contracts import Answer, Create, Event, Finish, Grade, Hint

router = APIRouter(tags=["Практическое собеседование"])
SESSION = "/interview-sessions/{session_id}"
ASSIGNMENTS = "/projects/{project_id}/interview-assignments"


@router.get("/projects/{project_id}/interview-options")
def options(project_id: UUID, db: DB, user: User) -> Row:
    return library.options(db, project_id, user)


@router.get(ASSIGNMENTS)
def assignments(project_id: UUID, db: DB, user: User) -> list[Row]:
    return library.listing(db, project_id, user)


@router.post(ASSIGNMENTS, status_code=201)
def create(project_id: UUID, body: Create, db: DB, user: User) -> Row:
    a = library.create(db, project_id, user, body)
    return {"id": a.id, "context": a.context}


@router.post("/interview-assignments/{assignment_id}/sessions")
def start(assignment_id: UUID, db: DB, user: User) -> Row:
    return service.start(db, assignment_id, user)


@router.get(SESSION)
def session(session_id: UUID, db: DB, user: User) -> Row:
    return service.view(db, *service.get(db, session_id, user, teacher=True))


@router.post(SESSION + "/events")
def event(session_id: UUID, body: Event, db: DB, user: User) -> Row:
    return service.event(db, *service.get(db, session_id, user, lock=True), body)


@router.post(SESSION + "/messages")
def message(session_id: UUID, body: Answer, db: DB, user: User) -> Row:
    return service.answer(db, *service.get(db, session_id, user, lock=True), body)


@router.post(SESSION + "/hints")
def hint(session_id: UUID, body: Hint, db: DB, user: User) -> Row:
    return service.hint(db, *service.get(db, session_id, user, lock=True), body)


@router.post(SESSION + "/complete")
def complete(session_id: UUID, body: Finish, db: DB, user: User) -> Row:
    return service.complete(db, *service.get(db, session_id, user, lock=True), body)


@router.get(SESSION + "/assessment")
def assessment(session_id: UUID, db: DB, user: User) -> Row:
    s, _ = service.get(db, session_id, user, teacher=True)
    return report(db, s)


@router.post(SESSION + "/assessment/review")
def review(session_id: UUID, body: Grade, db: DB, user: User) -> Row:
    s, _ = service.get(db, session_id, user, teacher=True, lock=True)
    get_project(s.project_id, db, user, write=True)
    if s.user_id == user:
        raise HTTPException(403, "Свою попытку оценивать нельзя")
    result = report(db, s, body, user)
    db.commit()
    return result
