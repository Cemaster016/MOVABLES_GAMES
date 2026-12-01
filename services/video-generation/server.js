const express = require('express');
const { GoogleAuth } = require('google-auth-library');
const axios = require('axios');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const helmet = require('helmet');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

// Configuration
const CONFIG = {
  PROJECT_ID: process.env.PROJECT_ID || 'movablegames',
  LOCATION_ID: process.env.LOCATION_ID || 'us-central1',
  API_ENDPOINT: process.env.API_ENDPOINT || 'us-central1-aiplatform.googleapis.com',
  MODEL_ID: process.env.MODEL_ID || 'veo-3.0-generate-preview'
};

// Middleware
app.use(helmet());
app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10, // limit each IP to 10 requests per windowMs
  message: 'Too many requests from this IP, please try again later.'
});
app.use('/api/', limiter);

// Google Auth setup
const auth = new GoogleAuth({
  scopes: ['https://www.googleapis.com/auth/cloud-platform']
});

// Utility function to get access token
async function getAccessToken() {
  try {
    const client = await auth.getClient();
    const accessToken = await client.getAccessToken();
    return accessToken.token;
  } catch (error) {
    throw new Error(`Authentication failed: ${error.message}`);
  }
}

// Validation middleware
function validateVideoRequest(req, res, next) {
  const { prompt } = req.body;
  
  if (!prompt || typeof prompt !== 'string' || prompt.trim().length === 0) {
    return res.status(400).json({
      error: 'Invalid request',
      message: 'Prompt is required and must be a non-empty string'
    });
  }

  if (prompt.length > 1000) {
    return res.status(400).json({
      error: 'Invalid request',
      message: 'Prompt must be less than 1000 characters'
    });
  }

  next();
}

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({ 
    status: 'healthy', 
    timestamp: new Date().toISOString(),
    service: 'Gemini Veo AI Video Generation API'
  });
});

// Generate video endpoint
app.post('/api/generate-video', validateVideoRequest, async (req, res) => {
  try {
    const {
      prompt,
      aspectRatio = "16:9",
      sampleCount = 1,
      durationSeconds = "8",
      personGeneration = "allow_all",
      addWatermark = true,
      includeRaiReason = true,
      generateAudio = true
    } = req.body;

    // Validate optional parameters
    const validAspectRatios = ["16:9", "9:16", "1:1"];
    if (!validAspectRatios.includes(aspectRatio)) {
      return res.status(400).json({
        error: 'Invalid aspect ratio',
        message: 'Aspect ratio must be one of: 16:9, 9:16, 1:1'
      });
    }

    if (sampleCount < 1 || sampleCount > 4) {
      return res.status(400).json({
        error: 'Invalid sample count',
        message: 'Sample count must be between 1 and 4'
      });
    }

    const durationNum = parseInt(durationSeconds);
    if (isNaN(durationNum) || durationNum < 1 || durationNum > 60) {
      return res.status(400).json({
        error: 'Invalid duration',
        message: 'Duration must be between 1 and 60 seconds'
      });
    }

    // Get access token
    const accessToken = await getAccessToken();

    // Prepare request payload
    const requestPayload = {
      instances: [{
        prompt: prompt.trim()
      }],
      parameters: {
        aspectRatio,
        sampleCount,
        durationSeconds: durationSeconds.toString(),
        personGeneration,
        addWatermark,
        includeRaiReason,
        generateAudio
      }
    };

    // Make request to Vertex AI
    const response = await axios.post(
      `https://${CONFIG.API_ENDPOINT}/v1/projects/${CONFIG.PROJECT_ID}/locations/${CONFIG.LOCATION_ID}/publishers/google/models/${CONFIG.MODEL_ID}:predictLongRunning`,
      requestPayload,
      {
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${accessToken}`
        },
        timeout: 30000 // 30 seconds timeout
      }
    );

    // Extract operation ID from response
    const operationName = response.data.name;
    // Extract just the operation ID (last part after the last slash)
    const operationId = operationName.split('/').pop();

    res.json({
      success: true,
      operationId,
      operationName,
      message: 'Video generation started successfully',
      estimatedWaitTime: '2-5 minutes',
      checkStatusUrl: `/api/check-status/${operationId}`,
      note: 'Use the operationId for status checks'
    });

  } catch (error) {
    console.error('Error generating video:', error);
    
    if (error.response) {
      return res.status(error.response.status).json({
        error: 'API Error',
        message: error.response.data?.error?.message || 'Failed to generate video',
        details: error.response.data
      });
    }

    res.status(500).json({
      error: 'Internal server error',
      message: 'Failed to generate video. Please try again later.'
    });
  }
});

// Check operation status endpoint
app.get('/api/check-status/:operationId', async (req, res) => {
  try {
    const { operationId } = req.params;
    
    if (!operationId) {
      return res.status(400).json({
        error: 'Invalid request',
        message: 'Operation ID is required'
      });
    }

    const accessToken = await getAccessToken();
    
    // Handle both full operation names and just operation IDs
    let operationName;
    if (operationId.startsWith('projects/')) {
      operationName = operationId;
    } else {
      operationName = `projects/${CONFIG.PROJECT_ID}/locations/${CONFIG.LOCATION_ID}/publishers/google/models/${CONFIG.MODEL_ID}/operations/${operationId}`;
    }
    
    const fetchPayload = {
      operationName
    };

    const response = await axios.post(
      `https://${CONFIG.API_ENDPOINT}/v1/projects/${CONFIG.PROJECT_ID}/locations/${CONFIG.LOCATION_ID}/publishers/google/models/${CONFIG.MODEL_ID}:fetchPredictOperation`,
      fetchPayload,
      {
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${accessToken}`
        },
        timeout: 30000
      }
    );

    const operationData = response.data;

    // Check if operation is complete
    if (operationData.done) {
      if (operationData.error) {
        return res.status(400).json({
          success: false,
          status: 'failed',
          error: operationData.error,
          message: 'Video generation failed'
        });
      }

      // Log the complete response for debugging
      console.log('=== COMPLETE OPERATION RESPONSE ===');
      console.log(JSON.stringify(operationData, null, 2));
      console.log('=== END RESPONSE ===');
      
      // Try multiple possible response structures
      const response = operationData.response || {};
      const predictions = response.predictions || [];
      
      console.log('Response keys:', Object.keys(response));
      console.log('Predictions length:', predictions.length);
      
      let videos = [];
      
      // Method 1: Check predictions array
      if (predictions.length > 0) {
        console.log('Found predictions, processing...');
        videos = predictions.map((prediction, index) => {
          console.log(`Prediction ${index} keys:`, Object.keys(prediction));
          return {
            id: `video_${index + 1}`,
            base64Data: prediction.bytesBase64Encoded || prediction.generatedVideo || prediction.video,
            mimeType: 'video/mp4'
          };
        });
      }
      
      // Method 2: Check direct response properties
      if (videos.length === 0) {
        console.log('No videos in predictions, checking response directly...');
        if (response.bytesBase64Encoded) {
          console.log('Found video data in bytesBase64Encoded field!');
          videos.push({
            id: 'video_1',
            base64Data: response.bytesBase64Encoded,
            mimeType: 'video/mp4'
          });
        }
      }
      
      // Method 3: Check for videos array in response
      if (videos.length === 0 && response.videos) {
        console.log('Found videos array in response!', response.videos.length);
        videos = response.videos.map((video, index) => {
          console.log(`Video ${index} keys:`, Object.keys(video));
          console.log(`Video ${index} base64 length:`, video.bytesBase64Encoded?.length || 'undefined');
          return {
            id: `video_${index + 1}`,
            base64Data: video.bytesBase64Encoded || video.base64Data || video.data,
            mimeType: video.mimeType || 'video/mp4',
            originalKeys: Object.keys(video) // Debug info
          };
        });
      }
      
      // Method 4: Check for other possible video fields
      if (videos.length === 0) {
        console.log('Checking for alternative video fields...');
        const possibleVideoFields = ['generatedVideo', 'video', 'output', 'result'];
        for (const field of possibleVideoFields) {
          if (response[field]) {
            console.log(`Found video data in ${field}:`, typeof response[field]);
            if (typeof response[field] === 'string') {
              videos.push({
                id: 'video_1',
                base64Data: response[field],
                mimeType: 'video/mp4'
              });
              break;
            }
          }
        }
      }
      
      res.json({
        success: true,
        status: 'completed',
        videos,
        message: videos.length > 0 ? 'Video generation completed successfully' : 'Video completed but no video data found',
        operationId,
        debug: {
          predictionsCount: predictions.length,
          responseKeys: Object.keys(response),
          hasVideos: videos.length > 0,
          responseStructure: {
            hasPredictions: predictions.length > 0,
            hasDirectVideo: !!response.bytesBase64Encoded,
            responseSize: JSON.stringify(response).length
          }
        },
        rawResponse: response // Temporary - remove in production
      });
    } else {
      // Operation still in progress
      res.json({
        success: true,
        status: 'processing',
        message: 'Video generation is still in progress',
        operationId,
        checkAgainIn: '30-60 seconds'
      });
    }

  } catch (error) {
    console.error('Error checking status:', error);
    
    if (error.response) {
      return res.status(error.response.status).json({
        error: 'API Error',
        message: error.response.data?.error?.message || 'Failed to check operation status',
        details: error.response.data
      });
    }

    res.status(500).json({
      error: 'Internal server error',
      message: 'Failed to check operation status. Please try again later.'
    });
  }
});

// List all operations endpoint (optional utility)
app.get('/api/operations', async (req, res) => {
  try {
    const accessToken = await getAccessToken();
    
    const response = await axios.get(
      `https://${CONFIG.API_ENDPOINT}/v1/projects/${CONFIG.PROJECT_ID}/locations/${CONFIG.LOCATION_ID}/publishers/google/models/${CONFIG.MODEL_ID}/operations`,
      {
        headers: {
          'Authorization': `Bearer ${accessToken}`
        },
        params: {
          pageSize: 20
        }
      }
    );

    res.json({
      success: true,
      operations: response.data.operations || [],
      message: 'Operations retrieved successfully'
    });

  } catch (error) {
    console.error('Error listing operations:', error.response?.data || error.message);
    res.status(500).json({
      error: 'Internal server error',
      message: 'Failed to list operations',
      details: error.response?.data
    });
  }
});

// Error handling middleware
app.use((error, req, res, next) => {
  console.error('Unhandled error:', error);
  res.status(500).json({
    error: 'Internal server error',
    message: 'Something went wrong'
  });
});

// 404 handler
app.use('*', (req, res) => {
  res.status(404).json({
    error: 'Not found',
    message: 'Endpoint not found'
  });
});

// Start server
app.listen(PORT, () => {
  console.log(`🚀 Gemini Veo AI Video Generation API is running on port ${PORT}`);
  console.log(`📖 API Documentation:`);
  console.log(`   POST /api/generate-video - Generate a video`);
  console.log(`   GET  /api/check-status/:operationId - Check generation status`);
  console.log(`   GET  /api/operations - List all operations`);
  console.log(`   GET  /api/health - Health check`);
});

module.exports = app;