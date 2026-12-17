from time import time
from unittest.mock import patch
from uuid import uuid4

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth.dependencies import DEMO_USER, identity, verify
from app.db import engine, session
from app.main import app
from app.models import College, Member, Project, Skill, Vacancy, VacancySkill
from app.seed import DEMO_COLLEGE, seed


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


def test_crud(client, db):
    assert client.get("health").json() == {"status": "ok"}
    assert client.get("me").json()["colleges"][0]["role"] == "admin"
    seed(db)
    assert (
        db.scalar(select(func.count()).select_from(College).filter_by(id=DEMO_COLLEGE))
        == 1
    )
    demo = client.get("projects").json()[0]
    assert client.get(f"projects/{demo['id']}/catalog").json()["skills"]
    result = client.post(
        "projects", json={"title": "Test", "college_id": str(DEMO_COLLEGE)}
    )
    assert result.status_code == 201, result.text
    path = "projects/" + result.json()["id"]
    assert client.get(path).json()["title"] == "Test"
    assert client.put(path, json={"title": "Renamed"}).json()["title"] == "Renamed"
    for name, fields in [
        ("vacancies", {"employer": "Demo", "city": "Test", "experience": "none"}),
        ("programs", {"code": "123"}),
    ]:
        route = path + "/" + name
        assert client.get(route).json() == []
        body = dict(title="Test", **fields)
        assert (
            client.post(route, json={**body, "project_id": demo["id"]}).status_code
            == 422
        )
        response = client.post(route, json=body)
        assert response.status_code == 201, response.text
        item = route + "/" + response.json()["id"]
        assert client.get(item).json()["title"] == "Test"
        assert (
            client.get(item.replace(path, "projects/" + demo["id"])).status_code == 404
        )
        assert (
            client.put(item, json={**body, "title": "Updated"}).json()["title"]
            == "Updated"
        )
        assert client.delete(item).status_code == 204
        assert client.get(item).status_code == 404
    assert client.delete(path).status_code == 204
    assert client.get(path).status_code == 404


def test_isolation(client, db):
    college = College(name="Other", region="West")
    db.add(college)
    db.flush()
    project = Project(title="Secret", college_id=college.id)
    db.add(project)
    db.flush()
    job = Vacancy(
        project_id=project.id, title="X", experience="none", employer="X", city="X"
    )
    db.add(job)
    db.commit()
    path = f"projects/{project.id}"
    assert all(p["id"] != str(project.id) for p in client.get("projects").json())
    assert (
        client.post(
            "projects", json={"college_id": str(college.id), "title": "X"}
        ).status_code
        == 404
    )
    assert client.get(path + "/catalog").status_code == 404
    assert client.get(path + "/programs").status_code == 404
    assert client.delete(path + f"/vacancies/{job.id}").status_code == 404
    assert client.put(path, json={"title": "X"}).status_code == 404
    skill = db.scalar(select(Skill).where(Skill.project_id != project.id))
    db.add(VacancySkill(vacancy_id=job.id, project_id=project.id, skill_id=skill.id))
    with pytest.raises(IntegrityError):
        db.flush()
    db.rollback()


def test_roles(client, db):
    path = "projects/" + client.get("projects").json()[0]["id"]
    member = db.get(Member, (DEMO_COLLEGE, DEMO_USER))
    member.role = "viewer"
    db.commit()
    assert client.get(path).status_code == 200
    assert client.put(path, json={"title": "X"}).status_code == 403
    assert (
        client.post(path + "/programs", json={"title": "X", "code": "123"}).status_code
        == 403
    )
    member.role = "editor"
    db.commit()
    assert client.put(path, json={"title": "X"}).status_code == 200
    assert client.delete(path).status_code == 403


def test_jwt():
    key = ec.generate_private_key(ec.SECP256R1())
    user = uuid4()
    issuer = "https://example.test/auth/v1"
    claims = {
        "iss": issuer,
        "sub": str(user),
        "role": "authenticated",
        "aud": "authenticated",
        "iat": int(time()),
        "exp": int(time()) + 60,
    }

    def sign(payload, private=key):
        return jwt.encode(payload, private, algorithm="ES256", headers={"kid": "local"})

    with patch("app.auth.dependencies.keys") as keys:
        keys.return_value.get_signing_key_from_jwt.return_value = jwt.PyJWK.from_json(
            jwt.algorithms.ECAlgorithm.to_jwk(key.public_key())
        )
        assert verify(sign(claims), issuer) == user
        for token in [
            sign({**claims, **diff})
            for diff in (
                {"exp": 1},
                {"aud": "x"},
                {"iss": "x"},
                {"role": "service_role"},
                {"sub": "x"},
            )
        ] + [sign(claims, ec.generate_private_key(ec.SECP256R1())), "invalid"]:
            with pytest.raises(HTTPException) as error:
                verify(token, issuer)
            assert error.value.status_code == 401


def test_auth_boundary_and_cors(monkeypatch):
    from app.config import settings

    monkeypatch.setattr(settings, "auth_mode", "supabase")
    monkeypatch.setattr(settings, "supabase_url", "https://example.test")
    with TestClient(app) as client:
        for headers in ({}, {"Authorization": "Bearer invalid"}):
            result = client.get("/api/v1/projects", headers=headers)
            assert result.status_code == 401
            assert "detail" in result.json()
            assert "x-request-id" in result.headers
        for origin, status in (
            (settings.cors_origins[0], 200),
            ("https://other.test", 400),
        ):
            response = client.options(
                "/api/v1/projects",
                headers={"Origin": origin, "Access-Control-Request-Method": "POST"},
            )
            assert response.status_code == status
