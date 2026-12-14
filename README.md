# NOVA — Next-Generation Virtual Human AI Assistant

**Identity:** Your Personal Virtual Human AI (`Neel` Persona)  
**Tagline:** *"More Than an Assistant. Your Digital Intelligence."*

---

## Architecture Overview

NOVA is structured as a production-oriented monorepo:

- **`apps/web`** — Next.js 16 (App Router, TypeScript, Tailwind CSS, Zustand, Three.js + React Three Fiber)
  - **Center Stage (`NeelAvatar3D`)**: Real-time 3D human avatar with blinking, eye saccades, facial expressions, audio-driven lip sync (`Web Audio AnalyserNode`), and both hands animated across idle, listening, thinking, and speaking states.
  - **Voice Engine**: ElevenLabs Multilingual v2 streaming TTS (`/api/voice/tts`) + Browser SpeechRecognition STT + barge-in interruption + English & Hindi support.
  - **Multi-Agent Orchestrator**: Gemini-powered orchestrator coordinating TaskAgent, ReminderAgent, MemoryAgent, MeetingAgent, StockAgent, YouTubeAgent (*Astitva – Psychology & Human Behaviour*), CodingAgent, StudyAgent, and DesktopAgent.
  - **Persistence**: Neon PostgreSQL (`DATABASE_URL` via `pg` + `apps/web/db/migrations/001_init.sql`) with automatic local `node:sqlite` fallback for zero-config local development.
- **`apps/desktop-agent`** — Lightweight Python FastAPI + Playwright + PyAutoGUI + PySide6 local Windows bridge bound strictly to `127.0.0.1:8765` using `NOVA_AGENT_SHARED_SECRET`.
- **`packages/shared`** — Shared TypeScript domain contracts.

---

## Local Setup

1. **Install Node dependencies**:
   ```powershell
   npm install
   ```

2. **Install Python dependencies for Whisper subtitles**:
   ```powershell
   python -m pip install --user faster-whisper
   ```

3. **Remotion Headless Browser (downloaded automatically on first render, or pre-download)**:
   ```powershell
   npx --workspace=apps/web remotion browser ensure
   ```

4. **Configure server-side secrets**:
   Copy `.env.example` to `apps/web/.env.local` and set your keys:
   - `GEMINI_API_KEY` (Script, Storyboard & Intelligence)
   - `ELEVENLABS_API_KEY` & `ELEVENLABS_VOICE_ID` (Male Hindi/English Voiceover)
   - Optional Visuals: `PEXELS_API_KEY`, `PIXABAY_API_KEY` (Wikimedia Commons CC/PD works with no key)
   - Optional Publishing: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_OAUTH_ACCESS_TOKEN`, `YOUTUBE_API_KEY`, `YOUTUBE_CHANNEL_ID`, `META_INSTAGRAM_ACCESS_TOKEN`, `META_INSTAGRAM_BUSINESS_ID`, `PUBLIC_APP_URL`

   > **Security:** Never prefix private API keys with `NEXT_PUBLIC_`. All AI, Voice, YouTube, and Desktop bridge calls run exclusively through Next.js server routes.

3. **Run the web command center**:
   ```powershell
   npm run dev
   ```
   Open `http://localhost:3000`.

4. **(Optional) Start the Windows Desktop Agent**:
   See [apps/desktop-agent/README.md](apps/desktop-agent/README.md).

---

## Testing & Verification

```powershell
npm run typecheck
npm run test
npm run build
```

---

## Deploying to Vercel + Neon PostgreSQL

1. Provision a Neon PostgreSQL database and run `apps/web/db/migrations/001_init.sql` (also auto-applied if missing).
2. In Vercel, set the **Root Directory** to `apps/web` (or configure monorepo build command `npm run build` from repo root).
3. Add environment variables from `.env.example` in Vercel Project Settings.
4. Keep `apps/desktop-agent` running locally on Windows; never expose port `8765` to the public internet.
