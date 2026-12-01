from flask import Flask, request, jsonify
import azure.cognitiveservices.speech as speechsdk
import os
from dotenv import load_dotenv

# Load env variables
load_dotenv()

app = Flask(__name__)

# Load config from env
SPEECH_KEY = os.getenv("SPEECH_KEY")
SPEECH_REGION = os.getenv("SPEECH_REGION")
VOICE_NAME = os.getenv("VOICE_NAME", "en-US-JennyMultilingualNeural")

@app.route("/speak", methods=["POST"])
def speak():
    data = request.get_json()
    text = data.get("text")

    if not text:
        return jsonify({"error": "Text is required"}), 400

    # Validate speech config
    if not SPEECH_KEY or not SPEECH_REGION:
        return jsonify({"error": "Missing SPEECH_KEY or SPEECH_REGION environment variable"}), 500

    try:
        # Setup speech config
        speech_config = speechsdk.SpeechConfig(subscription=SPEECH_KEY, region=SPEECH_REGION)
        speech_config.speech_synthesis_voice_name = VOICE_NAME

        # Play via default speaker
        audio_config = speechsdk.audio.AudioOutputConfig(use_default_speaker=True)
        synthesizer = speechsdk.SpeechSynthesizer(speech_config=speech_config, audio_config=audio_config)

        # Generate speech
        result = synthesizer.speak_text_async(text).get()

        if result.reason == speechsdk.ResultReason.SynthesizingAudioCompleted:
            return jsonify({"status": "Success", "message": f"Spoken: {text}"}), 200
        elif result.reason == speechsdk.ResultReason.Canceled:
            cancellation = result.cancellation_details
            return jsonify({
                "status": "Failed",
                "reason": str(cancellation.reason),
                "details": str(cancellation.error_details)
            }), 500
        else:
            return jsonify({
                "status": "Failed",
                "reason": "Unknown error occurred"
            }), 500

    except Exception as e:
        return jsonify({
            "status": "Error",
            "message": str(e)
        }), 500

if __name__ == "__main__":
    app.run(
        host="0.0.0.0",
        port=int(os.getenv("PORT", 5001)),
        debug=os.getenv("FLASK_DEBUG") == "1",
    )
