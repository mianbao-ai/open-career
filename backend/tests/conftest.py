import pytest
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from infrastructure.database import sql
from main import app


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    monkeypatch.setenv("AI_CONSENT", "false")
    # SQLite resolves relative paths when the engine is created, before startup.
    engine = create_async_engine("sqlite+aiosqlite:///data/resumes.sqlite")
    monkeypatch.setattr(sql, "engine", engine)
    monkeypatch.setattr(sql, "sessions", async_sessionmaker(engine, expire_on_commit=False))
    with TestClient(app) as http:
        yield http
