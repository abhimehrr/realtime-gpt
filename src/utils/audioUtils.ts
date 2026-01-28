// // import { WebSocket } from "ws";

// /**
//  * Advanced Audio Utilities for Realtime API
//  * Handles audio encoding, decoding, and streaming
//  */

// export class AudioUtils {
//   /**
//    * Convert base64 to PCM16 buffer
//    */
//   static base64ToPCM16(base64: string): Buffer {
//     const binaryString = Buffer.from(base64, "base64").toString("binary");
//     const bytes = new Uint8Array(binaryString.length);
//     for (let i = 0; i < binaryString.length; i++) {
//       bytes[i] = binaryString.charCodeAt(i);
//     }
//     return Buffer.from(bytes);
//   }

//   /**
//    * Convert PCM16 buffer to base64
//    */
//   static pcm16ToBase64(buffer: Buffer): string {
//     return buffer.toString("base64");
//   }

//   /**
//    * Generate audio metadata
//    */
//   static getAudioMetadata() {
//     return {
//       sample_rate: 24000,
//       channels: 1,
//       bit_depth: 16,
//       format: "pcm16",
//     };
//   }
// }

// /**
//  * Session State Manager for Realtime API
//  */
// export class SessionStateManager {
//   private sessionState: any = {};
//   private messageHistory: any[] = [];

//   /**
//    * Update session state
//    */
//   updateSessionState(state: any): void {
//     this.sessionState = { ...this.sessionState, ...state };
//   }

//   /**
//    * Add message to history
//    */
//   addMessage(role: "user" | "assistant", content: any): void {
//     this.messageHistory.push({
//       role,
//       content,
//       timestamp: new Date().toISOString(),
//     });
//   }

//   /**
//    * Get message history
//    */
//   getMessageHistory(): any[] {
//     return this.messageHistory;
//   }

//   /**
//    * Clear history
//    */
//   clearHistory(): void {
//     this.messageHistory = [];
//   }

//   /**
//    * Get session state
//    */
//   getSessionState(): any {
//     return this.sessionState;
//   }
// }

// /**
//  * Event Manager for Realtime API events
//  */
// export class EventManager {
//   private eventHandlers: Map<string, Function[]> = new Map();

//   /**
//    * Register event handler
//    */
//   on(eventType: string, handler: Function): void {
//     if (!this.eventHandlers.has(eventType)) {
//       this.eventHandlers.set(eventType, []);
//     }
//     this.eventHandlers.get(eventType)!.push(handler);
//   }

//   /**
//    * Emit event
//    */
//   emit(eventType: string, data: any): void {
//     const handlers = this.eventHandlers.get(eventType) || [];
//     handlers.forEach((handler) => handler(data));
//   }

//   /**
//    * Remove event handler
//    */
//   off(eventType: string, handler: Function): void {
//     const handlers = this.eventHandlers.get(eventType) || [];
//     const index = handlers.indexOf(handler);
//     if (index > -1) {
//       handlers.splice(index, 1);
//     }
//   }

//   /**
//    * Clear all handlers
//    */
//   clear(): void {
//     this.eventHandlers.clear();
//   }
// }

// /**
//  * Response Handler for different event types
//  */
// export class ResponseHandler {
//   /**
//    * Handle input audio buffer events
//    */
//   static handleInputAudioBuffer(event: any): void {
//     console.log("Input audio buffer:", {
//       type: event.type,
//       index: event.index,
//       bytes: event.audio?.length,
//     });
//   }

//   /**
//    * Handle response events
//    */
//   static handleResponseEvent(event: any): void {
//     switch (event.type) {
//       case "response.created":
//         console.log("Response created:", event.response.id);
//         break;
//       case "response.done":
//         console.log("Response completed");
//         break;
//       case "response.failed":
//         console.error("Response failed:", event.error);
//         break;
//       default:
//         break;
//     }
//   }

//   /**
//    * Handle conversation events
//    */
//   static handleConversationEvent(event: any): void {
//     switch (event.type) {
//       case "conversation.item.created":
//         console.log("Conversation item created:", event.item.type);
//         break;
//       case "conversation.item.deleted":
//         console.log("Conversation item deleted");
//         break;
//       default:
//         break;
//     }
//   }

//   /**
//    * Handle transcript events
//    */
//   static handleTranscriptEvent(event: any): void {
//     switch (event.type) {
//       case "conversation.item.input_audio_transcription.completed":
//         console.log("Transcription:", event.transcript);
//         break;
//       case "conversation.item.input_audio_transcription.failed":
//         console.error("Transcription failed:", event.error);
//         break;
//       default:
//         break;
//     }
//   }
// }

// /**
//  * Advanced Message Builder for Realtime API
//  */
// export class MessageBuilder {
//   /**
//    * Build session update message
//    */
//   static buildSessionUpdate(config: any): object {
//     return {
//       type: "session.update",
//       session: {
//         model: config.model || "gpt-4-realtime-preview-2024-12-19",
//         modalities: config.modalities || ["text", "audio"],
//         instructions: config.instructions || "You are a helpful assistant.",
//         voice: config.voice || "alloy",
//         input_audio_format: "pcm16",
//         output_audio_format: "pcm16",
//         input_audio_transcription: {
//           model: "whisper-1",
//         },
//         turn_detection: {
//           type: config.turnDetectionType || "server_vad",
//           threshold: config.threshold || 0.5,
//           prefix_padding_ms: config.prefixPadding || 300,
//           silence_duration_ms: config.silenceDuration || 500,
//         },
//         temperature: config.temperature || 0.8,
//         max_response_output_tokens: config.maxTokens || 4096,
//       },
//     };
//   }

//   /**
//    * Build audio input message
//    */
//   static buildAudioInput(audioBase64: string): object {
//     return {
//       type: "input_audio_buffer.append",
//       audio: audioBase64,
//     };
//   }

//   /**
//    * Build text input message
//    */
//   static buildTextInput(text: string): object {
//     return {
//       type: "conversation.item.create",
//       item: {
//         type: "message",
//         role: "user",
//         content: [
//           {
//             type: "text",
//             text: text,
//           },
//         ],
//       },
//     };
//   }

//   /**
//    * Build response create message
//    */
//   static buildResponseCreate(modalities: string[] = ["text", "audio"]): object {
//     return {
//       type: "response.create",
//       response: {
//         modalities,
//       },
//     };
//   }

//   /**
//    * Build response cancel message
//    */
//   static buildResponseCancel(): object {
//     return {
//       type: "response.cancel",
//     };
//   }
// }

// /**
//  * Logging utility
//  */
// export class Logger {
//   private isDev: boolean;

//   constructor(isDev: boolean = true) {
//     this.isDev = isDev;
//   }

//   log(...args: any[]): void {
//     if (this.isDev) {
//       console.log(`[${new Date().toISOString()}]`, ...args);
//     }
//   }

//   debug(...args: any[]): void {
//     if (this.isDev) {
//       console.debug(`[DEBUG] [${new Date().toISOString()}]`, ...args);
//     }
//   }

//   warn(...args: any[]): void {
//     console.warn(`[WARN] [${new Date().toISOString()}]`, ...args);
//   }

//   error(...args: any[]): void {
//     console.error(`[ERROR] [${new Date().toISOString()}]`, ...args);
//   }
// }
