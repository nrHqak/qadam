"""Restrict the private API schema and update timestamps even on SQL edits."""

from alembic import op

revision = "d52a9a766a7b"
down_revision = "8bd22a85ecd2"

TABLES = (
    "colleges",
    "profiles",
    "college_members",
    "projects",
    "vacancies",
    "programs",
    "skills",
    "modules",
    "learning_outcomes",
    "vacancy_skills",
    "outcome_skills",
    "curriculum_versions",
    "curriculum_changes",
    "interview_sessions",
    "assessment_results",
)


def upgrade() -> None:
    op.execute("""
        CREATE FUNCTION qadam.touch_updated_at() RETURNS trigger
        LANGUAGE plpgsql SET search_path = '' AS $$
        BEGIN
          NEW.updated_at := now();
          RETURN NEW;
        END;
        $$
    """)
    for table in TABLES:
        # Only the backend owner accesses this private schema. No Data API policies.
        op.execute(f"ALTER TABLE qadam.{table} ENABLE ROW LEVEL SECURITY")
        op.execute(f"""CREATE TRIGGER update_timestamp BEFORE UPDATE ON qadam.{table}
            FOR EACH ROW EXECUTE FUNCTION qadam.touch_updated_at()""")


def downgrade() -> None:
    for table in TABLES:
        op.execute(f"DROP TRIGGER update_timestamp ON qadam.{table}")
        op.execute(f"ALTER TABLE qadam.{table} DISABLE ROW LEVEL SECURITY")
    op.execute("DROP FUNCTION qadam.touch_updated_at()")
