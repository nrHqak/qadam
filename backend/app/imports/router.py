import csv
import hashlib
import json
from pathlib import Path
from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, Form, HTTPException, Response, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import flag_modified

from app.auth.dependencies import User, get_project
from app.db import DB
from app.models import (
    Batch,
    Document,
    Fragment,
    Module,
    Outcome,
    Program,
    Project,
    Vacancy,
)
from app.resources import find
from app.schemas import Record, VacancyIn

from . import education
from .enbek import enbek
from .jobs import Row, preview, read_rows, write_job

router = APIRouter(prefix="/projects/{project_id}", tags=["imports"])


class Link(BaseModel):
    url: str = Field(max_length=1600)


class Summary(Record):
    kind: str
    name: str
    status: Literal["pending", "processing", "review_required", "completed", "failed"]
    message: str | None
    report: dict[str, int]
    document_id: UUID | None


class Detail(Summary):
    payload: dict[str, Any]


class Doc(Record):
    kind: str
    name: str
    content_hash: str


class Part(Record):
    document_id: UUID
    position: int
    page: int | None
    kind: str
    text: str
    cells: list[list[str]] | None


class FullDoc(Doc):
    fragments: list[Part]


class Confirm(BaseModel):
    decisions: dict[int, Literal["skip", "create", "update"]] = Field(
        default_factory=dict
    )
    program: education.Structure | None = None


def start(db: Session, pid: UUID, user: UUID, kind: str, name: str) -> Batch:
    get_project(pid, db, user, write=True)
    name = name.replace("\x00", "")
    b = Batch(project_id=pid, user_id=user, kind=kind, name=name[:255], payload={})
    db.add(b)
    db.flush()
    b.status = "processing"
    return b


def failure(db: Session, b: Batch, message: str) -> Batch:
    b.status = "failed"
    b.message = message
    db.commit()
    return b


def upload(file: UploadFile, extensions: set[str], size: int) -> tuple[str, bytes]:
    ext = Path(file.filename or "").suffix.lower().lstrip(".")
    mime = {
        "pdf": "application/pdf",
        "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "txt": "text/plain",
        "csv": "text/csv",
        "json": "application/json",
    }
    types = {mime.get(ext), "application/octet-stream", None}
    if ext == "csv":
        types.update({"application/vnd.ms-excel", "text/plain"})
    if (
        ext not in extensions
        or (file.content_type or "application/octet-stream").split(";")[0] not in types
    ):
        raise ValueError("Недопустимый тип файла")
    data = file.file.read(size + 1)
    if not data or len(data) > size:
        raise ValueError(f"Нужен непустой файл до {size // 1048576} МБ")
    return ext, data


def counts(rows: list[Row]) -> dict[str, int]:
    return {
        key: sum(r["state"] in states for r in rows)
        for key, states in {
            "imported": ["imported"],
            "updated": ["updated"],
            "duplicates": ["duplicate"],
            "review": ["review", "update"],
            "errors": ["error"],
            "new": ["new"],
            "skipped": ["skipped"],
        }.items()
    } | {"total": len(rows)}


def stage(db: Session, b: Batch, rows: list[Row], source: str) -> Batch:
    jobs = preview(db, b.project_id, rows, source)
    b.payload = {"rows": jobs}
    b.report = counts(jobs)
    b.status = (
        "review_required"
        if any(r["state"] in {"new", "review", "update"} for r in jobs)
        else "failed"
        if b.report["errors"]
        else "completed"
    )
    db.commit()
    return b


@router.post("/vacancies/import", response_model=Detail)
def import_jobs(
    project_id: UUID,
    db: DB,
    user: User,
    file: UploadFile | None = None,
    raw_text: str | None = Form(None, max_length=100000),
    title: str | None = Form(None),
    employer: str | None = Form(None),
    region: str | None = Form(None),
    source_url: str | None = Form(None),
    published_at: str | None = Form(None),
) -> Batch:
    b = start(
        db,
        project_id,
        user,
        "vacancies",
        (file.filename if file else None) or "Текст вакансии",
    )
    try:
        if file:
            ext, data = upload(file, {"csv", "json"}, 2 * 1048576)
            return stage(db, b, read_rows(data, ext), ext)
        if not raw_text or not raw_text.strip():
            raise ValueError("Вставьте текст или выберите CSV/JSON")
        return stage(
            db,
            b,
            [
                {
                    "title": title,
                    "employer": employer,
                    "raw_text": raw_text,
                    "region": region,
                    "source_url": source_url,
                    "published_at": published_at,
                }
            ],
            "text",
        )
    except csv.Error, json.JSONDecodeError, UnicodeError, RecursionError:
        return failure(
            db, b, "Ошибка чтения CSV или JSON. Проверьте формат и кодировку UTF-8."
        )
    except ValueError as exc:
        return failure(db, b, str(exc))


@router.post("/vacancies/import-url", response_model=Detail)
def import_url(project_id: UUID, body: Link, db: DB, user: User) -> Batch:
    b = start(db, project_id, user, "vacancies", "Enbek.kz")
    try:
        return stage(db, b, [enbek(body.url)], "enbek.kz")
    except ValueError as exc:
        return failure(db, b, str(exc))


@router.post("/documents", response_model=Detail)
def import_document(project_id: UUID, file: UploadFile, db: DB, user: User) -> Batch:
    b = start(db, project_id, user, "program", file.filename or "Документ")
    try:
        ext, data = upload(file, {"pdf", "docx", "txt"}, 10 * 1048576)
        parts = education.extract(data, ext)
    except Exception as exc:  # noqa: BLE001 - parser libraries raise format-specific errors
        return failure(
            db,
            b,
            str(exc)
            if type(exc) is ValueError
            else "Не удалось прочитать документ. Проверьте целостность файла и формат.",
        )
    document = Document(
        project_id=project_id,
        name=b.name,
        kind=ext,
        content_hash=hashlib.sha256(data).hexdigest(),
        original=data,
    )
    db.add(document)
    db.flush()
    b.document_id = document.id
    fragments = [
        Fragment(project_id=project_id, document_id=document.id, **part)
        for part in parts
    ]
    db.add_all(fragments)
    db.flush()
    draft = education.draft(fragments)
    b.payload = {"program": draft}
    b.report = {"fragments": len(parts), "modules": len(draft["modules"])}
    if not parts:
        b.message = (
            "Нет текстового слоя PDF. OCR недоступен. Заполните программу вручную."
        )
    elif not draft["modules"]:
        b.message = "Структура не распознана. Добавьте модули вручную."
    b.status = "review_required"
    db.commit()
    return b


@router.get("/documents", response_model=list[Doc])
def documents(project_id: UUID, db: DB, user: User) -> list[Document]:
    get_project(project_id, db, user)
    return list(
        db.scalars(
            select(Document)
            .where(Document.project_id == project_id, Document.kind != "vacancy")
            .order_by(Document.created_at.desc())
        )
    )


def get_doc(db: Session, pid: UUID, doc_id: UUID) -> Document:
    doc = db.scalar(
        select(Document).where(Document.project_id == pid, Document.id == doc_id)
    )
    if not doc:
        raise HTTPException(404, "Документ не найден")
    return doc


@router.get("/documents/{document_id}")
def document(project_id: UUID, document_id: UUID, db: DB, user: User) -> FullDoc:
    get_project(project_id, db, user)
    doc = get_doc(db, project_id, document_id)
    parts = db.scalars(
        select(Fragment)
        .where(Fragment.document_id == document_id, Fragment.project_id == project_id)
        .order_by(Fragment.position)
    )
    return FullDoc(
        **Doc.model_validate(doc).model_dump(),
        fragments=[Part.model_validate(p) for p in parts],
    )


@router.get("/documents/{document_id}/original")
def original(project_id: UUID, document_id: UUID, db: DB, user: User) -> Response:
    get_project(project_id, db, user)
    doc = get_doc(db, project_id, document_id)
    return Response(
        doc.original,
        media_type="application/octet-stream",
        headers={
            "Content-Disposition": "attachment",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.get("/imports", response_model=list[Summary])
def history(project_id: UUID, db: DB, user: User) -> list[Batch]:
    get_project(project_id, db, user)
    return list(
        db.scalars(
            select(Batch)
            .where(Batch.project_id == project_id)
            .order_by(Batch.created_at.desc())
        )
    )


def get_batch(db: Session, pid: UUID, import_id: UUID, lock: bool = False) -> Batch:
    query = select(Batch).where(Batch.project_id == pid, Batch.id == import_id)
    b = db.scalar(query.with_for_update() if lock else query)
    if not b:
        raise HTTPException(404, "Импорт не найден")
    return b


@router.get("/imports/{import_id}", response_model=Detail)
def details(project_id: UUID, import_id: UUID, db: DB, user: User) -> Batch:
    get_project(project_id, db, user)
    return get_batch(db, project_id, import_id)


def apply_jobs(db: Session, b: Batch, body: Confirm) -> None:
    rows: list[Row] = b.payload["rows"]
    active = [r for r in rows if r["state"] in {"new", "review", "update"}]
    if not active:
        return
    # Recheck against one fresh project snapshot, not one scan per row.
    checked = preview(
        db, b.project_id, [r["data"] for r in active], "manual", normalized=True
    )
    for row, current in zip(active, checked, strict=True):
        state = row["state"]
        row["initial_state"] = state
        decision = body.decisions.get(
            row["number"], "create" if state == "new" else "skip"
        )
        if decision == "skip":
            row["state"] = "skipped"
            continue
        if (state == "update") != (decision == "update"):
            raise ValueError("Неверное действие для совпадения")
        if current["state"] == "error":
            raise ValueError(current["error"])
        if current["state"] == "duplicate":
            row["state"] = "duplicate"
            continue
        if state == "update":
            if (
                current["target"] != row["target"]
                or current["version"] != row["version"]
            ):
                raise ValueError("Вакансия изменилась. Повторите проверку.")
            item = db.scalar(
                select(Vacancy)
                .where(
                    Vacancy.project_id == b.project_id,
                    Vacancy.id == UUID(row["target"]),
                )
                .with_for_update()
                .execution_options(populate_existing=True)
            )
            if (
                not item
                or (item.source_version or item.updated_at.isoformat())
                != row["version"]
            ):
                raise ValueError("Вакансия изменилась")
        else:
            if current["state"] != "new" and not (
                state == "review" and current["state"] == "review"
            ):
                raise ValueError("Появилось новое совпадение. Повторите проверку.")
            item = Vacancy(project_id=b.project_id)
        data = VacancyIn.model_validate(row["data"])
        data.raw_text = row["data"]["raw_text"]
        write_job(db, item, data, imported=True)
        row.update(
            state="updated" if decision == "update" else "imported",
            vacancy_id=str(item.id),
        )
    b.report = counts(rows)
    b.report["flagged"] = sum(
        r.get("initial_state") in ("review", "update") for r in rows
    )
    b.payload = {"rows": rows}

    flag_modified(b, "payload")


@router.post("/imports/{import_id}/confirm", response_model=Detail)
def confirm(
    project_id: UUID, import_id: UUID, body: Confirm, db: DB, user: User
) -> Batch:
    get_project(project_id, db, user, write=True)
    db.scalar(select(Project.id).where(Project.id == project_id).with_for_update())
    b = get_batch(db, project_id, import_id, True)
    if b.status == "completed":
        return b
    if b.status != "review_required":
        raise HTTPException(409, "Импорт недоступен для подтверждения")
    try:
        if b.kind == "program":
            if not body.program or not body.program.modules:
                raise ValueError("Укажите программу и хотя бы один модуль")
            program = Program(project_id=project_id, source_document_id=b.document_id)
            education.save_structure(db, program, body.program)
            b.payload = {
                "program": education.structure(db, program).model_dump(mode="json"),
                "program_id": str(program.id),
            }
            b.report = {
                **b.report,
                "modules": len(body.program.modules),
                "outcomes": sum(len(m.outcomes) for m in body.program.modules),
            }
            b.message = None
        else:
            apply_jobs(db, b, body)
    except ValueError as exc:
        raise HTTPException(409, str(exc)) from exc
    b.status = "completed"
    db.commit()
    return b


@router.get("/programs/{program_id}/modules")
def modules(
    project_id: UUID, program_id: UUID, db: DB, user: User
) -> education.Structure:
    return education.structure(db, find(Program, project_id, program_id, db, user))


@router.put("/programs/{program_id}/modules")
def replace_modules(
    project_id: UUID, program_id: UUID, body: education.Structure, db: DB, user: User
) -> education.Structure:
    program = find(Program, project_id, program_id, db, user, write=True)
    db.refresh(program, with_for_update=True)
    try:
        education.save_structure(db, program, body)
    except ValueError as exc:
        raise HTTPException(409, str(exc)) from exc
    db.commit()
    return education.structure(db, program)


@router.get("/analysis-input")
def inputs(project_id: UUID, db: DB, user: User) -> dict[str, list[Row]]:
    get_project(project_id, db, user)
    parts: dict[UUID, list[Row]] = {}
    for f in db.scalars(
        select(Fragment)
        .where(Fragment.project_id == project_id)
        .order_by(Fragment.position)
    ):
        parts.setdefault(f.document_id, []).append(Part.model_validate(f).model_dump())
    jobs = [
        {
            "vacancy_id": v.id,
            "title": v.title,
            "employer": v.employer,
            "region": v.region,
            "source_url": v.source_url,
            "requirements": v.requirements,
            "responsibilities": v.responsibilities,
            "document_fragments": parts.get(v.source_document_id, [])
            if v.source_document_id
            else [],
            "source_version": v.source_version,
            "is_demo": v.is_demo,
        }
        for v in db.scalars(select(Vacancy).where(Vacancy.project_id == project_id))
    ]
    outcomes = [
        {
            "program_id": m.program_id,
            "module_id": m.id,
            "learning_outcome_id": o.id,
            "text": o.description,
            "practical_tasks": o.practical_tasks,
            "assessment_criteria": o.assessment_criteria,
            "evidence_fragment_id": o.evidence_fragment_id,
            "source_version": o.source_version,
        }
        for m, o in db.execute(
            select(Module, Outcome)
            .join(Outcome, Outcome.module_id == Module.id)
            .where(Module.project_id == project_id)
        )
    ]
    return {"vacancies": jobs, "outcomes": outcomes}
