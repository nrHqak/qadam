from datetime import datetime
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
    city: str = Field(min_length=1, max_length=100)
    employer: str = Field(min_length=1, max_length=160)
    experience: Literal["none", "junior", "middle", "senior"]


class VacancyOut(VacancyIn, Record):
    project_id: UUID


class ProgramIn(Input):
    code: str = Field(min_length=1, max_length=32)


class ProgramOut(ProgramIn, Record):
    project_id: UUID


class CollegeOut(BaseModel):
    id: UUID
    name: str
    region: str
    role: Literal["admin", "editor", "viewer"]


class Account(BaseModel):
    id: UUID
    name: str
    colleges: list[CollegeOut]
    demo: bool
