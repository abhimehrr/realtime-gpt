# OpenAI Realtime Audio Chat Application

A full-stack web application implementing OpenAI's Realtime Audio API with WebSocket support for real-time audio conversations.

## Features

✨ **Real-time Audio Communication**
- Bidirectional WebSocket connection for low-latency audio streaming
- Voice-to-text transcription
- Text-to-speech responses
- Natural conversation flow

🎙️ **Audio Capabilities**
- Record and send audio directly from browser
- Receive audio responses from OpenAI
- Real-time audio streaming
- PCM16 audio format support

💬 **Text & Audio Chat**
- Send text messages for responses
- Receive AI-generated responses in both text and audio
- Message history visualization
- System notifications

## Architecture

### Server-Side (Node.js + Express)
- **Express.js**: HTTP server and static file serving
- **WebSocket Server**: Handles client connections and routing
- **Realtime Service**: Manages OpenAI Realtime API connection
- **Azure OpenAI Integration**: Direct WebSocket connection to OpenAI's Realtime API

### Client-Side (Browser)
- **WebSocket Client**: Communicates with server
- **Web Audio API**: Handles audio recording and playback
- **MediaRecorder API**: Captures microphone input
- **Responsive UI**: Works on desktop and mobile

## Architecture Diagram

```
┌─────────────────────────────────────────────────────────┐
│                    Browser Client                       │
│  ┌───────────────────────────────────────────────────┐  │
│  │  UI (HTML/CSS/JS)                                │  │
│  │  - Message display                               │  │
│  │  - Audio recording controls                      │  │
│  │  - Text input                                    │  │
│  └───────────────────────────────────────────────────┘  │
│              │                      │                    │
│              ↓ WebSocket            ↓ Audio Input        │
│  ┌───────────────────────────────────────────────────┐  │
│  │  WebSocket Client                                │  │
│  │  Web Audio API / MediaRecorder                   │  │
│  └───────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────┘
              │
              ↓ WebSocket (ws://)
┌─────────────────────────────────────────────────────────┐
│              Node.js Server (Express)                   │
│  ┌───────────────────────────────────────────────────┐  │
│  │  HTTP Routes                                      │  │
│  │  - / (static HTML)                               │  │
│  │  - /health (health check)                        │  │
│  └───────────────────────────────────────────────────┘  │
│  ┌───────────────────────────────────────────────────┐  │
│  │  WebSocket Server (wss)                          │  │
│  │  ┌─────────────────────────────────────────────┐ │  │
│  │  │ RealtimeService per client connection      │ │  │
│  │  │ - Manages OpenAI Realtime API connection   │ │  │
│  │  │ - Routes messages to/from OpenAI           │ │  │
│  │  │ - Handles audio buffers                    │ │  │
│  │  └─────────────────────────────────────────────┘ │  │
│  └───────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────┘
              │
              ↓ WebSocket (wss://)
┌─────────────────────────────────────────────────────────┐
│        Azure OpenAI Realtime API (WebSocket)            │
│        wss://[resource].openai.azure.com/...           │
│                                                         │
│  - Session management                                  │
│  - Audio streaming                                     │
│  - Text responses                                      │
│  - Transcription                                       │
└─────────────────────────────────────────────────────────┘
```

## Setup & Installation

### Prerequisites
- Node.js 18+ 
- npm or yarn
- Azure OpenAI account with Realtime API access
- Microphone access (for audio recording)

### 1. Clone and Install Dependencies

```bash
cd a:\Office\realtime
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env` and fill in your credentials:

```bash
cp .env.example .env
```

Edit `.env`:
```env
PORT=3000
HOST=localhost
NODE_ENV=development

# Azure OpenAI Configuration
AZURE_OPENAI_API_KEY=your_azure_openai_api_key
AZURE_OPENAI_ENDPOINT=https://your-resource.openai.azure.com/
AZURE_OPENAI_DEPLOYMENT=gpt-realtime
AZURE_OPENAI_API_VERSION=2025-08-28
```

### 3. Build TypeScript

```bash
npm run build
```

### 4. Start the Server

**Development mode (with auto-reload):**
```bash
npm run dev
```

**Production mode:**
```bash
npm start
```

The server will start at `http://localhost:3000`

## Usage

1. Open `http://localhost:3000` in your browser
2. Wait for connection to OpenAI Realtime API
3. Either:
   - **Type a message** and click "Send"
   - **Record audio** by clicking the microphone button
4. Receive responses in text and/or audio format

## API Endpoints

### HTTP
- `GET /` - Main chat interface
- `GET /health` - Server health check

### WebSocket
- `ws://localhost:3000` - Main WebSocket endpoint for client-server communication

## Message Protocol

### Client → Server

**Text Message:**
```json
{
  "type": "text",
  "text": "Your message here"
}
```

**Audio Message:**
```json
{
  "type": "audio",
  "audio": "base64_encoded_audio"
}
```

**Commit Audio Buffer:**
```json
{
  "type": "commit_audio"
}
```

### Server → Client

**Connected:**
```json
{
  "type": "connected",
  "message": "Successfully connected to OpenAI Realtime API"
}
```

**Text Delta (streaming):**
```json
{
  "type": "response.output_text.delta",
  "delta": "text chunk"
}
```

**Text Done:**
```json
{
  "type": "response.output_text.done",
  "text": "complete response"
}
```

**Audio Delta:**
```json
{
  "type": "response.output_audio.delta",
  "audio": "base64_encoded_audio"
}
```

**Error:**
```json
{
  "type": "error",
  "message": "Error description"
}
```

## Project Structure

```
realtime/
├── src/
│   ├── server.ts              # Express + WebSocket server
│   ├── config/
│   │   └── config.ts          # Configuration management
│   └── services/
│       └── realtimeService.ts # OpenAI Realtime API handler
├── public/
│   └── index.html             # Client-side UI and WebSocket logic
├── dist/                      # Compiled JavaScript (generated)
├── package.json               # Dependencies
├── tsconfig.json              # TypeScript configuration
├── .env.example               # Environment variables template
└── README.md                  # This file
```

## Configuration

### Server Configuration (`.env`)

| Variable | Description | Default |
|----------|-------------|---------|
| PORT | Server port | 3000 |
| HOST | Server host | localhost |
| NODE_ENV | Environment | development |
| AZURE_OPENAI_API_KEY | Azure OpenAI API key | - |
| AZURE_OPENAI_ENDPOINT | Azure OpenAI endpoint URL | - |
| AZURE_OPENAI_DEPLOYMENT | Model deployment name | gpt-realtime |
| AZURE_OPENAI_API_VERSION | API version | 2025-08-28 |

### Realtime API Session Configuration

Modify in `src/server.ts` > `realtimeService.connect()`:

```typescript
{
  model: "gpt-4-realtime-preview-2024-12-19",
  modalities: ["text", "audio"],
  instructions: "Custom system prompt",
  voice: "alloy", // Options: alloy, echo, shimmer, fable, onyx, nova, sage
  input_audio_format: "pcm16",
  output_audio_format: "pcm16",
  temperature: 0.8,
  max_response_output_tokens: 4096
}
```

## Troubleshooting

### Connection Issues
- Verify Azure OpenAI API key and endpoint in `.env`
- Check that the Realtime API deployment exists in your Azure account
- Ensure your IP is not blocked by any firewall

### Audio Issues
- Grant microphone permissions in your browser
- Check browser console for audio errors
- Ensure audio format is PCM16

### WebSocket Errors
- Check server logs for detailed error messages
- Verify server is running: `curl http://localhost:3000/health`
- Check browser DevTools Network tab for WebSocket connection status

## Performance Optimization

1. **Audio Buffer Management**: Audio is sent in chunks to prevent memory issues
2. **Compression**: Consider implementing audio compression for faster transmission
3. **Connection Pooling**: Server maintains one connection per client to OpenAI API
4. **Error Recovery**: Automatic reconnection on WebSocket disconnect

## Security Considerations

⚠️ **Important**: 
- Never commit `.env` file with real credentials
- Use HTTPS/WSS in production
- Implement authentication/authorization for your use case
- Validate all user input on the server
- Rate limit API requests
- Use secure environment variable management

## Browser Support

- Chrome 90+
- Firefox 88+
- Safari 14.1+
- Edge 90+

Requires:
- WebSocket support
- Web Audio API
- MediaRecorder API

## Development

### Build
```bash
npm run build
```

### Development Server (with hot reload)
```bash
npm run dev
```

### Type Checking
```bash
npx tsc --noEmit
```

## Dependencies

### Production
- `express` - Web framework
- `ws` - WebSocket library
- `openai` - OpenAI SDK
- `dotenv` - Environment configuration

### Development
- `typescript` - TypeScript compiler
- `ts-node-dev` - Hot-reload TypeScript runner
- `@types/express` - Express TypeScript definitions
- `@types/node` - Node.js TypeScript definitions
- `@types/ws` - WebSocket TypeScript definitions

## References

- [OpenAI Realtime API Documentation](https://platform.openai.com/docs/guides/realtime)
- [Azure OpenAI Realtime API](https://learn.microsoft.com/en-us/azure/ai-services/openai/how-to/realtime-audio)
- [WebSocket API Documentation](https://developer.mozilla.org/en-US/docs/Web/API/WebSocket)
- [Web Audio API Documentation](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API)

## License

ISC

## Support

For issues or questions:
1. Check the Troubleshooting section
2. Review server logs in console
3. Check browser DevTools for client-side errors
4. Consult OpenAI and Azure OpenAI documentation
