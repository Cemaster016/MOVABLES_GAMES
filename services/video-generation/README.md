# video-generation

A REST wrapper around **Google Vertex AI Veo 3** text-to-video, using an async submit-then-poll job pattern.

| Build | File | Use for |
|---|---|---|
| Express server | `server.js` | Local development, containers (routes under `/api`) |
| Cloud Function | `cloud-function/index.js` | Serverless, scale-to-zero (routes at root) |

## Run locally
```bash
cp .env.example .env                    # PROJECT_ID, LOCATION_ID, MODEL_ID
gcloud auth application-default login
npm install && npm start                # http://localhost:3000
npm test                                # live smoke test (incurs Vertex AI cost)
```

- Full endpoint reference and JS, Python and cURL clients: **[API.md](API.md)**
- Deploying to Cloud Functions: **[cloud-function/DEPLOYMENT.md](cloud-function/DEPLOYMENT.md)**
- A sample output clip is at [`docs/media/sample-veo-output.mp4`](../../docs/media/sample-veo-output.mp4)
