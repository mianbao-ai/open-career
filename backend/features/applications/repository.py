"""Private saved jobs and application progress, independent of source updates."""

from fastapi import HTTPException

from core.clock import now
from infrastructure.database.vacancies import connect

from .schemas import STAGES, Tracking


def init():
    with connect() as con:
        con.execute("BEGIN IMMEDIATE")
        if con.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='applications'").fetchone():
            return
        con.execute("""CREATE TABLE applications(
            job_id TEXT PRIMARY KEY, saved INTEGER NOT NULL DEFAULT 0,
            stage TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '', tracked TEXT NOT NULL DEFAULT ''
        ) WITHOUT ROWID""")
        con.execute("CREATE INDEX application_stage ON applications(stage)")
        con.execute("CREATE INDEX application_saved ON applications(saved)")
        # Creation and legacy copy commit together. Never replay stale job fields on restart.
        if 'saved' in {r['name'] for r in con.execute('PRAGMA table_info(jobs)')}:
            con.execute("""INSERT INTO applications(job_id,saved,stage,notes,tracked)
                SELECT id,coalesce(saved,0),coalesce(stage,''),coalesce(notes,''),coalesce(tracked,'')
                FROM jobs WHERE saved OR stage!='' OR notes!='' OR tracked!=''""")


def status(job_id: str):
    with connect() as con:
        row = con.execute(
            "SELECT saved,stage,notes,tracked FROM applications WHERE job_id=?", (job_id,)
        ).fetchone()
    return dict(row) if row else dict(saved=0, stage="", notes="", tracked="")


def update(job_id: str, patch: Tracking):
    fields = patch.model_dump(exclude_none=True)
    if not fields or (patch.stage and patch.stage not in STAGES):
        raise HTTPException(422, "请选择投递状态")
    if patch.stage is not None or patch.notes is not None:
        fields["tracked"] = now()
    columns = ",".join(fields)
    values = ",".join("?" for _ in fields)
    assignments = ",".join(f"{k}=excluded.{k}" for k in fields)
    with connect() as con:
        con.execute(
            f"INSERT INTO applications(job_id,{columns}) VALUES(?,{values}) "
            f"ON CONFLICT(job_id) DO UPDATE SET {assignments}",
            (job_id, *fields.values()),
        )
