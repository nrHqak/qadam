import logging
from collections import defaultdict
from uuid import UUID, uuid4

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.ai.client import AIClient, ProviderError
from app.ai.embeddings import encode
from app.config import settings
from app.db import engine
from app.imports.jobs import digest
from app.models import (
    AnalysisResult,
    AnalysisRun,
    OutcomeSkill,
    Skill,
    SkillMatch,
    VacancySkill,
)
from app.skills.taxonomy import PLC, key, norm

from .inputs import Filters, Row, snapshot
from .matching import Evidence, Key, Pair, duplicates, extract, match
from .scoring import demand, recalculate

log = logging.getLogger("qadam.analysis")


def persist_links(db: Session, pid: UUID, entries: list[Evidence]) -> dict[Key, UUID]:
    ids: dict[Key, UUID] = {}
    for entry in entries:
        f = entry.fact
        k = key(f)
        if k not in ids:
            aliases = (
                [f.name.replace("ПЛК", term) for term in PLC[1:]]
                if f.object == "ПЛК"
                else []
            )
            name = f.name
            existing = db.scalar(
                select(Skill).where(Skill.project_id == pid, Skill.name == name)
            )
            if (
                existing
                and existing.action
                and (
                    existing.category,
                    norm(existing.action),
                    norm(existing.object or ""),
                )
                != k
            ):
                name = f.name + " · " + digest(k)[:8]
            attrs = {
                "canonical_name": f.name,
                "category": f.category,
                "action": f.action,
                "object": f.object,
                "aliases": aliases,
            }
            stmt = insert(Skill).values(project_id=pid, name=name, **attrs)
            ids[k] = db.execute(
                stmt.on_conflict_do_update(
                    index_elements=["project_id", "name"], set_=attrs
                ).returning(Skill.id)
            ).scalar_one()
        if entry.material.kind == "module":
            continue
        table = VacancySkill if entry.material.kind == "vacancy" else OutcomeSkill
        column = "vacancy_id" if table == VacancySkill else "outcome_id"
        primary = {column: entry.material.id, "skill_id": ids[k]}
        quote = entry.quotes[0]
        values = {
            "evidence_quote": quote["quote"],
            "evidence_fragment_id": UUID(quote["fragment_id"])
            if quote["original"]
            else None,
            "requirement_type": f.requirement_type,
            "source_version": entry.material.version,
            "is_stale": False,
        }
        stmt = insert(table).values(project_id=pid, **primary, **values)
        entry.link_id = db.execute(
            stmt.on_conflict_do_update(
                index_elements=[column, "skill_id"], set_=values
            ).returning(table.id)
        ).scalar_one()
    return ids


def save_results(
    db: Session,
    run: AnalysisRun,
    market: list[Evidence],
    curriculum: list[Evidence],
    pairs: list[tuple[Evidence, list[Pair]]],
    info: Row,
) -> None:
    ids = persist_links(db, run.project_id, market + curriculum)
    vacancies: dict[Key, set[UUID]] = defaultdict(set)
    for entry in market:
        vacancies[key(entry.fact)].add(entry.material.id)
    results: dict[Key, AnalysisResult] = {}
    for source, options in pairs:
        k = key(source.fact)
        if k not in results:
            result = AnalysisResult(
                id=uuid4(),
                project_id=run.project_id,
                run_id=run.id,
                skill_id=ids[k],
                name=source.fact.name,
                category=source.fact.category,
                count=len(vacancies[k]),
                demand=demand(vacancies[k], len(run.versions["vacancies"])),
            )
            results[k] = result
            db.add(result)
            db.flush()
        for pair in options:
            target = pair.target
            db.add(
                SkillMatch(
                    project_id=run.project_id,
                    result_id=results[k].id,
                    vacancy_skill_id=source.link_id,
                    outcome_skill_id=target.link_id if target else None,
                    module_id=UUID(target.material.meta["module_id"])
                    if target
                    else None,
                    similarity_score=pair.score,
                    coverage_level=pair.level,
                    market_evidence=source.data(),
                    curriculum_evidence=target.data() if target else None,
                    explanation=pair.explanation,
                    requires_confirmation=pair.uncertain,
                )
            )
    for candidate in info["duplicates"]:
        for side in ("first", "second"):
            category, action, obj = candidate[side + "_key"]
            candidate[side + "_id"] = str(ids[(category, action, obj)])
    recalculate(db, run)


def resolve_aliases(
    db: Session, pid: UUID, entries: list[Evidence], info: Row
) -> list[Evidence]:
    catalog = {
        s.id: s for s in db.scalars(select(Skill).where(Skill.project_id == pid))
    }
    aliases = {
        (s.category, s.action, s.object): catalog[s.parent_skill_id]
        for s in catalog.values()
        if s.parent_skill_id in catalog
    }
    groups: dict[tuple[UUID, Key], Evidence] = {}
    for entry in entries:
        f = entry.fact
        target = aliases.get((f.category, f.action, f.object))
        if target:
            info["aliases"][f.name] = target.name
            entry.fact = f.model_copy(
                update={
                    "object": target.object,
                    "name": target.canonical_name or target.name,
                }
            )
        previous = groups.setdefault((entry.material.id, key(entry.fact)), entry)
        if previous is not entry:
            previous.quotes.extend(entry.quotes)
    return list(groups.values())


def process(db: Session, run: AnalysisRun, client: AIClient) -> None:
    params = Filters.model_validate(run.parameters)
    jobs, units, versions, modules = snapshot(db, run.project_id, params)
    if not jobs or (run.program_id and not versions.get("programs")):
        raise ProviderError("Выборка пуста или программа удалена. Проверьте фильтры.")
    run.versions = versions
    run.status = "running"

    def progress(percent: int, label: str) -> None:
        run.progress = percent
        run.stage = label
        db.commit()

    progress(5, "Извлечение требований")
    info: Row = {"modules": modules, "unverified": [], "other": []}
    market = []
    curriculum = []
    for i, job in enumerate(jobs):
        market.extend(extract(client, job, info))
        if i % 10 == 9:
            progress(5 + int(35 * (i + 1) / len(jobs)), "Извлечение требований")
    progress(42, "Разбор программы")
    for unit in units:
        curriculum.extend(extract(client, unit, info))
    progress(60, "Нормализация и поиск кандидатов")
    info["aliases"] = {}
    market = resolve_aliases(db, run.project_id, market, info)
    curriculum = resolve_aliases(db, run.project_id, curriculum, info)
    facts = {key(e.fact): e.fact for e in market + curriculum}
    vectors = encode(
        settings.ai_embedding_dir, sorted({e.fact.name for e in market + curriculum})
    )
    info["duplicates"] = duplicates(facts, vectors)
    complete = params.complete and any(
        p.role not in ("title", "module_title") for u in units for p in u.parts
    )
    info["complete"] = complete
    progress(70, "Проверка соответствий")
    pairs = []
    for i, entry in enumerate(market):
        pairs.append((entry, match(client, entry, curriculum, vectors, complete)))
        if i % 10 == 9:
            progress(70 + int(22 * (i + 1) / len(market)), "Проверка соответствий")
    progress(94, "Расчёт показателей")
    if snapshot(db, run.project_id, params)[2] != versions:
        raise ProviderError("Исходные данные изменились. Повторите анализ.")
    save_results(db, run, market, curriculum, pairs, info)
    run.diagnostics = {**info, "usage": client.usage}
    run.status = "completed"
    progress(100, "Завершён")


def execute(db: Session, rid: UUID) -> None:
    run = db.get(AnalysisRun, rid)
    if not run or run.status != "queued":
        return
    client = AIClient(db, run.project_id)
    try:
        process(db, run, client)
    except Exception as exc:  # noqa: BLE001 - background task boundary
        db.rollback()
        log.error("analysis=%s error=%s", rid, type(exc).__name__)
        failed = db.get(AnalysisRun, rid)
        if failed:
            failed.status = "failed"
            failed.stage = "Ошибка"
            failed.error = (
                str(exc)
                if isinstance(exc, ProviderError)
                else "Не удалось завершить анализ. Проверьте данные и настройки модели."
            )
            failed.diagnostics = {"usage": client.usage}
            db.commit()


def launch(rid: UUID) -> None:
    with Session(engine, expire_on_commit=False) as db:
        execute(db, rid)
