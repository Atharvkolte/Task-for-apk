import os
from typing import Literal

from pydantic import SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import make_url


class Settings(BaseSettings):
    model_config = SettingsConfigDict(hide_input_in_errors=True)
    environment: Literal["development", "test", "production"] = "development"
    mcp_issuer: str | None = None
    chatgpt_redirect: str = "https://chatgpt.com/connector_platform_oauth_redirect"
    web_origin: str | None = None
    resend_api_key: SecretStr | None = None
    mail_from: str | None = None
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
        if self.web_origin and (
            self.web_origin not in self.allowed_origins
            or not self.web_origin.startswith("https://")
        ):
            raise ValueError("WEB_ORIGIN must be an allowed HTTPS origin")
        if self.mcp_issuer:
            import re

            if not self.web_origin or not re.fullmatch(
                r"https://[a-zA-Z0-9.-]+", self.mcp_issuer
            ):
                raise ValueError("MCP needs WEB_ORIGIN and a canonical HTTPS issuer")
            if not re.fullmatch(
                r"https://chatgpt\.com/(connector_platform_oauth_redirect|connector/oauth/[a-zA-Z0-9_-]+)",
                self.chatgpt_redirect,
            ):
                raise ValueError("Invalid ChatGPT callback")
        return self


def settings():
    environment = os.getenv("ENVIRONMENT", "development")
    path = {"development": ".env", "test": ".env.test"}.get(environment)
    return Settings(_env_file=path, environment=environment)
