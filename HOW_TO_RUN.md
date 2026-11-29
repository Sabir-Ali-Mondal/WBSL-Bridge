
# WBSL Bridge — Complete Setup & Run Guide

Windows | Python 3.11 | Next.js | FastAPI | KoboldCpp | Tailscale Funnel

---

## 1. One-Time Setup

### Prerequisites
- Python 3.11
- Node.js (LTS)
- Git
- Tailscale (for remote access)

### Create Python Virtual Environment

Run from the repository root:

```powershell
py -3.11 -m venv .venv

.\.venv\Scripts\python.exe -m pip install --upgrade pip

.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

The root `.venv\` environment is shared by:
- FastAPI Backend
- Speech Recognition
- Bengali TTS

The launcher does not depend on anything inside `tests\`.

### Optional: Training Dependencies

Only required for model training:

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-training.txt
```

Training datasets and extracted sequences are local-only and ignored by Git:

```text
model_training_zone/
├── dataset/
└── dataset_train/
```

---

## 2. Configure AI

Create a root-level `.env` using `.env.example`.

### A. Offline Mode (KoboldCpp)

```env
AI_MODE=offline

AI_OFFLINE_BASE_URL=http://localhost:5001/v1
AI_OFFLINE_API_KEY=KoboldCppApi
AI_OFFLINE_MODEL_NAME=NVIDIA-Nemotron-3.5-Bolt-E4B-UD-Q3_K_XL.gguf

AI_STREAM=true
AI_REASONING=true
AI_REASONING_EFFORT=low
AI_TIMEOUT=180
```

Requirements:
- Place the configured GGUF model inside `models\llm\`.
- KoboldCpp starts locally in offline mode.
- OpenAI-compatible API runs on port 5001.

### B. Online Mode (OpenRouter)

```env
AI_MODE=online

AI_ONLINE_BASE_URL=https://openrouter.ai/api/v1
AI_ONLINE_API_KEY=YOUR_OPENROUTER_API_KEY
AI_ONLINE_MODEL_NAME=google/gemma-4-26b-a4b-it:free

AI_STREAM=true
AI_REASONING=true
AI_REASONING_EFFORT=low
AI_TIMEOUT=180
```

Requirements:
- Provide a valid OpenRouter API key.
- Online mode uses OpenRouter directly.
- No local AI server is started.

---

## 3. Start WBSL Bridge

Open PowerShell:

```powershell
cd "D:\Download\Projects\WBSL Bridge"

.\start.ps1
```

The launcher starts:

| Service | Address | Port |
|---|---|---|
| FastAPI Backend | http://localhost:8200 | 8200 |
| Next.js Frontend | http://localhost:3000 | 3000 |
| KoboldCpp API (offline mode) | http://localhost:5001/v1/ | 5001 |

### Launcher Behaviour

- Uses the root `.venv` Python environment.
- Starts FastAPI and Next.js.
- Starts KoboldCpp in offline mode when the configured model is available.
- Reuses an existing backend on port 8200 instead of starting a duplicate.
- Reports and stops if another process owns port 8200.
- Does not automatically switch between online and offline AI modes.

### Open Application

```text
http://localhost:3000
```

---

# 4. Tailscale Funnel — Remote Access Setup

## 4.1 Architecture

- Frontend: Next.js (port 3000)
- Backend: FastAPI + Uvicorn with local SSL (port 8200)
- AI Model: ONNX LSTM (61 classes) + Hybrid DTW
- Public Tunnels: Tailscale Funnel
- Local processing: Laptop hardware

## 4.2 Permanent Public URLs

Tailscale hostname:

```text
sam.tailda5b56.ts.net
```

| Service | Public URL |
|---|---|
| Frontend | https://sam.tailda5b56.ts.net |
| Sign-to-Text | https://sam.tailda5b56.ts.net/sign-to-text |
| Backend REST API | https://sam.tailda5b56.ts.net:8443/api |
| Backend WebSocket | wss://sam.tailda5b56.ts.net:8443/ws |

Use the actual WebSocket route configured in FastAPI if it differs from `/ws`.

## 4.3 Tailscale Funnel Port Mapping

| Public Port | Local Destination |
|---|---|
| 443 | http://127.0.0.1:3000 |
| 8443 | https+insecure://127.0.0.1:8200 |

The `https+insecure://` target is required because local Uvicorn uses a self-signed SSL certificate.

### Start Frontend Funnel

```powershell
tailscale funnel --bg 3000
```

### Start Backend Funnel

```powershell
tailscale funnel --bg --https=8443 https+insecure://127.0.0.1:8200
```

---

## 4.4 Frontend Environment Configuration

File: `frontend/.env.local`

```env
NEXT_PUBLIC_API_URL=https://sam.tailda5b56.ts.net:8443/api
NEXT_PUBLIC_API_HOST=sam.tailda5b56.ts.net:8443
NEXT_PUBLIC_WS_URL=wss://sam.tailda5b56.ts.net:8443/ws
```

Important:
- Configure the actual backend WebSocket endpoint.
- These variables are public frontend variables.
- Restart Next.js after changing environment variables.

## 4.5 Next.js Configuration

File: `frontend/next.config.ts`

```typescript
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: [
    "sam.tailda5b56.ts.net",
  ],
};

export default nextConfig;
```

## 4.6 FastAPI CORS Configuration

In `main.py`, ensure the public frontend origin is allowed:

```python
allow_origins=[
    "https://sam.tailda5b56.ts.net",
]
```

Keep other required local development origins.

---

# 5. Daily Remote Access Workflow

After completing the initial setup:

1. Start Tailscale and ensure it is connected.
2. Open PowerShell.
3. Start WBSL Bridge:

```powershell
cd "D:\Download\Projects\WBSL Bridge"

.\start.ps1
```

4. Verify Funnel:

```powershell
tailscale funnel status
```

5. Share the application link:

```text
https://sam.tailda5b56.ts.net/sign-to-text
```

The frontend and backend tunnels must both be active.

---

# 6. Quick PowerShell Commands

| Action | Command |
|---|---|
| Check Funnel Status | `tailscale funnel status` |
| Start Frontend Tunnel | `tailscale funnel --bg 3000` |
| Start Backend Tunnel | `tailscale funnel --bg --https=8443 https+insecure://127.0.0.1:8200` |
| Stop Frontend Tunnel | `tailscale funnel --https=443 off` |
| Stop Backend Tunnel | `tailscale funnel --https=8443 off` |
| Check Backend Health | `curl.exe -k https://sam.tailda5b56.ts.net:8443/api/system/health` |

---

# 7. Important Technical Notes

## Laptop Availability
- Laptop must remain powered on.
- Backend and frontend must remain running.
- Sleep or shutdown makes the application unavailable.
- Friends may receive `502 Bad Gateway` when local servers are stopped.

## AI and Model Processing

| Component | Processing |
|---|---|
| ONNX LSTM Recognition | Local |
| Hybrid DTW Confirmation | Local |
| Speech Recognition | Local |
| Bengali TTS | Local |
| KoboldCpp (Offline AI) | Local |
| OpenRouter (Online AI) | Cloud |

In online mode, AI prompts and relevant data sent to OpenRouter leave the laptop.

## Network and Privacy
- Tailscale Funnel exposes configured services publicly.
- Public URLs do not automatically provide application authentication.
- Add authentication and appropriate API protections before sharing sensitive data.
- Do not expose development or administrative endpoints unnecessarily.

---

# 8. Port Reference

| Port | Purpose |
|---|---|
| 3000 | Next.js Frontend |
| 5001 | KoboldCpp API |
| 8200 | FastAPI Backend |
| 443 | Public Frontend HTTPS |
| 8443 | Public Backend HTTPS |

---

# 9. Final Startup Checklist

- [ ] Python 3.11 installed
- [ ] Node.js installed
- [ ] Root `.venv` created
- [ ] `requirements.txt` installed
- [ ] Root `.env` configured
- [ ] GGUF model available (offline mode only)
- [ ] Frontend `.env.local` configured
- [ ] Next.js `allowedDevOrigins` configured
- [ ] FastAPI CORS configured
- [ ] Tailscale connected
- [ ] Frontend Funnel running
- [ ] Backend Funnel running
- [ ] Backend health endpoint responding
- [ ] Frontend accessible locally
- [ ] Public application URL accessible

**WBSL Bridge is ready for local operation and remote sharing.**
