<div align="center">

<img src="frontend/public/WBSL%20Bridge%20logo.png" alt="WBSL Bridge Logo" width="420" />

# WBSL Bridge

**Intent-Aware Bidirectional Sign Language Communication for the Deaf Community of West Bengal**

![Status](https://img.shields.io/badge/status-active%20research-34d399)
![Inference](https://img.shields.io/badge/inference-CPU%20only-0ea5e9)
![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![ONNX Runtime](https://img.shields.io/badge/ONNX_Runtime-005CED?logo=onnx&logoColor=white)
![MediaPipe](https://img.shields.io/badge/MediaPipe-0097A7?logo=google&logoColor=white)

<img src="docs/assets/model%20front%20view.png" alt="WBSL Bridge 3D avatar" width="360" />

</div>

---

## Overview

WBSL Bridge is a CPU-only, offline-capable system that translates in both directions between West Bengal sign language (WBSL / ISL / BdSL) and Bengali.

- **Sign to Bengali:** live camera recognition, grammatical Bengali text, and speech.
- **Bengali to Sign:** typed or spoken Bengali replayed as signs by a 3D avatar.

> [!NOTE]
> The two directions are separate workflows, not a simultaneous two-way conversation.

## The Problem

No existing system handles continuous WBSL/ISL/BdSL signing or translates it to Bengali. Every "Bengali Sign Language" project targets Bangladesh BdSL, a linguistically separate language, and the only public resource for West Bengal is 170 Wikisigns entries.

## Approach

| Step | How |
|---|---|
| **Collect data** | A custom data collector tool and a field survey build the first continuous WBSL dataset. |
| **Recognise on CPU** | A multi-view DTW + BiLSTM hybrid runs without a GPU or the cloud. |
| **Speak Bengali** | A constrained LLM turns glosses into grammatical Bengali, online or offline. |
| **Go both ways** | Bengali text or speech is mapped to supported signs and played on a 3D avatar. |

## Features

- Live sign recognition over WebSocket (browser or server landmark extraction)
- 98-value shoulder-normalized features in 64-frame clips, scored by BiLSTM ONNX + DTW
- Streamed Bengali generation with configurable text-to-speech
- Bengali-to-sign with unsupported-concept reporting
- Learn Signs mode (`/text-to-sign`): search the vocabulary and preview signs on the avatar
- Optional 7-class ViT emotion recognition
- Admin viewer for training clips, with predictions and confidence

## Architecture

```mermaid
flowchart LR
    A["Webcam"] --> B["MediaPipe"] --> C["98-value frames<br/>64-frame clips"]
    C --> D["BiLSTM ONNX + DTW"] --> E["Gloss"]
    E --> F["Bengali NLG"] --> G["Text + TTS"]
    H["Bengali text / speech"] --> I["Gloss planning"] --> J["3D avatar"]
```

## Tech Stack

| Layer | Technologies |
|---|---|
| Vision | MediaPipe, OpenCV |
| Recognition | BiLSTM ONNX Runtime (CPU), multi-view DTW |
| Language | OpenAI-compatible provider, selected by `AI_MODE` |
| Speech | HIMA ONNX, Silero VAD, edge-tts / BanglaTTS, optional ElevenLabs |
| Avatar | Three.js, React Three Fiber |
| Frontend | Next.js 16, React 19, TypeScript, Tailwind CSS |
| Backend | FastAPI, Python, NumPy, ONNX Runtime |

## Getting Started

<details>
<summary>Setup</summary>

```bash
# Backend (adjust to your layout)
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload

# Frontend
cd frontend && npm install && npm run dev
```

Set `AI_MODE=online` or `offline` in `.env`. Emotion recognition needs `models/emotion/vit_emotion.onnx`.

</details>

## Roadmap

- [x] WBSL data collector tool
- [x] Field survey
- [ ] Expanded sign vocabulary (in progress)
- [ ] Community contributions with human verification
- [ ] Unknown sign handling: report "Not sure" instead of forcing a guess
- [ ] Per-sign image / GIF references
- [ ] Reuse the data collector for other regional sign languages across India

## Team

| Name | Roll No. | Role |
|---|---|---|
| Sabir Ali Mondal | 34900123032 | Project Lead & System Developer |
| Koushaki Singha | 34900124074 | Dataset Building |
| Monirul Halder | 34900123021 | Dataset Building |
| Firdos Shakih | 34900123011 | Dataset Building |

**Mentor:** Prof. Prabir Kr. Naskar, Dept. of CSE, Cooch Behar Government Engineering College
**Session:** 2025-2026, B.Tech 7th Semester