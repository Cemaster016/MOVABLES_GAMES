# Gemini Veo AI Video Generation API

A powerful Node.js API wrapper for  Veo AI video generation model. Generate high-quality AI videos programmatically.

## 🚀 Quick Start

### Base URL
```
http://localhost:3000/api
```

### Authentication
Currently uses Google Cloud Application Default Credentials. Ensure your environment is authenticated with Google Cloud.

---

## 📚 API Endpoints

### 1. Health Check
**GET** `/health`

Check if the API is running.

**Response:**
```json
{
  "status": "healthy",
  "timestamp": "2025-07-12T21:10:23.893Z",
  "service": "Gemini Veo AI Video Generation API"
}
```

---

### 2. Generate Video
**POST** `/generate-video`

Start a new video generation task.

**Request Body:**
```json
{
  "prompt": "A cute cat playing with a ball of yarn",
  "aspectRatio": "16:9",
  "sampleCount": 1,
  "durationSeconds": "8",
  "personGeneration": "allow_all",
  "addWatermark": true,
  "includeRaiReason": true,
  "generateAudio": true
}
```

**Parameters:**

| Parameter | Type | Required | Default | Description |
|-----------|------|----------|---------|-------------|
| `prompt` | string | ✅ Yes | - | Description of the video to generate |
| `aspectRatio` | string | No | "16:9" | Video aspect ratio ("16:9", "9:16", "1:1") |
| `sampleCount` | number | No | 1 | Number of videos to generate (1-4) |
| `durationSeconds` | string | No | "8" | Video duration in seconds (1-60) |
| `personGeneration` | string | No | "allow_all" | Person generation policy |
| `addWatermark` | boolean | No | true | Add watermark to video |
| `includeRaiReason` | boolean | No | true | Include safety filtering reasons |
| `generateAudio` | boolean | No | true | Generate audio for the video |

**Response:**
```json
{
  "success": true,
  "operationId": "654b98b1-a97d-45fa-b78d-c4f1ed1d4ea2",
  "operationName": "projects/movablegames/locations/us-central1/publishers/google/models/veo-3.0-generate-preview/operations/654b98b1-a97d-45fa-b78d-c4f1ed1d4ea2",
  "message": "Video generation started successfully",
  "estimatedWaitTime": "2-5 minutes",
  "checkStatusUrl": "/api/check-status/654b98b1-a97d-45fa-b78d-c4f1ed1d4ea2"
}
```

---

### 3. Check Generation Status
**GET** `/check-status/{operationId}`

Check the status of a video generation task.

**Parameters:**
- `operationId`: The operation ID returned from the generate-video endpoint

**Response (Processing):**
```json
{
  "success": true,
  "status": "processing",
  "message": "Video generation is still in progress",
  "operationId": "654b98b1-a97d-45fa-b78d-c4f1ed1d4ea2",
  "checkAgainIn": "30-60 seconds"
}
```

**Response (Completed):**
```json
{
  "success": true,
  "status": "completed",
  "videos": [
    {
      "id": "video_1",
      "base64Data": "UklGRigAAABXQVZFZm10IBAAAAABAAEA...",
      "mimeType": "video/mp4"
    }
  ],
  "message": "Video generation completed successfully",
  "operationId": "654b98b1-a97d-45fa-b78d-c4f1ed1d4ea2"
}
```

---

### 4. List Operations
**GET** `/operations`

List recent video generation operations.

**Response:**
```json
{
  "success": true,
  "operations": [
    {
      "name": "projects/.../operations/abc123",
      "done": true,
      "metadata": {...}
    }
  ],
  "message": "Operations retrieved successfully"
}
```

---

## 💻 Code Examples

### JavaScript/Node.js
```javascript
const axios = require('axios');

// Generate video
async function generateVideo() {
  try {
    const response = await axios.post('http://localhost:3000/api/generate-video', {
      prompt: 'A beautiful sunset over mountains',
      aspectRatio: '16:9',
      sampleCount: 1,
      durationSeconds: '8',
      generateAudio: true
    });
    
    console.log('Operation ID:', response.data.operationId);
    return response.data.operationId;
  } catch (error) {
    console.error('Error:', error.response.data);
  }
}

// Check status
async function checkStatus(operationId) {
  try {
    const response = await axios.get(`http://localhost:3000/api/check-status/${operationId}`);
    
    if (response.data.status === 'completed') {
      // Save video
      const videoBase64 = response.data.videos[0].base64Data;
      const fs = require('fs');
      const videoBuffer = Buffer.from(videoBase64, 'base64');
      fs.writeFileSync('generated_video.mp4', videoBuffer);
      console.log('Video saved!');
    }
    
    return response.data;
  } catch (error) {
    console.error('Error:', error.response.data);
  }
}

// Usage
(async () => {
  const operationId = await generateVideo();
  
  // Poll for completion
  const checkInterval = setInterval(async () => {
    const status = await checkStatus(operationId);
    
    if (status.status === 'completed') {
      clearInterval(checkInterval);
      console.log('Video generation completed!');
    }
  }, 30000); // Check every 30 seconds
})();
```

### Python
```python
import requests
import base64
import time

# Generate video
def generate_video():
    url = "http://localhost:3000/api/generate-video"
    data = {
        "prompt": "A beautiful sunset over mountains",
        "aspectRatio": "16:9",
        "sampleCount": 1,
        "durationSeconds": "8",
        "generateAudio": True
    }
    
    response = requests.post(url, json=data)
    if response.status_code == 200:
        result = response.json()
        print(f"Operation ID: {result['operationId']}")
        return result['operationId']
    else:
        print(f"Error: {response.text}")
        return None

# Check status
def check_status(operation_id):
    url = f"http://localhost:3000/api/check-status/{operation_id}"
    response = requests.get(url)
    
    if response.status_code == 200:
        result = response.json()
        
        if result['status'] == 'completed':
            # Save video
            video_base64 = result['videos'][0]['base64Data']
            video_data = base64.b64decode(video_base64)
            
            with open('generated_video.mp4', 'wb') as f:
                f.write(video_data)
            print("Video saved!")
        
        return result
    else:
        print(f"Error: {response.text}")
        return None

# Usage
operation_id = generate_video()
if operation_id:
    # Poll for completion
    while True:
        status = check_status(operation_id)
        if status and status['status'] == 'completed':
            print("Video generation completed!")
            break
        elif status and status['status'] == 'processing':
            print("Still processing... waiting 30 seconds")
            time.sleep(30)
        else:
            print("Unknown status")
            break
```

### cURL
```bash
# Generate video
curl -X POST http://localhost:3000/api/generate-video \
  -H "Content-Type: application/json" \
  -d '{
    "prompt": "A beautiful sunset over mountains",
    "aspectRatio": "16:9",
    "sampleCount": 1,
    "durationSeconds": "8",
    "generateAudio": true
  }'

# Check status (replace OPERATION_ID with actual ID)
curl http://localhost:3000/api/check-status/OPERATION_ID
```

---

## ⚡ Rate Limits

- **10 requests per 15 minutes** per IP address
- Video generation is resource-intensive, so use wisely

---

## 🛠️ Error Handling

### Common Error Responses

**400 Bad Request:**
```json
{
  "error": "Invalid request",
  "message": "Prompt is required and must be a non-empty string"
}
```

**500 Internal Server Error:**
```json
{
  "error": "Internal server error",
  "message": "Failed to generate video. Please try again later."
}
```

### Error Codes
- `400`: Invalid request parameters
- `401`: Authentication error
- `429`: Rate limit exceeded
- `500`: Internal server error

---

## 📋 Best Practices

1. **Polling**: Check status every 30-60 seconds, not more frequently
2. **Timeouts**: Video generation takes 2-5 minutes typically
3. **Error Handling**: Always handle potential errors in your code
4. **Base64 Decoding**: Videos are returned as base64-encoded strings
5. **File Size**: Generated videos are typically 1-5 MB

---

## 🔧 Setup & Deployment

### Prerequisites
- Node.js 16+
- Google Cloud SDK
- Vertex AI API enabled
- Authentication configured

### Environment Variables
```env
PROJECT_ID=your-google-cloud-project
LOCATION_ID=us-central1
PORT=3000
```

### Installation
```bash
# Clone the repository
git clone https://github.com/Cemaster016/MOVABLES_GAMES.git
cd MOVABLES_GAMES/services/video-generation

# Install dependencies
npm install

# Start the server
npm start
```

---

## 📞 Support

For issues or questions:
1. Check server logs for detailed error messages
2. Ensure Google Cloud authentication is properly configured
3. Verify your project has Vertex AI API enabled

---

## 🎬 Example Video Prompts

- "A cute cat playing with a ball of yarn"
- "A beautiful sunset over mountains with birds flying"
- "A red ball bouncing on a white surface"
- "Rain falling on a window with city lights in the background"
- "A field of flowers swaying in the wind"

**Have fun generating amazing AI videos!** 🚀