"""
NOVA Windows Desktop Agent (Local Bridge)
Runs strictly on 127.0.0.1 and authenticates requests with NOVA_AGENT_SHARED_SECRET.
Never expose this server directly to the public internet.
"""

from __future__ import annotations

import json
import os
import platform
import shutil
import subprocess
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict

import psutil
from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

START_TIME = time.time()
DATA_DIR = Path(__file__).parent / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)
AUDIT_LOG = DATA_DIR / "desktop_audit.jsonl"

SHARED_SECRET = os.environ.get(
    "NOVA_AGENT_SHARED_SECRET", "nova-desktop-local-bridge-token-2026"
)

ALLOWED_APPS: Dict[str, list[str]] = {
    "notepad": ["notepad.exe"],
    "calc": ["calc.exe"],
    "calculator": ["calc.exe"],
    "explorer": ["explorer.exe"],
    "vscode": ["code"],
    "chrome": ["cmd", "/c", "start", "chrome"],
    "edge": ["cmd", "/c", "start", "msedge"],
}

app = FastAPI(title="NOVA Windows Desktop Agent", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


class ExecuteRequest(BaseModel):
    action: str
    params: Dict[str, Any] = {}


def write_audit(action: str, status: str, detail: str = "") -> None:
    entry = {
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "action": action,
        "status": status,
        "detail": detail[:300],
    }
    with AUDIT_LOG.open("a", encoding="utf-8") as fh:
        fh.write(json.dumps(entry) + "\n")


def verify_token(token: str | None) -> None:
    if SHARED_SECRET and token != SHARED_SECRET:
        write_audit("auth", "denied", "Invalid x-nova-token")
        raise HTTPException(status_code=401, detail="Invalid desktop agent token")


@app.get("/health")
def health(x_nova_token: str | None = Header(default=None)) -> Dict[str, Any]:
    verify_token(x_nova_token)
    return {
        "ok": True,
        "hostname": platform.node(),
        "os": f"{platform.system()} {platform.release()}",
        "cpu_percent": psutil.cpu_percent(interval=0.1),
        "ram_percent": psutil.virtual_memory().percent,
        "uptime_seconds": int(time.time() - START_TIME),
        "capabilities": [
            "open_app",
            "close_app",
            "list_windows",
            "focus_window",
            "volume_up",
            "volume_down",
            "volume_mute",
            "media_play_pause",
            "media_next",
            "media_prev",
            "system_stats",
            "list_files",
            "search_files",
            "create_folder",
            "open_file",
            "read_file",
            "rename_file",
            "move_file",
            "open_vscode",
            "open_url",
            "search_web",
            "take_screenshot",
            "create_document",
        ],
    }


@app.post("/execute")
def execute(
    req: ExecuteRequest, x_nova_token: str | None = Header(default=None)
) -> Dict[str, Any]:
    verify_token(x_nova_token)
    action = req.action.strip()
    params = req.params

    try:
        if action == "list_files":
            raw_path = str(params.get("path") or Path.home())
            target = Path(raw_path).expanduser().resolve()
            if not target.exists() or not target.is_dir():
                raise HTTPException(status_code=400, detail=f"Not a valid folder: {target}")
            entries = []
            for item in sorted(target.iterdir(), key=lambda p: (not p.is_dir(), p.name.lower()))[:80]:
                entries.append(
                    {
                        "name": item.name,
                        "is_dir": item.is_dir(),
                        "size": item.stat().st_size if item.is_file() else None,
                    }
                )
            write_audit(action, "success", str(target))
            return {"ok": True, "result": {"path": str(target), "entries": entries}}

        if action == "open_app":
            app_name = str(params.get("name", "")).strip().lower()
            cmd = ALLOWED_APPS.get(app_name)
            if not cmd:
                raise HTTPException(
                    status_code=400,
                    detail=f"App '{app_name}' is not in the safe allowlist: {sorted(ALLOWED_APPS)}",
                )
            subprocess.Popen(cmd, shell=False)
            write_audit(action, "success", app_name)
            return {"ok": True, "result": {"launched": app_name}}

        if action == "open_vscode":
            target = str(params.get("path") or Path.home())
            code_bin = shutil.which("code")
            if not code_bin:
                raise HTTPException(status_code=400, detail="VS Code CLI 'code' not found in PATH")
            subprocess.Popen([code_bin, target], shell=False)
            write_audit(action, "success", target)
            return {"ok": True, "result": {"opened_in_vscode": target}}

        if action == "take_screenshot":
            import pyautogui  # lazy import so headless setups still boot

            out_path = DATA_DIR / f"screenshot_{int(time.time())}.png"
            img = pyautogui.screenshot()
            img.save(out_path)
            write_audit(action, "success", str(out_path))
            return {"ok": True, "result": {"saved_to": str(out_path)}}

        if action in ("open_url", "search_web"):
            from playwright.sync_api import sync_playwright

            if action == "search_web":
                q = str(params.get("query", "")).strip()
                if not q:
                    raise HTTPException(status_code=400, detail="Missing search query")
                target_url = f"https://duckduckgo.com/?q={q.replace(' ', '+')}"
            else:
                target_url = str(params.get("url", "")).strip()
                if not target_url.startswith(("http://", "https://")):
                    raise HTTPException(status_code=400, detail="Only http/https URLs permitted")

            with sync_playwright() as p:
                browser = p.chromium.launch(headless=True)
                page = browser.new_page()
                page.goto(target_url, timeout=15000, wait_until="domcontentloaded")
                title = page.title()
                text_excerpt = page.inner_text("body")[:2500]
                browser.close()

            write_audit(action, "success", target_url)
            return {
                "ok": True,
                "result": {"url": target_url, "title": title, "excerpt": text_excerpt},
            }

        if action == "system_stats":
            bat = psutil.sensors_battery()
            disk = psutil.disk_usage("/")
            res = {
                "hostname": platform.node(),
                "os": f"{platform.system()} {platform.release()}",
                "cpu_percent": psutil.cpu_percent(interval=0.1),
                "ram_percent": psutil.virtual_memory().percent,
                "battery": {"percent": bat.percent, "charging": bat.power_plugged} if bat else None,
                "disk": {"free_gb": round(disk.free / (1024 ** 3), 1), "total_gb": round(disk.total / (1024 ** 3), 1)},
            }
            write_audit(action, "success", str(res["cpu_percent"]))
            return {"ok": True, "result": res}

        if action in ("volume_up", "volume_down", "volume_mute", "media_play_pause", "media_next", "media_prev"):
            import pyautogui
            key_map = {
                "volume_up": "volumeup",
                "volume_down": "volumedown",
                "volume_mute": "volumemute",
                "media_play_pause": "playpause",
                "media_next": "nexttrack",
                "media_prev": "prevtrack",
            }
            steps = min(15, max(1, int(params.get("steps", 5)))) if action in ("volume_up", "volume_down") else 1
            for _ in range(steps):
                pyautogui.press(key_map[action])
            write_audit(action, "success", f"steps={steps}")
            return {"ok": True, "result": {"action": action, "steps": steps}}

        if action == "create_folder":
            target = Path(str(params.get("path", ""))).expanduser().resolve()
            target.mkdir(parents=True, exist_ok=True)
            write_audit(action, "success", str(target))
            return {"ok": True, "result": {"created_folder": str(target)}}

        if action == "open_file":
            target = Path(str(params.get("path", ""))).expanduser().resolve()
            if not target.exists():
                raise HTTPException(status_code=400, detail=f"Not found: {target}")
            os.startfile(str(target))
            write_audit(action, "success", str(target))
            return {"ok": True, "result": {"opened": str(target)}}

        if action == "create_document":
            file_path = Path(str(params.get("path", DATA_DIR / "nova_note.txt"))).resolve()
            content = str(params.get("content", ""))
            file_path.parent.mkdir(parents=True, exist_ok=True)
            file_path.write_text(content, encoding="utf-8")
            write_audit(action, "success", str(file_path))
            return {"ok": True, "result": {"written": str(file_path)}}

        if action == "read_file":
            file_path = Path(str(params.get("path", ""))).expanduser().resolve()
            if not file_path.exists() or not file_path.is_file():
                raise HTTPException(status_code=400, detail=f"File not found: {file_path}")
            content = file_path.read_text(encoding="utf-8", errors="replace")[:20000]
            write_audit(action, "success", str(file_path))
            return {"ok": True, "result": {"path": str(file_path), "content": content}}

        if action == "rename_file":
            src = Path(str(params.get("path", ""))).expanduser().resolve()
            new_name = str(params.get("new_name", "")).strip()
            if not src.exists() or not new_name or "/" in new_name or "\\" in new_name:
                raise HTTPException(status_code=400, detail="Invalid source path or new_name")
            dst = src.with_name(new_name)
            src.rename(dst)
            write_audit(action, "success", f"{src} -> {dst}")
            return {"ok": True, "result": {"renamed_to": str(dst)}}

        if action == "move_file":
            src = Path(str(params.get("src", ""))).expanduser().resolve()
            dst = Path(str(params.get("dst", ""))).expanduser().resolve()
            if not src.exists():
                raise HTTPException(status_code=400, detail=f"Source not found: {src}")
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.move(str(src), str(dst))
            write_audit(action, "success", f"{src} -> {dst}")
            return {"ok": True, "result": {"moved_to": str(dst)}}

        if action == "close_app":
            app_name = str(params.get("name", "")).strip().lower()
            allowed_proc = {
                "notepad": "notepad.exe",
                "calculator": "CalculatorApp.exe",
                "calc": "CalculatorApp.exe",
                "chrome": "chrome.exe",
                "edge": "msedge.exe",
            }
            proc_name = allowed_proc.get(app_name)
            if not proc_name:
                raise HTTPException(status_code=400, detail=f"App '{app_name}' not in safe close allowlist")
            closed = 0
            for proc in psutil.process_iter(["name"]):
                if (proc.info.get("name") or "").lower() == proc_name.lower():
                    proc.terminate()
                    closed += 1
            write_audit(action, "success", f"{proc_name} ({closed} closed)")
            return {"ok": True, "result": {"closed": closed, "process": proc_name}}

        raise HTTPException(status_code=400, detail=f"Unsupported action: {action}")
    except HTTPException:
        raise
    except Exception as exc:
        write_audit(action, "error", str(exc))
        raise HTTPException(status_code=500, detail=str(exc)) from exc


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=8765, log_level="info")
