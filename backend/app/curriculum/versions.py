from datetime import datetime, timezone
from uuid import UUID, uuid4

from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.ai.client import AIClient
from app.imports.education import save_structure, structure
from app.imports.jobs import Row, digest
from app.models import AnalysisRun, Change, Program, Version

from .contracts import Assignment, Edit, Generate, Proposal, Review, Topic
from .recommendations import CurriculumContentGenerator, RecommendationEngine
from .simulator import CurriculumSimulator, selected

EDITABLE = ("draft", "changes_requested")
CLOSED = ("approved", "rejected", "superseded")
CONFLICT = "База предложения изменилась. Повторите анализ, подтвердите дефицит и обновите черновик."


def event(user: UUID, action: str, comment: str = "") -> Row:
    return {
        "user": str(user),
        "action": action,
        "comment": comment,
        "at": datetime.now(timezone.utc).isoformat(),
    }


def current(db: Session, pid: UUID, program_id: UUID) -> Program:
    program = db.scalar(
        select(Program)
        .where(Program.id == program_id, Program.project_id == pid)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    if not program:
        raise HTTPException(404, "Программа не найдена")
    return program


def require_change(db: Session, pid: UUID, cid: UUID, lock: bool = False) -> Change:
    q = select(Change).where(
        Change.project_id == pid, Change.id == cid, Change.analysis_id.is_not(None)
    )
    item = db.scalar(q.with_for_update() if lock else q)
    if not item:
        raise HTTPException(404, "Предложение не найдено")
    return item


def require_version(db: Session, pid: UUID, vid: UUID) -> Version:
    item = db.scalar(
        select(Version).where(Version.id == vid, Version.project_id == pid)
    )
    if not item:
        raise HTTPException(404, "Версия не найдена")
    return item


def latest(db: Session, program: Program) -> Version | None:
    return db.scalar(
        select(Version)
        .where(
            Version.program_id == program.id, Version.project_id == program.project_id
        )
        .order_by(Version.number.desc())
        .limit(1)
    )


def locked_inputs(db: Session, c: Change, v: Version) -> Program:
    program = current(db, c.project_id, v.program_id)
    last = latest(db, program)
    if (
        not last
        or last.id != v.id
        or digest(structure(db, program).model_dump(mode="json")) != digest(v.snapshot)
    ):
        raise HTTPException(409, CONFLICT)
    run = db.scalar(
        select(AnalysisRun)
        .where(AnalysisRun.id == c.analysis_id, AnalysisRun.project_id == c.project_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    if not run or run.is_stale:
        raise HTTPException(409, CONFLICT)
    updated = RecommendationEngine.basis(
        db,
        c.project_id,
        Generate(
            result_id=UUID(c.basis["result_id"]), module_id=UUID(c.basis["module_id"])
        ),
    )
    if updated["fingerprint"] != c.basis["fingerprint"]:
        raise HTTPException(409, CONFLICT)
    return program


def writable(c: Change, revision: int) -> None:
    if c.status in CLOSED or c.revision != revision:
        raise HTTPException(409, "Предложение закрыто или изменено. Обновите страницу.")


def commit(db: Session, c: Change) -> Change:
    db.commit()
    db.refresh(c)
    return c


class CurriculumVersionService:
    @staticmethod
    def create(db: Session, pid: UUID, user: UUID, body: Generate) -> Change:
        basis = RecommendationEngine.basis(db, pid, body)
        program_id = UUID(basis["program_id"])
        program = db.get(Program, program_id)
        assert program
        snapshot = structure(db, program).model_dump(mode="json")
        plan = CurriculumContentGenerator.generate(
            AIClient(db, pid), basis, body, selected(snapshot, basis)
        )
        previous = (
            require_change(db, pid, body.replaces, True) if body.replaces else None
        )
        program = current(db, pid, program_id)
        if (
            structure(db, program).model_dump(mode="json") != snapshot
            or RecommendationEngine.basis(db, pid, body)["fingerprint"]
            != basis["fingerprint"]
        ):
            raise HTTPException(409, CONFLICT)
        if previous:
            if (
                previous.status in CLOSED
                or previous.basis["skill_id"] != basis["skill_id"]
                or previous.basis["program_id"] != basis["program_id"]
            ):
                raise HTTPException(
                    409, "Для обновления нужен тот же навык и та же программа."
                )
            previous.status = "superseded"
            previous.revision += 1
            previous.history = [*previous.history, event(user, "superseded")]
            basis["replaces"] = str(previous.id)
        base = latest(db, program)
        if not base or base.snapshot != snapshot:
            base = Version(
                project_id=pid,
                program_id=program_id,
                author_id=user,
                number=1 if not base else base.number + 1,
                snapshot=snapshot,
            )
            db.add(base)
            db.flush()
        if base.allocations.get(str(body.module_id)):
            plan.topics = [
                Topic.model_validate(row)
                for row in base.allocations[str(body.module_id)]
            ]
            basis["inherited_topics"] = base.allocations[str(body.module_id)]
        item = Change(
            version_id=base.id,
            project_id=pid,
            analysis_id=UUID(basis["run_id"]),
            author_id=user,
            description=plan.content.rationale,
            basis=basis,
            proposal=plan.model_dump(mode="json"),
            simulation=CurriculumSimulator.evaluate(snapshot, basis, plan),
            history=[event(user, "draft")],
        )
        db.add(item)
        return commit(db, item)

    @staticmethod
    def edit(db: Session, c: Change, user: UUID, body: Edit, save: bool) -> Row:
        writable(c, body.revision)
        if c.status not in EDITABLE:
            raise HTTPException(
                409, "Для редактирования верните предложение на доработку."
            )
        base = require_version(db, c.project_id, c.version_id)
        if save:
            locked_inputs(db, c, base)
        plan = body.proposal
        if plan.outcome_id and not any(
            o["id"] == str(plan.outcome_id)
            for o in selected(base.snapshot, c.basis)["outcomes"]
        ):
            raise HTTPException(404, "Результат обучения не найден в модуле")
        if plan.content.evidence_ids != c.basis["evidence_ids"]:
            raise HTTPException(422, "Нельзя подменить доказательства.")
        sim = CurriculumSimulator.evaluate(base.snapshot, c.basis, plan, body.optimize)
        if save:
            c.status = "draft"
            c.revision += 1
            c.proposal = plan.model_dump(mode="json")
            c.description = plan.content.rationale
            c.simulation = sim
            c.history = [*c.history, event(user, "edit")]
            commit(db, c)
        return {
            "proposal": plan.model_dump(mode="json"),
            "simulation": sim,
            "revision": c.revision,
        }

    @staticmethod
    def approve(
        db: Session,
        program: Program,
        base: Version,
        c: Change,
        user: UUID,
        plan: Proposal,
        sim: Row,
    ) -> None:
        try:
            draft, idx, pos = CurriculumSimulator.apply(
                base.snapshot, c.basis, plan, sim
            )
            save_structure(db, program, draft)
            db.flush()
        except (ValidationError, ValueError) as exc:
            raise HTTPException(
                422, "Проверьте структуру, длину полей и часы программы."
            ) from exc
        final = structure(db, program)
        vid = uuid4()
        tasks = [{**a, "curriculum_version_id": str(vid)} for a in base.assignments]
        if pos is not None and plan.kind in ("practice", "criteria", "new_module"):
            outcome = final.modules[idx].outcomes[pos]
            assert outcome.id
            content = plan.content
            task = Assignment.model_validate(
                {
                    "skill_id": c.basis["skill_id"],
                    "learning_outcome_id": outcome.id,
                    "curriculum_version_id": vid,
                    "evidence_ids": content.evidence_ids,
                    "scenario_title": content.topic,
                    "scenario_description": outcome.practical_tasks,
                    "learning_objectives": [outcome.description],
                    "equipment": content.equipment,
                    "expected_actions": content.actions,
                    "evaluation_rubric": {v.label: v.points for v in content.rubric},
                    "simulation_template_id": None,
                }
            )
            tasks = [
                a
                for a in tasks
                if (a["learning_outcome_id"], a["skill_id"])
                != (str(outcome.id), c.basis["skill_id"])
            ]
            tasks.append(task.model_dump(mode="json"))
        allocations = dict(base.allocations)
        allocations[c.basis["module_id"]] = [
            {**t.model_dump(mode="json"), "before": t.after, "after": t.after}
            for t in plan.topics
            if t.after > 0
        ]
        target = str(final.modules[idx].id)
        for kind, value in sim["hours"]["added"].items():
            if value:
                allocations.setdefault(target, []).append(
                    Topic.model_validate(
                        {
                            "title": plan.content.topic,
                            "category": kind,
                            "before": value,
                            "after": value,
                            "priority": plan.priority,
                        }
                    ).model_dump(mode="json")
                )
        db.add(
            Version(
                id=vid,
                allocations=allocations,
                project_id=c.project_id,
                program_id=program.id,
                number=base.number + 1,
                snapshot=final.model_dump(mode="json"),
                assignments=tasks,
                author_id=user,
            )
        )
        db.flush()
        c.approved_version_id = vid

    @classmethod
    def review(cls, db: Session, c: Change, user: UUID, body: Review) -> Change:
        writable(c, body.revision)
        action = body.action
        if action in ("comment", "request_changes", "reject") and not body.comment:
            raise HTTPException(422, "Добавьте комментарий к решению.")
        if (
            action == "submit"
            and c.status not in EDITABLE
            or action in ("approve", "request_changes", "reject")
            and c.status != "pending_review"
        ):
            raise HTTPException(409, "Недопустимый переход статуса.")
        if action in ("submit", "approve"):
            base = require_version(db, c.project_id, c.version_id)
            program = locked_inputs(db, c, base)
            plan = Proposal.model_validate(c.proposal)
            sim = CurriculumSimulator.evaluate(base.snapshot, c.basis, plan)
            if sim["errors"]:
                raise HTTPException(422, " ".join(sim["errors"][:3]))
            if action == "approve":
                cls.approve(db, program, base, c, user, plan, sim)
            c.simulation = sim
        c.status = {
            "submit": "pending_review",
            "approve": "approved",
            "reject": "rejected",
            "request_changes": "changes_requested",
            "supersede": "superseded",
        }.get(action, c.status)
        c.revision += 1
        c.history = [
            *c.history,
            event(user, c.status if action != "comment" else action, body.comment),
        ]
        return commit(db, c)
