"""Compose feature endpoints, including compatibility routes for existing clients."""

from fastapi import APIRouter

from core import listings
from features.applications import api as applications
from features.jobs import api as jobs
from features.radar import api as radar

vacancies = APIRouter()
vacancies.include_router(listings.router)
vacancies.include_router(radar.router, prefix="/api/radar/subscriptions")
# Register the fixed legacy path before /api/jobs/{id}.
vacancies.include_router(radar.router, prefix="/api/jobs/radars")
vacancies.include_router(applications.router)
vacancies.include_router(jobs.router)
