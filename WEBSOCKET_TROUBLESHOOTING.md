# WebSocket Connection Troubleshooting

## If WebSocket disconnects instantly, check these:

### 1. Configuration Issues

**Check your `.env` file:**
```powershell
# Verify .env exists and has values
type .env

# Should show:
# AZURE_OPENAI_API_KEY=your_actual_key_here
# AZURE_OPENAI_ENDPOINT=https://your-resource.openai.azure.com/
```

**Verify credentials are valid:**
- Azure OpenAI API key must be active (not expired)
- Endpoint must be correct and accessible
- Deployment name must match exactly

### 2. Server Logs

**Check the console output when server starts:**
```
npm run dev
```

**Look for these messages:**
- ✅ `🚀 Server running at http://localhost:3000` - Server started
- ✅ `Client connected` - Browser connected to server
- ✅ `Connecting to Realtime API: wss://...` - Starting OpenAI connection
- ✅ `URL Components: { endpoint, deployment, apiVersion }` - URL parts
- ✅ `Connected to Realtime API` - Successfully connected to OpenAI

**If you see errors:**
- `WebSocket error: ...` - Connection failed (check next section)
- `API key is not configured` - Missing AZURE_OPENAI_API_KEY
- `endpoint is not configured` - Missing AZURE_OPENAI_ENDPOINT

### 3. Common Connection Errors

#### Error: "connect ECONNREFUSED"
- Azure endpoint is unreachable
- Check endpoint URL format: `https://resource-name.openai.azure.com/`
- Verify resource exists in Azure Portal

#### Error: "401 Unauthorized"
- API key is invalid or expired
- Copy key again from Azure Portal → Your OpenAI Resource → Keys and Endpoint
- Ensure no extra spaces or characters

#### Error: "403 Forbidden"
- API key doesn't have permission for this deployment
- Check deployment exists: Azure Portal → Your OpenAI Resource → Model deployments
- Ensure deployment is named exactly "gpt-realtime" (or configured correctly)

#### Error: "404 Not Found"
- Endpoint or deployment doesn't exist
- Verify Azure resource name matches endpoint
- Check deployment name is correct

### 4. Configuration Checklist

Run these commands to verify:

**Check env file:**
```powershell
Test-Path .env
```

**Check env values:**
```powershell
$env:AZURE_OPENAI_API_KEY = (Get-Content .env | Select-String 'AZURE_OPENAI_API_KEY').Line
Write-Host $env:AZURE_OPENAI_API_KEY
```

**Verify Azure credentials work:**
```powershell
# Test connection to Azure endpoint
Invoke-WebRequest "https://your-resource.openai.azure.com/" -Headers @{"api-key"="your-key"} -ErrorAction Stop
```

### 5. Network Issues

**Check if port 3000 is available:**
```powershell
netstat -ano | findstr :3000
```

**Try different port:**
```powershell
# Edit .env
PORT=3001

# Run again
npm run dev
```

**Check firewall:**
- Is Windows Firewall blocking Node.js?
- Is corporate firewall blocking Azure endpoints?

### 6. Debug with Detailed Logging

**Monitor server logs:**
```powershell
npm run dev | Tee-Object -FilePath logs.txt
```

This logs everything to `logs.txt` for analysis.

**Check client-side logs:**
1. Open browser at `http://localhost:3000`
2. Press F12 (Developer Tools)
3. Go to Console tab
4. Look for error messages
5. Check Network tab → WS for WebSocket connection

### 7. Step-by-Step Connection Verification

**Step 1: Server starts?**
```powershell
npm run dev
```
Look for: `🚀 Server running at http://localhost:3000`

**Step 2: Browser connects to server?**
Open `http://localhost:3000` in browser
Look for: `Client connected` in server console

**Step 3: Server connects to Azure?**
Check console for: `Connecting to Realtime API: wss://...`
Look for: `Connected to Realtime API`

**Step 4: Session is configured?**
Look for: `Session configured`

If any step fails, check the error messages above.

### 8. Test with curl (for advanced users)

**Test Azure endpoint directly:**
```powershell
curl -i -N -H "Connection: Upgrade" `
  -H "Upgrade: websocket" `
  -H "api-key: your-api-key" `
  "wss://your-resource.openai.azure.com/openai/realtime?deployment=gpt-realtime&api-version=2025-08-28"
```

This tests if Azure accepts WebSocket connections.

### 9. Recreate Configuration

If still not working, reconfigure from scratch:

```powershell
# 1. Remove old .env
Remove-Item .env -Force

# 2. Copy example
Copy-Item .env.example .env

# 3. Edit with correct values
notepad .env

# 4. Restart server
npm run dev
```

### 10. Last Resort - Verify Everything

```powershell
# Clean install
Remove-Item node_modules -Recurse -Force
Remove-Item package-lock.json
npm install

# Type check
npx tsc --noEmit

# Build
npm run build

# Run
npm start
```

---

## Expected Behavior

**Good connection flow:**
```
Browser → Server (WebSocket) → Azure OpenAI (WebSocket)
   ✅ Connected
   ✅ Session configured
   ✅ Ready for chat
```

**Bad connection flow:**
```
Browser → Server (WebSocket) → Azure OpenAI (WebSocket)
   ✅ Connected
   ❌ DISCONNECT - Error in Azure connection
   ❌ Client sees: "Disconnected from OpenAI Realtime API"
```

Check your server logs to see where it fails.

---

## Quick Fix Checklist

- [ ] Is `npm run dev` showing no errors?
- [ ] Does console show "Client connected"?
- [ ] Does console show "Connecting to Realtime API: wss://..."?
- [ ] Are your Azure credentials correct?
- [ ] Is gpt-realtime deployment created in Azure?
- [ ] Can you access https://your-resource.openai.azure.com/ in browser?

If all checkmarks ✅, connection should work!
