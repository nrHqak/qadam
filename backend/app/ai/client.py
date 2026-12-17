import json
import logging
import time
from collections.abc import Callable
from typing import Any, TypeVar
from uuid import UUID

import httpx
from pydantic import BaseModel, ValidationError
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.config import settings
from app.imports.jobs import digest
from app.models import AICache
from app.skills.taxonomy import extract_local, verify_pair

from . import prompts
from .contracts import Extraction, Finding, Snippet, Verdict

T = TypeVar("T", bound=BaseModel)
log = logging.getLogger("qadam.ai")


class ProviderError(Exception):
    pass


class AIClient:
    def __init__(
        self,
        db: Session,
        project_id: UUID,
        *,
        mock: Callable[[str, dict[str, Any]], dict[str, Any]] | None = None,
    ):
        self.db, self.pid = db, project_id
        self.model = settings.effective_model
        self.provider = settings.ai_provider
        self.mock = mock
        self.usage = {"requests": 0, "tokens": 0, "errors": 0, "cache_hits": 0}

    def remote(
        self, system: str, payload: dict[str, Any], schema: type[BaseModel]
    ) -> dict[str, Any]:
        key = settings.ai_api_key.get_secret_value()
        base = (
            "https://api.openai.com/v1"
            if self.provider == "openai"
            else settings.ai_base_url.rstrip("/")
        )
        if not key or not base.startswith(
            ("https://", "http://localhost:", "http://127.0.0.1:")
        ):
            raise ProviderError("Проверьте AI_API_KEY и адрес провайдера.")
        request = {
            "model": self.model,
            "response_format": {"type": "json_object"},
            "messages": [
                {
                    "role": "system",
                    "content": prompts.SAFETY
                    + "\n"
                    + system
                    + "\nJSON schema: "
                    + json.dumps(schema.model_json_schema()),
                },
                {"role": "user", "content": json.dumps(payload, ensure_ascii=False)},
            ],
        }
        if system in (prompts.CURRICULUM, prompts.INTERVIEW, prompts.ARGUMENT):
            request["response_format"] = {
                "type": "json_schema",
                "json_schema": {
                    "name": schema.__name__,
                    "strict": True,
                    "schema": schema.model_json_schema(),
                },
            }
        response = httpx.post(
            base + "/chat/completions",
            headers={"Authorization": "Bearer " + key},
            json=request,
            timeout=httpx.Timeout(
                8 if system in (prompts.INTERVIEW, prompts.ARGUMENT) else 35, connect=5
            ),
            follow_redirects=False,
        )
        response.raise_for_status()
        data = response.json()
        self.usage["tokens"] += int((data.get("usage") or {}).get("total_tokens") or 0)
        content = data["choices"][0]["message"]["content"]
        return dict(json.loads(content))

    def call(
        self,
        task: str,
        system: str,
        payload: dict[str, Any],
        schema: type[T],
        fallback: Callable[[], T],
    ) -> T:
        cache_key = digest(
            [
                self.provider,
                self.model,
                settings.ai_base_url,
                prompts.VERSION,
                prompts.SAFETY,
                task,
                system,
                schema.model_json_schema(),
                payload,
            ]
        )
        cached = self.db.scalar(
            select(AICache.value).where(
                AICache.project_id == self.pid, AICache.key == cache_key
            )
        )
        if cached is not None:
            try:
                result = schema.model_validate(cached)
                self.usage["cache_hits"] += 1
                return result
            except ValidationError:
                pass
        for attempt in range(3):
            self.usage["requests"] += 1
            delay = 0.5 * (2**attempt)
            try:
                if self.provider == "local":
                    result = fallback()
                elif self.provider == "mock":
                    result = (
                        schema.model_validate(self.mock(task, payload))
                        if self.mock
                        else fallback()
                    )
                else:
                    result = schema.model_validate(self.remote(system, payload, schema))
                break
            except (
                httpx.HTTPError,
                ValueError,
                IndexError,
                KeyError,
                TypeError,
                AttributeError,
                ProviderError,
            ) as exc:
                self.usage["errors"] += 1
                fatal = isinstance(exc, ProviderError)
                if isinstance(exc, httpx.HTTPStatusError):
                    status = exc.response.status_code
                    fatal = status < 500 and status not in (408, 429)
                    retry = exc.response.headers.get("Retry-After", "")
                    if retry.isdigit():
                        delay = float(retry)
                        fatal = fatal or delay > 10
                if fatal or attempt == 2:
                    raise ProviderError(
                        "AI-провайдер недоступен или вернул некорректный ответ. Проверьте настройки и повторите запуск."
                    ) from None
                time.sleep(delay)
            finally:
                log.info(
                    json.dumps(
                        {
                            "event": "ai",
                            "task": task,
                            "provider": self.provider,
                            "model": self.model,
                            **self.usage,
                        }
                    )
                )
        if isinstance(result, Extraction) and any(
            not any(
                str(item.evidence.fragment_id) == part["id"]
                and item.evidence.quote in part["text"]
                for part in payload["fragments"]
            )
            for item in result.skills
        ):
            return result
        value = result.model_dump(mode="json")
        statement = insert(AICache).values(
            project_id=self.pid, key=cache_key, value=value
        )
        self.db.execute(
            statement.on_conflict_do_update(
                index_elements=["project_id", "key"], set_={"value": value}
            )
        )
        return result

    def extract(self, parts: list[Snippet], kind: str) -> Extraction:
        return self.call(
            "extract",
            prompts.EXTRACT,
            {"type": kind, "fragments": [p.model_dump(mode="json") for p in parts]},
            Extraction,
            lambda: extract_local(parts),
        )

    def verify(self, a: Finding, b: Finding) -> Verdict:
        return self.call(
            "verify",
            prompts.VERIFY,
            {
                "market": a.model_dump(mode="json"),
                "curriculum": b.model_dump(mode="json"),
            },
            Verdict,
            lambda: verify_pair(a, b),
        )
