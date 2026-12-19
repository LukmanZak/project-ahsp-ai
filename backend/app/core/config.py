import os
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


BACKEND_ROOT = Path(__file__).resolve().parents[2]
DATA_DIR = BACKEND_ROOT / "data"
IS_VERCEL = bool(os.environ.get("VERCEL"))


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BACKEND_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "AHSP AI Estimator — Modul 1"
    app_version: str = "0.1.0"

    gemini_api_key: str = ""
    gemini_chat_model: str = "gemini-2.5-flash"
    gemini_embed_model: str = "gemini-embedding-001"
    gemini_decision_model: str = "gemini-decision-1"

    default_overhead_pct: float = 10.0
    default_ppn_pct: float = 11.0
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    ahsp_json_path: Path = DATA_DIR / "ahsp_pupr_curated.json"
    hsd_json_path: Path = DATA_DIR / "hsd_default_jakarta.json"
    sqlite_db_path: Path = (
        Path("/tmp/ahsp_catalog.db") if IS_VERCEL else (DATA_DIR / "ahsp_catalog.db")
    )
    embeddings_cache_path: Path = (
        Path("/tmp/.embeddings_cache.npz")
        if IS_VERCEL
        else (DATA_DIR / ".embeddings_cache.npz")
    )

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def has_gemini_key(self) -> bool:
        return bool(self.gemini_api_key and self.gemini_api_key.strip())


settings = Settings()
