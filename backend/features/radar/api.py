"""Subscription controls. Mounted on both the current and legacy prefixes."""

from fastapi import APIRouter

from . import repository, service
from .schemas import Rule

router = APIRouter(tags=["jobs"])


@router.get("")
def list_radars():
    return repository.list_radars()


@router.post("", status_code=201)
def create(rule: Rule):
    return service.save(rule)


@router.post("/read")
def mark_all(batches: dict[int, int]):
    return repository.read_batches(batches)


@router.patch("/opportunities/{job_id}")
def feedback(job_id: str, dismissed: bool | None = None):
    return repository.feedback(job_id, dismissed)


@router.put("/{key}")
def edit(key: int, rule: Rule):
    return service.save(rule, key)


@router.delete("/{key}")
def delete(key: int):
    return repository.delete(key)


@router.post("/{key}/scan", status_code=202)
def scan(key: int):
    return service.schedule(key)


@router.patch("/{key}")
def toggle(key: int, enabled: bool):
    return service.schedule(key, enabled)


@router.post("/{key}/read")
def read(key: int, batch: int):
    return repository.read(key, batch)
