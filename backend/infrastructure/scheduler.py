"""Single-worker polling with immediate wakeups and graceful shutdown."""

import asyncio
import logging
from contextlib import asynccontextmanager
from threading import Event


class Scheduler:
    def __init__(self, run_due):
        self.run_due = run_due
        self.wake = Event()

    def _worker(self, stop):
        while not stop.is_set():
            self.wake.clear()
            if stop.is_set():
                return
            try:
                delay = self.run_due()
            except Exception:
                logging.exception("Scheduled task failed: %s", self.run_due.__name__)
                delay = 60
            self.wake.wait(delay)

    @asynccontextmanager
    async def running(self):
        stop = Event()
        task = asyncio.create_task(asyncio.to_thread(self._worker, stop))
        try:
            yield
        finally:
            stop.set()
            self.wake.set()
            await task
