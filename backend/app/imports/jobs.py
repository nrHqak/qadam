import csv
import hashlib
import io
import json
import re
from datetime import date, datetime, timezone
from typing import Any
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
from uuid import UUID

from bs4 import BeautifulSoup
from pydantic import ValidationError
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.models import Document, Fragment, Vacancy, VacancySkill
from app.schemas import VacancyIn

Row = dict[str, Any]


def clean(value: str) -> str:
    if "<" in value or "&" in value:
        value = BeautifulSoup(value, "html.parser").get_text(" ")
    return " ".join(value.split())


def norm(value: str) -> str:
    return clean(value).casefold().replace("ё", "е")


def digest(value: object) -> str:
    return hashlib.sha256(
        json.dumps(value, sort_keys=True, ensure_ascii=False, default=str).encode()
    ).hexdigest()


def url_key(url: str) -> str:
    parts = urlsplit(url.strip())
    if (
        parts.scheme not in ("http", "https")
        or not parts.hostname
        or parts.username is not None
        or "\\" in url
        or any(c.isspace() for c in url)
    ):
        raise ValueError("Некорректная ссылка на источник")
    host = parts.hostname.lower().removeprefix("www.")

    query = sorted(
        (k, v)
        for k, v in parse_qsl(parts.query)
        if not k.lower().startswith("utm_") and k not in {"gclid", "fbclid"}
    )
    return urlunsplit(
        (
            "https",
            host + (":" + str(parts.port) if parts.port not in (None, 80, 443) else ""),
            parts.path.rstrip("/"),
            urlencode(query),
            "",
        )
    )


def parse_date(value: str) -> date:
    for fmt in ("%Y-%m-%d", "%d.%m.%Y", "%d-%m-%Y", "%d/%m/%Y"):
        try:
            return datetime.strptime(value, fmt).date()
        except ValueError:
            pass
    try:
        return datetime.fromisoformat(value).date()
    except ValueError as exc:
        raise ValueError("Проверьте дату публикации") from exc


def level(value: str) -> str | None:
    v = norm(value)
    if v in ("none", "junior", "middle", "senior"):
        return v
    if v in ("без опыта", "нет опыта", "опыт не требуется", "0"):
        return "none"
    if "более 6" in v or "6+" in v:
        return "senior"
    number = re.search(r"\d+", v)
    if not number:
        return None
    years = int(number.group())
    return (
        "senior"
        if years > 6
        else "middle"
        if years >= 3
        else "junior"
        if years
        else "none"
    )


def prepare(row: Row, default_source: str = "manual") -> VacancyIn:
    if not isinstance(row, dict) or any(
        not isinstance(k, str)
        or type(v) not in (str, int, date, type(None))
        or "\x00" in str(v)
        for k, v in row.items()
    ):
        raise ValueError("Ожидается запись с текстовыми полями или числами")
    values: Row = {
        k.strip(): str(v).strip() if k == "source_url" else clean(str(v))
        for k, v in row.items()
        if v is not None and str(v).strip() and k != "raw_text"
    }
    if str(row.get("raw_text") or "").strip():
        raw = str(row["raw_text"])
        if not clean(raw) or len(raw.splitlines()) > 3000:
            raise ValueError("Проверьте исходный текст (до 3000 строк)")
        values["raw_text"] = raw
        for field, pattern in {
            "title": "должность|вакансия",
            "employer": "работодатель|предприятие|компания",
            "region": "регион",
            "city": "город",
            "experience": "опыт работы|опыт",
            "requirements": "требования",
            "responsibilities": "обязанности|должностные обязанности",
            "published_at": "дата публикации",
        }.items():
            m = re.search(r"^(?:" + pattern + r")[ \t]*:[ \t]*(.+)$", raw, re.I | re.M)
            if m:
                values.setdefault(field, clean(m[1]))
    if values.get("source_url"):
        u = url_key(values["source_url"])
        if len(u.encode()) > 1900:
            raise ValueError("Слишком длинная ссылка")
        values.setdefault("source", urlsplit(u).hostname)
        if m := re.fullmatch(r"https://enbek\.kz/ru/vacancy/[^/]+~(\d+)", u):
            values.update(source="enbek.kz", external_id=m[1])

        if len(values["source_url"].encode()) > 1900:
            raise ValueError("Слишком длинная ссылка")
        # Keep the original link for attribution. Only the comparison key is canonicalized.
    values["source"] = norm(values.get("source", default_source)).removeprefix("www.")
    if values["source"] == "demo":
        raise ValueError("Источник demo зарезервирован")
    if values.get("published_at"):
        values["published_at"] = parse_date(values["published_at"])
    if values.get("experience"):
        values["experience"] = level(values["experience"])
    if "region" in values:
        region = re.sub(r"\s+обл\.?$", " область", values["region"], flags=re.I)
        values["region"] = (
            "Атырауская область"
            if norm(region)
            in {
                "атырау",
                "атырауская область",
                "атырау облысы",
                "atyrau",
                "atyrau region",
            }
            else region
        )
    for field in ("salary_min", "salary_max"):
        if field in values:
            values[field] = re.sub(r"\s|₸|тенге", "", values[field])
    try:
        body = VacancyIn.model_validate(values)
    except ValidationError as exc:
        fields = ", ".join(str(e["loc"][0]) for e in exc.errors()[:6])
        raise ValueError(
            "Проверьте поля " + fields + ". Обязательны должность и работодатель."
        ) from exc
    if (
        body.salary_min is not None
        and body.salary_max is not None
        and body.salary_min > body.salary_max
    ):
        raise ValueError("Минимальная зарплата выше максимальной")
    if "raw_text" in values:
        body.raw_text = values["raw_text"]
    return body


def read_rows(data: bytes, ext: str) -> list[Row]:
    text = data.decode("utf-8-sig")
    if "\x00" in text:
        raise ValueError("Ожидается текст UTF-8")
    if ext == "json":
        rows = json.loads(text)
        if not isinstance(rows, list):
            raise ValueError("JSON должен быть массивом объектов")
        return rows
    header = text.splitlines()[0] if text else ""
    reader = csv.DictReader(
        io.StringIO(text), delimiter=";" if ";" in header else ",", strict=True
    )
    if not reader.fieldnames or len(set(reader.fieldnames)) != len(reader.fieldnames):
        raise ValueError("Проверьте заголовок CSV")
    from itertools import islice

    return list(islice(reader, 501))


def source_text(body: VacancyIn) -> str:
    return body.raw_text or "\n".join(
        str(v)
        for v in (
            body.title,
            body.employer,
            body.region,
            body.city,
            body.description,
            body.requirements,
            body.responsibilities,
            body.published_at,
            body.salary_min,
            body.salary_max,
            body.employment_type,
            body.qualification,
            body.experience,
        )
        if v is not None and v != ""
    )


def fingerprint(body: VacancyIn) -> str:
    return hashlib.sha256(norm(source_text(body)).encode()).hexdigest()


def write_job(
    db: Session, item: Vacancy, body: VacancyIn, *, imported: bool = False
) -> None:
    data = body.model_dump()
    value = digest(data)
    changed = item.source_version != value
    if changed and item.id:
        db.execute(
            update(VacancySkill)
            .where(VacancySkill.vacancy_id == item.id)
            .values(is_stale=True)
        )
    if changed and (
        not item.source_document_id
        or item.raw_text != body.raw_text
        or not body.raw_text
    ):
        text = source_text(body)
        doc = Document(
            project_id=item.project_id,
            name=body.title,
            kind="vacancy",
            content_hash=hashlib.sha256(text.encode()).hexdigest(),
            original=text.encode(),
        )
        db.add(doc)
        db.flush()
        item.source_document_id = doc.id
        for i, part in enumerate(filter(str.strip, text.splitlines()), 1):
            if i > 3000:
                raise ValueError("Слишком много фрагментов")
            db.add(
                Fragment(
                    project_id=item.project_id,
                    document_id=doc.id,
                    position=i,
                    text=part,
                    kind="paragraph",
                )
            )
    for k, v in data.items():
        setattr(item, k, v)
    item.content_hash = fingerprint(body)
    item.source_version = value
    if imported:
        item.imported_at = datetime.now(timezone.utc)
    db.add(item)
    db.flush()


def keys(row: Row, content_hash: str | None) -> set[str]:
    result = set()
    if row.get("external_id"):
        result.add("id:" + digest([row["source"], row["external_id"]]))
    if row.get("source_url"):
        result.add("url:" + url_key(row["source_url"]))
    if content_hash:
        result.add("hash:" + content_hash)
    return result


def soft(row: Row) -> str | None:
    return (
        digest([norm(row[k]) for k in ("employer", "title", "region")])
        if row.get("region")
        else None
    )


def preview(
    db: Session,
    pid: UUID,
    rows: list[Row],
    source: str,
    *,
    normalized: bool = False,
    exclude: UUID | None = None,
) -> list[Row]:
    if not 1 <= len(rows) <= 500:
        raise ValueError("В одном импорте должно быть от 1 до 500 записей")
    existing: dict[str, Vacancy] = {}
    similar: dict[str, Vacancy] = {}
    for item in db.scalars(
        select(Vacancy).where(Vacancy.project_id == pid, Vacancy.is_demo.is_(False))
    ):
        if item.id == exclude:
            continue
        record = vars(item)
        # Phase 1 has no source hash. Compare its structured fields without rewriting legacy rows.
        sha = item.content_hash or fingerprint(
            VacancyIn.model_validate(item, from_attributes=True)
        )
        for key in keys(record, sha):
            existing[key] = item
        if group := soft(record):
            similar[group] = item
    seen: set[str] = set()
    groups: set[str] = set()
    output: list[Row] = []
    for i, raw in enumerate(rows, 1):
        try:
            if normalized:
                body = VacancyIn.model_validate(raw)
                body.raw_text = raw["raw_text"]
            else:
                body = prepare(raw, source)
            data = body.model_dump(mode="json")
            sha = fingerprint(body)
            identifiers = keys(data, sha)
            matched = {existing[k] for k in identifiers if k in existing}
            group = soft(data)
            target = next(iter(matched), None)
            if len(matched) > 1:
                raise ValueError("Разные идентификаторы указывают на разные вакансии")
            if identifiers & seen:
                if "hash:" + sha not in seen:
                    raise ValueError(
                        "Разные тексты с одинаковым URL или внешним ID внутри файла. Оставьте нужную версию."
                    )
                state = "duplicate"
            elif target:
                state = (
                    "duplicate" if existing.get("hash:" + sha) is target else "update"
                )
            elif group and (group in similar or group in groups):
                state = "review"
                target = similar.get(group)
            else:
                state = "new"
            seen.update(identifiers)
            if group:
                groups.add(group)
            output.append(
                {
                    "number": i,
                    "state": state,
                    "data": data,
                    "target": str(target.id) if target else None,
                    "version": (target.source_version or target.updated_at.isoformat())
                    if target
                    else None,
                }
            )
        except (ValueError, TypeError, AttributeError) as exc:
            output.append({"number": i, "state": "error", "error": str(exc)[:300]})
    return output
