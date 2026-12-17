import re
from collections import defaultdict
from dataclasses import dataclass
from datetime import date
from typing import Any
from uuid import UUID, uuid5

from pydantic import Field, model_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.ai.contracts import Snippet, Strict
from app.imports.jobs import digest, keys
from app.models import Document, Fragment, Module, Outcome, Program, Vacancy

Row = dict[str, Any]


class Filters(Strict):
    program_id: UUID | None = None
    complete: bool = False
    demo: bool = False
    region: str = Field("", max_length=160)
    profession: str = Field("", max_length=160)
    qualification: str = Field("", max_length=180)
    experience: str = Field("", max_length=100)
    sources: list[str] = Field(default_factory=list, max_length=100)
    published_from: date | None = None
    published_to: date | None = None

    @model_validator(mode="after")
    def validate_range(self) -> "Filters":
        if (
            self.published_from
            and self.published_to
            and self.published_from > self.published_to
        ):
            raise ValueError("dates")
        if self.complete and not self.program_id:
            raise ValueError("program")
        return self


def sample(db: Session, pid: UUID, f: Filters) -> list[Vacancy]:
    query = select(Vacancy).where(
        Vacancy.project_id == pid,
        Vacancy.is_demo == f.demo,
        Vacancy.import_status == "completed",
    )
    for col, value in [
        (Vacancy.region, f.region),
        (Vacancy.experience, f.experience),
        (Vacancy.qualification, f.qualification),
    ]:
        if value:
            query = query.where(col == value)
    if f.sources:
        query = query.where(Vacancy.source.in_(f.sources))
    if f.published_from:
        query = query.where(Vacancy.published_at >= f.published_from)
    if f.published_to:
        query = query.where(Vacancy.published_at <= f.published_to)
    seen: set[str] = set()
    selected = []
    for job in db.scalars(query.order_by(Vacancy.id)):
        if f.profession.casefold() not in job.title.casefold():
            continue
        current = keys(vars(job), job.content_hash)
        if not current & seen:
            selected.append(job)
        seen.update(current)
    return selected


@dataclass
class Material:
    id: UUID
    kind: str
    meta: Row
    parts: list[Snippet]
    version: str


def snippets(
    owner: Vacancy | Module | Outcome, fields: list[str], fragments: list[Fragment]
) -> list[Snippet]:
    result = []
    for role in fields:
        text = getattr(owner, role)
        if not text or not text.strip():
            continue
        if role == "raw_text" and fragments and all(x.text in text for x in fragments):
            for x in fragments:
                for start in range(0, len(x.text), 6000):
                    result.append(
                        Snippet(
                            id=x.id,
                            text=x.text[start : start + 6000],
                            role=role,
                            location=f"Абзац №{x.position}",
                            original=True,
                        )
                    )
            continue
        for line in text.splitlines():
            piece_role = role
            if role == "title" and isinstance(owner, Module):
                piece_role = "module_title"
            if role == "description" and isinstance(owner, Module):
                if re.match(r"^(теоретические темы|тема)\s*[:–-]", line, re.I):
                    piece_role = "theory"
                line = re.sub(
                    r"^(?:описание(?: модуля)?|теоретические темы|тема)\s*[:–-]\s*",
                    "",
                    line,
                    flags=re.I,
                )
            line = line.strip()
            if not line:
                continue
            frag = next((x for x in fragments if line in x.text), None)
            if frag:
                location = (
                    "Таблица" if frag.kind == "table" else "Фрагмент"
                ) + f" №{frag.position}"
                if frag.page:
                    location = f"стр. {frag.page} · " + location
                fid = frag.id
            else:
                location = (
                    "Поле карточки" if isinstance(owner, Vacancy) else "Поле программы"
                )
                fid = uuid5(owner.id, piece_role + ":" + digest(line))
            for start in range(0, len(line), 6000):
                result.append(
                    Snippet(
                        id=fid,
                        text=line[start : start + 6000],
                        role=piece_role,
                        location=location,
                        original=bool(frag),
                    )
                )
    return result


def snapshot(
    db: Session, pid: UUID, f: Filters
) -> tuple[list[Material], list[Material], Row, list[Row]]:
    jobs = sample(db, pid, f)
    program = db.scalar(
        select(Program).where(Program.project_id == pid, Program.id == f.program_id)
    )
    modules = (
        list(
            db.scalars(
                select(Module)
                .where(Module.project_id == pid, Module.program_id == f.program_id)
                .order_by(Module.position, Module.id)
            )
        )
        if program
        else []
    )
    outcomes = list(
        db.scalars(
            select(Outcome)
            .where(
                Outcome.project_id == pid,
                Outcome.module_id.in_([m.id for m in modules]),
            )
            .order_by(Outcome.position, Outcome.id)
        )
    )
    ids = {v.source_document_id for v in jobs if v.source_document_id}
    if program and program.source_document_id:
        ids.add(program.source_document_id)
    docs = list(
        db.scalars(
            select(Document).where(Document.project_id == pid, Document.id.in_(ids))
        )
    )
    fragments = list(
        db.scalars(
            select(Fragment)
            .where(Fragment.project_id == pid, Fragment.document_id.in_(ids))
            .order_by(Fragment.position)
        )
    )
    by_doc: dict[UUID | None, list[Fragment]] = defaultdict(list)
    for frag in fragments:
        by_doc[frag.document_id].append(frag)
    versions: Row = {}

    def remember(
        entity: Vacancy | Program | Module | Outcome | Document | Fragment,
    ) -> str:
        version = digest(
            {
                k: v
                for k, v in vars(entity).items()
                if not k.startswith("_")
                and k not in ("original", "created_at", "updated_at")
            }
        )
        versions.setdefault(entity.__tablename__, {})[str(entity.id)] = version
        return version

    for doc in docs:
        remember(doc)
    for frag in fragments:
        remember(frag)
    market = []
    for job in jobs:
        meta = {
            "vacancy_id": str(job.id),
            "title": job.title,
            "employer": job.employer,
            "source_url": job.source_url,
            "source": job.source,
        }
        parts = snippets(
            job,
            [
                "raw_text",
                "requirements",
                "responsibilities",
                "description",
                "title",
                "experience",
                "qualification",
            ],
            by_doc[job.source_document_id],
        )
        market.append(Material(job.id, "vacancy", meta, parts, remember(job)))
    curriculum: list[Material] = []
    titles = []
    if program:
        remember(program)
        for mod in modules:
            info = {"module_id": str(mod.id), "module_name": mod.title}
            titles.append(info)
            units: list[Module | Outcome] = [
                mod,
                *[o for o in outcomes if o.module_id == mod.id],
            ]
            for unit in units:
                fields = (
                    ["title", "description"]
                    if isinstance(unit, Module)
                    else ["description", "practical_tasks", "assessment_criteria"]
                )
                preferred = sorted(
                    by_doc[program.source_document_id],
                    key=lambda x: x.id != unit.evidence_fragment_id,
                )
                details = {
                    **info,
                    "outcome_id": str(unit.id) if isinstance(unit, Outcome) else None,
                }
                curriculum.append(
                    Material(
                        unit.id,
                        "outcome" if isinstance(unit, Outcome) else "module",
                        details,
                        snippets(unit, fields, preferred),
                        remember(unit),
                    )
                )
    return market, curriculum, versions, titles
