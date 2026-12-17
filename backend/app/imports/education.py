import io
import re
import zipfile
from threading import Lock
from uuid import UUID

import pymupdf
from docx import Document as Word
from docx.table import Table
from pydantic import BaseModel, ConfigDict, Field, model_validator
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.models import Fragment, Module, Outcome, OutcomeSkill, Program
from app.schemas import ProgramIn

from .jobs import Row, digest

PDF_LOCK = Lock()


class Element(BaseModel):
    model_config = ConfigDict(
        from_attributes=True, extra="forbid", str_strip_whitespace=True
    )
    id: UUID | None = None
    code: str | None = Field(None, max_length=100)
    evidence_fragment_id: UUID | None = None


class Result(Element):
    description: str = Field(min_length=1, max_length=15000)
    assessment_criteria: str | None = Field(None, max_length=15000)
    practical_tasks: str | None = Field(None, max_length=15000)


class Unit(Element):
    title: str = Field(min_length=1, max_length=500)
    description: str | None = Field(None, max_length=15000)
    total_hours: int | None = Field(None, ge=0, le=1000000)
    theory_hours: int | None = Field(None, ge=0, le=1000000)
    practice_hours: int | None = Field(None, ge=0, le=1000000)
    assessment_hours: int | None = Field(None, ge=0, le=1000000)
    outcomes: list[Result] = Field(default_factory=list, max_length=500)

    @model_validator(mode="after")
    def hours(self) -> "Unit":
        if (
            self.total_hours is not None
            and sum(
                x or 0
                for x in (self.theory_hours, self.practice_hours, self.assessment_hours)
            )
            > self.total_hours
        ):
            raise ValueError("Сумма часов превышает объём модуля")
        return self


class Structure(ProgramIn):
    modules: list[Unit] = Field(max_length=300)
    version: str | None = None


def extract(data: bytes, ext: str) -> list[Row]:
    parts: list[Row] = []
    size = 0

    def append(
        text: str,
        kind: str = "paragraph",
        page: int | None = None,
        cells: list[list[str]] | None = None,
        position: int | None = None,
    ) -> None:
        nonlocal size
        if not text.strip():
            return
        size += len(text)
        if size > 600000 or len(parts) >= 4000:
            raise ValueError("Слишком большой объём текста")
        if "\x00" in text:
            raise ValueError("Недопустимый текст")
        if kind == "paragraph" and re.match(
            r"^(модуль|программа|ПМ\s*\d|РО\s*\d)", text, re.I
        ):
            kind = "heading"
        parts.append(
            {
                "text": text,
                "kind": kind,
                "page": page,
                "cells": cells,
                "position": position or len(parts) + 1,
            }
        )

    if ext == "txt":
        for n, line in enumerate(data.decode("utf-8-sig").splitlines(), 1):
            append(line, position=n)
    elif ext == "docx":
        stream = io.BytesIO(data)
        with zipfile.ZipFile(stream) as archive:
            if (
                len(archive.infolist()) > 1000
                or sum(f.file_size for f in archive.infolist()) > 30000000
                or "word/document.xml" not in archive.namelist()
            ):
                raise ValueError("Некорректный или слишком большой DOCX")
        doc = Word(stream)
        for n, element in enumerate(doc.iter_inner_content(), 1):
            if isinstance(element, Table):
                cells = [[c.text for c in row.cells] for row in element.rows]
                append(
                    "\n".join(" | ".join(r) for r in cells),
                    "table",
                    cells=cells,
                    position=n,
                )
            else:
                heading = (
                    element.style
                    and element.style.name
                    and element.style.name.startswith(("Heading", "Title", "Заголовок"))
                )
                append(element.text, "heading" if heading else "paragraph", position=n)
    elif ext == "pdf":
        if not data.startswith(b"%PDF-"):
            raise ValueError("Проверьте формат PDF")
        with PDF_LOCK, pymupdf.open(stream=data, filetype="pdf") as pdf:  # type: ignore[no-untyped-call]
            if pdf.needs_pass or len(pdf) > 150:
                raise ValueError("Нужен PDF без пароля до 150 страниц")
            for page in pdf:
                tables = page.find_tables().tables
                blocks: list[tuple[float, str, list[list[str]] | None]] = []
                for table in tables:
                    grid = [
                        [str(cell or "") for cell in row] for row in table.extract()
                    ]
                    blocks.append(
                        (table.bbox[1], "\n".join(" | ".join(r) for r in grid), grid)
                    )
                for x, y, x1, y1, text, _, kind in page.get_text("blocks", sort=True):
                    if kind == 0 and not any(
                        t.bbox[1] <= ((y + y1) / 2) <= t.bbox[3]
                        and t.bbox[0] <= ((x + x1) / 2) <= t.bbox[2]
                        for t in tables
                    ):
                        blocks.append((y, text, None))
                for _, text, cells_or_none in sorted(blocks, key=lambda b: b[0]):
                    append(
                        text,
                        "table" if cells_or_none else "paragraph",
                        page.number + 1,
                        cells_or_none,
                    )
    if not parts and ext != "pdf":
        raise ValueError("Документ не содержит текста")
    return parts


HOURS = {
    "теори": "theory_hours",
    "практик": "practice_hours",
    "аттестац": "assessment_hours",
    "оцениван": "assessment_hours",
    "всего": "total_hours",
    "час": "total_hours",
}


def number(text: str) -> int | None:
    match = re.fullmatch(r"(\d{1,6})\s*(?:ч\.?|час\w*)?", text.strip(), re.I)
    return int(match[1]) if match else None


def draft(fragments: list[Fragment]) -> Row:
    result: Row = {"title": "", "modules": []}
    unit: Row = {}
    outcome: Row = {}

    def line(text: str, fid: str) -> None:
        nonlocal unit, outcome
        text = text.strip()
        if m := re.match(
            r"(?:образовательная программа|программа)\s*[:–-]\s*(.+)", text, re.I
        ):
            result["title"] = m[1]
        elif m := re.match(r"(квалификация|код программы)\s*:\s*(.+)", text, re.I):
            result["qualification" if m[1].lower() == "квалификация" else "code"] = m[2]
        elif m := re.match(
            r"^(модуль|ПМ|БМ|module)\s*([\d.]+)?\s*[.):–-]*\s*(.+)", text, re.I
        ):
            title = re.sub(
                r"\s*[(,–-]?\s*\d+\s*(?:час\w*|ч\.?)\)?$", "", m[3], flags=re.I
            )
            unit = {
                "title": title,
                "code": m[2],
                "evidence_fragment_id": fid,
                "outcomes": [],
            }
            if h := re.search(r"(\d+)\s*(?:час\w*|ч\.?)(?:\)|$)", text, re.I):
                unit["total_hours"] = int(h[1])
            result["modules"].append(unit)
            outcome = {}
        elif unit and (
            m := re.match(
                r"^(РО|результат обучения|outcome)\s*([\d.]+)?\s*[:–-]?\s*(.+)",
                text,
                re.I,
            )
        ):
            outcome = {"description": m[3], "code": m[2], "evidence_fragment_id": fid}
            unit["outcomes"].append(outcome)
        elif unit and re.match(
            r"^(?:описание(?: модуля)?|теоретические темы|тема)\s*[:–-]", text, re.I
        ):
            unit["description"] = (unit.get("description", "") + "\n" + text).strip()
        elif outcome and (
            m := re.match(
                r"(критерии(?: оценивания)?|практическ\w* задани\w*)\s*:\s*(.+)",
                text,
                re.I,
            )
        ):
            outcome[
                "assessment_criteria"
                if m[1].lower().startswith("крит")
                else "practical_tasks"
            ] = m[2]
        elif m := re.match(
            r"^(теория|практика|аттестация|оценивание|всего(?: часов)?|часы|общее количество часов)\s*[:–-]\s*(.*)",
            text,
            re.I,
        ):
            key = next(
                (v for k, v in HOURS.items() if k in m[1].lower()), "total_hours"
            )
            if (unit or key == "total_hours") and number(m[2]) is not None:
                (unit or result)[key] = number(m[2])

    for frag in fragments:
        fid = str(frag.id)
        if frag.cells:
            headers = [v.lower().strip() for v in frag.cells[0]]
            for cells in frag.cells[1:]:
                row = dict(zip(headers, cells, strict=False))
                name = next(
                    (
                        v
                        for k, v in row.items()
                        if "модул" in k and "код" not in k and v
                    ),
                    None,
                )
                if name:
                    unit = {
                        "title": name,
                        "code": row.get("код модуля") or row.get("код"),
                        "outcomes": [],
                        "evidence_fragment_id": fid,
                    }
                    result["modules"].append(unit)
                    outcome = {}
                if unit:
                    for label, val in row.items():
                        key = next((v for k, v in HOURS.items() if k in label), None)
                        if val and label in (
                            "описание",
                            "описание модуля",
                            "теоретические темы",
                            "тема",
                        ):
                            unit["description"] = (
                                unit.get("description", "") + "\n" + label + ": " + val
                            ).strip()
                        if key and number(val) is not None:
                            unit[key] = number(val)
                    desc = next(
                        (v for k, v in row.items() if "результат" in k or k == "ро"),
                        None,
                    )
                    if desc:
                        outcome = {
                            "description": desc,
                            "code": row.get("код ро"),
                            "evidence_fragment_id": fid,
                            "assessment_criteria": next(
                                (v for k, v in row.items() if "критер" in k), None
                            ),
                            "practical_tasks": next(
                                (v for k, v in row.items() if "задани" in k), None
                            ),
                        }
                        unit["outcomes"].append(outcome)
                if not name and not any("модул" in h for h in headers):
                    for cell in cells:
                        line(cell, fid)
        else:
            for text in frag.text.splitlines():
                line(text, fid)
            if frag.kind == "heading" and not result["title"] and not unit:
                result["title"] = frag.text.strip()[:160]
    return result


def structure(db: Session, program: Program) -> Structure:
    modules = list(
        db.scalars(
            select(Module)
            .where(Module.program_id == program.id)
            .order_by(Module.position, Module.title)
        )
    )
    outcomes = db.scalars(
        select(Outcome)
        .where(Outcome.module_id.in_([m.id for m in modules]))
        .order_by(Outcome.position)
    )
    mapped = {m.id: Unit.model_validate(m) for m in modules}
    for result in outcomes:
        mapped[result.module_id].outcomes.append(Result.model_validate(result))
    return Structure(
        title=program.title,
        code=program.code,
        description=program.description,
        qualification=program.qualification,
        total_hours=program.total_hours,
        modules=list(mapped.values()),
        version=program.source_version,
    )


def assign(item: Program | Module | Outcome, values: Row) -> None:
    for field, v in values.items():
        setattr(item, field, v)


def save_structure(db: Session, program: Program, body: Structure) -> None:
    if program.source_version != body.version:
        raise ValueError("Версия программы изменилась. Откройте её заново.")
    pid = program.project_id
    allowed = set(
        db.scalars(
            select(Fragment.id).where(
                Fragment.document_id == program.source_document_id,
                Fragment.project_id == pid,
            )
        )
    )
    assign(program, body.model_dump(exclude={"modules", "version"}))
    db.add(program)
    db.flush()
    existing = {
        m.id: m
        for m in db.scalars(select(Module).where(Module.program_id == program.id))
    }
    results = {
        o.id: o
        for o in db.scalars(
            select(Outcome).where(Outcome.module_id.in_(existing.keys()))
        )
    }
    for pos, u in enumerate(body.modules):
        if u.evidence_fragment_id and u.evidence_fragment_id not in allowed:
            raise ValueError("Фрагмент не принадлежит программе")
        module = (
            existing.pop(u.id, None)
            if u.id
            else Module(program_id=program.id, project_id=pid)
        )
        if not module:
            raise ValueError("Модуль не принадлежит программе")
        fields = u.model_dump(exclude={"id", "outcomes"})
        assign(module, fields)
        module.position = pos
        module.source_version = digest(fields)
        db.add(module)
        db.flush()
        for i, r in enumerate(u.outcomes):
            outcome = (
                results.pop(r.id, None)
                if r.id
                else Outcome(project_id=pid, module_id=module.id)
            )
            if not outcome or outcome.module_id != module.id:
                raise ValueError("Результат не принадлежит модулю")
            if r.evidence_fragment_id and r.evidence_fragment_id not in allowed:
                raise ValueError("Неверный фрагмент")
            assign(outcome, r.model_dump(exclude={"id"}))
            outcome.position = i
            version = digest([module.source_version, r.model_dump(exclude={"id"})])
            if outcome.id and outcome.source_version != version:
                db.execute(
                    update(OutcomeSkill)
                    .where(OutcomeSkill.outcome_id == outcome.id)
                    .values(is_stale=True)
                )
            outcome.source_version = version
            db.add(outcome)
    for old in results.values():
        if old.module_id not in existing:
            db.delete(old)
    for removed in existing.values():
        db.delete(removed)
    db.flush()
    program.source_version = digest(
        structure(db, program).model_dump(exclude={"version"})
    )
