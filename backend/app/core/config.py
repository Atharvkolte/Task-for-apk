import os
from typing import Literal

from pydantic import SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import make_url


class Settings(BaseSettings):
    model_config = SettingsConfigDict(hide_input_in_errors=True)
    environment: Literal["development", "test", "production"] = "development"
    jwt_secret_key: SecretStr
    database_url: SecretStr
    direct_database_url: SecretStr
    allowed_origins: list[str] = ["http://localhost:5173", "https://localhost"]

    @model_validator(mode="after")
    def validate_targets(self):
        if len(self.jwt_secret_key.get_secret_value()) < 32:
            raise ValueError("JWT_SECRET_KEY requires at least 32 random bytes")
        runtime, direct = [
            make_url(value.get_secret_value())
            for value in (self.database_url, self.direct_database_url)
        ]
        for url in (runtime, direct):
            if (
                url.get_backend_name() != "postgresql"
                or not url.host
                or not url.database
            ):
                raise ValueError("A PostgreSQL URL is required")
        if "-pooler." in direct.host or (
            runtime.host.replace("-pooler.", "."),
            runtime.database,
        ) != (direct.host, direct.database):
            raise ValueError("Use a matching direct migration endpoint")
        if "*" in self.allowed_origins:
            raise ValueError("Explicit origins required")
        if (
            self.environment == "production"
            and "allowed_origins" not in self.model_fields_set
        ):
            raise ValueError("Set ALLOWED_ORIGINS in production")
        return self


def settings():
    environment = os.getenv("ENVIRONMENT", "development")
    path = {"development": ".env", "test": ".env.test"}.get(environment)
    return Settings(_env_file=path, environment=environment)
