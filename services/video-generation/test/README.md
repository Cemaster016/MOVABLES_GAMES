# Video Generation – smoke test

Runs against a locally running server (`npm start`, port 3000):

```bash
npm test
```

It calls `/api/health`, starts a short (5 s, no-audio) generation via `/api/generate-video`,
and checks `/api/check-status/:operationId`. **Note:** this hits the real Vertex AI Veo API and incurs cost.
