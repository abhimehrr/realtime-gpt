# Quick Start Guide

Get your OpenAI Realtime Audio Chat running in 5 minutes!

## Step 1: Install Dependencies
```powershell
cd a:\Office\realtime
npm install
```

## Step 2: Configure Environment
Create `.env` file in the project root:

```env
PORT=3000
HOST=localhost
NODE_ENV=development
AZURE_OPENAI_API_KEY=your_api_key_here
AZURE_OPENAI_ENDPOINT=https://your-resource.openai.azure.com/
AZURE_OPENAI_DEPLOYMENT=gpt-realtime
AZURE_OPENAI_API_VERSION=2025-08-28
```

**Where to find these credentials:**
1. Go to Azure Portal → Your OpenAI resource
2. Click "Keys and Endpoint"
3. Copy Key 1 (for `AZURE_OPENAI_API_KEY`)
4. Copy the Endpoint URL (for `AZURE_OPENAI_ENDPOINT`)

## Step 3: Start Development Server
```powershell
npm run dev
```

You should see:
```
🚀 Server running at http://localhost:3000
📊 Health check: http://localhost:3000/health
🎤 Realtime API endpoint: ws://localhost:3000
```

## Step 4: Open in Browser
Navigate to: **http://localhost:3000**

## Step 5: Start Chatting!

### Option A: Text Chat
1. Wait for the status indicator to turn green ✅
2. Type a message in the input box
3. Click "Send" or press Enter
4. Get responses in text and audio!

### Option B: Voice Chat
1. Click the 🎙️ **Start Recording** button
2. Speak your message
3. Click ⏹️ **Stop Recording**
4. Your audio is sent and you get a response!

## Troubleshooting

### "Cannot find module 'express'"
Run: `npm install`

### "Cannot connect to OpenAI"
- Check your API key in `.env`
- Verify the Azure endpoint URL
- Ensure your API key is valid (not expired)

### "Microphone not working"
- Allow microphone access when prompted
- Check browser console for errors (F12)
- Try a different browser

### Server won't start on port 3000
- Change PORT in `.env` to another number (e.g., 3001)
- Or kill existing process: `netstat -ano | findstr :3000`

## File Structure Overview

```
realtime/
├── src/
│   ├── server.ts           ← Main server (HTTP + WebSocket)
│   ├── config/
│   │   └── config.ts       ← Environment config
│   ├── services/
│   │   └── realtimeService.ts  ← OpenAI connection logic
│   └── utils/
│       └── audioUtils.ts   ← Audio helpers
├── public/
│   └── index.html          ← Web UI (edit for customization)
├── package.json            ← Dependencies
├── .env                    ← Your secrets (don't commit!)
└── README.md               ← Full documentation
```

## What's Happening Behind the Scenes?

```
Browser Client
    ↓ WebSocket (ws://)
    ↓
Node.js Server (Express)
    ↓ WebSocket (wss://)
    ↓
Azure OpenAI Realtime API
    ↓
Responds with audio/text
```

1. **Browser connects** to your server via WebSocket
2. **Server connects** to Azure OpenAI via WebSocket
3. **Messages flow** between browser and OpenAI
4. **Audio streams** in real-time!

## Key Files to Understand

### `src/server.ts`
- Express server setup
- WebSocket connection handling
- Routes for HTTP requests

### `src/services/realtimeService.ts`
- Manages connection to OpenAI Realtime API
- Handles audio/text message routing
- Session configuration

### `public/index.html`
- React-like UI (no framework)
- Audio recording with MediaRecorder API
- WebSocket client logic
- Message display

## API Quick Reference

### Send Text Message
```javascript
ws.send(JSON.stringify({
  type: 'text',
  text: 'Hello, AI!'
}));
```

### Send Audio Message
```javascript
ws.send(JSON.stringify({
  type: 'audio',
  audio: 'base64_encoded_audio_data'
}));

ws.send(JSON.stringify({
  type: 'commit_audio'
}));
```

### Receive Messages
```javascript
ws.onmessage = (event) => {
  const data = JSON.parse(event.data);
  
  if (data.type === 'response.output_text.delta') {
    console.log('Text chunk:', data.delta);
  }
  
  if (data.type === 'response.output_audio.delta') {
    console.log('Audio chunk received');
  }
};
```

## Next Steps

1. **Customize the UI** - Edit `public/index.html`
2. **Add Authentication** - Secure your WebSocket
3. **Deploy to Production** - Use HTTPS/WSS
4. **Store Chat History** - Add a database
5. **Add More Features** - Function calling, context management

## Common Customizations

### Change AI Instructions
Edit `src/server.ts`, find `realtimeService.connect()`:
```typescript
instructions: "You are a JavaScript coding expert."
```

### Change Voice
Edit `src/server.ts`, session config:
```typescript
voice: "echo", // Options: alloy, echo, shimmer, fable, onyx, nova, sage
```

### Change UI Colors
Edit `public/index.html`, look for `:root` or gradient colors:
```css
background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
```

## Need Help?

1. Check `README.md` for full documentation
2. Look at server console for logs
3. Open browser DevTools (F12) → Console/Network tabs
4. Check Azure OpenAI documentation
5. Review OpenAI Realtime API docs

---

**Happy chatting! 🎉**
