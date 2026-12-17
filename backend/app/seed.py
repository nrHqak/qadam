"""Synthetic fixture. No scrape, import or affiliation with any employer."""

import json
from datetime import datetime, timedelta, timezone
from pathlib import Path
from uuid import UUID

from sqlalchemy.orm import Session

from .auth.dependencies import DEMO_USER
from .config import settings
from .db import engine
from .models import (
    College,
    Member,
    Module,
    Profile,
    Program,
    Project,
    Skill,
    Vacancy,
    VacancySkill,
)

DEMO_COLLEGE = UUID("00000000-0000-4000-8000-000000000002")


def seed(db: Session) -> None:
    if db.get(College, DEMO_COLLEGE):
        return
    data = json.loads(
        (Path(__file__).resolve().parents[2] / "data/demo.json").read_text()
    )
    db.add_all(
        [
            College(id=DEMO_COLLEGE, name=data["college"], region=data["region"]),
            Profile(id=DEMO_USER, name="Айдана Садыкова"),
        ]
    )
    db.flush()
    db.add(Member(user_id=DEMO_USER, college_id=DEMO_COLLEGE, role="admin"))
    project = Project(
        college_id=DEMO_COLLEGE,
        title=data["project"],
        description="Демонстрационный проект. Все вакансии вымышлены.",
    )
    db.add(project)
    db.flush()
    pid = project.id
    skills = [Skill(name=name, project_id=pid) for name in data["skills"]]
    program = Program(code="07140100", title=data["program"], project_id=pid)
    db.add_all([program, *skills])
    db.flush()
    db.add_all(
        Module(project_id=pid, program_id=program.id, title=name)
        for name in data["modules"]
    )
    now = datetime.now(timezone(timedelta(hours=5)))
    n = 0
    for day, count in enumerate(reversed(data["daily"])):
        for slot in range(count):
            title, experience, indices = data["jobs"][n % len(data["jobs"])]
            created = now - timedelta(days=day, seconds=slot)
            job = Vacancy(
                is_demo=True,
                source="demo",
                region=data["region"],
                project_id=pid,
                title=title,
                experience=experience,
                created_at=created,
                updated_at=created,
                employer=data["employers"][n % len(data["employers"])],
                city="Кульсары" if n % 5 == 2 else "Атырау",
                description="Демонстрационная вакансия. Работа с системами промышленной автоматизации.",
            )
            db.add(job)
            db.flush()
            db.add_all(
                VacancySkill(project_id=pid, vacancy_id=job.id, skill_id=skills[i].id)
                for i in indices
            )
            n += 1


if __name__ == "__main__":
    if settings.auth_mode != "demo":
        raise SystemExit("Set AUTH_MODE=demo only for a local demo database")
    with Session(engine) as db, db.begin():
        seed(db)
