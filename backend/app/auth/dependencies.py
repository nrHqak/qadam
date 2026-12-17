from functools import lru_cache
from typing import Annotated
from uuid import UUID

import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select

from app.config import settings
from app.db import DB
from app.models import Member, Project

DEMO_USER = UUID("00000000-0000-4000-8000-000000000001")


@lru_cache
def keys(issuer: str) -> jwt.PyJWKClient:
    return jwt.PyJWKClient(f"{issuer}/.well-known/jwks.json", timeout=5)


def verify(token: str, issuer: str) -> UUID:
    try:
        header = jwt.get_unverified_header(token)
        if header.get("alg") not in ("ES256", "RS256") or not isinstance(
            header.get("kid"), str
        ):
            raise jwt.InvalidTokenError()
        key = keys(issuer).get_signing_key_from_jwt(token)
        claims = jwt.decode(
            token,
            key,
            algorithms=["ES256", "RS256"],
            audience="authenticated",
            issuer=issuer,
            options={"require": ["sub", "exp", "iat", "role"]},
        )
        if claims["role"] != "authenticated" or claims.get("is_anonymous"):
            raise jwt.InvalidTokenError()
        return UUID(claims["sub"])
    except jwt.PyJWKClientConnectionError as exc:
        raise HTTPException(503, "Сервис авторизации недоступен") from exc
    except (jwt.PyJWTError, ValueError, TypeError, AttributeError) as exc:
        raise HTTPException(401, "Недействительный токен") from exc


def identity(
    credentials: Annotated[
        HTTPAuthorizationCredentials | None, Depends(HTTPBearer(auto_error=False))
    ],
) -> UUID:
    if settings.auth_mode == "demo":
        return DEMO_USER
    if not credentials:
        raise HTTPException(401, "Требуется вход")
    if not settings.supabase_url.startswith("https://"):
        raise HTTPException(503, "Не настроена авторизация")
    return verify(
        credentials.credentials, settings.supabase_url.rstrip("/") + "/auth/v1"
    )


User = Annotated[UUID, Depends(identity)]


def authorize(member: Member | None, write: bool = False, admin: bool = False) -> None:
    if member is None or member.role == "student":
        raise HTTPException(404, "Объект не найден")
    if (admin and member.role != "admin") or (write and member.role == "viewer"):
        raise HTTPException(403, "Недостаточно прав")


def get_project(
    project_id: UUID, db: DB, user: User, *, write: bool = False, admin: bool = False
) -> Project:
    row = db.execute(
        select(Project, Member)
        .join(Member, Member.college_id == Project.college_id)
        .where(Project.id == project_id, Member.user_id == user)
    ).first()
    if row is None:
        raise HTTPException(404, "Проект не найден")
    authorize(row[1], write, admin)
    project: Project = row[0]
    return project
