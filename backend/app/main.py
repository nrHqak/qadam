import json
import logging
import time
from uuid import uuid4

from fastapi import APIRouter, FastAPI, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError, OperationalError
from starlette.exceptions import HTTPException
from starlette.middleware.base import RequestResponseEndpoint

from .analytics import router as analytics
from .config import settings
from .curriculum import router as curriculum
from .db import DB
from .imports import router as imports
from .interviews import router as interviews
from .programs import router as programs
from .projects import router as projects
from .skills import router as skills
from .vacancies import router as vacancies

app = FastAPI(title="Qadam", version="0.5.0")
api = APIRouter(prefix="/api/v1")
log = logging.getLogger("qadam")
log.setLevel(logging.INFO)
log.addHandler(logging.StreamHandler())
log.propagate = False


def error(status: int, message: str) -> JSONResponse:
    return JSONResponse({"detail": message}, status_code=status)


@app.exception_handler(HTTPException)
async def http_error(request: Request, exc: HTTPException) -> JSONResponse:
    return error(exc.status_code, str(exc.detail))


@app.exception_handler(RequestValidationError)
async def invalid(request: Request, exc: RequestValidationError) -> JSONResponse:
    if any("Сумма часов" in item["msg"] for item in exc.errors()):
        return error(422, "Сумма часов превышает объём модуля")
    return error(422, "Проверьте формат и длину полей")


@app.exception_handler(IntegrityError)
async def conflict(request: Request, exc: IntegrityError) -> JSONResponse:
    return error(409, "Запись уже существует или связана с другими данными")


@app.exception_handler(OperationalError)
async def unavailable(request: Request, exc: OperationalError) -> JSONResponse:
    return error(503, "База данных недоступна")


@app.middleware("http")
async def observe(request: Request, call_next: RequestResponseEndpoint) -> Response:
    length = request.headers.get("content-length", "")
    if length.isdigit() and int(length) > 11 * 1024 * 1024:
        return error(413, "Размер запроса превышает 11 МБ")
    start = time.perf_counter()
    rid = str(uuid4())
    failure = None
    try:
        response = await call_next(request)
    except Exception as exc:  # noqa: BLE001 - API error boundary
        failure = type(exc).__name__
        response = error(500, "Внутренняя ошибка сервера")
    response.headers["X-Request-ID"] = rid
    log.info(
        json.dumps(
            {
                "request_id": rid,
                "method": request.method,
                "path": request.url.path,
                "status": response.status_code,
                "ms": round(1000 * (time.perf_counter() - start)),
                "error": failure,
            }
        )
    )
    return response


app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
    expose_headers=["X-Request-ID"],
)


@api.get("/health")
def health(db: DB) -> dict[str, str]:
    db.execute(text("select 1"))
    return {"status": "ok"}


for module in (
    imports,
    projects,
    vacancies,
    programs,
    skills,
    analytics,
    curriculum,
    interviews,
):
    api.include_router(module.router)
app.include_router(api)
