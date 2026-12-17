from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import make_url


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env")
    database_url: str = "postgresql+psycopg://localhost/qadam"
    cors_origins: list[str] = ["http://localhost:3000", "http://127.0.0.1:3000"]
    auth_mode: Literal["demo", "supabase"] = "supabase"
    supabase_url: str = ""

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
