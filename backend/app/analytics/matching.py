from dataclasses import dataclass, field
from uuid import UUID

from app.ai.client import AIClient
from app.ai.contracts import Finding, Snippet
from app.ai.embeddings import cosine
from app.skills.taxonomy import candidate, canonical, key

from .inputs import Material, Row

Key = tuple[str, str, str]


@dataclass
class Evidence:
    material: Material
    fact: Finding
    quotes: list[Row] = field(default_factory=list)
    link_id: UUID | None = None

    def data(self) -> Row:
        return {
            **self.material.meta,
            "skill": self.fact.name,
            "requirement_type": self.fact.requirement_type,
            "quotes": self.quotes,
        }


def extract(client: AIClient, material: Material, diagnostics: Row) -> list[Evidence]:
    groups: dict[Key, Evidence] = {}
    chunks: list[list[Snippet]] = []
    # Do not mix roles with the same source ID in a request.
    for part in material.parts:
        if (
            not chunks
            or len(chunks[-1]) >= 20
            or sum(len(p.text) for p in chunks[-1]) + len(part.text) > 12000
            or any(p.id == part.id for p in chunks[-1])
        ):
            chunks.append([])
        chunks[-1].append(part)
    for parts in chunks:
        for item in client.extract(parts, material.kind).skills:
            f = canonical(item)
            source = next(
                (
                    s
                    for s in parts
                    if s.id == f.evidence.fragment_id and f.evidence.quote in s.text
                ),
                None,
            )
            if not source or (
                material.kind == "vacancy"
                and source.role in ("title", "experience", "qualification")
                and f.category in ("hard", "soft")
            ):
                diagnostics["unverified"].append(
                    {
                        **material.meta,
                        "name": f.name,
                        "status": "pending_review",
                        "reason": "Нет подтверждения в указанном фрагменте",
                    }
                )
                continue
            cite = {
                **f.evidence.model_dump(mode="json"),
                "location": source.location,
                "original": source.original,
                "role": source.role,
            }
            if f.category not in ("hard", "soft") or (
                material.kind == "vacancy" and f.requirement_type == "preferred"
            ):
                diagnostics["other"].append(
                    {
                        **material.meta,
                        "name": f.name,
                        "category": f.category,
                        "requirement_type": f.requirement_type,
                        **cite,
                    }
                )
                continue
            if (
                material.kind == "vacancy"
                and not source.original
                and any(p.role == "raw_text" for p in material.parts)
            ):
                diagnostics["unverified"].append(
                    {
                        **material.meta,
                        **cite,
                        "name": f.name,
                        "status": "pending_review",
                        "reason": "Только в карточке. Сверьте с первоисточником и дополните исходный текст.",
                    }
                )
                continue
            group = groups.setdefault(key(f), Evidence(material, f))
            if cite not in group.quotes:
                group.quotes.append(cite)
    return list(groups.values())


def coverage(e: Evidence) -> tuple[float | None, str]:
    roles = {q["role"] for q in e.quotes}
    if e.fact.action in ("know", "mention") or roles <= {"module_title", "theory"}:
        return 0.25, "Есть теоретическое упоминание."
    if "practical_tasks" in roles:
        if "assessment_criteria" in roles:
            return (
                1.0,
                "Действие подтверждено заданием и критерием оценивания одного результата обучения.",
            )
        return 0.75, "Есть практическое задание. Критерий по этому действию не найден."
    if "description" in roles:
        return 0.5, "Метод указан в описании или результате обучения."
    return None, "Один критерий без описания метода и задания недостаточен."


def similarity(a: Finding, b: Finding, vectors: dict[str, list[float]]) -> float:
    if key(a) == key(b):
        return 1.0
    return cosine(vectors, a.name, b.name) if vectors else candidate(a, b)


def plausible(a: Finding, b: Finding, score: float, semantic: bool) -> bool:
    return (
        a.category == b.category
        and a.action == b.action
        and score >= (0.84 if semantic else 0.68)
    )


@dataclass
class Pair:
    target: Evidence | None
    score: float | None
    level: float | None
    explanation: str
    uncertain: bool = False


def match(
    client: AIClient,
    market: Evidence,
    curriculum: list[Evidence],
    vectors: dict[str, list[float]],
    complete: bool,
) -> list[Pair]:
    pairs = []
    a = market.fact
    for entry in curriculum:
        b = entry.fact
        score = similarity(a, b, vectors)
        exact = key(a) == key(b)
        if not exact and not plausible(a, b, score, bool(vectors)):
            continue
        verdict = client.verify(a, b)
        if not exact or not verdict.related:
            pairs.append(
                Pair(
                    entry,
                    score,
                    None,
                    verdict.explanation + " Требуется решение методиста.",
                    True,
                )
            )
            continue
        level, why = coverage(entry)
        pairs.append(Pair(entry, score, level, verdict.explanation + " " + why))
    if pairs:
        return pairs
    if complete:
        return [
            Pair(
                None,
                None,
                0.0,
                "В отмеченном как полный комплекте действие не найдено.",
            )
        ]
    return [
        Pair(None, None, None, "Нет совпадения. Полнота материалов не подтверждена.")
    ]


def duplicates(facts: dict[Key, Finding], vectors: dict[str, list[float]]) -> list[Row]:
    result = []
    items = list(facts.values())
    for i, a in enumerate(items):
        for b in items[i + 1 :]:
            if a.action != b.action:
                continue
            score = similarity(a, b, vectors)
            if plausible(a, b, score, bool(vectors)):
                result.append(
                    {
                        "first": a.name,
                        "first_key": list(key(a)),
                        "second_key": list(key(b)),
                        "first_quote": a.evidence.quote,
                        "second_quote": b.evidence.quote,
                        "second": b.name,
                        "similarity": score,
                        "status": "pending_review",
                    }
                )
    return result
