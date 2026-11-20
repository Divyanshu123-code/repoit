"""Application configuration management using pydantic-settings."""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings resolved from environment variables and .env file."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    ENVIRONMENT: str = "development"
    DEBUG: bool = True
    LOG_LEVEL: str = "INFO"
    SECRET_KEY: str = "change-to-a-secure-random-secret-key-in-production"

    API_HOST: str = "0.0.0.0"
    API_PORT: int = 8000

    DATABASE_URL: str = "postgresql+asyncpg://postgres:postgres@localhost:5432/repopilot"
    REDIS_URL: str = "redis://localhost:6379/0"

    # Repository ingestion safety limits (P1-02, P1-03)
    REPO_MAX_SIZE_BYTES: int = 100 * 1024 * 1024  # 100 MB
    REPO_MAX_FILE_SIZE_BYTES: int = 1 * 1024 * 1024  # 1 MB per file
    REPO_FETCH_TIMEOUT_SECONDS: int = 60
    REPO_TEMP_BASE_DIR: str | None = None

    # AI / Embedding configuration (P2-02, P2-05)
    EMBEDDING_PROVIDER: str = "fake"  # 'fake' | 'openai'
    LLM_PROVIDER: str = "fake"  # 'fake' | 'openai' | 'gemini'
    OPENAI_API_KEY: str | None = None
    GEMINI_API_KEY: str | None = None
    GEMINI_MODEL: str = "gemini-3.1-flash-lite"
    EMBEDDING_MODEL: str = "text-embedding-3-small"
    EMBEDDING_DIMENSION: int = 1536
    LLM_MODEL: str = "gpt-4o-mini"
    RAG_ABSTENTION_THRESHOLD: float = 0.35
    OPENAI_BASE_URL: str = "https://api.openai.com/v1"


@lru_cache
def get_settings() -> Settings:
    """Return a cached instance of application settings."""
    return Settings()
