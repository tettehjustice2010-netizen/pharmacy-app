```python
#!/usr/bin/env python3
"""
Ciel — Offline-First Personal AI Assistant
==========================================
A self-hosted, zero-dependency personal assistant that runs completely offline
on your computer (Windows, macOS, or Linux) via a local Web UI or CLI.

Usage:
    python3 ciel.py                  # Start local Web UI on http://127.0.0.1:8080
    python3 ciel.py --cli            # Start interactive terminal chat
    python3 ciel.py --ask "25 * 4"   # Run a single command and exit
    python3 ciel.py --host 0.0.0.0   # Allow access from other devices on your Wi-Fi
"""

from __future__ import annotations

import argparse
import ast
import datetime as dt
import html
import json
import math
import operator
import os
import platform
import re
import shutil
import sqlite3
import threading
import time
import urllib.error
import urllib.request
import webbrowser
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Callable


APP_NAME = "Ciel"
APP_VERSION = "1.0.0"
DEFAULT_DB_PATH = Path.home() / ".ciel" / "ciel.db"
OLLAMA_URL = os.environ.get("CIEL_OLLAMA_URL", "http://127.0.0.1:11434")
OLLAMA_MODEL = os.environ.get("CIEL_OLLAMA_MODEL", "llama3.2")


# ---------------------------------------------------------------------------
# Safe Math Evaluator (AST-based, no eval())
# ---------------------------------------------------------------------------
_ALLOWED_BINOPS: dict[type[ast.operator], Callable[[float, float], float]] = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
    ast.FloorDiv: operator.floordiv,
    ast.Mod: operator.mod,
    ast.Pow: operator.pow,
}

_ALLOWED_UNARYOPS: dict[type[ast.unaryop], Callable[[float], float]] = {
    ast.UAdd: operator.pos,
    ast.USub: operator.neg,
}

_ALLOWED_FUNCS: dict[str, Callable[..., float]] = {
    "sqrt": math.sqrt,
    "abs": abs,
    "round": round,
    "sin": math.sin,
    "cos": math.cos,
    "tan": math.tan,
    "log": math.log10,
    "ln": math.log,
    "ceil": math.ceil,
    "floor": math.floor,
}

_ALLOWED_CONSTS: dict[str, float] = {
    "pi": math.pi,
    "e": math.e,
}


def safe_eval_math(expr: str) -> float:
    """Safely evaluate an arithmetic expression using Python's AST."""
    cleaned = expr.strip().replace("^", "**").replace("×", "*").replace("÷", "/")
    node = ast.parse(cleaned, mode="eval")

    def _eval(n: ast.AST) -> float:
        if isinstance(n, ast.Expression):
            return _eval(n.body)
        if isinstance(n, ast.Constant) and isinstance(n.value, (int, float)):
            return float(n.value)
        if isinstance(n, ast.Name) and n.id.lower() in _ALLOWED_CONSTS:
            return _ALLOWED_CONSTS[n.id.lower()]
        if isinstance(n, ast.BinOp) and type(n.op) in _ALLOWED_BINOPS:
            left = _eval(n.left)
            right = _eval(n.right)
            if isinstance(n.op, ast.Pow) and abs(right) > 1000:
                raise ValueError("Exponent too large.")
            return _ALLOWED_BINOPS[type(n.op)](left, right)
        if isinstance(n, ast.UnaryOp) and type(n.op) in _ALLOWED_UNARYOPS:
            return _ALLOWED_UNARYOPS[type(n.op)](_eval(n.operand))
        if isinstance(n, ast.Call) and isinstance(n.func, ast.Name):
            fname = n.func.id.lower()
            if fname in _ALLOWED_FUNCS and not n.keywords:
                args = [_eval(a) for a in n.args]
                return float(_ALLOWED_FUNCS[fname](*args))
        raise ValueError(f"Unsupported expression: {expr}")

    return _eval(node)


# ---------------------------------------------------------------------------
# Local SQLite Storage
# ---------------------------------------------------------------------------
class CielMemory:
    def __init__(self, db_path: Path = DEFAULT_DB_PATH) -> None:
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.Lock()
        self._init_db()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_db(self) -> None:
        with self._lock, self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS notes (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    content TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS tasks (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    title TEXT NOT NULL,
                    done INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS history (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    role TEXT NOT NULL,
                    message TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );
                """
            )

    def add_note(self, content: str) -> int:
        now = dt.datetime.now().isoformat(timespec="seconds")
        with self._lock, self._connect() as conn:
            cur = conn.execute(
                "INSERT INTO notes (content, created_at) VALUES (?, ?)", (content, now)
            )
            return int(cur.lastrowid)

    def list_notes(self, query: str | None = None) -> list[dict[str, Any]]:
        with self._lock, self._connect() as conn:
            if query:
                rows = conn.execute(
                    "SELECT id, content, created_at FROM notes WHERE content LIKE ? ORDER BY id DESC",
                    (f"%{query}%",),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT id, content, created_at FROM notes ORDER BY id DESC LIMIT 50"
                ).fetchall()
            return [dict(r) for r in rows]

    def delete_note(self, note_id: int) -> bool:
        with self._lock, self._connect() as conn:
            cur = conn.execute("DELETE FROM notes WHERE id = ?", (note_id,))
            return cur.rowcount > 0

    def add_task(self, title: str) -> int:
        now = dt.datetime.now().isoformat(timespec="seconds")
        with self._lock, self._connect() as conn:
            cur = conn.execute(
                "INSERT INTO tasks (title, done, created_at) VALUES (?, 0, ?)",
                (title, now),
            )
            return int(cur.lastrowid)

    def list_tasks(self, include_done: bool = True) -> list[dict[str, Any]]:
        with self._lock, self._connect() as conn:
            if include_done:
                rows = conn.execute(
                    "SELECT id, title, done, created_at FROM tasks ORDER BY done ASC, id DESC"
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT id, title, done, created_at FROM tasks WHERE done = 0 ORDER BY id DESC"
                ).fetchall()
            return [dict(r) for r in rows]

    def complete_task(self, task_id: int) -> bool:
        with self._lock, self._connect() as conn:
            cur = conn.execute("UPDATE tasks SET done = 1 WHERE id = ?", (task_id,))
            return cur.rowcount > 0

    def delete_task(self, task_id: int) -> bool:
        with self._lock, self._connect() as conn:
            cur = conn.execute("DELETE FROM tasks WHERE id = ?", (task_id,))
            return cur.rowcount > 0

    def log_message(self, role: str, message: str) -> None:
        now = dt.datetime.now().isoformat(timespec="seconds")
        with self._lock, self._connect() as conn:
            conn.execute(
                "INSERT INTO history (role, message, created_at) VALUES (?, ?, ?)",
                (role, message, now),
            )

    def recent_history(self, limit: int = 20) -> list[dict[str, Any]]:
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                "SELECT role, message, created_at FROM history ORDER BY id DESC LIMIT ?",
                (limit,),
            ).fetchall()
            return [dict(r) for r in reversed(rows)]


# ---------------------------------------------------------------------------
# Offline Timer Manager
# ---------------------------------------------------------------------------
class TimerManager:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._timers: list[dict[str, Any]] = []
        self._completed_alerts: list[str] = []
        self._next_id = 1

    def start_timer(self, seconds: int, label: str = "Timer") -> dict[str, Any]:
        ends_at = time.time() + seconds
        with self._lock:
            tid = self._next_id
            self._next_id += 1
            entry = {
                "id": tid,
                "label": label,
                "seconds": seconds,
                "ends_at": ends_at,
                "done": False,
            }
            self._timers.append(entry)

        def _wait() -> None:
            time.sleep(seconds)
            with self._lock:
                entry["done"] = True
                self._completed_alerts.append(
                    f"Timer #{tid} ({label}, {format_duration(seconds)}) finished!"
                )
            print(f"\n[Ciel Alert] Timer #{tid} ({label}) finished!", flush=True)

        t = threading.Thread(target=_wait, daemon=True)
        t.start()
        return entry

    def active_timers(self) -> list[dict[str, Any]]:
        now = time.time()
        with self._lock:
            active = []
            for t in self._timers:
                if not t["done"]:
                    rem = max(0, int(t["ends_at"] - now))
                    active.append({"id": t["id"], "label": t["label"], "remaining": rem})
            return active

    def pop_alerts(self) -> list[str]:
        with self._lock:
            alerts = list(self._completed_alerts)
            self._completed_alerts.clear()
            return alerts


def format_duration(seconds: int) -> str:
    mins, secs = divmod(seconds, 60)
    hrs, mins = divmod(mins, 60)
    parts = []
    if hrs:
        parts.append(f"{hrs}h")
    if mins:
        parts.append(f"{mins}m")
    if secs or not parts:
        parts.append(f"{secs}s")
    return " ".join(parts)


# ---------------------------------------------------------------------------
# Optional Local LLM Bridge (Ollama)
# ---------------------------------------------------------------------------
def query_ollama(prompt: str, history: list[dict[str, Any]]) -> str | None:
    """Query a local Ollama server if running; return None if unavailable."""
    messages = [
        {
            "role": "system",
            "content": (
                "You are Ciel, a concise, helpful, offline-first personal AI assistant. "
                "Keep answers clear, practical, and brief."
            ),
        }
    ]
    for item in history[-6:]:
        messages.append(
            {"role": "assistant" if item["role"] == "ciel" else "user", "content": item["message"]}
        )
    messages.append({"role": "user", "content": prompt})

    payload = json.dumps(
        {"model": OLLAMA_MODEL, "messages": messages, "stream": False}
    ).encode("utf-8")
    req = urllib.request.Request(
        f"{OLLAMA_URL}/api/chat",
        data=payload,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            return data.get("message", {}).get("content")
    except (urllib.error.URLError, TimeoutError, OSError, json.JSONDecodeError):
        return None


# ---------------------------------------------------------------------------
# Ciel Core Assistant Engine
# ---------------------------------------------------------------------------
class CielAssistant:
    def __init__(
        self,
        db_path: Path = DEFAULT_DB_PATH,
        search_root: Path | None = None,
        use_ollama: bool = True,
    ) -> None:
        self.memory = CielMemory(db_path)
        self.timers = TimerManager()
        self.search_root = Path(search_root) if search_root else Path.home()
        self.use_ollama = use_ollama

    def handle(self, raw_input: str) -> str:
        text = raw_input.strip()
        if not text:
            return "Say something or type `help` to see what I can do offline."

        self.memory.log_message("user", text)
        reply = self._route(text)
        self.memory.log_message("ciel", reply)
        return reply

    def _route(self, text: str) -> str:
        low = text.lower().strip()

        # 1. Help / Capabilities
        if low in {"help", "?", "commands", "what can you do", "what can you do?"}:
            return self._help_text()

        # 2. Greetings
        if re.fullmatch(r"(hi|hello|hey|yo|good morning|good afternoon|good evening|ciel)[!.]*", low):
            pending = len(self.memory.list_tasks(include_done=False))
            return (
                f"Hey! I'm {APP_NAME}, running 100% offline. "
                f"You have {pending} pending task(s). Type `help` to see commands."
            )

        # 3. Time & Date
        if re.search(r"\b(what time is it|current time|time now|what'?s the time)\b", low) or low == "time":
            return f"Local time: {dt.datetime.now().strftime('%I:%M %p (%H:%M)')}"
        if re.search(r"\b(what day is it|today'?s date|current date|what'?s the date)\b", low) or low == "date":
            return f"Today is {dt.datetime.now().strftime('%A, %B %d, %Y')}."

        # 4. System Info
        if re.search(r"\b(system info|sysinfo|disk space|storage|pc info|status)\b", low):
            return self._system_info()

        # 5. Timers
        if low in {"timers", "show timers", "list timers", "active timers"}:
            active = self.timers.active_timers()
            if not active:
                return "No active timers right now."
            lines = [f"- #{t['id']} {t['label']}: {format_duration(t['remaining'])} left" for t in active]
            return "Active timers:\n" + "\n".join(lines)

        m_timer = re.match(
            r"^(?:set\s+(?:a\s+)?timer\s+(?:for\s+)?|timer\s+)(\d+)\s*(s|sec|secs|second|seconds|m|min|mins|minute|minutes|h|hr|hrs|hour|hours)(?:\s+(?:for|called|named)\s+(.+))?$",
            low,
        )
        if m_timer:
            amount = int(m_timer.group(1))
            unit = m_timer.group(2)
            label = (m_timer.group(3) or "Timer").strip()
            mult = 1 if unit.startswith("s") else (60 if unit.startswith("m") else 3600)
            seconds = amount * mult
            if seconds <= 0 or seconds > 86400:
                return "Please pick a timer duration between 1 second and 24 hours."
            entry = self.timers.start_timer(seconds, label=label)
            return f"Timer #{entry['id']} started for {format_duration(seconds)} ({label})."

        # 6. Notes
        m_note_add = re.match(r"^(?:note:|remember(?:\s+that)?|save\s+note:?)\s+(.+)$", text, re.IGNORECASE)
        if m_note_add:
            content = m_note_add.group(1).strip()
            nid = self.memory.add_note(content)
            return f"Saved note #{nid}: \"{content}\""

        if re.match(r"^(?:show|list|my)\s+notes$", low) or low == "notes":
            notes = self.memory.list_notes()
            if not notes:
                return "You have no saved notes yet. Try: `note: buy coffee beans`"
            lines = [f"- #{n['id']}: {n['content']}" for n in notes[:15]]
            return "Your notes:\n" + "\n".join(lines)

        m_note_search = re.match(r"^(?:search|find)\s+notes?\s+(?:for\s+)?(.+)$", text, re.IGNORECASE)
        if m_note_search:
            q = m_note_search.group(1).strip()
            notes = self.memory.list_notes(query=q)
            if not notes:
                return f"No notes matching \"{q}\"."
            lines = [f"- #{n['id']}: {n['content']}" for n in notes[:15]]
            return f"Notes matching \"{q}\":\n" + "\n".join(lines)

        m_note_del = re.match(r"^(?:delete|remove)\s+note\s+#?(\d+)$", low)
        if m_note_del:
            nid = int(m_note_del.group(1))
            return f"Deleted note #{nid}." if self.memory.delete_note(nid) else f"Note #{nid} not found."

        # 7. Tasks / To-Do
        m_task_add = re.match(
            r"^(?:add\s+task|todo:|task:|remind\s+me\s+to)\s+(.+)$", text, re.IGNORECASE
        )
        if m_task_add:
            title = m_task_add.group(1).strip()
            tid = self.memory.add_task(title)
            return f"Added task #{tid}: \"{title}\""

        if re.match(r"^(?:show|list|my)\s+(?:tasks|todos|to-do|to-dos)$", low) or low in {"tasks", "todos"}:
            tasks = self.memory.list_tasks()
            if not tasks:
                return "Your to-do list is empty. Try: `add task finish report`"
            lines = [
                f"- [{'x' if t['done'] else ' '}] #{t['id']}: {t['title']}" for t in tasks[:20]
            ]
            return "Your tasks:\n" + "\n".join(lines)

        m_task_done = re.match(r"^(?:done|complete(?:\s+task)?|finish(?:\s+task)?)\s+#?(\d+)$", low)
        if m_task_done:
            tid = int(m_task_done.group(1))
            return (
                f"Marked task #{tid} as done."
                if self.memory.complete_task(tid)
                else f"Task #{tid} not found."
            )

        m_task_del = re.match(r"^(?:delete|remove)\s+task\s+#?(\d+)$", low)
        if m_task_del:
            tid = int(m_task_del.group(1))
            return f"Deleted task #{tid}." if self.memory.delete_task(tid) else f"Task #{tid} not found."

        # 8. File Search
        m_file = re.match(r"^(?:find|search)\s+files?\s+(?:named\s+|for\s+)?(.+)$", text, re.IGNORECASE)
        if m_file:
            return self._search_files(m_file.group(1).strip())

        # 9. Unit Conversions
        conv = self._try_unit_conversion(low)
        if conv is not None:
            return conv

        # 10. Math / Percentage
        m_pct = re.match(r"^(?:what\s+is\s+)?(\d+(?:\.\d+)?)\s*%\s*of\s*(\d+(?:\.\d+)?)\??$", low)
        if m_pct:
            pct = float(m_pct.group(1))
            val = float(m_pct.group(2))
            res = (pct / 100.0) * val
            return f"{pct:g}% of {val:g} = {self._fmt_num(res)}"

        m_calc = re.match(r"^(?:calc(?:ulate)?|what\s+is|solve)\s+(.+?)\??$", text, re.IGNORECASE)
        math_candidate = m_calc.group(1).strip() if m_calc else text
        if re.fullmatch(r"[0-9+\-*/().%^×÷\s,a-zA-Z]+", math_candidate) and any(
            ch.isdigit() for ch in math_candidate
        ):
            try:
                res = safe_eval_math(math_candidate.replace(",", ""))
                return f"{math_candidate} = {self._fmt_num(res)}"
            except Exception:
                pass

        # 11. Optional Local LLM Fallback (Ollama)
        if self.use_ollama:
            llm_reply = query_ollama(text, self.memory.recent_history(limit=8))
            if llm_reply:
                return llm_reply.strip()

        # 12. Graceful Offline Fallback
        return (
            "I'm running completely offline without a local LLM connected right now, "
            "so I can't answer open-ended questions yet—but I can manage your **notes**, "
            "**tasks**, **timers**, **math**, **unit conversions**, and **local files**.\n"
            "Type `help` to see examples, or start Ollama locally for full AI chat."
        )

    @staticmethod
    def _fmt_num(val: float) -> str:
        if val.is_integer():
            return str(int(val))
        return f"{val:.6f}".rstrip("0").rstrip(".")

    def _try_unit_conversion(self, low: str) -> str | None:
        m = re.match(
            r"^(?:convert\s+)?(-?\d+(?:\.\d+)?)\s*(km|kilometers?|mi|miles?|kg|kilograms?|lbs?|pounds?|c|celsius|f|fahrenheit|cm|in|inch|inches|gb|mb)\s+(?:to|in)\s+(km|kilometers?|mi|miles?|kg|kilograms?|lbs?|pounds?|c|celsius|f|fahrenheit|cm|in|inch|inches|gb|mb)\??$",
            low,
        )
        if not m:
            return None
        val = float(m.group(1))
        src = m.group(2)
        dst = m.group(3)

        def norm(u: str) -> str:
            if u.startswith("km") or u.startswith("kilometer"):
                return "km"
            if u.startswith("mi"):
                return "mi"
            if u.startswith("kg") or u.startswith("kilogram"):
                return "kg"
            if u.startswith("lb") or u.startswith("pound"):
                return "lb"
            if u in {"c", "celsius"}:
                return "c"
            if u in {"f", "fahrenheit"}:
                return "f"
            if u == "cm":
                return "cm"
            if u.startswith("in"):
                return "in"
            return u

        s, d = norm(src), norm(dst)
        pairs = {
            ("km", "mi"): val * 0.621371,
            ("mi", "km"): val / 0.621371,
            ("kg", "lb"): val * 2.20462,
            ("lb", "kg"): val / 2.20462,
            ("cm", "in"): val / 2.54,
            ("in", "cm"): val * 2.54,
            ("gb", "mb"): val * 1024,
            ("mb", "gb"): val / 1024,
            ("c", "f"): (val * 9 / 5) + 32,
            ("f", "c"): (val - 32) * 5 / 9,
        }
        if (s, d) in pairs:
            return f"{self._fmt_num(val)} {s} = {self._fmt_num(pairs[(s, d)])} {d}"
        return None

    def _search_files(self, query: str) -> str:
        q_low = query.lower()
        matches: list[str] = []
        max_results = 12
        base_depth = len(self.search_root.parts)

        for root, dirs, files in os.walk(self.search_root):
            # Skip hidden/system folders and limit depth for fast offline response
            dirs[:] = [d for d in dirs if not d.startswith(".") and d not in {"node_modules", "__pycache__", "AppData"}]
            if len(Path(root).parts) - base_depth > 4:
                dirs[:] = []
                continue
            for name in files:
                if q_low in name.lower():
                    matches.append(str(Path(root) / name))
                    if len(matches) >= max_results:
                        break
            if len(matches) >= max_results:
                break

        if not matches:
            return f"No files matching \"{query}\" found under {self.search_root}."
        return f"Found {len(matches)} file(s) matching \"{query}\":\n" + "\n".join(
            f"- {p}" for p in matches
        )

    def _system_info(self) -> str:
        usage = shutil.disk_usage(self.search_root)
        free_gb = usage.free / (1024**3)
        total_gb = usage.total / (1024**3)
        return (
            f"System: {platform.system()} {platform.release()} ({platform.machine()})\n"
            f"Python: {platform.python_version()}\n"
            f"Disk ({self.search_root}): {free_gb:.1f} GB free / {total_gb:.1f} GB total\n"
            f"Database: {self.memory.db_path}"
        )

    @staticmethod
    def _help_text() -> str:
        return (
            f"{APP_NAME} v{APP_VERSION} — Offline Commands:\n"
            "- Notes: `note: buy milk`, `show notes`, `search notes coffee`, `delete note 1`\n"
            "- Tasks: `add task finish slides`, `show tasks`, `done 1`, `delete task 1`\n"
            "- Timers: `set timer for 5 minutes`, `timers`\n"
            "- Math: `calculate (45 * 12) / 3`, `15% of 240`\n"
            "- Units: `10 km to miles`, `72 f to c`, `5 kg to lbs`\n"
            "- Files & System: `find file budget`, `system info`, `time`, `date`"
        )


# ---------------------------------------------------------------------------
# Local Web UI (Zero external dependencies)
# ---------------------------------------------------------------------------
WEB_HTML = """<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Ciel — Offline AI Assistant</title>
  <style>
    :root {
      --bg: #0f172a;
      --panel: #1e293b;
      --border: #334155;
      --text: #f1f5f9;
      --muted: #94a3b8;
      --accent: #38bdf8;
      --accent-dark: #0284c7;
      --user-bg: #0369a1;
      --ciel-bg: #1e293b;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: var(--bg);
      color: var(--text);
      height: 100vh;
      display: flex;
      flex-direction: column;
    }
    header {
      padding: 14px 20px;
      background: var(--panel);
      border-bottom: 1px solid var(--border);
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    header h1 { font-size: 1.15rem; font-weight: 600; display: flex; align-items: center; gap: 8px; }
    .badge {
      font-size: 0.75rem;
      background: rgba(56, 189, 248, 0.15);
      color: var(--accent);
      padding: 3px 8px;
      border-radius: 999px;
      border: 1px solid rgba(56, 189, 248, 0.3);
    }
    .quick-bar {
      padding: 10px 20px;
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      border-bottom: 1px solid var(--border);
      background: rgba(30, 41, 59, 0.5);
    }
    .chip {
      background: var(--panel);
      color: var(--text);
      border: 1px solid var(--border);
      border-radius: 999px;
      padding: 5px 12px;
      font-size: 0.82rem;
      cursor: pointer;
    }
    .chip:hover { border-color: var(--accent); color: var(--accent); }
    #chat {
      flex: 1;
      overflow-y: auto;
      padding: 20px;
      display: flex;
      flex-direction: column;
      gap: 12px;
      max-width: 860px;
      width: 100%;
      margin: 0 auto;
    }
    .msg {
      max-width: 80%;
      padding: 12px 15px;
      border-radius: 14px;
      line-height: 1.45;
      white-space: pre-wrap;
      font-size: 0.95rem;
    }
    .msg.user { align-self: flex-end; background: var(--user-bg); border-bottom-right-radius: 4px; }
    .msg.ciel { align-self: flex-start; background: var(--ciel-bg); border: 1px solid var(--border); border-bottom-left-radius: 4px; }
    form {
      padding: 14px 20px;
      background: var(--panel);
      border-top: 1px solid var(--border);
      display: flex;
      gap: 10px;
      justify-content: center;
    }
    .input-wrap { display: flex; gap: 10px; width: 100%; max-width: 860px; }
    input[type="text"] {
      flex: 1;
      padding: 12px 14px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: var(--bg);
      color: var(--text);
      font-size: 0.95rem;
      outline: none;
    }
    input[type="text"]:focus { border-color: var(--accent); }
    button[type="submit"] {
      padding: 0 20px;
      border: none;
      border-radius: 10px;
      background: var(--accent-dark);
      color: white;
      font-weight: 600;
      cursor: pointer;
    }
    button[type="submit"]:hover { background: var(--accent); color: #0f172a; }
  </style>
</head>
<body>
  <header>
    <h1>Ciel <span class="badge">Offline Ready</span></h1>
    <span style="font-size: 0.8rem; color: var(--muted);">Local Assistant</span>
  </header>
  <div class="quick-bar">
    <button class="chip" onclick="sendQuick('show tasks')">Tasks</button>
    <button class="chip" onclick="sendQuick('show notes')">Notes</button>
    <button class="chip" onclick="sendQuick('timers')">Timers</button>
    <button class="chip" onclick="sendQuick('system info')">System Info</button>
    <button class="chip" onclick="sendQuick('help')">Help</button>
  </div>
  <main id="chat">
    <div class="msg ciel">Hi! I'm Ciel, your self-hosted offline assistant. Ask me to save notes, manage tasks, set timers, do math, convert units, or find local files.</div>
  </main>
  <form id="form">
    <div class="input-wrap">
      <input id="input" type="text" placeholder="Type a command or message (e.g., 'add task buy milk')..." autocomplete="off" autofocus />
      <button type="submit">Send</button>
    </div>
  </form>
  <script>
    const chat = document.getElementById('chat');
    const form = document.getElementById('form');
    const input = document.getElementById('input');

    function addMsg(role, text) {
      const div = document.createElement('div');
      div.className = 'msg ' + role;
      div.textContent = text;
      chat.appendChild(div);
      chat.scrollTop = chat.scrollHeight;
    }

    async function sendText(text) {
      if (!text.trim()) return;
      addMsg('user', text);
      try {
        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: text })
        });
        const data = await res.json();
        addMsg('ciel', data.reply || 'No response.');
      } catch (err) {
        addMsg('ciel', 'Error reaching local Ciel server.');
      }
    }

    function sendQuick(cmd) { sendText(cmd); }

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = input.value;
      input.value = '';
      sendText(text);
    });

    setInterval(async () => {
      try {
        const res = await fetch('/api/alerts');
        const data = await res.json();
        (data.alerts || []).forEach(a => addMsg('ciel', '⏰ ' + a));
      } catch (_) {}
    }, 3000);
  </script>
</body>
</html>
"""


def make_handler(assistant: CielAssistant) -> type[BaseHTTPRequestHandler]:
    class CielHandler(BaseHTTPRequestHandler):
        def log_message(self, format: str, *args: Any) -> None:
            return  # Keep console clean

        def _send_json(self, code: int, payload: dict[str, Any]) -> None:
            body = json.dumps(payload).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self) -> None:
            if self.path == "/" or self.path.startswith("/?"):
                body = WEB_HTML.encode("utf-8")
                self.send_response(HTTPStatus.OK)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            elif self.path == "/api/alerts":
                self._send_json(HTTPStatus.OK, {"alerts": assistant.timers.pop_alerts()})
            elif self.path == "/api/health":
                self._send_json(HTTPStatus.OK, {"status": "ok", "name": APP_NAME, "version": APP_VERSION})
            else:
                self._send_json(HTTPStatus.NOT_FOUND, {"error": "Not found"})

        def do_POST(self) -> None:
            if self.path != "/api/chat":
                self._send_json(HTTPStatus.NOT_FOUND, {"error": "Not found"})
                return
            length = int(self.headers.get("Content-Length", "0"))
            raw = self.rfile.read(length)
            try:
                data = json.loads(raw.decode("utf-8"))
                msg = str(data.get("message", ""))
            except Exception:
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Invalid JSON"})
                return
            reply = assistant.handle(msg)
            self._send_json(HTTPStatus.OK, {"reply": reply})

    return CielHandler


# ---------------------------------------------------------------------------
# Entrypoints
# ---------------------------------------------------------------------------
def run_cli(assistant: CielAssistant) -> None:
    print(f"{APP_NAME} v{APP_VERSION} (Offline CLI). Type 'help' or 'exit'.")
    while True:
        try:
            user_in = input("\nYou > ").strip()
        except (EOFError, KeyboardInterrupt):
            print("\nGoodbye!")
            break
        if user_in.lower() in {"exit", "quit", "bye"}:
            print("Goodbye!")
            break
        print(f"{APP_NAME} > {assistant.handle(user_in)}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Ciel — Offline-First Personal AI Assistant")
    parser.add_argument("--cli", action="store_true", help="Run in interactive terminal mode")
    parser.add_argument("--ask", type=str, help="Run a single query/action and exit")
    parser.add_argument("--host", type=str, default="127.0.0.1", help="Web server host (default: 127.0.0.1)")
    parser.add_argument("--port", type=int, default=8080, help="Web server port (default: 8080)")
    parser.add_argument("--db", type=Path, default=DEFAULT_DB_PATH, help="SQLite database path")
    parser.add_argument("--no-ollama", action="store_true", help="Disable local Ollama LLM fallback")
    parser.add_argument("--no-browser", action="store_true", help="Do not auto-open browser on startup")
    args = parser.parse_args()

    assistant = CielAssistant(db_path=args.db, use_ollama=not args.no_ollama)

    if args.ask:
        print(assistant.handle(args.ask))
        return

    if args.cli:
        run_cli(assistant)
        return

    server = ThreadingHTTPServer((args.host, args.port), make_handler(assistant))
    url = f"http://{args.host}:{args.port}"
    print(f"{APP_NAME} is running offline at {url}")
    print("Press Ctrl+C to stop.")
    if not args.no_browser and args.host in {"127.0.0.1", "localhost"}:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down Ciel...")
        server.server_close()


if __name__ == "__main__":
    main()
```


