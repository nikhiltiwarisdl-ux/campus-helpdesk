"""
Campus Helpdesk backend.

- Serves the existing frontend (index.html, *.js, *.css, data/) from the parent folder.
- Stores requests, triage reviews and staff updates in SQLite (backend/helpdesk.db).
- Uses only the Python standard library, so nothing needs to be installed.

Run from the project folder:
    python backend/server.py
Then open http://127.0.0.1:8000/
"""
import json
import os
import sqlite3
import threading
from datetime import datetime, timezone
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
DB_PATH = HERE / "helpdesk.db"
LOCK = threading.Lock()
MAX_BODY = 1_000_000

PRIORITIES = {"", "high", "medium", "low"}
STATUSES = {"new", "assigned", "active", "waiting", "resolved"}
TEAMS = {"", "network", "facilities", "accounts", "student", "labs", "exams", "safety"}


# ---------------------------------------------------------------- database
def connect():
    con = sqlite3.connect(DB_PATH)
    con.row_factory = sqlite3.Row
    return con


def init_db():
    con = connect()
    try:
        con.executescript(
            """
            CREATE TABLE IF NOT EXISTS submissions (
                id TEXT PRIMARY KEY,
                data TEXT NOT NULL,
                received_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS reviews (
                id TEXT PRIMARY KEY,
                data TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            """
        )
        con.commit()
    finally:
        con.close()


def read_state():
    con = connect()
    try:
        submissions = [
            json.loads(row["data"])
            for row in con.execute("SELECT data FROM submissions ORDER BY received_at DESC")
        ]
        reviews = {
            row["id"]: json.loads(row["data"])
            for row in con.execute("SELECT id, data FROM reviews")
        }
        return {"submissions": submissions, "reviews": reviews}
    finally:
        con.close()


# -------------------------------------------------------------- validation
def clip(value, limit):
    return value[:limit] if isinstance(value, str) else ""


def clean_submission(item):
    if not isinstance(item, dict):
        return None
    limits = [
        ("id", 40), ("subject", 100), ("location", 120), ("text", 2400),
        ("sender", 80), ("studentId", 20), ("channel", 40), ("receivedAt", 40),
    ]
    out = {key: clip(item.get(key), limit) for key, limit in limits}
    if not (out["id"] and out["subject"] and out["text"] and out["receivedAt"]):
        return None
    return out


def clean_review(item, old):
    """Check one review. Staff updates are merged, never lost."""
    if not isinstance(item, dict):
        return None
    status = item.get("status")
    priority = item.get("priority")
    team = item.get("team")
    seen, updates = set(), []
    incoming = item.get("updates") if isinstance(item.get("updates"), list) else []
    for entry in list(old.get("updates", [])) + incoming:
        if not isinstance(entry, dict):
            continue
        update = {
            "text": clip(entry.get("text"), 1200),
            "author": clip(entry.get("author"), 80),
            "at": clip(entry.get("at"), 40),
        }
        key = (update["at"], update["author"], update["text"])
        if update["text"] and key not in seen:
            seen.add(key)
            updates.append(update)
    updates.sort(key=lambda u: u["at"])
    return {
        "category": clip(item.get("category"), 30),
        "priority": priority if priority in PRIORITIES else "",
        "team": team if team in TEAMS else "",
        "handoff": clip(item.get("handoff"), 600),
        "status": status if status in STATUSES else "new",
        "updates": updates,
    }


def apply_changes(payload):
    submissions = payload.get("submissions")
    reviews = payload.get("reviews")
    now = datetime.now(timezone.utc).isoformat()
    with LOCK:
        con = connect()
        try:
            for item in (submissions if isinstance(submissions, list) else [])[:50]:
                clean = clean_submission(item)
                if clean:
                    con.execute(
                        "INSERT OR IGNORE INTO submissions (id, data, received_at) VALUES (?, ?, ?)",
                        (clean["id"], json.dumps(clean), clean["receivedAt"]),
                    )
            if isinstance(reviews, dict):
                for review_id, item in list(reviews.items())[:200]:
                    if not isinstance(review_id, str) or not review_id or len(review_id) > 40:
                        continue
                    row = con.execute("SELECT data FROM reviews WHERE id = ?", (review_id,)).fetchone()
                    old = json.loads(row["data"]) if row else {}
                    clean = clean_review(item, old)
                    if clean:
                        con.execute(
                            "INSERT OR REPLACE INTO reviews (id, data, updated_at) VALUES (?, ?, ?)",
                            (review_id, json.dumps(clean), now),
                        )
            con.commit()
        finally:
            con.close()


# ------------------------------------------------------------------ server
class Handler(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript",
        ".mjs": "text/javascript",
        ".css": "text/css",
        ".json": "application/json",
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self):
        # Always fetch fresh files, so an edited ai.js is never served from cache.
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def send_json(self, code, payload):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def blocked(self, path):
        clean = "/" + unquote(path).lower().lstrip("/")
        return clean.startswith(("/backend", "/.git")) or clean.endswith(".db")

    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if path == "/api/state":
            return self.send_json(200, read_state())
        if path == "/api/health":
            return self.send_json(200, {"ok": True})
        if self.blocked(path):
            return self.send_error(404)
        return super().do_GET()

    def do_HEAD(self):
        if self.blocked(self.path.split("?", 1)[0]):
            return self.send_error(404)
        return super().do_HEAD()

    def do_POST(self):
        if self.path.split("?", 1)[0] != "/api/sync":
            return self.send_error(404)
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            length = 0
        if length <= 0 or length > MAX_BODY:
            return self.send_json(413, {"error": "Request body has a wrong size."})
        try:
            payload = json.loads(self.rfile.read(length))
        except ValueError:
            return self.send_json(400, {"error": "Body must be JSON."})
        if not isinstance(payload, dict):
            return self.send_json(400, {"error": "Body must be a JSON object."})
        apply_changes(payload)
        return self.send_json(200, {"ok": True})


def main():
    init_db()
    hosted = "PORT" in os.environ  # hosting sites set PORT
    host = "0.0.0.0" if hosted else "127.0.0.1"
    port = int(os.environ.get("PORT", 8000))
    server = ThreadingHTTPServer((host, port), Handler)
    print(f"Campus Helpdesk running at http://{host}:{port}/  (Ctrl+C to stop)")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")


if __name__ == "__main__":
    main()