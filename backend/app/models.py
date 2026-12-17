"""Project descendants share a project key to enforce same-project links in PostgreSQL."""

from datetime import datetime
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


class Vacancy(Child, Base):
    __tablename__ = "vacancies"
    title: Mapped[str] = mapped_column(String(160))
    employer: Mapped[str] = mapped_column(String(160))
    city: Mapped[str] = mapped_column(String(100))
    experience: Mapped[str]
    description: Mapped[str] = mapped_column(Text, server_default="")
    __table_args__ = (
        UniqueConstraint("id", "project_id"),
        CheckConstraint(
            "experience in ('none','junior','middle','senior')",
            name="vacancy_experience",
        ),
    )


class Program(Child, Base):
    __tablename__ = "programs"
    title: Mapped[str] = mapped_column(String(160))
    code: Mapped[str] = mapped_column(String(32))
    description: Mapped[str] = mapped_column(Text, server_default="")
    __table_args__ = (
        UniqueConstraint("id", "project_id"),
        UniqueConstraint("project_id", "code"),
    )


class Module(Child, Base):
    __tablename__ = "modules"
    program_id: Mapped[UUID] = mapped_column(index=True)
    title: Mapped[str]
    __table_args__ = (
        UniqueConstraint("id", "project_id"),
        link("program_id", "programs"),
    )


class Outcome(Child, Base):
    __tablename__ = "learning_outcomes"
    module_id: Mapped[UUID] = mapped_column(index=True)
    description: Mapped[str]
    __table_args__ = (
        UniqueConstraint("id", "project_id"),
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
    __tablename__ = "vacancy_skills"
    project_id: Mapped[UUID] = mapped_column(index=True)
    vacancy_id: Mapped[UUID] = mapped_column(primary_key=True)
    skill_id: Mapped[UUID] = mapped_column(primary_key=True, index=True)
    __table_args__ = (link("vacancy_id", "vacancies"), link("skill_id", "skills"))


class OutcomeSkill(Audit, Base):
    __tablename__ = "outcome_skills"
    project_id: Mapped[UUID] = mapped_column(index=True)
    outcome_id: Mapped[UUID] = mapped_column(primary_key=True)
    skill_id: Mapped[UUID] = mapped_column(primary_key=True, index=True)
    __table_args__ = (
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
