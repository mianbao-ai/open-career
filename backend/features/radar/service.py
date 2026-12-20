"""Subscription lifecycle and scheduled scanning, one source per turn."""

from fastapi import HTTPException

from core.clock import now
from features.jobs import feeds
from features.jobs.queries import JobQuery, matching_jobs
from infrastructure.scheduler import Scheduler
from . import repository
from .schemas import Rule


def run_due() -> int:
    source = repository.due_source(now())
    if source is None:
        return 60
    error = feeds.refresh_one(source) if source else ""
    if error is None:  # A manual refresh or detail request holds the feed lock.
        return 3
    repository.record_due(source, error, now())
    return 0


scheduler = Scheduler(run_due)


def save(rule: Rule, key: int | None = None):
    if rule.source and rule.source not in feeds.SOURCES:
        raise HTTPException(422, "未知的公开来源")
    if not any((rule.q, rule.city, rule.kind, rule.source)):
        raise HTTPException(422, "请填写关键词、城市、招聘类型或选择公开来源")
    matching_jobs(JobQuery(q=rule.q))
    result = repository.create(rule) if key is None else repository.edit(key, rule)
    scheduler.wake.set()
    return result


def schedule(key: int, enabled: bool | None = None):
    result = repository.scan(key) if enabled is None else repository.toggle(key, enabled)
    scheduler.wake.set()
    return result
