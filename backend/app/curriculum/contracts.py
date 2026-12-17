import re
from typing import Annotated, Literal
from uuid import UUID

from pydantic import Field, model_validator

from app.ai.contracts import Strict

Hours = Annotated[int, Field(strict=True, ge=0, le=1000000)]
Text = Annotated[str, Field(min_length=1, max_length=2000)]
Name = Annotated[str, Field(min_length=1, max_length=250)]
Priority = Annotated[int, Field(strict=True, ge=1, le=5)]
Kind = Literal["outcome", "topic", "practice", "criteria", "hours", "new_module"]
Categories = ("theory", "practice", "assessment")
NAMES = {"theory": "Теория", "practice": "Практика", "assessment": "Аттестация"}
TYPES = {
    "outcome": "Новый результат обучения",
    "topic": "Дополнение темы",
    "practice": "Практическая работа",
    "criteria": "Критерии оценивания",
    "hours": "Перераспределение часов",
    "new_module": "Новый модуль",
}


class Criterion(Strict):
    label: Name
    points: Annotated[int, Field(strict=True, ge=1, le=100)]


class Content(Strict):
    topic: Name
    outcome: Text
    theory: Text
    practice_plan: Text
    equipment: list[Name] = Field(min_length=1, max_length=20)
    assignment: Text
    criteria: Text
    actions: list[Name] = Field(min_length=1, max_length=20)
    rubric: list[Criterion] = Field(min_length=1, max_length=20)
    theory_hours: Hours
    practice_hours: Hours
    assessment_hours: Hours
    rationale: Text
    evidence_ids: list[str] = Field(min_length=1, max_length=50)

    def grounded(self, basis: dict[str, object], market_count: int) -> bool:
        references = re.findall(r"\[(\d+)\]", self.rationale)
        return (
            self.evidence_ids == basis["evidence_ids"]
            and bool(references)
            and all(1 <= int(i) <= market_count for i in references)
        )

    @model_validator(mode="after")
    def check_rubric(self) -> "Content":
        if sum(c.points for c in self.rubric) != 100 or len(
            {c.label for c in self.rubric}
        ) != len(self.rubric):
            raise ValueError("Критерии должны быть уникальными, сумма баллов равна 100")
        return self


class Topic(Strict):
    title: Name
    category: Literal["theory", "practice", "assessment"]
    before: Hours
    after: Hours
    minimum: Hours | None = None
    max_cut: Hours | None = None
    mandatory: bool = False
    protected: bool = False
    priority: Priority = 3


class Proposal(Strict):
    kind: Kind
    content: Content
    outcome_id: UUID | None = None
    qualification: Name | None = None
    qualified: bool = False
    equipped: bool = False
    priority: Priority = 3
    budget: Hours | None
    practice_cap: Hours | None
    topics: list[Topic] = Field(min_length=1, max_length=100)


class Generate(Strict):
    result_id: UUID
    module_id: UUID
    kind: Kind = "practice"
    outcome_id: UUID | None = None
    qualification: Name | None = None
    equipment: list[Name] = Field(default_factory=list, max_length=20)
    replaces: UUID | None = None


class Edit(Strict):
    revision: int
    proposal: Proposal
    optimize: bool = False


class Review(Strict):
    revision: int
    action: Literal[
        "submit", "approve", "reject", "request_changes", "comment", "supersede"
    ]
    comment: str = Field(default="", max_length=2000)


class Assignment(Strict):
    skill_id: UUID
    learning_outcome_id: UUID
    curriculum_version_id: UUID
    evidence_ids: list[UUID]
    scenario_title: str
    scenario_description: str
    learning_objectives: list[str]
    equipment: list[str]
    expected_actions: list[str]
    evaluation_rubric: dict[str, int]
    simulation_template_id: str | None
