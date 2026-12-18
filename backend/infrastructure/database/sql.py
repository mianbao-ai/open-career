"""One private SQLite store for local resume documents, conversations and edits."""

import os
from pathlib import Path

from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlmodel import SQLModel

engine = create_async_engine(
    os.environ.get("SQL_DATABASE_URL", "sqlite+aiosqlite:///data/resumes.sqlite")
)
sessions = async_sessionmaker(engine, expire_on_commit=False)


async def init_db():
    Path("data").mkdir(mode=0o700, exist_ok=True)
    async with engine.begin() as conn:
        await conn.run_sync(SQLModel.metadata.create_all)


async def get_session():
    async with sessions() as db:
        yield db


async def close_db():
    await engine.dispose()
