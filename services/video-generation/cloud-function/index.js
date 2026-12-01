const functions = require('@google-cloud/functions-framework');
const express = require('express');
const { GoogleAuth } = require('google-auth-library');
const axios = require('axios');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const helmet = require('helmet');

const app = express();

// Configuration from environment variables
const CONFIG = {
  PROJECT_ID: process.env.PROJECT_ID || process.env.GOOGLE_CLOUD_PROJECT || 'movablegames',
  LOCATION_ID: process.env.LOCATION_ID || 'us-central1',
  API_ENDPOINT: process.env.API_ENDPOINT || 'us-central1-aiplatform.googleapis.com',
  MODEL_ID: process.env.MODEL_ID || 'veo-3.0-generate-preview'
};

// Middleware
app.use(helmet());
app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Rate limiting - more permissive for cloud functions
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 20, // increased limit for cloud functions
  message: {
    error: 'Too many requests',
    message: 'Too many requests from this IP, please try again later.'
  },
  standardHeaders: true,
  legacyHeaders: false,
});
app.use(limiter);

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
    console.error('Authentication error:', error);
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
app.get('/health', (req, res) => {
  res.json({ 
    status: 'healthy', 
    timestamp: new Date().toISOString(),
    service: 'Gemini Veo AI Video Generation API - Cloud Function',
    environment: 'Google Cloud Functions',
    project: CONFIG.PROJECT_ID
  });
});

// Root endpoint
app.get('/', (req, res) => {
  res.json({
    message: 'Gemini Veo AI Video Generation API',
    version: '1.0.0',
    environment: 'Google Cloud Functions',
    endpoints: {
      health: 'GET /health',
      generateVideo: 'POST /generate-video',
      checkStatus: 'GET /check-status/:operationId',
      operations: 'GET /operations'
    },
    documentation: 'https://github.com/Cemaster016/MOVABLES_GAMES/tree/main/services/video-generation'
  });
});

// Generate video endpoint
app.post('/generate-video', validateVideoRequest, async (req, res) => {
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

    console.log('Starting video generation with prompt:', prompt);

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
        timeout: 30000
      }
    );

    // Extract operation ID from response
    const operationName = response.data.name;
    const operationId = operationName.split('/').pop();

    console.log('Video generation started successfully:', operationId);

    res.json({
      success: true,
      operationId,
      operationName,
      message: 'Video generation started successfully',
      estimatedWaitTime: '2-5 minutes',
      checkStatusUrl: `/check-status/${operationId}`,
      note: 'Use the operationId for status checks'
    });

  } catch (error) {
    console.error('Error generating video:', error);
    
    if (error.response) {
      return res.status(error.response.status).json({
        error: 'API Error',
        message: error.response.data?.error?.message || 'Failed to generate video',
        details: process.env.NODE_ENV === 'development' ? error.response.data : undefined
      });
    }

    res.status(500).json({
      error: 'Internal server error',
      message: 'Failed to generate video. Please try again later.'
    });
  }
});

// Check operation status endpoint
app.get('/check-status/:operationId', async (req, res) => {
  try {
    const { operationId } = req.params;
    
    if (!operationId) {
      return res.status(400).json({
        error: 'Invalid request',
        message: 'Operation ID is required'
      });
    }

    console.log('Checking status for operation:', operationId);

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

      console.log('Operation completed, processing video data...');
      
      // Try multiple possible response structures
      const responseData = operationData.response || {};
      let videos = [];
      
      // Method 1: Check predictions array
      const predictions = responseData.predictions || [];
      if (predictions.length > 0) {
        videos = predictions.map((prediction, index) => ({
          id: `video_${index + 1}`,
          base64Data: prediction.bytesBase64Encoded || prediction.base64Data,
          mimeType: 'video/mp4'
        }));
      }
      
      // Method 2: Check direct response properties
      if (videos.length === 0 && responseData.bytesBase64Encoded) {
        videos.push({
          id: 'video_1',
          base64Data: responseData.bytesBase64Encoded,
          mimeType: 'video/mp4'
        });
      }
      
      // Method 3: Check for videos array in response
      if (videos.length === 0 && responseData.videos) {
        videos = responseData.videos.map((video, index) => ({
          id: `video_${index + 1}`,
          base64Data: video.bytesBase64Encoded || video.base64Data,
          mimeType: video.mimeType || 'video/mp4'
        }));
      }
      
      console.log(`Found ${videos.length} videos in response`);
      
      res.json({
        success: true,
        status: 'completed',
        videos,
        message: videos.length > 0 ? 'Video generation completed successfully' : 'Video completed but no video data found',
        operationId: operationId.split('/').pop()
      });
    } else {
      // Operation still in progress
      res.json({
        success: true,
        status: 'processing',
        message: 'Video generation is still in progress',
        operationId: operationId.split('/').pop(),
        checkAgainIn: '30-60 seconds'
      });
    }

  } catch (error) {
    console.error('Error checking status:', error);
    
    if (error.response) {
      return res.status(error.response.status).json({
        error: 'API Error',
        message: error.response.data?.error?.message || 'Failed to check operation status',
        details: process.env.NODE_ENV === 'development' ? error.response.data : undefined
      });
    }

    res.status(500).json({
      error: 'Internal server error',
      message: 'Failed to check operation status. Please try again later.'
    });
  }
});

// List all operations endpoint
app.get('/operations', async (req, res) => {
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
      details: process.env.NODE_ENV === 'development' ? error.response?.data : undefined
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
    message: 'Endpoint not found',
    availableEndpoints: {
      health: 'GET /health',
      generateVideo: 'POST /generate-video',
      checkStatus: 'GET /check-status/:operationId',
      operations: 'GET /operations'
    }
  });
});

// Register the Express app as a Cloud Function
functions.http('app', app);

// Export for local testing
module.exports = { app };