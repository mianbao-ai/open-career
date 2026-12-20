"""Subscriptions, scan batches and local opportunity feedback."""

from datetime import datetime, timedelta

from fastapi import HTTPException

from core.clock import now
from features.jobs.queries import JobQuery, matching_jobs
from infrastructure.database.vacancies import connect
from .schemas import Rule

_due = "next_run != '' AND next_run <= ?"


def init():
    with connect() as con:
        con.executescript("""
            CREATE TABLE IF NOT EXISTS radars(
                id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, q TEXT NOT NULL,
                city TEXT NOT NULL, kind TEXT NOT NULL, source TEXT NOT NULL, hours INTEGER NOT NULL,
                enabled INTEGER DEFAULT 1, next_run TEXT NOT NULL, last_run TEXT DEFAULT '',
                error TEXT DEFAULT '', batch INTEGER DEFAULT 0, seen INTEGER DEFAULT 0,
                last_new INTEGER DEFAULT 0
            );
            CREATE TABLE IF NOT EXISTS radar_hits(
                radar_id INTEGER NOT NULL, job_id TEXT NOT NULL,
                first_batch INTEGER NOT NULL, latest_batch INTEGER NOT NULL,
                PRIMARY KEY(radar_id, job_id)
            ) WITHOUT ROWID;
            CREATE INDEX IF NOT EXISTS by_radar_batch ON radar_hits(radar_id, latest_batch, first_batch);
            CREATE TABLE IF NOT EXISTS radar_feedback(
                job_id TEXT PRIMARY KEY, dismissed INTEGER NOT NULL DEFAULT 0
            ) WITHOUT ROWID;
        """)
        if 'discovered' not in {r['name'] for r in con.execute('PRAGMA table_info(radar_hits)')}:
            con.execute("ALTER TABLE radar_hits ADD COLUMN discovered TEXT NOT NULL DEFAULT ''")


def _get(con, key):
    row = con.execute("SELECT * FROM radars WHERE id=?", (key,)).fetchone()
    if not row:
        raise HTTPException(404, "雷达不存在")
    return row


def list_radars():
    stamp = now()
    with connect() as con:
        rows = con.execute(
            f"""SELECT r.*, ({_due}) AS pending,
                (SELECT count(*) FROM radar_hits h JOIN jobs j ON j.id=h.job_id
                 WHERE h.radar_id=r.id AND h.latest_batch=r.batch AND h.first_batch>r.seen
                 AND NOT EXISTS(SELECT 1 FROM radar_feedback f WHERE f.job_id=h.job_id)
                 AND j.active=1 AND (j.deadline='' OR j.deadline>=?)) AS unread
                FROM radars r ORDER BY r.id DESC""",
            (stamp, stamp[:10]),
        )
        return [dict(row) for row in rows]


def create(rule: Rule):
    with connect() as con:
        key = con.execute(
            """INSERT INTO radars(name,q,city,kind,source,hours,next_run)
               VALUES(:name,:q,:city,:kind,:source,:hours,:due)""",
            dict(rule.model_dump(), due=now()),
        ).lastrowid
    return {"id": key}


def edit(key: int, rule: Rule):
    with connect() as con:
        con.execute("BEGIN IMMEDIATE")
        old = _get(con, key)
        if any(old[k] != getattr(rule, k) for k in ("q", "city", "kind", "source")):
            con.execute("DELETE FROM radar_hits WHERE radar_id=?", (key,))
            con.execute(
                "UPDATE radars SET last_run='', last_new=0, error='', seen=batch WHERE id=?",
                (key,),
            )
        con.execute(
            """UPDATE radars SET name=:name,q=:q,city=:city,kind=:kind,source=:source,
               hours=:hours,next_run=:due WHERE id=:id""",
            dict(rule.model_dump(), due=now() if old["enabled"] else "", id=key),
        )
    return {"id": key}


def delete(key: int):
    with connect() as con:
        if not con.execute("DELETE FROM radars WHERE id=?", (key,)).rowcount:
            raise HTTPException(404, "雷达不存在")
        con.execute("DELETE FROM radar_hits WHERE radar_id=?", (key,))
    return {"id": key}


def scan(key: int):
    with connect() as con:
        if not con.execute("UPDATE radars SET next_run=? WHERE id=?", (now(), key)).rowcount:
            raise HTTPException(404, "雷达不存在")
    return {"id": key}


def toggle(key: int, enabled: bool):
    with connect() as con:
        if not con.execute(
            "UPDATE radars SET enabled=?, next_run=? WHERE id=?",
            (enabled, now() if enabled else "", key),
        ).rowcount:
            raise HTTPException(404, "雷达不存在")
    return {"id": key}


def read(key: int, batch: int):
    # A new scan may have completed since this tab last displayed its results.
    with connect() as con:
        if not con.execute(
            "UPDATE radars SET seen=max(seen,min(batch,?)) WHERE id=?", (batch, key)
        ).rowcount:
            raise HTTPException(404, "雷达不存在")
    return {"id": key}


def due_source(stamp):
    with connect() as con:
        row = con.execute(
            f"SELECT source FROM radars WHERE {_due} ORDER BY source='' DESC, next_run LIMIT 1",
            (stamp,),
        ).fetchone()
    return row["source"] if row else None


def record_due(source, error, stamp):
    # Re-read after network I/O: the user may have paused, edited or removed a rule.
    with connect() as con:
        con.execute("BEGIN IMMEDIATE")
        rows = con.execute(
            f"SELECT * FROM radars WHERE source=? AND {_due}", (source, stamp)
        ).fetchall()
        for row in rows:
            _record(con, row, error, stamp)


def _record(con, row, error, stamp):
    due = ""
    if row["enabled"]:
        due = (datetime.fromisoformat(stamp) + timedelta(hours=row["hours"])).isoformat()
    batch = row["batch"]
    added = 0
    if not error:
        batch += 1
        sql, params = matching_jobs(JobQuery(**dict(row)))
        # Keep the original discovery batch even if a job disappears and returns.
        con.execute(
            "INSERT INTO radar_hits(radar_id,job_id,first_batch,latest_batch,discovered) "
            "SELECT ?,j.id,?,?,? FROM jobs j WHERE "
            + sql
            + " ON CONFLICT(radar_id,job_id) DO UPDATE SET latest_batch=excluded.latest_batch",
            (row["id"], batch, batch, stamp, *params),
        )
        added = con.execute(
            "SELECT count(*) FROM radar_hits WHERE radar_id=? AND latest_batch=? AND first_batch=?",
            (row["id"], batch, batch),
        ).fetchone()[0]
    con.execute(
        "UPDATE radars SET batch=?, last_new=?, last_run=?, next_run=?, error=? WHERE id=?",
        (batch, added, stamp, due, error, row["id"]),
    )


def inbox(con, key: int | None, dismissed: bool):
    """One row per job, even when multiple subscriptions find the same vacancy."""
    if key is not None:
        _get(con, key)
    scope = "AND r.id=?" if key is not None else ""
    sql = f"""JOIN (
        SELECT h.job_id, max(h.first_batch>r.seen AND f.job_id IS NULL) AS unread,
               min(h.discovered) AS discovered, group_concat(r.name, ' · ') AS subscriptions
        FROM radar_hits h JOIN radars r ON r.id=h.radar_id AND h.latest_batch=r.batch
        LEFT JOIN radar_feedback f ON f.job_id=h.job_id
        WHERE coalesce(f.dismissed,0)=? {scope} GROUP BY h.job_id
    ) inbox ON inbox.job_id=j.id"""
    return sql, [dismissed] + ([key] if key is not None else [])


def feedback(job_id: str, dismissed: bool | None):
    with connect() as con:
        con.execute("BEGIN IMMEDIATE")
        if not con.execute("SELECT 1 FROM radar_hits WHERE job_id=? LIMIT 1", (job_id,)).fetchone():
            raise HTTPException(404, "未找到该机会")
        if dismissed is None:
            con.execute("INSERT OR IGNORE INTO radar_feedback(job_id) VALUES(?)", (job_id,))
        else:
            con.execute("INSERT OR REPLACE INTO radar_feedback VALUES(?,?)", (job_id, dismissed))
    return {"id": job_id}


def read_batches(batches: dict[int, int]):
    with connect() as con:
        con.executemany(
            "UPDATE radars SET seen=max(seen,min(batch,?)) WHERE id=?",
            [(batch, key) for key, batch in batches.items()],
        )
    return {"ok": True}
