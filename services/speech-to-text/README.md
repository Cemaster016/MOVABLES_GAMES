# speech-to-text

Converts a student's recorded utterance (WAV) to text with **Azure AI Speech**.
There are two interchangeable implementations with the same HTTP contract:

| File | Runtime | Start |
|---|---|---|
| `app.py` | Python / Flask | `pip install -r requirements.txt && python app.py` |
| `index.js` | Node.js / Express + multer | `npm install && npm start` |

## Configure
```bash
cp .env.example .env   # SPEECH_KEY, SPEECH_REGION, PORT (default 5000)
```

## Use
```bash
curl -X POST http://localhost:5000/speech-to-text -F "audio=@sample.wav"
```
| Status | Body |
|---|---|
| 200 | `{"transcript": "..."}` |
| 400 | `{"error": "No audio file uploaded"}` / `{"error": "No speech could be recognized"}` |
| 500 | `{"error": "Recognition canceled", "details": "..."}` |

The service recognizes **one utterance** per request (`recognize_once`). See [ARCHITECTURE §6](../../docs/ARCHITECTURE.md#6-known-gaps) for streaming plans.
