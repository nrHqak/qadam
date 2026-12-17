from datetime import date, datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    title: str = Field(min_length=1, max_length=160)
    description: str = Field(default="", max_length=5000)


class Record(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    created_at: datetime
    updated_at: datetime


class NewProject(Input):
    college_id: UUID


class ProjectOut(NewProject, Record):
    pass


class VacancyIn(Input):
    qualification: str | None = Field(default=None, max_length=180)
    city: str | None = Field(default=None, max_length=100)
    region: str | None = Field(default=None, max_length=150)
    source: str = Field(default="manual", min_length=1, max_length=80)
    source_url: str | None = Field(default=None, max_length=1500)
    external_id: str | None = Field(default=None, max_length=200)
    published_at: date | None = None
    requirements: str | None = Field(default=None, max_length=50000)
    responsibilities: str | None = Field(default=None, max_length=50000)
    raw_text: str | None = Field(default=None, max_length=100000)
    salary_min: int | None = Field(default=None, ge=0, le=2147483647)
    salary_max: int | None = Field(default=None, ge=0, le=2147483647)
    employment_type: str | None = Field(default=None, max_length=200)
    employer: str = Field(min_length=1, max_length=160)
    experience: Literal["none", "junior", "middle", "senior"] | None = None


class VacancyOut(VacancyIn, Record):
    imported_at: datetime | None
    content_hash: str | None
    is_demo: bool
    import_status: str
    source_document_id: UUID | None
    source_version: str | None
    project_id: UUID


class ProgramIn(Input):
    code: str | None = Field(default=None, max_length=32)
    qualification: str | None = Field(default=None, max_length=500)
    total_hours: int | None = Field(default=None, ge=0, le=1000000)


class ProgramOut(ProgramIn, Record):
    source_document_id: UUID | None
    source_version: str | None
    project_id: UUID


class CollegeOut(BaseModel):
    id: UUID
    name: str
    region: str
    role: Literal["admin", "editor", "viewer", "student"]


class Account(BaseModel):
    id: UUID
    name: str
    colleges: list[CollegeOut]
    demo: bool
