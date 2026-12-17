"""Project descendants share a project key to enforce same-project links in PostgreSQL."""

from datetime import date, datetime
from typing import Any
from uuid import UUID

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    MetaData,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    metadata = MetaData(
        schema="qadam",
        naming_convention={
            "ix": "ix_%(table_name)s_%(column_0_N_name)s",
            "uq": "uq_%(table_name)s_%(column_0_N_name)s",
            "pk": "pk_%(table_name)s",
            "fk": "fk_%(table_name)s_%(column_0_N_name)s",
        },
    )


class Audit:
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class Entity(Audit):
    id: Mapped[UUID] = mapped_column(
        primary_key=True, server_default=text("gen_random_uuid()")
    )


class Profile(Audit, Base):
    __tablename__ = "profiles"
    id: Mapped[UUID] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(160))


class College(Entity, Base):
    __tablename__ = "colleges"
    name: Mapped[str]
    region: Mapped[str]


class Member(Audit, Base):
    __tablename__ = "college_members"
    college_id: Mapped[UUID] = mapped_column(
        ForeignKey("colleges.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[UUID] = mapped_column(
        ForeignKey("profiles.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    role: Mapped[str]
    __table_args__ = (
        CheckConstraint("role in ('admin','editor','viewer')", name="member_role"),
    )


class Project(Entity, Base):
    __tablename__ = "projects"
    college_id: Mapped[UUID] = mapped_column(
        ForeignKey("colleges.id", ondelete="CASCADE")
    )
    title: Mapped[str] = mapped_column(String(160))
    description: Mapped[str] = mapped_column(Text, server_default="")
    __table_args__ = (UniqueConstraint("college_id", "title"),)


class Child(Entity):
    project_id: Mapped[UUID] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE"), index=True
    )


def link(field: str, table: str) -> ForeignKeyConstraint:
    return ForeignKeyConstraint(
        [field, "project_id"],
        [table + ".id", table + ".project_id"],
        ondelete="CASCADE",
    )


def reference(field: str, table: str) -> ForeignKeyConstraint:
    return ForeignKeyConstraint(
        [field, "project_id"], [table + ".id", table + ".project_id"]
    )


class Document(Child, Base):
    __tablename__ = "source_documents"
    name: Mapped[str]
    kind: Mapped[str]
    content_hash: Mapped[str]
    original: Mapped[bytes] = mapped_column(deferred=True)
    __table_args__ = (UniqueConstraint("id", "project_id"),)


class Fragment(Child, Base):
    __tablename__ = "document_fragments"
    document_id: Mapped[UUID]
    position: Mapped[int]
    page: Mapped[int | None]
    kind: Mapped[str]
    text: Mapped[str]
    cells: Mapped[list[list[str]] | None] = mapped_column(JSONB)
    __table_args__ = (
        UniqueConstraint("id", "project_id"),
        UniqueConstraint("document_id", "position"),
        link("document_id", "source_documents"),
    )


class Batch(Child, Base):
    __tablename__ = "import_batches"
    kind: Mapped[str]
    name: Mapped[str]
    user_id: Mapped[UUID] = mapped_column(ForeignKey("profiles.id"), index=True)
    document_id: Mapped[UUID | None] = mapped_column(index=True)
    status: Mapped[str] = mapped_column(server_default="pending")
    report: Mapped[dict[str, Any]] = mapped_column(JSONB, server_default="{}")
    payload: Mapped[dict[str, Any]] = mapped_column(
        JSONB, server_default="{}", deferred=True
    )
    message: Mapped[str | None]
    __table_args__ = (
        reference("document_id", "source_documents"),
        CheckConstraint(
            "status in ('pending','processing','review_required','completed','failed')",
            name="batch_state",
        ),
    )


class Vacancy(Child, Base):
    source: Mapped[str] = mapped_column(server_default="manual")
    source_url: Mapped[str | None]
    external_id: Mapped[str | None]
    published_at: Mapped[date | None]
    imported_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    region: Mapped[str | None]
    requirements: Mapped[str | None]
    responsibilities: Mapped[str | None]
    raw_text: Mapped[str | None]
    salary_min: Mapped[int | None]
    salary_max: Mapped[int | None]
    employment_type: Mapped[str | None]
    content_hash: Mapped[str | None]
    source_document_id: Mapped[UUID | None] = mapped_column(index=True)
    is_demo: Mapped[bool] = mapped_column(server_default="false")
    import_status: Mapped[str] = mapped_column(server_default="completed")
    source_version: Mapped[str | None]

    __tablename__ = "vacancies"
    title: Mapped[str] = mapped_column(String(160))
    employer: Mapped[str] = mapped_column(String(160))
    city: Mapped[str | None] = mapped_column(String(100))
    experience: Mapped[str | None]
    description: Mapped[str] = mapped_column(Text, server_default="")
    __table_args__ = (
        UniqueConstraint("id", "project_id"),
        UniqueConstraint("project_id", "source", "external_id"),
        UniqueConstraint("project_id", "source_url"),
        UniqueConstraint("project_id", "content_hash"),
        reference("source_document_id", "source_documents"),
        CheckConstraint(
            "salary_min >= 0 and salary_max >= 0 and salary_min <= salary_max",
            name="salary_range",
        ),
        CheckConstraint(
            "experience in ('none','junior','middle','senior')",
            name="vacancy_experience",
        ),
    )


class Program(Child, Base):
    qualification: Mapped[str | None]
    total_hours: Mapped[int | None]
    source_document_id: Mapped[UUID | None] = mapped_column(index=True)
    source_version: Mapped[str | None]
    __tablename__ = "programs"
    title: Mapped[str] = mapped_column(String(160))
    code: Mapped[str | None] = mapped_column(String(32))
    description: Mapped[str] = mapped_column(Text, server_default="")
    __table_args__ = (
        UniqueConstraint("id", "project_id"),
        UniqueConstraint("project_id", "code"),
        reference("source_document_id", "source_documents"),
    )


class Module(Child, Base):
    code: Mapped[str | None]
    position: Mapped[int] = mapped_column(server_default="0")
    evidence_fragment_id: Mapped[UUID | None] = mapped_column(index=True)
    source_version: Mapped[str | None]
    description: Mapped[str | None]
    total_hours: Mapped[int | None]
    theory_hours: Mapped[int | None]
    practice_hours: Mapped[int | None]
    assessment_hours: Mapped[int | None]
    __tablename__ = "modules"
    program_id: Mapped[UUID] = mapped_column(index=True)
    title: Mapped[str]
    __table_args__ = (
        UniqueConstraint("id", "project_id"),
        reference("evidence_fragment_id", "document_fragments"),
        link("program_id", "programs"),
    )


class Outcome(Child, Base):
    code: Mapped[str | None]
    position: Mapped[int] = mapped_column(server_default="0")
    evidence_fragment_id: Mapped[UUID | None] = mapped_column(index=True)
    source_version: Mapped[str | None]
    assessment_criteria: Mapped[str | None]
    practical_tasks: Mapped[str | None]
    __tablename__ = "learning_outcomes"
    module_id: Mapped[UUID] = mapped_column(index=True)
    description: Mapped[str]
    __table_args__ = (
        UniqueConstraint("id", "project_id"),
        reference("evidence_fragment_id", "document_fragments"),
        link("module_id", "modules"),
    )


class Skill(Child, Base):
    __tablename__ = "skills"
    name: Mapped[str]
    __table_args__ = (
        UniqueConstraint("id", "project_id"),
        UniqueConstraint("project_id", "name"),
    )


class VacancySkill(Audit, Base):
    evidence_fragment_id: Mapped[UUID | None] = mapped_column(index=True)
    coverage: Mapped[float | None]
    expert_confirmed: Mapped[bool | None]
    is_stale: Mapped[bool] = mapped_column(server_default="false")
    __tablename__ = "vacancy_skills"
    project_id: Mapped[UUID] = mapped_column(index=True)
    vacancy_id: Mapped[UUID] = mapped_column(primary_key=True)
    skill_id: Mapped[UUID] = mapped_column(primary_key=True, index=True)
    __table_args__ = (
        reference("evidence_fragment_id", "document_fragments"),
        link("vacancy_id", "vacancies"),
        link("skill_id", "skills"),
    )


class OutcomeSkill(Audit, Base):
    evidence_fragment_id: Mapped[UUID | None] = mapped_column(index=True)
    coverage: Mapped[float | None]
    expert_confirmed: Mapped[bool | None]
    is_stale: Mapped[bool] = mapped_column(server_default="false")
    __tablename__ = "outcome_skills"
    project_id: Mapped[UUID] = mapped_column(index=True)
    outcome_id: Mapped[UUID] = mapped_column(primary_key=True)
    skill_id: Mapped[UUID] = mapped_column(primary_key=True, index=True)
    __table_args__ = (
        reference("evidence_fragment_id", "document_fragments"),
        link("outcome_id", "learning_outcomes"),
        link("skill_id", "skills"),
    )


class Version(Child, Base):
    __tablename__ = "curriculum_versions"
    program_id: Mapped[UUID]
    number: Mapped[int]
    __table_args__ = (
        link("program_id", "programs"),
        UniqueConstraint("program_id", "number"),
        CheckConstraint("number>0", name="positive_version"),
    )


class Change(Entity, Base):
    __tablename__ = "curriculum_changes"
    version_id: Mapped[UUID] = mapped_column(
        ForeignKey("curriculum_versions.id", ondelete="CASCADE"), index=True
    )
    description: Mapped[str]


class Interview(Child, Base):
    __tablename__ = "interview_sessions"
    user_id: Mapped[UUID] = mapped_column(ForeignKey("profiles.id"), index=True)


class Assessment(Entity, Base):
    __tablename__ = "assessment_results"
    session_id: Mapped[UUID] = mapped_column(
        ForeignKey("interview_sessions.id", ondelete="CASCADE"), index=True
    )
    score: Mapped[int]
    __table_args__ = (CheckConstraint("score between 0 and 100", name="score_range"),)
