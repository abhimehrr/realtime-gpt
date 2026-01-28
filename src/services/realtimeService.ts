import { WebSocketServer, WebSocket, RawData } from "ws";
import { CONFIG } from "../config/config";

// Types for Realtime API
interface RealtimeEvent {
  type: string;
  [key: string]: any;
}

interface SessionConfig {
  model?: string;
  modalities?: string[];
  instructions?: string;
}

export class RealtimeService {
  private ws: WebSocket | null = null;
  private clientWs: WebSocket;
  private sessionId: string = "";
  private isConnected: boolean = false;

  constructor(clientWs: WebSocket) {
    this.clientWs = clientWs;
  }

  /**
   * Connect to Azure OpenAI Realtime API
   */
  async connect(sessionConfig: SessionConfig = {}): Promise<void> {
    try {
      const wsUrl = this.buildWebSocketUrl();
      console.log("Connecting to Realtime API:", wsUrl);

      if (!CONFIG.AZURE_OPENAI.API_KEY || CONFIG.AZURE_OPENAI.API_KEY.length === 0) {
        throw new Error("Azure OpenAI API key is not configured");
      }

      if (!CONFIG.AZURE_OPENAI.ENDPOINT || CONFIG.AZURE_OPENAI.ENDPOINT.length === 0) {
        throw new Error("Azure OpenAI endpoint is not configured");
      }

      this.ws = new WebSocket(wsUrl, {
        headers: {
          "api-key": CONFIG.AZURE_OPENAI.API_KEY,
        },
      });

      this.ws.onopen = () => this.handleServerOpen(sessionConfig);
      this.ws.onmessage = (event) => this.handleServerMessage(event);
      this.ws.onerror = (error: any) => this.handleServerError(error);
      this.ws.onclose = () => this.handleServerClose();
    } catch (error) {
      console.error("Failed to connect to Realtime API:", error);
      this.sendToClient({
        type: "error",
        message: "Failed to connect to OpenAI Realtime API",
        error: String(error),
      });
    }
  }

  /**
   * Build WebSocket URL for Azure OpenAI Realtime API
   */
  private buildWebSocketUrl(): string {
    const endpoint = CONFIG.AZURE_OPENAI.ENDPOINT.replace(/https?:\/\//, "").replace(/\/$/, "");
    const deployment = CONFIG.AZURE_OPENAI.DEPLOYMENT;
    const apiVersion = CONFIG.AZURE_OPENAI.API_VERSION;

    console.log("URL Components:", { endpoint, deployment, apiVersion });

    // Azure Realtime WebSocket endpoint (GA) – API key is passed via header, not query string.
    // See Azure docs: `wss://{resource}.openai.azure.com/openai/realtime?deployment={deployment}&api-version={version}`
    const wsUrl = `wss://${endpoint}/openai/realtime?deployment=${deployment}&api-version=${apiVersion}`;
    console.log("Full WS URL:", wsUrl);

    return wsUrl;
  }

  /**
   * Handle server connection open
   */
  private handleServerOpen(sessionConfig: SessionConfig): void {
    console.log("Connected to Realtime API");
    this.isConnected = true;

    // Send session configuration
    const sessionEvent: RealtimeEvent = {
      type: "session.update",
      session: {
        // Azure GA Realtime session shape – aligned with
        // https://learn.microsoft.com/en-us/azure/ai-foundry/openai/how-to/realtime-audio-webrtc?view=foundry-classic
        type: "realtime",
        model: sessionConfig.model || CONFIG.AZURE_OPENAI.DEPLOYMENT,
        modalities: sessionConfig.modalities || ["text", "audio"],
        instructions: sessionConfig.instructions || "You are a helpful assistant.",
        audio: {
          input: {
            format: "pcm16",
          },
          output: {
            format: "pcm16",
            voice: "marin",
          },
        },
      },
    };

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(sessionEvent));
      console.log("Session configured");
    }

    // Notify client
    this.sendToClient({
      type: "connected",
      message: "Successfully connected to OpenAI Realtime API",
    });
  }

  /**
   * Handle messages from OpenAI Realtime API
   */
  private handleServerMessage(event: any): void {
    try {
      const data = JSON.parse(event.data as string) as RealtimeEvent;
      console.log("Received from API:", data.type);

      // Forward to client
      this.sendToClient(data);
    } catch (error) {
      console.error("Error parsing server message:", error);
    }
  }

  /**
   * Handle server errors
   */
  private handleServerError(error: any): void {
    console.error("WebSocket error:", error);
    console.error("Error details:", {
      message: error?.message,
      code: error?.code,
      errno: error?.errno,
    });
    this.sendToClient({
      type: "error",
      message: "WebSocket error occurred",
      details: error?.message || String(error),
    });
  }

  /**
   * Handle server close
   */
  private handleServerClose(): void {
    console.log("Disconnected from Realtime API");
    console.log("Connection state - was connected:", this.isConnected);
    this.isConnected = false;
    this.sendToClient({
      type: "disconnected",
      message: "Disconnected from OpenAI Realtime API",
    });
  }

  /**
   * Send audio data to API
   */
  sendAudio(audioData: ArrayBuffer | Buffer): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      console.warn("WebSocket not connected");
      return;
    }

    let audioBuffer: Buffer;
    if (Buffer.isBuffer(audioData)) {
      audioBuffer = audioData;
    } else {
      audioBuffer = Buffer.from(audioData);
    }

    const event: RealtimeEvent = {
      type: "input_audio_buffer.append",
      audio: audioBuffer.toString("base64"),
    };

    this.ws.send(JSON.stringify(event));
  }

  /**
   * Commit audio buffer
   */
  commitAudio(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      console.warn("WebSocket not connected");
      return;
    }

    const event: RealtimeEvent = {
      type: "input_audio_buffer.commit",
    };

    this.ws.send(JSON.stringify(event));
  }

  /**
   * Send text message
   */
  sendText(text: string): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      console.warn("WebSocket not connected");
      return;
    }

    const event: RealtimeEvent = {
      type: "conversation.item.create",
      item: {
        type: "message",
        role: "user",
        content: [
          {
            type: "text",
            text: text,
          },
        ],
      },
    };

    this.ws.send(JSON.stringify(event));

    // Trigger response
    this.triggerResponse();
  }

  /**
   * Trigger response generation
   */
  private triggerResponse(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      console.warn("WebSocket not connected");
      return;
    }

    const event: RealtimeEvent = {
      type: "response.create",
      response: {
        modalities: ["text", "audio"],
        instructions: "Please provide a response to the user's input.",
      },
    };

    this.ws.send(JSON.stringify(event));
  }

  /**
   * Send message to client
   */
  private sendToClient(data: any): void {
    if (this.clientWs && this.clientWs.readyState === WebSocket.OPEN) {
      this.clientWs.send(JSON.stringify(data));
    }
  }

  /**
   * Handle client message
   */
  handleClientMessage(data: any): void {
    try {
      const message = typeof data === "string" ? JSON.parse(data) : data;

      switch (message.type) {
        case "audio":
          this.sendAudio(Buffer.from(message.audio, "base64"));
          break;
        case "commit_audio":
          this.commitAudio();
          break;
        case "text":
          this.sendText(message.text);
          break;
        default:
          console.warn("Unknown message type:", message.type);
      }
    } catch (error) {
      console.error("Error handling client message:", error);
    }
  }

  /**
   * Cleanup and disconnect
   */
  disconnect(): void {
    if (this.ws && this.ws.readyState !== WebSocket.CLOSED) {
      this.ws.close();
    }
    this.isConnected = false;
  }

  /**
   * Check if connected
   */
  getConnectionStatus(): boolean {
    return this.isConnected;
  }
}
