# Movable Games: Multimodal AI Services

<p align="left">
  <img alt="Python" src="https://img.shields.io/badge/Python-3.9+-3776AB?logo=python&logoColor=white">
  <img alt="Flask" src="https://img.shields.io/badge/Flask-REST-000000?logo=flask&logoColor=white">
  <img alt="Node.js" src="https://img.shields.io/badge/Node.js-18+-339933?logo=node.js&logoColor=white">
  <img alt="Express" src="https://img.shields.io/badge/Express-REST-000000?logo=express&logoColor=white">
  <img alt="Azure AI Speech" src="https://img.shields.io/badge/Azure_AI-Speech-0078D4?logo=microsoftazure&logoColor=white">
  <img alt="Vertex AI Veo 3" src="https://img.shields.io/badge/Vertex_AI-Veo_3-4285F4?logo=googlecloud&logoColor=white">
  <img alt="Cloud Functions" src="https://img.shields.io/badge/GCP-Cloud_Functions-4285F4?logo=googlecloud&logoColor=white">
</p>

This repository is the **AI service layer** for **Movable Games**, an educational game platform for students.
Each AI capability runs as its own small REST microservice. The game engine calls it over HTTP and never imports a model SDK.

| Capability | Service | Provider / Model | Runtime | Default port |
|---|---|---|---|---|
| 🎙️ **Speech → Text** (a student speaks to the game) | [`services/speech-to-text`](services/speech-to-text) | Azure AI Speech (STT) | Flask (Python) **or** Express (Node.js) | `5000` |
| 🔊 **Text → Speech** (the game speaks back) | [`services/text-to-speech`](services/text-to-speech) | Azure AI Speech, neural voices | Flask (Python) | `5001` |
| 🎬 **Text → Video** (generated in-game scenes and clips) | [`services/video-generation`](services/video-generation) | Google Vertex AI **Veo 3** | Express (Node.js) **or** Cloud Functions | `3000` |

> **Why microservices?** The game client depends only on a stable HTTP contract such as `POST /speech-to-text` or `POST /api/generate-video`.
> Changing the model, region, voice or vendor happens inside one service and its env config. Nothing changes in the game.

---

## Table of contents
- [Architecture](#architecture)
- [Request flows](#request-flows)
- [Repository structure](#repository-structure)
- [Quick start](#quick-start)
- [API reference](#api-reference)
- [Design decisions](#design-decisions)
- [Security](#security)
- [Known limitations & roadmap](#known-limitations--roadmap)

---

## Architecture

```mermaid
flowchart LR
    subgraph Client["🎮 Movable Games client"]
        GE[Game engine / UI]
        MIC[(Microphone)]
        SPK[(Speaker)]
    end

    subgraph AI["AI service layer (this repo)"]
        direction TB
        STT["speech-to-text<br/>Flask · Express<br/>POST /speech-to-text"]
        TTS["text-to-speech<br/>Flask<br/>POST /speak"]
        VID["video-generation<br/>Express · Cloud Function<br/>POST /api/generate-video<br/>GET /api/check-status/:id"]
    end

    subgraph Providers["Managed AI providers"]
        AZS["Azure AI Speech<br/>(recognition + neural TTS)"]
        VTX["Google Vertex AI<br/>Veo 3 · predictLongRunning"]
    end

    MIC --> GE
    GE -- "WAV upload (multipart)" --> STT
    STT -- "transcript JSON" --> GE
    GE -- "text JSON" --> TTS
    TTS -. "audio" .-> SPK
    GE -- "prompt JSON" --> VID
    VID -- "operationId → base64 MP4" --> GE

    STT -- "SDK · subscription key" --> AZS
    TTS -- "SDK · subscription key" --> AZS
    VID -- "REST · OAuth2 (ADC / service account)" --> VTX
```

Each service is **stateless**, keeps its credentials in its own environment, and can be deployed, scaled and versioned **independently**.
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) covers the component contracts, deployment topology and the proposed target architecture (gateway plus provider adapters).

---

## Request flows

### Voice round-trip (STT → game logic → TTS)

```mermaid
sequenceDiagram
    autonumber
    participant S as Student
    participant G as Game engine
    participant STT as speech-to-text
    participant TTS as text-to-speech
    participant AZ as Azure AI Speech

    S->>G: Speaks an answer
    G->>STT: POST /speech-to-text (audio=WAV)
    STT->>AZ: recognize_once()
    AZ-->>STT: RecognizedSpeech
    STT-->>G: 200 { "transcript": "..." }
    G->>G: Evaluate answer / choose feedback
    G->>TTS: POST /speak { "text": "Great job!" }
    TTS->>AZ: speak_text_async(voice=VOICE_NAME)
    AZ-->>TTS: SynthesizingAudioCompleted
    TTS-->>G: 200 { "status": "Success" }
```

### Video generation (asynchronous long-running job)

Veo generation takes minutes, so the service uses a **submit, then poll** pattern instead of holding an HTTP connection open:

```mermaid
sequenceDiagram
    autonumber
    participant G as Game / content tool
    participant V as video-generation
    participant A as Google Auth (ADC)
    participant VX as Vertex AI Veo 3

    G->>V: POST /api/generate-video { prompt, aspectRatio, ... }
    V->>V: Validate prompt (≤1000 chars), ratio, samples (1–4)
    V->>A: getAccessToken()
    V->>VX: :predictLongRunning
    VX-->>V: operation name
    V-->>G: 200 { operationId, checkStatusUrl }
    loop every 30–60 s
        G->>V: GET /api/check-status/:operationId
        V->>VX: :fetchPredictOperation
        VX-->>V: { done: false } / { done: true, response }
        V-->>G: processing | completed { videos[].base64Data }
    end
```

---

## Repository structure

```
MOVABLES_GAMES/
├── README.md                        ← you are here
├── docs/
│   ├── ARCHITECTURE.md              ← detailed design, contracts, deployment
│   └── media/sample-veo-output.mp4  ← sample clip generated by the video service
└── services/
    ├── speech-to-text/
    │   ├── app.py                   ← Flask implementation
    │   ├── index.js                 ← Express implementation (same contract)
    │   ├── requirements.txt / package.json
    │   └── .env.example
    ├── text-to-speech/
    │   ├── app.py                   ← Flask service
    │   ├── requirements.txt
    │   └── .env.example
    └── video-generation/
        ├── server.js                ← Express API (local / container)
        ├── API.md                   ← full endpoint reference + client examples
        ├── cloud-function/          ← serverless build of the same API
        │   ├── index.js
        │   ├── package.json
        │   └── DEPLOYMENT.md
        ├── test/test-api.js         ← live smoke test
        └── .env.example
```

---

## Quick start

**Prerequisites:** Python 3.9+, Node.js 18+, an [Azure AI Speech](https://learn.microsoft.com/azure/ai-services/speech-service/) resource, and a Google Cloud project with **Vertex AI** enabled and Veo access.

```bash
git clone https://github.com/Cemaster016/MOVABLES_GAMES.git
cd MOVABLES_GAMES
```

### 1. Speech-to-Text (port 5000)
```bash
cd services/speech-to-text
cp .env.example .env              # add SPEECH_KEY and SPEECH_REGION
pip install -r requirements.txt && python app.py
# or the Node implementation:  npm install && npm start
```
```bash
curl -X POST http://localhost:5000/speech-to-text -F "audio=@sample.wav"
# → {"transcript": "What is seven times eight?"}
```

### 2. Text-to-Speech (port 5001)
```bash
cd services/text-to-speech
cp .env.example .env              # add SPEECH_KEY, SPEECH_REGION, VOICE_NAME
pip install -r requirements.txt && python app.py
```
```bash
curl -X POST http://localhost:5001/speak -H "Content-Type: application/json" \
     -d '{"text": "Great job! Let us try the next level."}'
```

### 3. Video generation (port 3000)
```bash
cd services/video-generation
cp .env.example .env              # PROJECT_ID, LOCATION_ID, MODEL_ID
gcloud auth application-default login   # or set GOOGLE_APPLICATION_CREDENTIALS
npm install && npm start
```
```bash
curl -X POST http://localhost:3000/api/generate-video -H "Content-Type: application/json" \
     -d '{"prompt": "A friendly cartoon robot explaining fractions with pizza slices", "durationSeconds": "8"}'
curl http://localhost:3000/api/check-status/<operationId>
```
For serverless deployment, see [`cloud-function/DEPLOYMENT.md`](services/video-generation/cloud-function/DEPLOYMENT.md).

---

## API reference

| Service | Method & path | Request | Success response |
|---|---|---|---|
| STT | `POST /speech-to-text` | `multipart/form-data`, field `audio` (WAV) | `200 { "transcript": string }` |
| TTS | `POST /speak` | `{ "text": string }` | `200 { "status": "Success", "message": string }` |
| Video | `GET /api/health` | – | `200 { "status": "healthy", ... }` |
| Video | `POST /api/generate-video` | `{ prompt, aspectRatio?, sampleCount?, durationSeconds?, generateAudio?, ... }` | `200 { operationId, checkStatusUrl, ... }` |
| Video | `GET /api/check-status/:operationId` | – | `200 { status: "processing" \| "completed", videos?: [{ base64Data, mimeType }] }` |
| Video | `GET /api/operations` | – | `200 { operations: [...] }` |

Error codes are consistent across services: `400` invalid input or no speech recognized, `429` rate limited (video), `500` provider or internal error.
The full video API, with parameters and client examples in JS, Python and cURL, is in [`services/video-generation/API.md`](services/video-generation/API.md).

---

## Design decisions

| Decision | Rationale |
|---|---|
| **One service per AI capability** | Each capability can be scaled, deployed, rate-limited and replaced independently. A slow video job cannot block voice interactions. |
| **Stable HTTP contracts, provider details hidden** | The game sends text, audio or a prompt and gets text, audio or a video back. It never sees Azure or Vertex SDK types, so a vendor swap stays inside one service. |
| **Configuration through the environment** | Region, voice (`VOICE_NAME`), model (`MODEL_ID`) and project are env vars. Changing the voice or model version is a config change. |
| **Async job pattern for video** | Veo takes 2–5 minutes. The service returns an `operationId` immediately and the client polls, which avoids HTTP timeouts. |
| **Two runtimes for video** | `server.js` runs locally or in a container. `cloud-function/` scales to zero for bursty content-generation workloads. |
| **Defensive middleware on the public API** | `helmet` sets security headers, `express-rate-limit` allows 10 requests per 15 min per IP, and input validation runs before any paid model call. |

---

## Security

- **No secrets in the repo.** Every service reads credentials from environment variables. Copy `.env.example` to `.env`, which `.gitignore` excludes.
- **Video** authenticates to Vertex AI with Google **Application Default Credentials** (OAuth2 access tokens, short-lived), not API keys.
- **For production:** store keys in Azure Key Vault or GCP Secret Manager, deploy the Cloud Function **without** `--allow-unauthenticated`, and put the services behind an API gateway with client auth. See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md#security-model).

---

## Known limitations & roadmap

These are documented honestly so contributors know where to help:

- [ ] **TTS returns audio to the client.** `/speak` currently plays audio on the *server's* default speaker. Next step: return the synthesized WAV/MP3 bytes, or stream them, to the game client.
- [ ] **Streaming STT.** `recognize_once()` handles a single short utterance from a WAV file. Next step: continuous recognition over WebSocket for live conversation.
- [ ] **Slimmer video status payload.** `check-status` in `server.js` still returns `debug` and `rawResponse`, which duplicates the base64 video. Remove both for production, as the Cloud Function build already does.
- [ ] **Return a GCS URI instead of base64.** Use Veo's `storageUri` output to avoid multi-MB JSON responses.
- [ ] **Match duration validation to the model.** Align `durationSeconds` with the durations the configured Veo model actually supports.
- [ ] **Provider adapters and a gateway.** Add a single entry point with a pluggable provider interface per capability ([target architecture](docs/ARCHITECTURE.md#target-architecture-proposed)).
- [ ] **Tests and CI.** Add unit tests with mocked providers and a GitHub Actions lint and test workflow. Today `test/test-api.js` is a live smoke test.
- [ ] **Containerization.** Add a `Dockerfile` per service and a `docker-compose.yml` for one-command local startup.
