# Deploy Gemini Veo AI Video Generation API to Google Cloud Functions

## 🚀 Quick Deployment

### Prerequisites
- Google Cloud SDK installed and authenticated
- Google Cloud Project with billing enabled
- Vertex AI API enabled

### Step 1: Prepare Your Project

```bash
# From the repository root — package.json and index.js are already here
cd services/video-generation/cloud-function
```

### Step 2: Set Environment Variables

Create a `.env.yaml` file for environment variables:

```yaml
# .env.yaml
PROJECT_ID: "movablegames"
LOCATION_ID: "us-central1"
API_ENDPOINT: "us-central1-aiplatform.googleapis.com"
MODEL_ID: "veo-3.0-generate-preview"
NODE_ENV: "production"
```

### Step 3: Deploy to Cloud Functions

```bash
# Deploy with environment variables
gcloud functions deploy veo-video-api \
  --runtime nodejs20 \
  --trigger http \
  --allow-unauthenticated \
  --memory 512MB \
  --timeout 540s \
  --env-vars-file .env.yaml \
  --entry-point app \
  --region us-central1

# Or deploy with authentication required
gcloud functions deploy veo-video-api \
  --runtime nodejs20 \
  --trigger http \
  --memory 512MB \
  --timeout 540s \
  --env-vars-file .env.yaml \
  --entry-point app \
  --region us-central1
```

### Step 4: Get Your Function URL

After deployment, you'll get a URL like:
```
https://us-central1-PROJECT_ID.cloudfunctions.net/veo-video-api
```

---

## 📁 Project Structure

```
veo-video-cloud-function/
├── package.json          # Dependencies and scripts
├── index.js              # Main Cloud Function code
├── .env.yaml             # Environment variables
├── .gcloudignore         # Files to ignore during deployment
└── README.md             # Documentation
```

### .gcloudignore File

Create a `.gcloudignore` file to exclude unnecessary files:

```
# .gcloudignore
node_modules/
.git/
.env
*.log
test/
.nyc_output/
coverage/
.DS_Store
```

---

## 🧪 Testing Your Cloud Function

### 1. Health Check
```bash
curl https://us-central1-PROJECT_ID.cloudfunctions.net/veo-video-api/health
```

### 2. Generate Video
```bash
curl -X POST https://us-central1-PROJECT_ID.cloudfunctions.net/veo-video-api/generate-video \
  -H "Content-Type: application/json" \
  -d '{
    "prompt": "A cute cat playing with a ball of yarn",
    "aspectRatio": "16:9",
    "sampleCount": 1,
    "durationSeconds": "5"
  }'
```

### 3. Check Status
```bash
curl https://us-central1-PROJECT_ID.cloudfunctions.net/veo-video-api/check-status/OPERATION_ID
```

---

## 🔒 Security Options

### Option 1: Public Access (No Authentication)
```bash
gcloud functions deploy veo-video-api \
  --allow-unauthenticated \
  # ... other flags
```

### Option 2: Authenticated Access
```bash
gcloud functions deploy veo-video-api \
  # Remove --allow-unauthenticated flag
  # ... other flags

# Create a service account for API access
gcloud iam service-accounts create veo-api-client

# Grant permissions
gcloud functions add-iam-policy-binding veo-video-api \
  --member="serviceAccount:veo-api-client@PROJECT_ID.iam.gserviceaccount.com" \
  --role="roles/cloudfunctions.invoker"
```

### Option 3: API Key Authentication
Add API key validation to the Cloud Function:

```javascript
// Add this middleware to index.js
function validateApiKey(req, res, next) {
  const apiKey = req.headers['x-api-key'] || req.query.api_key;
  const validApiKey = process.env.API_KEY;
  
  if (!apiKey || apiKey !== validApiKey) {
    return res.status(401).json({
      error: 'Unauthorized',
      message: 'Valid API key required'
    });
  }
  
  next();
}

// Apply to routes that need protection
app.post('/generate-video', validateApiKey, validateVideoRequest, async (req, res) => {
  // ... existing code
});
```

---

## 📊 Monitoring & Logging

### 1. View Logs
```bash
# View function logs
gcloud functions logs read veo-video-api --limit 50

# Follow logs in real-time
gcloud functions logs tail veo-video-api
```

### 2. Set Up Alerts
```bash
# Create log-based metric for errors
gcloud logging metrics create video_generation_errors \
  --description="Video generation errors" \
  --log-filter='resource.type="cloud_function" AND resource.labels.function_name="veo-video-api" AND severity>=ERROR'

# Create alerting policy
gcloud alpha monitoring policies create \
  --policy-from-file=alerting-policy.yaml
```

### 3. Performance Monitoring
- Monitor function execution time
- Track memory usage
- Monitor error rates
- Set up uptime checks

---

## 💰 Cost Optimization

### 1. Function Configuration
```bash
# Optimize for cost vs performance
gcloud functions deploy veo-video-api \
  --memory 256MB \           # Reduce if possible
  --timeout 300s \           # Reduce timeout
  --max-instances 10 \       # Limit concurrent executions
  --min-instances 0          # No warm instances
```

### 2. Pricing Estimates
- **Invocations**: $0.40 per million requests
- **Compute Time**: $0.0000025 per 100ms (256MB)
- **Network**: $0.12 per GB egress

**Example**: 1000 video generations per month ≈ $5-10

---

## 🔄 CI/CD Pipeline

### GitHub Actions Example
```yaml
# .github/workflows/deploy.yml
name: Deploy to Cloud Functions

on:
  push:
    branches: [main]

jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      
      - uses: google-github-actions/setup-gcloud@v0
        with:
          service_account_key: ${{ secrets.GCP_SA_KEY }}
          project_id: ${{ secrets.GCP_PROJECT_ID }}
          
      - name: Deploy function
        run: |
          gcloud functions deploy veo-video-api \
            --runtime nodejs20 \
            --trigger http \
            --allow-unauthenticated \
            --memory 512MB \
            --timeout 540s \
            --env-vars-file .env.yaml
```

---

## 🌐 Custom Domain (Optional)

### 1. Set Up API Gateway
```bash
# Create API Gateway config
gcloud api-gateway api-configs create veo-video-config \
  --api=veo-video-api \
  --openapi-spec=api-spec.yaml

# Deploy gateway
gcloud api-gateway gateways create veo-video-gateway \
  --api=veo-video-api \
  --api-config=veo-video-config \
  --location=us-central1
```

### 2. Configure Custom Domain
```bash
# Map custom domain
gcloud api-gateway gateways update veo-video-gateway \
  --location=us-central1 \
  --set-domain=api.yourdomain.com
```

---

## 🚀 Usage After Deployment

Your API will be available at:
```
https://us-central1-PROJECT_ID.cloudfunctions.net/veo-video-api
```

### Client Code Example
```javascript
const API_BASE_URL = 'https://us-central1-PROJECT_ID.cloudfunctions.net/veo-video-api';

async function generateVideo(prompt) {
  const response = await fetch(`${API_BASE_URL}/generate-video`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      prompt,
      aspectRatio: '16:9',
      sampleCount: 1,
      durationSeconds: '8'
    })
  });
  
  return response.json();
}

async function checkStatus(operationId) {
  const response = await fetch(`${API_BASE_URL}/check-status/${operationId}`);
  return response.json();
}
```

---

## 📋 Deployment Checklist

- [ ] Google Cloud project created and billing enabled
- [ ] Vertex AI API enabled
- [ ] Cloud Functions API enabled
- [ ] Service account with proper permissions
- [ ] Environment variables configured
- [ ] Function deployed successfully
- [ ] Health check endpoint working
- [ ] Video generation tested
- [ ] Monitoring and alerting set up
- [ ] Documentation updated with new URL

**Your serverless video generation API is now live! 🎉**