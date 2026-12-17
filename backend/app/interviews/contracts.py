from typing import Literal
from uuid import UUID

from pydantic import Field

from app.ai.contracts import Strict
from app.simulation.plc import Zone


class Config(Strict):
    title: str = Field(min_length=1, max_length=500)
    skill: str
    program: str | None
    module: str | None
    level: Literal["basic", "advanced"]
    template: Literal["plc_conveyor_diagnostics"] | None
    task: str
    objectives: list[str]
    sources: list[dict[str, str | None]]
    criteria: list[str]
    demo: bool
    skill_id: UUID | None
    outcome_id: UUID | None
    evidence_ids: list[UUID]
    module_id: UUID | None
    version: int | None
    analysis_id: UUID | None


class Create(Strict):
    version_id: UUID | None = None
    index: int = Field(0, ge=0)
    student_id: UUID | None = None
    level: Literal["basic", "advanced"] = "basic"
    demo: bool = False


class Mutation(Strict):
    revision: int = Field(ge=0, strict=True)


class Event(Mutation):
    request_id: UUID
    action: Literal["inspect", "start", "monitor", "measure", "compare"]
    component: Literal["B1", "I0.0", "Q0.0", "PLC", "M1", "BELT", "START"]


class Answer(Mutation):
    text: str = Field(min_length=1, max_length=3000)
    intent: Literal["begin", "answer", "conclude", "diagnose"] = "answer"
    zone: Zone | None = None
    event_ids: list[UUID] = Field(default_factory=list, max_length=20)


class Finish(Mutation):
    text: str = Field(min_length=1, max_length=3000)
    zone: Zone | None = None
    event_ids: list[UUID] = Field(default_factory=list, max_length=20)


class Hint(Mutation):
    level: Literal[1, 2, 3]


class Question(Strict):
    message: str
    phase: str
    question_type: str
    hint_level: int
    referenced_event_ids: list[str]
    suggested_actions: list[str]


class Reason(Strict):
    points: int = Field(ge=0, le=25, strict=True)
    message_id: str
    quote: str = Field(min_length=6, max_length=600)
    feedback: str = Field(min_length=1, max_length=800)


class Grade(Strict):
    points: int = Field(ge=0, le=25, strict=True)
    note: str = Field(min_length=1, max_length=1500)
