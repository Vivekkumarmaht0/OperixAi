from functools import lru_cache
import re
from typing import Literal, Self
from urllib.parse import urlsplit

from pydantic import SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(extra="ignore")
    app_env: Literal["local", "test", "staging", "production"]
    auth_mode: Literal["sandbox", "supabase"]
    database_url: SecretStr
    redis_url: SecretStr
    invitation_secret: SecretStr
    web_origin: str
    sandbox_signing_key: SecretStr | None = None
    sandbox_owner_password: SecretStr | None = None
    sandbox_staff_password: SecretStr | None = None
    supabase_url: str = ""
    supabase_audience: str = "authenticated"
    billing_mode: Literal["disabled", "sandbox", "razorpay_test"] = "disabled"
    razorpay_key_id: str = ""
    razorpay_key_secret: SecretStr = SecretStr("")
    razorpay_webhook_secret: SecretStr = SecretStr("")
    razorpay_account_id: str = ""
    razorpay_total_count: int = 6
    sandbox_billing_secret: SecretStr = SecretStr("")
    gemini_api_key: SecretStr = SecretStr("")
    gemini_model: str = "gemini-3.1-flash-lite"
    erix_fallback_model: str = "gemini-3.5-flash-lite"

    @model_validator(mode="after")
    def validate_environment(self) -> Self:
        for name, model in (
            ("GEMINI_MODEL", self.gemini_model),
            ("ERIX_FALLBACK_MODEL", self.erix_fallback_model),
        ):
            if not re.fullmatch(r"[a-zA-Z0-9._-]{1,80}", model):
                raise ValueError(f"{name} must be a model identifier")
        if self.billing_mode != "disabled" and self.app_env == "production":
            raise ValueError("Test billing cannot run in production")
        if self.billing_mode == "sandbox" and self.app_env not in {"local", "test"}:
            raise ValueError("Simulated billing is local only")
        if (
            self.billing_mode == "sandbox"
            and len(self.sandbox_billing_secret.get_secret_value()) < 32
        ):
            raise ValueError("Configure an independent sandbox webhook secret")
        if self.billing_mode == "razorpay_test" and (
            not self.razorpay_key_id.startswith("rzp_test_")
            or not self.razorpay_key_secret.get_secret_value()
            or not self.razorpay_webhook_secret.get_secret_value()
            or not self.razorpay_account_id.startswith("acc_")
            or not 1 <= self.razorpay_total_count <= 10
        ):
            raise ValueError("Configure Razorpay test credentials and a valid cycle count")
        origin = urlsplit(self.web_origin)
        if (
            origin.scheme not in {"https", "http"}
            or not origin.hostname
            or origin.username
            or origin.path
            or origin.query
            or origin.fragment
            or "*" in self.web_origin
        ):
            raise ValueError("WEB_ORIGIN must be an exact origin")
        if self.app_env in {"staging", "production"} and origin.scheme != "https":
            raise ValueError("HTTPS is required")
        db = urlsplit(self.database_url.get_secret_value())
        project = urlsplit(self.supabase_url).hostname or ""
        pooled_runtime = (
            project.endswith(".supabase.co")
            and (db.hostname or "").endswith(".pooler.supabase.com")
            and db.username == f"operix_runtime.{project.split('.')[0]}"
        )
        if db.scheme != "postgresql+psycopg" or (
            db.username != "operix_runtime" and not pooled_runtime
        ):
            raise ValueError("DATABASE_URL requires the restricted operix_runtime role")
        if len(self.invitation_secret.get_secret_value()) < 32:
            raise ValueError("INVITATION_SECRET requires at least 32 characters")
        if self.auth_mode == "sandbox":
            if self.app_env not in {"local", "test"}:
                raise ValueError("Sandbox identity is local only")
            for secret, minimum in [
                (self.sandbox_signing_key, 32),
                (self.sandbox_owner_password, 16),
                (self.sandbox_staff_password, 16),
            ]:
                if not secret or len(secret.get_secret_value()) < minimum:
                    raise ValueError("Configure independent sandbox credentials")
            if self.sandbox_staff_password == self.sandbox_owner_password:
                raise ValueError("Sandbox users require separate passwords")
        else:
            url = urlsplit(self.supabase_url)
            if (
                url.scheme != "https"
                or not url.hostname
                or url.username
                or url.path
                or url.query
                or url.fragment
            ):
                raise ValueError("SUPABASE_URL requires an HTTPS project origin")
        return self


@lru_cache
def settings() -> Settings:
    return Settings()
