from alembic import context
from sqlalchemy import create_engine

from app.config import settings
from app.models import Base

engine = create_engine(
    settings.database_url, connect_args={"options": "-csearch_path=public"}
)

with engine.connect() as connection:
    connection.exec_driver_sql("CREATE SCHEMA IF NOT EXISTS qadam")
    connection.commit()
    context.configure(
        connection=connection,
        target_metadata=Base.metadata,
        version_table_schema="qadam",
        include_schemas=True,
        include_name=lambda name, kind, parents: kind != "schema" or name == "qadam",
        compare_server_default=True,
    )
    with context.begin_transaction():
        context.run_migrations()
