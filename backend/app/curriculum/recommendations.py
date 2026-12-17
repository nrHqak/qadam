from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.ai.client import AIClient, ProviderError
from app.ai.prompts import CURRICULUM
from app.analytics.inputs import snippets
from app.imports.jobs import Row, digest
from app.models import (
    AnalysisResult,
    AnalysisRun,
    Fragment,
    Module,
    Outcome,
    Program,
    Skill,
    SkillMatch,
)
from app.skills.taxonomy import ACTIONS, OBJECTS

from .contracts import NAMES, TYPES, Categories, Content, Generate, Proposal, Topic


class RecommendationEngine:
    @staticmethod
    def candidates(db: Session, pid: UUID, result_id: UUID | None = None) -> list[Row]:
        q = (
            select(AnalysisResult, AnalysisRun, Skill, SkillMatch, Program)
            .select_from(AnalysisResult)
            .join(AnalysisRun, AnalysisRun.id == AnalysisResult.run_id)
            .join(Program, Program.id == AnalysisRun.program_id)
            .join(Skill, Skill.id == AnalysisResult.skill_id)
            .join(SkillMatch, SkillMatch.result_id == AnalysisResult.id)
            .where(
                AnalysisResult.project_id == pid,
                Program.project_id == pid,
                SkillMatch.project_id == pid,
                AnalysisRun.status == "completed",
                AnalysisRun.is_stale.is_(False),
                AnalysisResult.gap > 0,
                SkillMatch.review_status == "confirmed",
                SkillMatch.coverage_level == AnalysisResult.coverage,
            )
            .order_by(
                AnalysisResult.gap.desc(), AnalysisRun.created_at.desc(), SkillMatch.id
            )
        )
        if result_id:
            q = q.where(AnalysisResult.id == result_id)
        items: dict[UUID, Row] = {}
        for result, run, skill, m, program in db.execute(q):
            coverage = result.coverage
            if coverage is None or not m.market_evidence.get("quotes"):
                continue
            kind = (
                "criteria"
                if coverage == 0.75
                and m.curriculum_evidence
                and m.curriculum_evidence.get("outcome_id")
                else "practice"
            )
            item = items.setdefault(
                result.id,
                {
                    "result_id": str(result.id),
                    "run_id": str(run.id),
                    "program_id": str(program.id),
                    "program_title": program.title,
                    "qualification": program.qualification,
                    "skill_id": str(skill.id),
                    "name": result.name,
                    "action": skill.action,
                    "object": skill.object,
                    "category": skill.category,
                    "coverage": coverage,
                    "demand": result.demand,
                    "gap": result.gap,
                    "count": result.count,
                    "sample": run.metrics["vacancies"],
                    "demo": run.parameters["demo"],
                    "created": run.created_at.isoformat(),
                    "kind": kind,
                    "reason": f"{TYPES[kind]}. Подтверждённое покрытие {coverage * 100:g}% при спросе {result.count} из {run.metrics['vacancies']}.",
                    "preferred_module": str(m.module_id) if m.module_id else None,
                    "preferred_outcome": (m.curriculum_evidence or {}).get(
                        "outcome_id"
                    ),
                    "market": [],
                    "curriculum": [],
                    "matches": [],
                },
            )
            item["matches"].append(str(m.id))
            if m.market_evidence not in item["market"]:
                item["market"].append(m.market_evidence)
            if (
                m.curriculum_evidence
                and m.curriculum_evidence not in item["curriculum"]
            ):
                item["curriculum"].append(m.curriculum_evidence)
        return list(items.values())

    @staticmethod
    def scores(db: Session, pid: UUID, rid: UUID) -> list[Row]:
        return [
            {
                "skill_id": str(r.skill_id),
                "name": r.name,
                "demand": r.demand,
                "coverage": r.coverage,
            }
            for r in db.scalars(
                select(AnalysisResult)
                .where(AnalysisResult.run_id == rid, AnalysisResult.project_id == pid)
                .order_by(AnalysisResult.id)
            )
        ]

    @classmethod
    def basis(cls, db: Session, pid: UUID, body: Generate) -> Row:
        items = cls.candidates(db, pid, body.result_id)
        if not items:
            raise HTTPException(
                409, "Нужен актуальный анализ с подтверждённым дефицитом."
            )
        item = items[0]
        module = db.scalar(
            select(Module).where(
                Module.id == body.module_id,
                Module.project_id == pid,
                Module.program_id == UUID(item["program_id"]),
            )
        )
        if not module:
            raise HTTPException(404, "Модуль не найден в программе анализа.")
        program = db.get(Program, module.program_id)
        assert program
        fragments = list(
            db.scalars(
                select(Fragment)
                .where(
                    Fragment.project_id == pid,
                    Fragment.document_id == program.source_document_id,
                )
                .order_by(Fragment.position)
            )
        )
        parts = snippets(module, ["title", "description"], fragments)
        for outcome in db.scalars(
            select(Outcome)
            .where(Outcome.module_id == module.id, Outcome.project_id == pid)
            .order_by(Outcome.position)
        ):
            parts.extend(
                snippets(
                    outcome,
                    ["description", "practical_tasks", "assessment_criteria"],
                    fragments,
                )
            )
        item["module_id"] = str(module.id)
        item["module_title"] = module.title
        item["module_quotes"] = [
            {
                "fragment_id": str(p.id),
                "quote": p.text[:700],
                "location": p.location,
                "original": p.original,
            }
            for p in parts[:10]
        ]
        market_ids = [
            q["fragment_id"] for m in item["market"][:15] for q in m["quotes"][:2]
        ]
        program_ids = [q["fragment_id"] for q in item["module_quotes"]]
        item["evidence_ids"] = list(dict.fromkeys(market_ids[:30] + program_ids))
        item["scores"] = cls.scores(db, pid, UUID(item["run_id"]))
        item["fingerprint"] = digest(item)
        return item


class CurriculumContentGenerator:
    @staticmethod
    def template(item: Row) -> Content:
        name = item["name"]
        obj = item["object"]
        if (
            item["action"] not in ACTIONS
            or obj not in OBJECTS
            or item["action"] in ("know", "mention")
        ):
            raise HTTPException(
                422,
                "Для этого навыка нет локального шаблона. Настройте внешнюю модель.",
            )
        if item["action"] == "diagnose" and obj == "ПЛК":
            topic = "Диагностика входных сигналов ПЛК"
            objective = "Диагностировать неисправность ПЛК и по трём показаниям локализовать участок отказа."
            theory = "Разобрать цепь сигнала от датчика до входа ПЛК. Составить таблицу ожидаемых состояний."
            task = "Диагностировать остановку конвейера на учебном стенде ПЛК по карте сигналов. Выделить участок отказа и обосновать вывод."
            actions = [
                "Сравнить показания датчика с картой сигналов",
                "Сопоставить выход датчика и состояние входа ПЛК",
                "Назвать участок отказа и привести два наблюдения",
            ]
            criteria = "Диагностика ПЛК выполнена последовательно. Все три состояния записаны, место отказа определено верно и обосновано двумя наблюдениями."
            equipment = [
                "Учебный стенд ПЛК или программный тренажёр",
                "Карта сигналов конвейера",
            ]
        else:
            topic = name + " на учебном стенде"
            objective = f"Выполнить операцию «{name}» по технологической карте и объяснить отклонение от контрольного примера."
            theory = f"Разобрать назначение операции «{name}», порядок проверки и пример протокола."
            task = f"Выполнить задание «{name}» на учебном примере с одним заданным отклонением. Сопоставить два результата и оформить протокол."
            actions = [
                "Выделить контрольные параметры в задании",
                "Выполнить операцию по карте и записать результаты",
                "Объяснить расхождение с контрольным примером",
            ]
            criteria = f"Операция «{name}» выполнена по карте. Протокол содержит оба результата, верно указано отклонение и приведено объяснение."
            equipment = [
                f"Учебный комплект для отработки операции «{name}»",
                "Технологическая карта и контрольный пример",
            ]
        return Content.model_validate(
            {
                "topic": topic,
                "outcome": objective,
                "theory": theory,
                "practice_plan": "Разобрать исходные данные, выполнить задание в парах, защитить индивидуальный протокол.",
                "equipment": equipment,
                "assignment": task,
                "criteria": criteria,
                "actions": actions,
                "rubric": [
                    {"label": "Последовательность действий", "points": 30},
                    {"label": "Точность результата", "points": 40},
                    {"label": "Обоснование вывода", "points": 30},
                ],
                "theory_hours": 0,
                "practice_hours": 4,
                "assessment_hours": 0,
                "rationale": f"Работодатель указал требование «{name}» [1]. Изменение модуля «{item['module_title']}» позволит проверить выполнение этого действия по наблюдаемому результату.",
                "evidence_ids": item["evidence_ids"],
            }
        )

    @classmethod
    def generate(
        cls, client: AIClient, item: Row, body: Generate, module: Row
    ) -> Proposal:
        mode = "template"
        content = None
        if client.provider in ("openai", "compatible", "mock"):
            payload = {
                k: item[k]
                for k in (
                    "name",
                    "coverage",
                    "module_title",
                    "evidence_ids",
                    "module_quotes",
                )
            }
            payload.update(
                kind=body.kind,
                qualification=body.qualification or item["qualification"],
                available_equipment=body.equipment,
                vacancies=[
                    {"reference": i, "quotes": m["quotes"][:2]}
                    for i, m in enumerate(item["market"][:15], 1)
                ],
            )
            try:
                generated = client.call(
                    "curriculum-v1",
                    CURRICULUM,
                    payload,
                    Content,
                    lambda: cls.template(item),
                )
                if generated.grounded(item, len(item["market"])):
                    content = generated
                    mode = "mock" if client.provider == "mock" else "llm"
            except ProviderError:
                pass
        if content is None:
            content = cls.template(item)
        if mode != "llm":
            if body.kind in ("outcome", "topic"):
                content.theory_hours, content.practice_hours = 2, 0
            if body.kind == "criteria":
                content.practice_hours, content.assessment_hours = 0, 1
        item["mode"] = mode
        item["model"] = client.model
        item["available_equipment"] = body.equipment
        topics = []
        for k in Categories:
            value = module[k + "_hours"]
            if value is not None:
                topics.append(
                    Topic.model_validate(
                        {
                            "title": NAMES[k],
                            "category": k,
                            "before": value,
                            "after": value,
                        }
                    )
                )
        remaining = (module["total_hours"] or 0) - sum(t.before for t in topics)
        if not topics or remaining > 0:
            category = next(
                (k for k in Categories if module[k + "_hours"] is None), "theory"
            )
            topics.append(
                Topic.model_validate(
                    {
                        "title": "Уточните тему и вид занятий",
                        "category": category,
                        "before": max(remaining, 0),
                        "after": max(remaining, 0),
                    }
                )
            )
        return Proposal(
            kind=body.kind,
            content=content,
            outcome_id=body.outcome_id,
            qualification=body.qualification or item["qualification"],
            budget=module["total_hours"],
            practice_cap=None,
            topics=topics,
        )
