from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, Response
from pydantic import BaseModel, ConfigDict
from sqlalchemy import select

from app.auth.dependencies import User, get_project
from app.db import DB
from app.imports.jobs import Row
from app.models import AnalysisRun, Change, Program, Version

from .contracts import Assignment, Edit, Generate, Review
from .export import DocumentExportService
from .recommendations import RecommendationEngine
from .versions import CLOSED, CurriculumVersionService, require_change, require_version

router = APIRouter(
    prefix="/projects/{project_id}/curriculum", tags=["Curriculum Engine"]
)


class Snapshot(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    number: int
    program_id: UUID
    author_id: UUID | None
    created_at: datetime
    snapshot: Row
    allocations: Row
    assignments: list[Assignment]


class Detail(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    version_id: UUID
    approved_version_id: UUID | None
    author_id: UUID | None
    status: str
    revision: int
    basis: Row
    simulation: Row
    proposal: Row
    history: list[Row]
    updated_at: datetime


@router.get("")
def workspace(project_id: UUID, db: DB, user: User) -> Row:
    get_project(project_id, db, user)
    versions = [
        {
            "id": v.id,
            "number": v.number,
            "program_id": v.program_id,
            "title": v.snapshot.get("title"),
            "created_at": v.created_at,
        }
        for v in db.scalars(
            select(Version)
            .where(Version.project_id == project_id)
            .order_by(Version.created_at.desc(), Version.number.desc())
        )
    ]
    items = []
    for c, run, base, program in db.execute(
        select(Change, AnalysisRun, Version, Program)
        .select_from(Change)
        .join(AnalysisRun, AnalysisRun.id == Change.analysis_id)
        .join(Version, Version.id == Change.version_id)
        .join(Program, Program.id == Version.program_id)
        .where(Change.project_id == project_id, Program.project_id == project_id)
        .order_by(Change.created_at.desc())
    ):
        items.append(
            {
                "id": c.id,
                "status": c.status,
                "revision": c.revision,
                "version_id": c.version_id,
                "approved_version_id": c.approved_version_id,
                "name": c.basis["name"],
                "module": c.basis["module_title"],
                "program_id": program.id,
                "skill_id": c.basis["skill_id"],
                "updated_at": c.updated_at,
                "conflict": c.status not in CLOSED
                and (
                    run.is_stale
                    or base.snapshot.get("version") != program.source_version
                ),
            }
        )
    return {
        "candidates": RecommendationEngine.candidates(db, project_id),
        "versions": versions,
        "changes": items,
    }


@router.get("/versions/{vid}", response_model=Snapshot)
def version(project_id: UUID, vid: UUID, db: DB, user: User) -> Version:
    get_project(project_id, db, user)
    return require_version(db, project_id, vid)


@router.get("/versions/{vid}/assignments", response_model=list[Assignment])
def assignments(project_id: UUID, vid: UUID, db: DB, user: User) -> list[Row]:
    get_project(project_id, db, user)
    return require_version(db, project_id, vid).assignments


@router.post("/proposals", response_model=Detail, status_code=201)
def create(project_id: UUID, body: Generate, db: DB, user: User) -> Change:
    get_project(project_id, db, user, write=True)
    return CurriculumVersionService.create(db, project_id, user, body)


@router.get("/proposals/{cid}", response_model=Detail)
def detail(project_id: UUID, cid: UUID, db: DB, user: User) -> Change:
    get_project(project_id, db, user)
    return require_change(db, project_id, cid)


@router.post("/proposals/{cid}/simulate")
def simulate(project_id: UUID, cid: UUID, body: Edit, db: DB, user: User) -> Row:
    get_project(project_id, db, user, write=True)
    return CurriculumVersionService.edit(
        db, require_change(db, project_id, cid), user, body, False
    )


@router.put("/proposals/{cid}")
def edit(project_id: UUID, cid: UUID, body: Edit, db: DB, user: User) -> Row:
    get_project(project_id, db, user, write=True)
    return CurriculumVersionService.edit(
        db, require_change(db, project_id, cid, True), user, body, True
    )


@router.post("/proposals/{cid}/review", response_model=Detail)
def review(project_id: UUID, cid: UUID, body: Review, db: DB, user: User) -> Change:
    get_project(project_id, db, user, write=True)
    return CurriculumVersionService.review(
        db, require_change(db, project_id, cid, True), user, body
    )


@router.get(
    "/proposals/{cid}/export",
    response_class=Response,
    responses={
        200: {
            "content": {
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document": {}
            }
        }
    },
)
def export(project_id: UUID, cid: UUID, db: DB, user: User) -> Response:
    get_project(project_id, db, user)
    change = require_change(db, project_id, cid)
    base = require_version(db, project_id, change.version_id)
    final = (
        require_version(db, project_id, change.approved_version_id)
        if change.approved_version_id
        else None
    )
    data = DocumentExportService.render(change, base, final)
    return Response(
        data,
        media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        headers={
            "Content-Disposition": f'attachment; filename="Qadam-{"v" + str(final.number) if final else "draft"}-{cid}.docx"'
        },
    )
