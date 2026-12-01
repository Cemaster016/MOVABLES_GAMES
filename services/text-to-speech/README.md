# text-to-speech

Speaks text with an **Azure AI Speech neural voice**. Change the voice with `VOICE_NAME`; no code change is needed.

## Configure & run
```bash
cp .env.example .env   # SPEECH_KEY, SPEECH_REGION, VOICE_NAME, PORT (default 5001)
pip install -r requirements.txt
python app.py
```

## Use
```bash
curl -X POST http://localhost:5001/speak -H "Content-Type: application/json" \
     -d '{"text": "Hello world!"}'
```
| Status | Body |
|---|---|
| 200 | `{"status": "Success", "message": "Spoken: ..."}` |
| 400 | `{"error": "Text is required"}` |
| 500 | `{"status": "Failed", "reason": "...", "details": "..."}` |

> ⚠️ Audio currently plays on the **host machine's default speaker**. Returning audio bytes to the client is on the roadmap.
