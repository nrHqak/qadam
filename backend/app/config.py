from typing import Literal

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import make_url

LOCAL_MODEL = "qadam-rules-v1.1"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env")
    database_url: str = "postgresql+psycopg://localhost/qadam"
    cors_origins: list[str] = ["http://localhost:3000", "http://127.0.0.1:3000"]
    auth_mode: Literal["demo", "supabase"] = "supabase"
    supabase_url: str = ""
    ai_provider: Literal["local", "mock", "openai", "compatible"] = "local"
    ai_model: str = LOCAL_MODEL
    ai_api_key: SecretStr = SecretStr("")
    ai_base_url: str = ""
    ai_embedding_dir: str = ""

    @property
    def effective_model(self) -> str:
        return LOCAL_MODEL if self.ai_provider == "local" else self.ai_model

    def model_post_init(self, context: object) -> None:
        url = make_url(self.database_url)
        if self.auth_mode == "demo" and (
            url.host not in {None, "localhost", "127.0.0.1", "db"}
            or any(
                key != "port" and not (key == "host" and str(value).startswith("/"))
                for key, value in url.query.items()
            )
        ):
            raise ValueError("Demo requires a local database")


settings = Settings()
