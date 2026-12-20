"""Connection boundary shared by local vacancy features."""

import sqlite3
from contextlib import contextmanager
from pathlib import Path

DB = Path("data/jobs.sqlite")


@contextmanager
def connect():
    con = sqlite3.connect(DB, timeout=15)
    con.row_factory = sqlite3.Row
    try:
        with con:
            yield con
    finally:
        con.close()
