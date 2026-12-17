from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class Strict(BaseModel):
    model_config = ConfigDict(
        extra="forbid", str_strip_whitespace=True, allow_inf_nan=False
    )


class Snippet(Strict):
    id: UUID
    text: str
    role: str
    location: str
    original: bool


class Citation(Strict):
    fragment_id: UUID
    quote: str = Field(min_length=1, max_length=900)


class Finding(Strict):
    name: str = Field(min_length=1, max_length=180)
    action: str = Field(min_length=1, max_length=60)
    object: str = Field(min_length=1, max_length=140)
    category: Literal[
        "hard", "soft", "tool", "certificate", "experience", "qualification"
    ]
    requirement_type: Literal["required", "preferred"]
    evidence: Citation


class Extraction(Strict):
    skills: list[Finding] = Field(max_length=100)


class Verdict(Strict):
    related: bool
    explanation: str = Field(min_length=1, max_length=500)
