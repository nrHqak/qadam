from app.imports.jobs import Row

from .contracts import NAMES, Categories, Proposal, Topic


class CurriculumOptimizer:
    @staticmethod
    def floor(t: Topic, p: Proposal) -> int:
        if (
            t.protected
            or t.minimum is None
            or t.max_cut is None
            or t.priority > p.priority
        ):
            return t.before
        return max(t.minimum, t.before - t.max_cut)

    @staticmethod
    def totals(p: Proposal, side: str) -> dict[str, int]:
        return {
            k: sum(getattr(t, side) for t in p.topics if t.category == k)
            for k in Categories
        }

    @staticmethod
    def added(p: Proposal) -> dict[str, int]:
        return {k: getattr(p.content, k + "_hours") for k in Categories}

    @classmethod
    def allocate(cls, p: Proposal) -> None:
        # Reserve minima first. Reduce practice before other donors only when
        # required by the lab cap. The remaining cost is linear in priority.
        for t in p.topics:
            t.after = max(t.before, t.minimum or 0)
        ordered = sorted(p.topics, key=lambda t: t.priority)
        added = cls.added(p)

        def take(amount: int, practice_only: bool) -> None:
            for t in ordered:
                if amount <= 0:
                    return
                if practice_only and t.category != "practice":
                    continue
                n = min(amount, max(0, t.after - cls.floor(t, p)))
                t.after -= n
                amount -= n

        if p.practice_cap is not None:
            take(
                cls.totals(p, "after")["practice"] + added["practice"] - p.practice_cap,
                True,
            )
        if p.budget is not None:
            take(sum(t.after for t in p.topics) + sum(added.values()) - p.budget, False)

            spare = p.budget - sum(t.after for t in p.topics) - sum(added.values())
            if spare > 0:
                recipient = next(
                    (
                        t
                        for t in reversed(ordered)
                        if not t.protected and t.category != "practice"
                    ),
                    None,
                )
                if recipient:
                    recipient.after += spare

    @classmethod
    def evaluate(cls, p: Proposal, module: Row) -> Row:
        errors: list[str] = []
        before = cls.totals(p, "before")
        remaining = cls.totals(p, "after")
        added = cls.added(p)
        after = {k: remaining[k] + added[k] for k in Categories}
        if not p.budget or p.budget != sum(before.values()):
            errors.append("Укажите бюджет, равный сумме исходных часов тем.")
        if module["total_hours"] is not None and p.budget != module["total_hours"]:
            errors.append(
                f"Бюджет должен совпадать с исходным модулем ({module['total_hours']} ч)."
            )
        if p.practice_cap is None:
            errors.append("Укажите доступное число практических часов.")
        elif after["practice"] > p.practice_cap:
            errors.append(
                f"Превышен лимит практики на {after['practice'] - p.practice_cap} ч. Сократите практику или уточните доступность."
            )
        for k in Categories:
            if module[k + "_hours"] is not None and before[k] != module[k + "_hours"]:
                errors.append(
                    f"{NAMES[k]} до изменения должна совпадать с программой ({module[k + '_hours']} ч)."
                )
        if len({(t.category, t.title.casefold()) for t in p.topics}) != len(p.topics):
            errors.append("Укажите разные названия для тем одного вида занятий.")
        for t in p.topics:
            if t.minimum is None or t.max_cut is None:
                errors.append(
                    f"{t.title} — укажите минимум и предельное сокращение в часах."
                )
            if t.mandatory and not t.minimum:
                errors.append(
                    f"{t.title} — для обязательной темы нужен положительный минимум."
                )
            if t.protected and t.after != t.before:
                errors.append(f"{t.title} — защищённая тема должна сохранить часы.")
            elif t.after < cls.floor(t, p) or t.after < (t.minimum or 0):
                errors.append(
                    f"{t.title} — восстановите часы с учётом минимума, приоритета и лимита сокращения."
                )
        delta = sum(after.values()) - (p.budget or 0)
        if delta:
            errors.append(
                f"Не хватает {delta} ч. Уменьшите объём предложения или выберите другие доступные темы."
                if delta > 0
                else f"Распределите ещё {-delta} ч между темами."
            )
        if p.kind in ("new_module", "practice") and not added["practice"]:
            errors.append("Выделите часы на новую практическую работу.")
        if p.kind == "new_module" and not sum(remaining.values()):
            errors.append("Исходный модуль не может остаться без часов.")
        if p.kind == "hours" and not sum(added.values()):
            errors.append("Укажите, сколько часов выделить целевой теме.")
        return {
            "before": before,
            "after": after,
            "remaining": remaining,
            "added": added,
            "errors": errors,
        }
