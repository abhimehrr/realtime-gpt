/**
 * Advanced Usage Examples
 * These examples show how to extend the Realtime API implementation
 */

// ============================================================
// Example 1: Custom Session Configuration
// ============================================================

import { RealtimeService } from "./services/realtimeService";
import { MessageBuilder } from "./utils/audioUtils";
import { WebSocket } from "ws";

// In your server.ts, customize the session:

async function setupCustomSession(clientWs: WebSocket) {
  const realtimeService = new RealtimeService(clientWs);

  await realtimeService.connect({
    model: "gpt-4-realtime-preview-2024-12-19",
    modalities: ["text", "audio"],
    instructions: `You are a professional JavaScript coding assistant.
    - Provide clear, concise explanations
    - Include code examples when relevant
    - Ask for clarification if needed
    - Be encouraging and helpful`,
    voice: "sage", // Deep, authoritative voice
    temperature: 0.7,
    turnDetectionType: "server_vad",
    threshold: 0.5,
    prefixPadding: 300,
    silenceDuration: 800, // Longer silence before response
    maxTokens: 2048,
  });
}

// ============================================================
// Example 2: Using Advanced Audio Utils in Server
// ============================================================

import { AudioUtils, EventManager, SessionStateManager } from "./utils/audioUtils";

function useAdvancedUtils() {
  // Track session state
  const sessionState = new SessionStateManager();
  const eventManager = new EventManager();

  // Listen to specific events
  eventManager.on("transcript-received", (transcript: string) => {
    console.log("User said:", transcript);
    sessionState.addMessage("user", { type: "transcript", text: transcript });
  });

  eventManager.on("response-complete", (response: any) => {
    console.log("AI responded");
    sessionState.addMessage("assistant", response);
  });

  return { sessionState, eventManager };
}

// ============================================================
// Example 3: Client-side Message Handling
// ============================================================

// Add this to public/index.html in the <script> section

function advancedMessageHandling(data: any) {
  switch (data.type) {
    // Text streaming
    case "response.output_text.delta":
      // Accumulated text response
      console.log("Text chunk:", data.delta);
      displayTextChunk(data.delta);
      break;

    // Complete text response
    case "response.output_text.done":
      console.log("Text response complete:", data.text);
      finalizeTextResponse(data.text);
      break;

    // Audio streaming
    case "response.output_audio.delta":
      // Stream audio chunks for real-time playback
      console.log("Audio chunk received");
      playAudioChunk(data.audio);
      break;

    // Transcribed user input
    case "conversation.item.input_audio_transcription.completed":
      console.log("Transcription:", data.transcript);
      displayUserTranscript(data.transcript);
      break;

    // Session info
    case "session.updated":
      console.log("Session configured:", data.session);
      handleSessionUpdate(data.session);
      break;

    // Error handling
    case "error":
      console.error("API Error:", data.error);
      displayError(data.message || data.error.message);
      break;
  }
}

// ============================================================
// Example 4: Advanced Audio Recording with Levels
// ============================================================

let audioContext: AudioContext;
let analyser: AnalyserNode;
let mediaRecorder: MediaRecorder;

async function initAudioRecordingWithLevels() {
  try {
    // Create audio context
    audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();

    // Get microphone stream
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });

    // Create analyser for real-time levels
    analyser = audioContext.createAnalyser();
    analyser.fftSize = 256;

    const source = audioContext.createMediaStreamSource(stream);
    source.connect(analyser);

    // Setup MediaRecorder
    mediaRecorder = new MediaRecorder(stream, {
      mimeType: "audio/webm;codecs=opus",
      audioBitsPerSecond: 128000,
    });

    // Visualize audio levels
    visualizeAudioLevels();

    return mediaRecorder;
  } catch (error) {
    console.error("Audio initialization failed:", error);
    throw error;
  }
}

function visualizeAudioLevels() {
  const bufferLength = analyser.frequencyBinCount;
  const dataArray = new Uint8Array(bufferLength);

  function updateLevels() {
    analyser.getByteFrequencyData(dataArray);

    // Calculate average level (0-100)
    const sum = dataArray.reduce((a, b) => a + b);
    const average = (sum / dataArray.length / 255) * 100;

    // Update UI
    updateAudioLevelUI(average);

    requestAnimationFrame(updateLevels);
  }

  updateLevels();
}

function updateAudioLevelUI(level: number) {
  // Update a visual indicator in the UI
  const indicator = document.querySelector(".audio-level");
  if (indicator) {
    (indicator as HTMLElement).style.width = level + "%";
  }
}

// ============================================================
// Example 5: Message History Management
// ============================================================

class ChatHistory {
  private messages: any[] = [];
  private maxMessages: number = 100;

  addMessage(role: "user" | "assistant", content: any) {
    this.messages.push({
      id: Date.now(),
      role,
      content,
      timestamp: new Date(),
    });

    // Keep only recent messages
    if (this.messages.length > this.maxMessages) {
      this.messages = this.messages.slice(-this.maxMessages);
    }
  }

  getMessages() {
    return this.messages;
  }

  getContext(limit: number = 10) {
    // Get last N messages for context
    return this.messages.slice(-limit);
  }

  clear() {
    this.messages = [];
  }

  export() {
    return JSON.stringify(this.messages, null, 2);
  }

  saveToLocalStorage() {
    localStorage.setItem("chat-history", JSON.stringify(this.messages));
  }

  loadFromLocalStorage() {
    const data = localStorage.getItem("chat-history");
    if (data) {
      this.messages = JSON.parse(data);
    }
  }
}

// ============================================================
// Example 6: Error Handling & Recovery
// ============================================================

class RobustRealtimeClient {
  private ws: WebSocket | null = null;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 5;
  private reconnectDelay = 2000;

  async connect(url: string) {
    try {
      this.ws = new WebSocket(url);

      this.ws.onopen = () => {
        console.log("Connected");
        this.reconnectAttempts = 0;
      };

      this.ws.onerror = (error) => {
        console.error("WebSocket error:", error);
        this.handleConnectionError();
      };

      this.ws.onclose = () => {
        console.log("Disconnected");
        this.attemptReconnect(url);
      };

      this.ws.onmessage = (event) => {
        this.handleMessage(event.data);
      };
    } catch (error) {
      console.error("Connection failed:", error);
      this.attemptReconnect(url);
    }
  }

  private attemptReconnect(url: string) {
    if (this.reconnectAttempts < this.maxReconnectAttempts) {
      this.reconnectAttempts++;
      console.log(
        `Reconnecting... Attempt ${this.reconnectAttempts}/${this.maxReconnectAttempts}`
      );

      setTimeout(() => {
        this.connect(url);
      }, this.reconnectDelay * this.reconnectAttempts);
    } else {
      console.error("Max reconnection attempts reached");
      this.onConnectionFailed?.();
    }
  }

  private handleConnectionError() {
    // Show error to user
    // Attempt recovery
  }

  private handleMessage(data: string) {
    try {
      const message = JSON.parse(data);
      // Handle message
    } catch (error) {
      console.error("Error parsing message:", error);
    }
  }

  onConnectionFailed?(): void;
}

// ============================================================
// Example 7: Analytics & Metrics
// ============================================================

class RealtimeAnalytics {
  private metrics = {
    messagesReceived: 0,
    messagesSent: 0,
    audioChunksReceived: 0,
    audioChunksSent: 0,
    errors: 0,
    totalLatency: 0,
    messageLatencies: [] as number[],
    startTime: Date.now(),
  };

  recordMessageSent() {
    this.metrics.messagesSent++;
  }

  recordMessageReceived() {
    this.metrics.messagesReceived++;
  }

  recordAudioChunkReceived() {
    this.metrics.audioChunksReceived++;
  }

  recordLatency(latencyMs: number) {
    this.metrics.totalLatency += latencyMs;
    this.metrics.messageLatencies.push(latencyMs);
  }

  recordError() {
    this.metrics.errors++;
  }

  getStats() {
    const uptime = Date.now() - this.metrics.startTime;
    const avgLatency =
      this.metrics.messageLatencies.length > 0
        ? this.metrics.totalLatency / this.metrics.messageLatencies.length
        : 0;

    return {
      ...this.metrics,
      uptime,
      avgLatency,
      messagesPerSecond: (this.metrics.messagesSent / uptime) * 1000,
    };
  }

  reset() {
    this.metrics = {
      messagesReceived: 0,
      messagesSent: 0,
      audioChunksReceived: 0,
      audioChunksSent: 0,
      errors: 0,
      totalLatency: 0,
      messageLatencies: [],
      startTime: Date.now(),
    };
  }
}

// ============================================================
// Example 8: Keyboard Shortcuts
// ============================================================

function setupKeyboardShortcuts() {
  document.addEventListener("keydown", (e) => {
    // Ctrl/Cmd + Enter: Send message
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      document.getElementById("sendBtn")?.click();
    }

    // Alt + M: Toggle microphone
    if (e.altKey && e.key === "m") {
      e.preventDefault();
      document.getElementById("audioBtn")?.click();
    }

    // Ctrl/Cmd + K: Focus input
    if ((e.ctrlKey || e.metaKey) && e.key === "k") {
      e.preventDefault();
      (document.getElementById("messageInput") as HTMLInputElement)?.focus();
    }

    // Alt + C: Clear chat
    if (e.altKey && e.key === "c") {
      e.preventDefault();
      document.getElementById("clearBtn")?.click();
    }
  });
}

export {
  setupCustomSession,
  useAdvancedUtils,
  advancedMessageHandling,
  initAudioRecordingWithLevels,
  ChatHistory,
  RobustRealtimeClient,
  RealtimeAnalytics,
  setupKeyboardShortcuts,
};
