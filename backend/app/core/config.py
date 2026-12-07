"""Application configuration loaded from environment variables."""

from functools import lru_cache
from typing import List

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Typed runtime settings for MARKETMIND AI backend."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "MARKETMIND AI"
    app_env: str = "development"
    app_debug: bool = False
    secret_key: str = Field(default="dev-only-change-before-production")
    ad_token_encryption_key_file: str = ""

    database_url: str = Field(
        default="sqlite:///./marketmind.db"
    )

    cors_origins_raw: str = Field(
        default="http://localhost:3000,http://127.0.0.1:3000",
        alias="CORS_ORIGINS",
    )

    ollama_base_url: str = "http://localhost:11434"
    ollama_main_model: str = "llama3.2:1b"
    ollama_fast_model: str = "llama3.2:1b"
    ollama_health_timeout_seconds: float = 5.0
    ollama_timeout_seconds: float = 120.0
    frontend_base_url: str = "http://localhost:3000"
    oauth_callback_base_url: str = "http://localhost:8000"
    linkedin_redirect_uri: str = ""
    meta_app_id: str = ""
    meta_app_secret: str = ""
    meta_graph_version: str = "v27.0"
    linkedin_client_id: str = ""
    linkedin_client_secret: str = ""
    linkedin_api_version: str = "202611"
    google_client_id: str = ""
    google_client_secret: str = ""
    google_ads_developer_token: str = ""
    google_ads_api_version: str = "v26"
    google_ads_login_customer_id: str = ""
    langsearch_api_key: str = ""

    max_csv_upload_bytes: int = 5_242_880
    research_fetch_timeout_seconds: float = 15.0
    research_max_fetch_bytes: int = 1_048_576

    @property
    def cors_origins(self) -> List[str]:
        """Parse comma-separated CORS origins into a clean list."""
        return [origin.strip() for origin in self.cors_origins_raw.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    """Return cached application settings instance."""
    return Settings()
