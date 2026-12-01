# Architecture

This document describes how the Movable Games AI service layer is built: the components, their contracts, how they are deployed, and where the design is heading.
The top-level [README](../README.md) has the quick start.

---

## 1. Context

Movable Games is an educational game platform. The game needs to **hear** students, **speak** to them, and **generate visual content** such as scenes and explainer clips.
Rather than embedding model SDKs in the game client, these capabilities sit behind a separate **AI service layer**.

```mermaid
flowchart LR
    student(["👩‍🎓 Student"]) -- "plays / speaks" --> game["Movable Games client<br/>game engine / UI"]
    game -- "HTTPS · JSON / multipart" --> ai["AI service layer<br/>(this repo)<br/>STT · TTS · Video"]
    ai -- "Speech SDK" --> azure[["Azure AI Speech<br/>recognition + neural TTS"]]
    ai -- "REST · OAuth2" --> vertex[["Google Vertex AI<br/>Veo 3 text-to-video"]]
```

---

## 2. Components

### 2.1 speech-to-text

| | |
|---|---|
| **Responsibility** | Convert a recorded student utterance into text |
| **Implementations** | `app.py` (Flask) and `index.js` (Express + multer). Both expose the **same contract**, so either can be deployed. |
| **Provider** | Azure AI Speech, `SpeechRecognizer.recognize_once()` |
| **Input** | `POST /speech-to-text`, `multipart/form-data`, field `audio` (WAV) |
| **Output** | `200 {transcript}` · `400 {error}` if there is no file or no speech match · `500 {error, details}` if the provider cancels |
| **Config** | `SPEECH_KEY`, `SPEECH_REGION`, `PORT` |
| **State** | None. The upload is written to a temp file and deleted in a `finally` block (Python) or right after recognition (Node). |

### 2.2 text-to-speech

| | |
|---|---|
| **Responsibility** | Speak feedback, hints and narration to the student |
| **Implementation** | `app.py` (Flask) |
| **Provider** | Azure AI Speech neural TTS, `SpeechSynthesizer.speak_text_async()` |
| **Input** | `POST /speak` with `{ "text": "..." }` |
| **Output** | `200 {status: "Success"}` · `400` if text is missing · `500 {reason, details}` |
| **Config** | `SPEECH_KEY`, `SPEECH_REGION`, `VOICE_NAME` (any Azure neural voice; default `en-US-JennyMultilingualNeural`), `PORT`, `FLASK_DEBUG` |
| **Note** | The audio output is currently the host's default speaker. See [§6](#6-known-gaps). |

### 2.3 video-generation

| | |
|---|---|
| **Responsibility** | Generate short video clips from text prompts for game content |
| **Implementations** | `server.js` (Express, long-running process) and `cloud-function/index.js` (same API, Google Cloud Functions) |
| **Provider** | Vertex AI `publishers/google/models/{MODEL_ID}` (default `veo-3.0-generate-preview`) through `:predictLongRunning` and `:fetchPredictOperation` |
| **Auth to provider** | `google-auth-library` uses Application Default Credentials to mint an OAuth2 bearer token (scope `cloud-platform`) for each request |
| **Middleware** | `helmet` (security headers), `cors`, a 10 MB JSON body limit, `express-rate-limit` (10 req / 15 min / IP locally, 20 on Cloud Functions), and a prompt validator |
| **Validation** | Prompt must be a non-empty string of at most 1000 chars. `aspectRatio` ∈ {16:9, 9:16, 1:1}, `sampleCount` ∈ [1, 4], `durationSeconds` must be numeric. |
| **Config** | `PROJECT_ID`, `LOCATION_ID`, `API_ENDPOINT`, `MODEL_ID`, `PORT`, `NODE_ENV`, `GOOGLE_APPLICATION_CREDENTIALS` |

**Job lifecycle**

```mermaid
stateDiagram-v2
    [*] --> Submitted: POST /generate-video
    Submitted --> Processing: Vertex returns operation name
    Processing --> Processing: GET /check-status (done=false)
    Processing --> Completed: done=true, videos[]
    Processing --> Failed: done=true, error
    Completed --> [*]
    Failed --> [*]
```

The status handler accepts either a bare operation ID or a full `projects/.../operations/{id}` name.
It also tolerates several response shapes (`predictions[]`, `videos[]`, or top-level `bytesBase64Encoded`), so it keeps working across Veo preview API revisions.

---

## 3. Deployment topology

```mermaid
flowchart TB
    subgraph Azure["Azure"]
        AZS[Azure AI Speech resource]
    end
    subgraph GCP["Google Cloud project"]
        CF["Cloud Function<br/>veo-video-api<br/>nodejs20 · 512 MB · 540 s"]
        VTX[Vertex AI · Veo 3]
        SA[(Service account<br/>roles/aiplatform.user)]
        CF --> VTX
        SA -. ADC .- CF
    end
    subgraph Host["App host / container platform"]
        STT[speech-to-text :5000]
        TTS[text-to-speech :5001]
        VS["video-generation :3000<br/>(alternative to Cloud Function)"]
    end
    Game[Game client] --> STT & TTS
    Game --> CF
    Game -.-> VS
    STT & TTS --> AZS
    VS --> VTX
```

- **Speech services** are lightweight and latency-sensitive. Run them close to the game backend.
- **Video** is bursty and expensive. The Cloud Function build scales to zero and has a 540 s timeout. The Express build fits local development or a container (Cloud Run, AKS, and so on).
- Each service has its own `package.json` or `requirements.txt`, so there are no shared runtime dependencies between services.

---

## 4. Security model

| Concern | Current | Recommended for production |
|---|---|---|
| Provider secrets | Env vars loaded from `.env` (git-ignored) | Azure Key Vault / GCP Secret Manager, injected at deploy |
| GCP auth | ADC / service-account JSON | Workload identity; no JSON key files |
| Client → service auth | None (open) | API gateway with JWT/API key; deploy CF without `--allow-unauthenticated` |
| CORS | `cors()`, all origins | Restrict to game domains |
| Abuse / cost control | Per-IP rate limit on video | Per-user quotas at the gateway, plus a budget alert on the GCP project |
| Content safety | Veo RAI filtering (`includeRaiReason: true`), watermarking on | Set `personGeneration` to a restrictive value for a student audience; filter prompts before submission |

---

## 5. Extending the layer: provider swap

Every capability sits behind an HTTP contract, so changing a vendor means changing one service:

1. Implement the same route and response shape with the new SDK (for example, a Whisper-backed `/speech-to-text` that returns `{transcript}`).
2. Deploy it alongside the old one and switch the game's base URL or the gateway route.
3. Model and voice changes *within* a vendor (`MODEL_ID`, `VOICE_NAME`, `SPEECH_REGION`) need **no code change at all**.

### Target architecture (proposed)

The next step formalizes this with an explicit adapter interface and one gateway:

```mermaid
flowchart LR
    Game --> GW["API gateway<br/>auth · quotas · routing"]
    GW --> STTs[STT service] & TTSs[TTS service] & VIDs[Video service]
    subgraph Adapters
      STTs --> A1[AzureSTT] & A2[WhisperSTT]
      TTSs --> B1[AzureTTS] & B2[OtherTTS]
      VIDs --> C1[VeoVideo]
    end
```

```python
# Illustrative adapter interface (not yet in the codebase)
class SpeechToText(Protocol):
    def transcribe(self, audio: bytes, language: str = "en-US") -> str: ...

PROVIDERS = {"azure": AzureSTT, "whisper": WhisperSTT}
stt = PROVIDERS[os.getenv("STT_PROVIDER", "azure")]()
```

---

## 6. Known gaps

| Gap | Impact | Fix |
|---|---|---|
| TTS plays audio on the server speaker | Remote clients hear nothing | Use `AudioOutputConfig(filename=...)` or `audio_config=None` and return `result.audio_data` as `audio/wav` |
| STT is single-shot from a file | No live, multi-sentence conversation | Continuous recognition over a WebSocket or `PushAudioInputStream` |
| `server.js` status response includes `debug` + `rawResponse` | Base64 video sent twice, large payloads, leaks internals | Remove them, as the Cloud Function build already does |
| Base64 video in JSON | Multi-MB responses | Set Veo `storageUri` and return a signed GCS URL |
| Duplicate STT implementations | Two code paths to maintain | Pick one runtime |
| No unit tests or CI | Regressions are caught manually | pytest/jest with mocked providers, plus a GitHub Actions workflow |
