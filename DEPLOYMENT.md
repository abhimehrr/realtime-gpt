# Deployment & Production Guide

## Local Development Setup

### System Requirements
- Node.js 18.0+
- npm 9.0+
- Modern browser with WebSocket support
- Internet connection (for OpenAI API)

### Installation Steps

1. **Navigate to project directory**
```powershell
cd a:\Office\realtime
```

2. **Install dependencies**
```powershell
npm install
```

3. **Set up environment variables**
```powershell
# Copy example file
Copy-Item .env.example .env

# Edit .env with your credentials
# Use Notepad or your favorite editor
notepad .env
```

Required credentials from Azure Portal:
- Azure OpenAI API Key
- Azure OpenAI Endpoint
- Deployment Name (usually `gpt-realtime`)
- API Version

4. **Run development server**
```powershell
npm run dev
```

Expected output:
```
🚀 Server running at http://localhost:3000
📊 Health check: http://localhost:3000/health
🎤 Realtime API endpoint: ws://localhost:3000
```

5. **Open in browser**
- Navigate to `http://localhost:3000`
- Wait for green status indicator
- Start chatting!

---

## Troubleshooting

### Connection Issues

**Error: "Cannot find module 'express'"**
```powershell
npm install
```

**Error: "Failed to connect to OpenAI Realtime API"**
1. Verify `.env` file has correct credentials
2. Check API key is valid (not expired)
3. Ensure Azure resource exists
4. Verify network connectivity
5. Check firewall/proxy settings

**Error: "WebSocket connection failed"**
- Check server is running: `npm run dev`
- Verify port 3000 is available
- Try different port: Edit `.env` PORT variable
- Check for firewall blocking port

### Audio Issues

**Error: "Cannot access microphone"**
1. Allow browser microphone access when prompted
2. Check browser permissions settings
3. Try different browser
4. Verify no other app is using microphone

**No sound output**
1. Check browser volume is unmuted
2. Check system volume settings
3. Try different browser
4. Check speaker is connected and working

**Audio is cutting out**
1. Check network connection stability
2. Reduce background noise
3. Move closer to router (WiFi)
4. Try wired Ethernet connection

### Performance Issues

**High latency/lag**
1. Check network speed: `speedtest.net`
2. Reduce other network usage
3. Try closer server location
4. Increase `silenceDuration` in server config

**Server crashes**
1. Check available disk space
2. Check available RAM: `Get-ComputerInfo | select TotalPhysicalMemory`
3. Check server logs for errors
4. Reduce max token limit

**Browser memory leak**
1. Refresh page regularly
2. Clear browser cache
3. Close unused tabs
4. Check for console errors (F12)

### Environment Variable Issues

**Error: "API key is undefined"**
```powershell
# Verify .env file exists
Test-Path .env

# Verify format
type .env

# Should see:
# AZURE_OPENAI_API_KEY=your_actual_key_here
# NOT empty or quoted values
```

**Error: "Invalid endpoint URL"**
- Ensure URL is complete: `https://resource.openai.azure.com/`
- No trailing spaces
- Correct resource name

---

## Production Deployment

### Security Checklist

- [ ] Move API keys to secure secret management
- [ ] Enable HTTPS/WSS with valid SSL certificate
- [ ] Implement authentication/authorization
- [ ] Add rate limiting
- [ ] Enable request validation
- [ ] Add CORS configuration
- [ ] Implement logging and monitoring
- [ ] Add error tracking (Sentry, etc.)
- [ ] Enable gzip compression
- [ ] Add request timeout limits

### Environment Setup

**Production .env**
```env
PORT=443
HOST=0.0.0.0
NODE_ENV=production

# Use environment variables from secret manager
AZURE_OPENAI_API_KEY=${VAULT_OPENAI_KEY}
AZURE_OPENAI_ENDPOINT=${VAULT_OPENAI_ENDPOINT}
```

### Build for Production

```powershell
# Compile TypeScript
npm run build

# Start production server
npm start
```

Compiled code will be in `dist/` folder.

### Deployment Options

#### Option 1: Azure App Service

```powershell
# Create resource group
az group create --name myResourceGroup --location eastus

# Create App Service plan
az appservice plan create --name myAppServicePlan `
  --resource-group myResourceGroup --sku B1 --is-linux

# Create web app
az webapp create --resource-group myResourceGroup `
  --plan myAppServicePlan --name myRealtimeApp `
  --runtime "node|18-lts"

# Deploy code
az webapp up --resource-group myResourceGroup --name myRealtimeApp
```

#### Option 2: Docker

Create `Dockerfile`:
```dockerfile
FROM node:18-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci --only=production

COPY . .
RUN npm run build

EXPOSE 3000

CMD ["npm", "start"]
```

Build and run:
```powershell
docker build -t realtime-chat .
docker run -p 3000:3000 --env-file .env realtime-chat
```

#### Option 3: Heroku

```powershell
# Login to Heroku
heroku login

# Create app
heroku create my-realtime-chat

# Set environment variables
heroku config:set AZURE_OPENAI_API_KEY=your_key --app my-realtime-chat

# Deploy
git push heroku main
```

#### Option 4: Railway/Render

Both services support automatic deployment from GitHub:
1. Push code to GitHub
2. Connect repository to Railway/Render
3. Set environment variables in dashboard
4. Deploy automatically

### SSL/TLS Certificate

For production, use HTTPS/WSS:

```powershell
# Using Let's Encrypt with Certbot
certbot certonly --standalone -d yourdomain.com
```

Update server to use certificate:
```typescript
import https from "https";
import fs from "fs";

const options = {
  key: fs.readFileSync("/path/to/privkey.pem"),
  cert: fs.readFileSync("/path/to/fullchain.pem"),
};

https.createServer(options, app).listen(443);
```

### Monitoring & Logging

Add application monitoring:

```powershell
npm install pino pino-http
```

Update server logs:
```typescript
import pinoHttp from "pino-http";

app.use(pinoHttp());

// Now all requests are logged
```

### Rate Limiting

```powershell
npm install express-rate-limit
```

Add to server:
```typescript
import rateLimit from "express-rate-limit";

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // limit each IP to 100 requests per windowMs
});

app.use(limiter);
```

### Caching

For better performance, add caching headers:

```typescript
app.get("/", (req, res) => {
  res.set("Cache-Control", "public, max-age=3600");
  // serve static files
});
```

---

## Performance Optimization

### Enable Compression

```powershell
npm install compression
```

```typescript
import compression from "compression";
app.use(compression());
```

### Connection Pooling

The current implementation already pools connections effectively:
- 1 WebSocket connection per client to OpenAI
- Connections are reused for the client session
- Automatic cleanup on disconnect

### Database (if adding chat history)

```typescript
// Consider adding for production
npm install mongodb mongoose
```

### CDN for Static Files

Deploy `public/` folder to CDN:
- Cloudflare
- AWS CloudFront
- Azure CDN
- Fastly

Update server:
```typescript
app.use(express.static(path.join(__dirname, "../public"), {
  maxAge: "1h",
  etag: false,
}));
```

---

## Scaling Considerations

### Horizontal Scaling

For multiple server instances:

1. **Load Balancer Setup**
   - Use nginx or Azure Load Balancer
   - Route WebSocket connections to specific server

2. **Sticky Sessions**
   - Ensure client stays on same server instance
   - Each client has unique session

3. **State Management**
   - Current implementation stores state in memory
   - For multiple servers, use Redis:
     ```powershell
     npm install redis
     ```

### Vertical Scaling

Optimize single server performance:
- Increase server memory
- Use faster CPU
- Enable Node.js clustering
- Optimize audio buffer sizes

---

## Monitoring Commands

```powershell
# Check health endpoint
Invoke-WebRequest http://localhost:3000/health | ConvertFrom-Json

# Monitor CPU/Memory
Get-Process node | select-object ProcessName,CPU,Memory

# Check port usage
netstat -ano | findstr :3000

# View logs (if using file logging)
Get-Content logs/app.log -Tail 50 -Follow
```

---

## Backup & Recovery

### Database Backup (if using)
```powershell
mongodump --db chat_db --out backup/
```

### Configuration Backup
```powershell
Copy-Item .env backup/.env.backup
```

---

## Rollback Procedure

```powershell
# If deployment fails, rollback to previous version
git revert HEAD

npm install
npm run build
npm start
```

---

## Testing in Production

### Load Testing

```powershell
npm install autocannon
```

Test with:
```powershell
npx autocannon http://localhost:3000 -c 10 -d 30
```

### Functional Testing

```powershell
npm install jest supertest
```

Create test file and run:
```powershell
npm test
```

---

## Cost Optimization

### For Azure OpenAI

1. **Token Usage**: Monitor token consumption
2. **Request Batching**: Combine requests when possible
3. **Model Selection**: Use appropriate model for task
4. **Caching**: Cache common responses
5. **Regional**: Choose closest region to users

### Infrastructure

1. **Reserved Instances**: 1-3 year reservations
2. **Spot VMs**: For non-critical workloads
3. **Auto-scaling**: Scale down during low traffic
4. **CDN**: Reduce bandwidth costs

---

## Support & Resources

- **OpenAI Docs**: https://platform.openai.com/docs
- **Azure OpenAI**: https://learn.microsoft.com/en-us/azure/ai-services/openai/
- **Node.js**: https://nodejs.org/en/docs/
- **Express**: https://expressjs.com/
- **WebSocket**: https://developer.mozilla.org/en-US/docs/Web/API/WebSocket

---

**Ready to deploy! Choose your deployment option above and get your app online.** 🚀
