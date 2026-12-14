# NOVA Windows Desktop Agent

Lightweight local bridge running on **127.0.0.1:8765** so NOVA's cloud/web command center can perform approved Windows file, VS Code, screenshot, and Playwright browser actions.

## Setup

```powershell
cd "apps/desktop-agent"
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
playwright install chromium
```

Set the matching shared secret (must match `NOVA_AGENT_SHARED_SECRET` in `apps/web/.env.local`):

```powershell
$env:NOVA_AGENT_SHARED_SECRET = "nova-desktop-local-bridge-token-2026"
python main.py
```

Or launch with the optional Windows System Tray icon:

```powershell
python tray.py
```
