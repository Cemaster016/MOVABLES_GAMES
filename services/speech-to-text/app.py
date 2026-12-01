from flask import Flask, request, jsonify
import azure.cognitiveservices.speech as speechsdk
import os
import tempfile
from dotenv import load_dotenv

load_dotenv()

app = Flask(__name__)

# Credentials come from the environment (.env locally, secret manager in prod).
speech_key = os.getenv("SPEECH_KEY")
service_region = os.getenv("SPEECH_REGION")
if not speech_key or not service_region:
    raise RuntimeError("SPEECH_KEY and SPEECH_REGION must be set (see .env.example)")
speech_endpoint = f"https://{service_region}.api.cognitive.microsoft.com"

speech_config = speechsdk.SpeechConfig(subscription=speech_key, endpoint=speech_endpoint)

@app.route('/speech-to-text', methods=['POST'])
def speech_to_text():
    if 'audio' not in request.files:
        return jsonify({'error': 'No audio file uploaded'}), 400

    audio_file = request.files['audio']

    with tempfile.NamedTemporaryFile(delete=False, suffix=".wav") as temp_audio:
        audio_file.save(temp_audio.name)

        try:
            audio_input = speechsdk.AudioConfig(filename=temp_audio.name)
            recognizer = speechsdk.SpeechRecognizer(speech_config=speech_config, audio_config=audio_input)
            result = recognizer.recognize_once()

            if result.reason == speechsdk.ResultReason.RecognizedSpeech:
                return jsonify({'transcript': result.text}), 200
            elif result.reason == speechsdk.ResultReason.NoMatch:
                return jsonify({'error': 'No speech could be recognized'}), 400
            elif result.reason == speechsdk.ResultReason.Canceled:
                cancellation_details = result.cancellation_details
                return jsonify({
                    'error': 'Recognition canceled',
                    'details': cancellation_details.error_details
                }), 500
        finally:
            os.unlink(temp_audio.name)  # Clean up temp file

# Run app
if __name__ == '__main__':
    app.run(host='0.0.0.0', port=int(os.getenv('PORT', 5000)))
