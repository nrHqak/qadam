from collections import defaultdict
from collections.abc import Iterable
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import AnalysisResult, AnalysisRun, SkillMatch


def demand(ids: Iterable[UUID], total: int) -> float:
    return len(set(ids)) / total if total else 0


def gap(weight: float, coverage: float | None) -> float | None:
    return None if coverage is None else weight * (1 - coverage)


def alignment(pairs: Iterable[tuple[float, float | None]]) -> float | None:
    weighted = denominator = 0.0
    for weight, level in pairs:
        if level is not None:
            weighted += weight * level
            denominator += weight
    return 100 * weighted / denominator if denominator else None


def aggregate(matches: list[SkillMatch]) -> float | None:
    valid = [m for m in matches if m.review_status == "confirmed"]
    if not valid:
        valid = [
            m
            for m in matches
            if m.review_status == "pending_review" and not m.requires_confirmation
        ]
    return max(
        (m.coverage_level for m in valid if m.coverage_level is not None), default=None
    )


def recalculate(db: Session, run: AnalysisRun) -> None:
    rows = list(
        db.scalars(
            select(AnalysisResult).where(
                AnalysisResult.run_id == run.id,
                AnalysisResult.project_id == run.project_id,
            )
        )
    )
    matches: dict[UUID, list[SkillMatch]] = defaultdict(list)
    for m in db.scalars(
        select(SkillMatch)
        .join(AnalysisResult)
        .where(AnalysisResult.run_id == run.id, SkillMatch.project_id == run.project_id)
    ):
        matches[m.result_id].append(m)
    for row in rows:
        row.coverage = aggregate(matches[row.id])
        row.gap = gap(row.demand, row.coverage)
    known = sum(r.coverage is not None for r in rows)
    total = len(run.versions.get("vacancies", {}))
    run.metrics = {
        "vacancies": total,
        "skills": len(rows),
        "known": known,
        "known_share": known / len(rows) if rows else None,
        "unknown_share": 1 - known / len(rows) if rows else None,
        "gaps": sum(r.gap is not None and r.gap > 0 for r in rows) if known else None,
        "alignment": alignment((r.demand, r.coverage) for r in rows),
        "small_sample": total < 30,
    }
