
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

AI_OFFLINE_BASE_URL=<configured-offline-ai-base-url>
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
- Set its address and port in `AI_OFFLINE_BASE_URL`.

### B. Online Mode (OpenRouter)

```env
AI_MODE=online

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

# 3. Start WBSL Bridge

The repository-root `.env` is the single connection configuration for the
frontend, backend, phone pairing, and local AI endpoint. Copy the
**WBSL SERVER CONNECTIONS** block from `.env.example` into your existing `.env`
and edit it there; keep any existing AI credentials and model settings.
`start.ps1` uses the example values as defaults and overrides them with `.env`.

| Setting | Controls |
|---|---|
| `WBSL_API_BASE_URL` | Browser REST API base URL |
| `WBSL_WS_BASE_URL` | Browser WebSocket server origin |
| `WBSL_BACKEND_HOST`, `WBSL_BACKEND_PORT` | Uvicorn bind address and port |
| `WBSL_FRONTEND_PORT` | Next.js development server port |
| `WBSL_CORS_ORIGINS` | Allowed browser origins for FastAPI |
| `WBSL_NEXT_ALLOWED_DEV_ORIGINS` | Additional Next.js development origins |
| `WBSL_PHONE_PUBLIC_BASE_URL` | Optional public base URL for phone-camera links |
| `AI_OFFLINE_BASE_URL`, `AI_ONLINE_BASE_URL` | Offline or cloud AI server endpoint |

Open PowerShell in the repository and run:

```powershell
.\start.ps1
```

The launcher starts FastAPI and Next.js using the configured ports. In offline
AI mode, it starts KoboldCpp on the port in `AI_OFFLINE_BASE_URL`. Frontend
connection values are injected at build/start time; restart Next.js after
changing the root `.env`.

---

# 4. Remote Access

For a reverse proxy or Tailscale Funnel, change the relevant values in the
repository-root `.env` rather than editing frontend or backend source files:

```env
WBSL_API_BASE_URL=https://<public-backend-host>:<public-backend-port>/api
WBSL_WS_BASE_URL=wss://<public-backend-host>:<public-backend-port>
WBSL_CORS_ORIGINS=https://<public-frontend-origin>
WBSL_NEXT_ALLOWED_DEV_ORIGINS=<frontend-hostname>
WBSL_PHONE_PUBLIC_BASE_URL=https://<phone-reachable-backend-host>:<public-backend-port>
```

Use the exact frontend origin (including scheme and any non-default port) in
`WBSL_CORS_ORIGINS`. `WBSL_NEXT_ALLOWED_DEV_ORIGINS` is a comma-separated list
of hostnames, without schemes. Keep the local bind port and any public tunnel
port mapping aligned with the values in `.env`.

When using Tailscale Funnel, map the configured frontend and backend listeners
to the public ports. The backend tunnel target uses the configured local backend
port; because the local backend uses a self-signed certificate, use the
Tailscale-supported insecure HTTPS target option. Restart the frontend after
changing public API or WebSocket URLs.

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

Use the configured public frontend URL and route, for example
`<public-frontend-url>/sign-to-text`.

The frontend and backend tunnels must both be active.

---

# 6. Quick PowerShell Commands

| Action | Command |
|---|---|
| Check Funnel Status | `tailscale funnel status` |
| Start Frontend Tunnel | `tailscale funnel --bg <configured-frontend-port>` |
| Start Backend Tunnel | `tailscale funnel --bg --https=<public-backend-port> https+insecure://<backend-host>:<WBSL_BACKEND_PORT>` |
| Stop a Tunnel | `tailscale funnel --https=<public-port> off` |
| Check Backend Health | Request `<WBSL_API_BASE_URL>/system/health` |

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

# 8. Connection Settings

| Environment setting | Purpose |
|---|---|
| `WBSL_FRONTEND_HOST`, `WBSL_FRONTEND_PORT` | Next.js bind host and port |
| `WBSL_BACKEND_HOST`, `WBSL_BACKEND_PORT` | FastAPI bind host and port |
| `AI_OFFLINE_BASE_URL` | KoboldCpp API address and port |
| `WBSL_API_BASE_URL`, `WBSL_WS_BASE_URL` | Public backend HTTP and WebSocket addresses |
| `WBSL_CORS_ORIGINS` | Allowed frontend origins |
| Tailscale Funnel configuration | Public tunnel ports and local target mapping |

---

# 9. Final Startup Checklist

- [ ] Python 3.11 installed
- [ ] Node.js installed
- [ ] Root `.venv` created
- [ ] `requirements.txt` installed
- [ ] Root `.env` configured
- [ ] GGUF model available (offline mode only)
- [ ] Frontend and backend connection settings configured in root `.env`
- [ ] Public frontend origin added to `WBSL_CORS_ORIGINS` when remote
- [ ] Remote development hostname added to `WBSL_NEXT_ALLOWED_DEV_ORIGINS` when needed
- [ ] Tailscale connected
- [ ] Frontend Funnel running
- [ ] Backend Funnel running
- [ ] Backend health endpoint responding
- [ ] Frontend accessible locally
- [ ] Public application URL accessible

**WBSL Bridge is ready for local operation and remote sharing.**
