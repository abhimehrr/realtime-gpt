# Architecture & API Reference

## System Architecture

### High-Level Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                         Internet Users                          │
│                         (Multiple clients)                       │
└────────────────────────────────┬────────────────────────────────┘
                                 │
                                 ↓ HTTP/WebSocket
┌─────────────────────────────────────────────────────────────────┐
│                         Load Balancer (Optional)                 │
│                    (For production deployment)                   │
└────────────────────────────────┬────────────────────────────────┘
                                 │
        ┌────────────────────────┼────────────────────────┐
        ↓                        ↓                        ↓
┌──────────────┐         ┌──────────────┐         ┌──────────────┐
│  Express     │         │  Express     │         │  Express     │
│  Server #1   │         │  Server #2   │         │  Server N    │
│              │         │              │         │              │
│ - HTTP       │         │ - HTTP       │         │ - HTTP       │
│ - WebSocket  │         │ - WebSocket  │         │ - WebSocket  │
└──────┬───────┘         └──────┬───────┘         └──────┬───────┘
       │                        │                        │
       └────────────────────────┼────────────────────────┘
                                │
                ┌───────────────┴───────────────┐
                │                               │
                ↓                               ↓
        ┌──────────────┐            ┌──────────────────┐
        │   Redis      │            │   File Storage   │
        │   (Cache)    │            │   (for backups)  │
        └──────────────┘            └──────────────────┘
                                │
                                ↓ WebSocket (wss://)
                ┌───────────────────────────────┐
                │                               │
                ↓ (Multiple concurrent)         ↓
        ┌──────────────────────────────────────────────┐
        │     Azure OpenAI Realtime API                │
        │     (gpt-4-realtime-preview)                 │
        │                                              │
        │  ┌────────────────────────────────────────┐  │
        │  │  Session Management                   │  │
        │  ├────────────────────────────────────────┤  │
        │  │  - Audio Streaming (PCM16)             │  │
        │  │  - Text Generation                     │  │
        │  │  - Speech Recognition                 │  │
        │  │  - Text-to-Speech                     │  │
        │  └────────────────────────────────────────┘  │
        └──────────────────────────────────────────────┘
```

### Client-Side Architecture

```
┌─────────────────────────────────────────────────────┐
│                    Browser Window                    │
│  ┌───────────────────────────────────────────────┐  │
│  │        HTML/CSS User Interface                │  │
│  │  ┌─────────────────────────────────────────┐ │  │
│  │  │  Header (Connection Status)             │ │  │
│  │  ├─────────────────────────────────────────┤ │  │
│  │  │  Chat Container                         │ │  │
│  │  │  - System messages                      │ │  │
│  │  │  - User messages                        │ │  │
│  │  │  - Assistant messages                   │ │  │
│  │  ├─────────────────────────────────────────┤ │  │
│  │  │  Controls                               │ │  │
│  │  │  - Text input                           │ │  │
│  │  │  - Send button                          │ │  │
│  │  │  - Record button                        │ │  │
│  │  │  - Clear button                         │ │  │
│  │  └─────────────────────────────────────────┘ │  │
│  └───────────────────────────────────────────────┘  │
│                       │                              │
│  ┌────────────────────┴─────────────────────────┐   │
│  │         JavaScript Client Logic             │   │
│  │  ┌──────────────────────────────────────┐  │   │
│  │  │  WebSocket Manager                   │  │   │
│  │  │  - Connection lifecycle              │  │   │
│  │  │  - Message handling                  │  │   │
│  │  │  - Error recovery                    │  │   │
│  │  └──────────────────────────────────────┘  │   │
│  │  ┌──────────────────────────────────────┐  │   │
│  │  │  Audio Manager                       │  │   │
│  │  │  - MediaRecorder (input)             │  │   │
│  │  │  - Audio playback (output)           │  │   │
│  │  │  - Format conversion                 │  │   │
│  │  └──────────────────────────────────────┘  │   │
│  │  ┌──────────────────────────────────────┐  │   │
│  │  │  UI Manager                          │  │   │
│  │  │  - Message display                   │  │   │
│  │  │  - Status updates                    │  │   │
│  │  │  - Event listeners                   │  │   │
│  │  └──────────────────────────────────────┘  │   │
│  └─────────────────────────────────────────────┘   │
│           │                        │                │
└───────────┼────────────────────────┼────────────────┘
            ↓                        ↓
        WebSocket              Audio Input/Output
        (to server)            (Microphone/Speaker)
```

### Server-Side Architecture

```
┌──────────────────────────────────────────────────────────┐
│                  Express HTTP Server                     │
│  ┌────────────────────────────────────────────────────┐ │
│  │  Middleware Stack                                 │ │
│  │  - Express.json()                                │ │
│  │  - Express.static()                              │ │
│  │  - Logging                                       │ │
│  │  - Error handling                                │ │
│  └────────────────────────────────────────────────────┘ │
│  ┌────────────────────────────────────────────────────┐ │
│  │  HTTP Routes                                      │ │
│  │  - GET / (serve index.html)                       │ │
│  │  - GET /health (health check)                    │ │
│  │  - Others (customizable)                         │ │
│  └────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────┘
                            │
                ┌───────────┴───────────┐
                ↓                       ↓
        ┌─────────────────┐      ┌────────────────┐
        │ WebSocket Server│      │  Static Files  │
        │  (port 3000)    │      │   (public/)    │
        └────────┬────────┘      └────────────────┘
                 │
                 ↓ Per client connection
    ┌────────────────────────────────┐
    │    RealtimeService Instance    │
    │  ┌──────────────────────────┐  │
    │  │  Connection Management   │  │
    │  │  - Client WS reference   │  │
    │  │  - Server WS connection  │  │
    │  │  - Session ID            │  │
    │  └──────────────────────────┘  │
    │  ┌──────────────────────────┐  │
    │  │  Message Routing         │  │
    │  │  - Format conversion     │  │
    │  │  - Error handling        │  │
    │  │  - Event forwarding      │  │
    │  └──────────────────────────┘  │
    │  ┌──────────────────────────┐  │
    │  │  Audio Processing        │  │
    │  │  - Buffer management     │  │
    │  │  - Encoding/Decoding     │  │
    │  └──────────────────────────┘  │
    └────────────┬───────────────────┘
                 │
                 ↓ WebSocket (wss://)
        ┌────────────────────────────┐
        │ Azure OpenAI Realtime API  │
        └────────────────────────────┘
```

## API Reference

### HTTP Endpoints

#### `GET /`
Returns the main chat interface.

**Response**: HTML page with embedded JavaScript

**Example**:
```
GET http://localhost:3000/
```

---

#### `GET /health`
Health check endpoint for monitoring.

**Response**:
```json
{
  "status": "ok",
  "timestamp": "2024-01-15T10:30:00.000Z",
  "environment": "development"
}
```

**Example**:
```powershell
Invoke-WebRequest http://localhost:3000/health
```

---

### WebSocket Protocol

#### Connection URL
```
ws://localhost:3000  (development)
wss://localhost:3000 (production with SSL)
```

#### Message Format

All messages are JSON with a `type` field:

```json
{
  "type": "message_type",
  "other_fields": "..."
}
```

---

## Client → Server Messages

### 1. Text Message

**Type**: `text`

Send a text message for the AI to respond to.

```json
{
  "type": "text",
  "text": "Your message here"
}
```

**Example**:
```javascript
ws.send(JSON.stringify({
  type: "text",
  text: "Explain quantum computing in simple terms"
}));
```

---

### 2. Audio Message

**Type**: `audio`

Send audio data as base64-encoded PCM16.

```json
{
  "type": "audio",
  "audio": "base64_encoded_audio_data"
}
```

**Example**:
```javascript
const audioBlob = new Blob(audioChunks, { type: 'audio/webm' });
const arrayBuffer = await audioBlob.arrayBuffer();
const base64Audio = btoa(String.fromCharCode(...new Uint8Array(arrayBuffer)));

ws.send(JSON.stringify({
  type: "audio",
  audio: base64Audio
}));
```

**Audio Specifications**:
- Format: PCM16 (signed 16-bit)
- Sample Rate: 24000 Hz
- Channels: 1 (mono)
- Bit Depth: 16 bits

---

### 3. Commit Audio Buffer

**Type**: `commit_audio`

Signals the end of audio input.

```json
{
  "type": "commit_audio"
}
```

**Usage**:
Call after sending audio to indicate the audio buffer is complete.

```javascript
ws.send(JSON.stringify({
  type: "commit_audio"
}));
```

---

## Server → Client Messages

### 1. Connected Confirmation

**Type**: `connected`

Indicates successful connection to OpenAI API.

```json
{
  "type": "connected",
  "message": "Successfully connected to OpenAI Realtime API"
}
```

---

### 2. Text Response - Streaming Delta

**Type**: `response.output_text.delta`

Streaming text chunks from the AI response.

```json
{
  "type": "response.output_text.delta",
  "delta": "text chunk"
}
```

**Example Sequence**:
```json
{ "type": "response.output_text.delta", "delta": "Hello" }
{ "type": "response.output_text.delta", "delta": " there" }
{ "type": "response.output_text.delta", "delta": "!" }
```

---

### 3. Text Response - Complete

**Type**: `response.output_text.done`

Final complete text response.

```json
{
  "type": "response.output_text.done",
  "text": "Complete response text"
}
```

---

### 4. Audio Response - Streaming Delta

**Type**: `response.output_audio.delta`

Streaming audio chunks from the AI response.

```json
{
  "type": "response.output_audio.delta",
  "audio": "base64_encoded_audio"
}
```

**Audio Format**: PCM16, 24000Hz, mono

---

### 5. Transcription Completed

**Type**: `conversation.item.input_audio_transcription.completed`

User's audio has been transcribed.

```json
{
  "type": "conversation.item.input_audio_transcription.completed",
  "transcript": "Transcribed text from user audio"
}
```

---

### 6. Session Updated

**Type**: `session.updated`

Session configuration has been applied.

```json
{
  "type": "session.updated",
  "session": {
    "model": "gpt-4-realtime-preview-2024-12-19",
    "modalities": ["text", "audio"],
    "voice": "alloy"
  }
}
```

---

### 7. Error

**Type**: `error`

An error occurred during processing.

```json
{
  "type": "error",
  "message": "Error description",
  "error": "Error details (optional)"
}
```

**Common Errors**:
```json
{
  "type": "error",
  "message": "Failed to connect to OpenAI Realtime API"
}
```

---

### 8. Disconnected

**Type**: `disconnected`

Connection to OpenAI API was closed.

```json
{
  "type": "disconnected",
  "message": "Disconnected from OpenAI Realtime API"
}
```

---

## Message Flow Examples

### Example 1: Text Chat

```
Client: {"type": "text", "text": "Hello"}
  ↓
Server: {"type": "response.output_text.delta", "delta": "Hi "}
Server: {"type": "response.output_text.delta", "delta": "there!"}
Server: {"type": "response.output_text.done", "text": "Hi there!"}
```

### Example 2: Voice Chat

```
Client: {"type": "audio", "audio": "base64_audio_data"}
Client: {"type": "commit_audio"}
  ↓
Server: {"type": "conversation.item.input_audio_transcription.completed", "transcript": "Hi"}
Server: {"type": "response.output_audio.delta", "audio": "base64_audio_response"}
Server: {"type": "response.output_audio.delta", "audio": "base64_audio_response_2"}
```

### Example 3: Error Handling

```
Client: {"type": "text", "text": "Hello"}
  ↓
Server: {"type": "error", "message": "API Connection Failed"}
```

---

## Session Configuration

### Available Session Options

These are set when connecting to OpenAI (in `src/server.ts`):

```typescript
{
  model: "gpt-4-realtime-preview-2024-12-19",
  modalities: ["text", "audio"],
  instructions: "Your system prompt",
  voice: "alloy",
  input_audio_format: "pcm16",
  output_audio_format: "pcm16",
  input_audio_transcription: {
    model: "whisper-1"
  },
  turn_detection: {
    type: "server_vad",
    threshold: 0.5,
    prefix_padding_ms: 300,
    silence_duration_ms: 500
  },
  temperature: 0.8,
  max_response_output_tokens: 4096
}
```

### Configuration Parameters

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `model` | string | `gpt-4-realtime-preview` | Model to use |
| `modalities` | array | `["text", "audio"]` | Input/output modes |
| `instructions` | string | - | System prompt |
| `voice` | string | `alloy` | Voice type for TTS |
| `temperature` | number | 0.8 | Response randomness (0-2) |
| `max_response_output_tokens` | number | 4096 | Max response length |
| `threshold` | number | 0.5 | VAD sensitivity (0-1) |
| `silence_duration_ms` | number | 500 | Silence to stop listening |

### Voice Options

- `alloy` - Default, neutral
- `echo` - Warm, friendly
- `shimmer` - Bright, energetic
- `fable` - Narrative, storytelling
- `onyx` - Deep, professional
- `nova` - Clear, confident
- `sage` - Thoughtful, contemplative

---

## Error Codes & Handling

### Common Errors

| Error | Cause | Solution |
|-------|-------|----------|
| `Cannot find module` | Missing dependency | Run `npm install` |
| `API Connection Failed` | Invalid API key | Check `.env` file |
| `WebSocket connection failed` | Server not running | Run `npm run dev` |
| `Microphone access denied` | Browser permission | Allow in browser settings |
| `Audio format error` | Incorrect audio format | Use PCM16, 24000Hz |

---

## Rate Limits

OpenAI imposes rate limits:

- **Requests per minute**: Varies by plan
- **Concurrent connections**: Contact support
- **Token limits**: Per request and per day

Monitor usage in Azure Portal under your OpenAI resource.

---

## Performance Metrics

Track these metrics for monitoring:

```javascript
{
  messagesReceived: 150,
  messagesSent: 120,
  audioChunksReceived: 450,
  averageLatency: 250, // ms
  messagesPerSecond: 0.5,
  errors: 2,
  uptime: 3600000 // ms
}
```

---

## Best Practices

### Message Handling
- Always validate message type before processing
- Implement timeout for long-running operations
- Handle network interruptions gracefully

### Audio Processing
- Buffer audio before sending (don't send single sample)
- Use appropriate sample rates (24000Hz)
- Compress audio for faster transmission

### Error Management
- Log all errors for debugging
- Implement exponential backoff for retries
- Notify user of connection issues

### Security
- Never log sensitive data
- Validate all inputs on server
- Use HTTPS/WSS in production
- Implement rate limiting

---

This comprehensive reference covers everything needed to use the Realtime Audio API! 🎤
