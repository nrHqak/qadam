from uuid import uuid4

from app.ai.contracts import Snippet
from app.analytics.inputs import Material
from app.analytics.matching import Evidence, coverage
from app.analytics.scoring import alignment
from app.imports.education import Result, Structure, Unit
from app.imports.jobs import Row
from app.skills.taxonomy import canonical, extract_local, key, norm

from .contracts import Categories, Proposal
from .optimizer import CurriculumOptimizer


def selected(snapshot: Row, basis: Row) -> Row:
    modules: list[Row] = snapshot["modules"]
    return next(m for m in modules if str(m["id"]) == basis["module_id"])


def extend(old: str | None, line: str) -> str:
    return "\n".join(filter(None, [old, line]))


class CurriculumSimulator:
    @staticmethod
    def forecast(basis: Row, fields: dict[str, str | None]) -> float:
        expected = (
            basis["category"],
            norm(basis["action"] or ""),
            norm(basis["object"] or ""),
        )
        quotes = []
        fact = None
        for role, text in fields.items():
            if not text:
                continue
            part = Snippet(
                id=uuid4(), text=text, role=role, location="Предложение", original=False
            )
            if (
                role in ("practical_tasks", "assessment_criteria")
                and len(text.strip()) < len(basis["name"]) + 12
            ):
                continue
            for raw in extract_local([part]).skills:
                if key(canonical(raw)) == expected:
                    fact = canonical(raw)
                    quotes.append({"role": role})
                    break
        level = float(basis["coverage"])
        if not fact:
            return level
        projected, _ = coverage(
            Evidence(Material(uuid4(), "outcome", {}, [], ""), fact, quotes)
        )
        return max(level, projected or 0.0)

    @classmethod
    def evaluate(
        cls, snapshot: Row, basis: Row, p: Proposal, optimize: bool = False
    ) -> Row:
        module = selected(snapshot, basis)
        if optimize:
            CurriculumOptimizer.allocate(p)
        hours = CurriculumOptimizer.evaluate(p, module)
        errors = hours["errors"]
        for old in basis.get("inherited_topics", []):
            if old["protected"] or old["mandatory"]:
                candidates = [
                    t
                    for t in p.topics
                    if (t.title, t.category) == (old["title"], old["category"])
                ]
                if not any(
                    t.before == old["before"]
                    and (not old["protected"] or t.protected)
                    and (
                        not old["mandatory"]
                        or (t.mandatory and (t.minimum or 0) >= old["minimum"])
                    )
                    for t in candidates
                ):
                    errors.append(
                        f"Сохраните ограничения утверждённой темы «{old['title']}»."
                    )
        c = p.content
        if not c.grounded(basis, len(basis["market"])):
            errors.append(
                "Укажите в обосновании номер вакансии из доказательств в квадратных скобках, например [1]."
            )
        if not p.qualified or not p.qualification:
            errors.append("Укажите квалификацию и подтвердите применимость задания.")
        if not p.equipped and p.kind in ("practice", "new_module", "criteria"):
            errors.append(
                "Подтвердите доступность ресурсов или измените перечень оборудования."
            )
        if any(t.title == "Уточните тему и вид занятий" for t in p.topics):
            errors.append("Назовите нераспределённые темы и проверьте их вид занятий.")
        outcome = next(
            (o for o in module["outcomes"] if o["id"] == str(p.outcome_id)), None
        )
        if p.outcome_id and (not outcome or p.kind not in ("practice", "criteria")):
            errors.append("Выберите результат обучения целевого модуля.")
        if p.kind == "criteria" and (not outcome or not outcome["practical_tasks"]):
            errors.append(
                "Для дополнения критериев выберите результат с практическим заданием."
            )
        fields: dict[str, str | None] = {}
        if p.kind == "topic":
            fields["theory"] = c.topic + "\n" + c.theory
        elif p.kind != "hours":
            fields["description"] = (
                extend(outcome["description"] if outcome else None, c.outcome)
                if p.kind != "criteria"
                else (outcome or {}).get("description")
            )
            if p.kind != "outcome":
                fields["practical_tasks"] = (
                    extend((outcome or {}).get("practical_tasks"), c.assignment)
                    if p.kind != "criteria"
                    else (outcome or {}).get("practical_tasks")
                )
                fields["assessment_criteria"] = extend(
                    (outcome or {}).get("assessment_criteria"), c.criteria
                )
        level = cls.forecast(basis, fields)
        scores = basis["scores"]
        changes = [
            {
                **r,
                "projected": level
                if r["skill_id"] == basis["skill_id"]
                else r["coverage"],
            }
            for r in scores
        ]
        if p.budget is not None and snapshot["total_hours"] is not None:
            known = sum(
                m["total_hours"] or 0
                for m in snapshot["modules"]
                if m["id"] != basis["module_id"]
            )
            if known + p.budget > snapshot["total_hours"]:
                errors.append("Бюджет модулей превышает общий объём программы.")
        if any(len(v or "") > 15000 for v in fields.values()):
            errors.append("Сократите текст результата обучения до 15 000 символов.")
        return {
            "hours": hours,
            "errors": errors,
            "fields": fields,
            "skills": changes,
            "level": level,
            "baseline": alignment((r["demand"], r["coverage"]) for r in scores),
            "projected": alignment((r["demand"], r["projected"]) for r in changes),
            "closed": int(level == 1 and basis["coverage"] < 1),
        }

    @staticmethod
    def apply(
        snapshot: Row, basis: Row, p: Proposal, sim: Row
    ) -> tuple[Structure, int, int | None]:
        draft = Structure.model_validate(snapshot)
        source = next(
            i for i, m in enumerate(draft.modules) if str(m.id) == basis["module_id"]
        )
        target = source
        module = draft.modules[source]
        c = p.content

        def assign(unit: Unit, h: Row) -> None:
            unit.total_hours = sum(h.values())
            for k in Categories:
                setattr(unit, k + "_hours", h[k])

        if p.kind == "new_module":
            assign(module, sim["hours"]["remaining"])
            module = Unit.model_validate({"title": c.topic})
            draft.modules.append(module)
            target = len(draft.modules) - 1
            assign(module, sim["hours"]["added"])
        else:
            assign(module, sim["hours"]["after"])
        if p.kind in ("topic", "practice", "new_module", "outcome"):
            module.description = extend(
                module.description,
                "Тема: " + c.topic + "\nТеоретические темы: " + c.theory,
            )
        position = None
        if p.kind not in ("hours", "topic"):
            if p.outcome_id:
                position = next(
                    i for i, o in enumerate(module.outcomes) if o.id == p.outcome_id
                )
                old = module.outcomes[position]
                module.outcomes[position] = old.model_copy(update=sim["fields"])
            else:
                position = len(module.outcomes)
                module.outcomes.append(Result.model_validate(sim["fields"]))
        return Structure.model_validate(draft.model_dump()), target, position
