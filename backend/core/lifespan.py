"""Initialize local storage before the scheduler can claim a scan."""

from contextlib import asynccontextmanager

from features.applications import repository as applications
from features.interviews import api as interviews
from features.jobs import repository as jobs
from features.radar import repository as radar
from features.radar.service import scheduler
from infrastructure.database.sql import init_db, close_db


def init_vacancies():
    jobs.init()
    applications.init()
    radar.init()


@asynccontextmanager
async def lifespan(app):
    await init_db()
    try:
        init_vacancies()
        interviews.init()
        async with scheduler.running():
            yield
    finally:
        interviews.close_worker()
        await close_db()
