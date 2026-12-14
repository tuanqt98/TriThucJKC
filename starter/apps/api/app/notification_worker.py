"""Fixed-purpose reminder scheduler using the restricted runtime connection."""

import logging
import signal
import tempfile
import threading
from pathlib import Path
from app.db import connection

log = logging.getLogger(__name__)


def run():
    logging.basicConfig(level=logging.INFO)
    stopped = threading.Event()
    signal.signal(signal.SIGTERM, lambda *_: stopped.set())
    signal.signal(signal.SIGINT, lambda *_: stopped.set())
    while not stopped.is_set():
        try:
            with connection() as conn:
                conn.execute("SELECT jkc_refresh_due_notifications()")
            (Path(tempfile.gettempdir()) / "jkc-notifications-heartbeat").touch()
            log.info("Reminder scan completed")
        except Exception:
            # Do not log connection strings, user data or driver input values.
            log.error("Reminder scan failed; retrying in 30 seconds")
            stopped.wait(30)
            continue
        stopped.wait(300)


if __name__ == "__main__":
    run()
