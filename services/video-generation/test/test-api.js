const axios = require('axios');

const API_BASE_URL = 'http://localhost:3000/api';

async function testAPI() {
  try {
    console.log('🧪 Testing Gemini Veo AI Video Generation API...\n');

    // Test health check
    console.log('1. Testing health endpoint...');
    const healthResponse = await axios.get(`${API_BASE_URL}/health`);
    console.log('✅ Health check passed:', healthResponse.data.status);

    // Test video generation
    console.log('\n2. Testing video generation...');
    const generateResponse = await axios.post(`${API_BASE_URL}/generate-video`, {
      prompt: 'A cute cat playing with a ball of yarn',
      aspectRatio: '16:9',
      sampleCount: 1,
      durationSeconds: '5',
      generateAudio: false
    });
    console.log('✅ Video generation started:', generateResponse.data.operationId);

    // Test status check
    console.log('\n3. Testing status check...');
    const statusResponse = await axios.get(`${API_BASE_URL}/check-status/${generateResponse.data.operationId}`);
    console.log('✅ Status check passed:', statusResponse.data.status);

    console.log('\n🎉 All tests passed!');
  } catch (error) {
    console.error('❌ Test failed:', error.response?.data || error.message);
  }
}

if (require.main === module) {
  testAPI();
}