import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.auth.dependencies import DEMO_USER, identity
from app.db import engine, session
from app.main import app
from app.seed import seed


@pytest.fixture
def db():
    with engine.connect() as conn, conn.begin() as txn:
        with Session(conn, join_transaction_mode="create_savepoint") as db:
            seed(db)
            db.commit()
            yield db
        txn.rollback()


@pytest.fixture
def client(db):
    app.dependency_overrides[identity] = lambda: DEMO_USER
    app.dependency_overrides[session] = lambda: db
    try:
        with TestClient(app, base_url="http://testserver/api/v1/") as client:
            yield client
    finally:
        app.dependency_overrides.clear()
