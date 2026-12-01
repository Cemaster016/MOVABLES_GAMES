const express = require("express");
const multer = require("multer");
const fs = require("fs");
const sdk = require("microsoft-cognitiveservices-speech-sdk");
const path = require("path");

const app = express();
const upload = multer({ dest: "uploads/" });

require("dotenv").config();

// Credentials come from the environment (.env locally, secret manager in prod).
const subscriptionKey = process.env.SPEECH_KEY;
const region = process.env.SPEECH_REGION;
if (!subscriptionKey || !region) {
  throw new Error("SPEECH_KEY and SPEECH_REGION must be set (see .env.example)");
}

app.post("/speech-to-text", upload.single("audio"), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: "No audio file uploaded" });
  }

  const audioFilePath = path.resolve(req.file.path);

  const speechConfig = sdk.SpeechConfig.fromSubscription(subscriptionKey, region);
  speechConfig.speechRecognitionLanguage = "en-US";

  const audioConfig = sdk.AudioConfig.fromWavFileInput(fs.readFileSync(audioFilePath));
  const recognizer = new sdk.SpeechRecognizer(speechConfig, audioConfig);

  recognizer.recognizeOnceAsync(result => {
    fs.unlinkSync(audioFilePath); // Clean up uploaded file

    switch (result.reason) {
      case sdk.ResultReason.RecognizedSpeech:
        return res.json({ transcript: result.text });
      case sdk.ResultReason.NoMatch:
        return res.status(400).json({ error: "No speech could be recognized." });
      case sdk.ResultReason.Canceled:
        const cancellation = sdk.CancellationDetails.fromResult(result);
        return res.status(500).json({
          error: "Speech Recognition canceled",
          details: cancellation.errorDetails
        });
      default:
        return res.status(500).json({ error: "Unexpected error during recognition." });
    }
  });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Speech-to-text API is running at http://localhost:${PORT}`);
});
