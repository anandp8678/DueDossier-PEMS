"""Scheduler skeleton: one process, no Redis/Celery. Jobs are registered in later stages."""

import logging
import time
from collections.abc import Callable

from django.core.management.base import BaseCommand

log = logging.getLogger("scheduler")
JOBS: list[tuple[str, int, Callable[[], None]]] = []  # (name, every_seconds, fn)


class Command(BaseCommand):
    help = "Run the in-process job scheduler."

    def add_arguments(self, parser):  # type: ignore[no-untyped-def]
        parser.add_argument("--once", action="store_true", help="Run one tick and exit")
        parser.add_argument("--tick", type=int, default=30)

    def handle(self, *args, **opts):  # type: ignore[no-untyped-def]
        last: dict[str, float] = {}
        log.info("scheduler started with %d job(s)", len(JOBS))
        while True:
            now = time.monotonic()
            for name, every, fn in JOBS:
                if now - last.get(name, -every) >= every:
                    last[name] = now
                    try:
                        fn()
                    except Exception:
                        log.exception("job %s failed", name)
            if opts["once"]:
                return
            time.sleep(opts["tick"])
