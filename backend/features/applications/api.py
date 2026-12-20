"""Preserve the existing job URL for bookmarks and application updates."""

from fastapi import APIRouter

from features.jobs.repository import get_job
from . import repository
from .schemas import Tracking

router = APIRouter(tags=["jobs"])


@router.patch("/api/jobs/{id}")
def track(id: str, patch: Tracking):
    job = get_job(id)
    repository.update(id, patch)
    return {**job, **repository.status(id)}
