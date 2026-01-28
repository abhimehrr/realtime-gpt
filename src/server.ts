import express from "express";
import { WebSocketServer, WebSocket, RawData } from "ws";
import { createServer } from "http";
import { CONFIG } from "./config/config";
import { RealtimeService } from "./services/realtimeService";
import path from "path";
import fs from "fs";
import {
  S3Client,
  CreateMultipartUploadCommand,
  UploadPartCommand,
  CompleteMultipartUploadCommand,
} from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";
import cors from "cors";
import { interviewerPrompt } from "./utils/prompts";

const app = express();
const server = createServer(app);
const wss = new WebSocketServer({ server });

const allowedOrigins = [
  "http://localhost:5173",
  "http://localhost:3000",
  "http://localhost:3001",
  "https://features-included-diesel-committee.trycloudflare.com"
];

app.use(
  cors({
    origin(requestOrigin, callback) {
      if (!requestOrigin) {
        callback(null, true);
      } else if (allowedOrigins.includes(requestOrigin)) {
        callback(null, true);
      } else {
        callback(new Error(`Not allowed by CORS: ${requestOrigin}`));
      }
    },
  })
);

// Ensure static directory exists for serving front-end assets and JSON logs
// Try multiple path resolution strategies for better compatibility
let STATIC_DIR: string;
try {
  // First try __dirname (works in compiled JS)
  STATIC_DIR = path.join(__dirname, "../static");
  if (!fs.existsSync(STATIC_DIR)) {
    // Fallback to process.cwd() if __dirname path doesn't exist
    STATIC_DIR = path.resolve(process.cwd(), "static");
  }
} catch {
  // Final fallback
  STATIC_DIR = path.resolve(process.cwd(), "static");
}

if (!fs.existsSync(STATIC_DIR)) {
  fs.mkdirSync(STATIC_DIR, { recursive: true });
  console.log(`Created static directory: ${STATIC_DIR}`);
} else {
  console.log(`Using static directory: ${STATIC_DIR}`);
}

// Directory for per-session JSON logs (metadata, S3 URLs/keys)
const SESSION_LOG_DIR = path.resolve(STATIC_DIR, "session_logs");
if (!fs.existsSync(SESSION_LOG_DIR)) {
  fs.mkdirSync(SESSION_LOG_DIR, { recursive: true });
  console.log(`Created session log directory: ${SESSION_LOG_DIR}`);
} else {
  console.log(`Using session log directory: ${SESSION_LOG_DIR}`);
}

// S3 client for uploading session video + transcript (single bucket with folders)
const s3Client = new S3Client(
  CONFIG.S3.ACCESS_KEY_ID && CONFIG.S3.SECRET_ACCESS_KEY
    ? {
      region: CONFIG.S3.REGION,
      credentials: {
        accessKeyId: CONFIG.S3.ACCESS_KEY_ID,
        secretAccessKey: CONFIG.S3.SECRET_ACCESS_KEY,
      },
    }
    : {
      region: CONFIG.S3.REGION,
    }
);

// In-memory store for active multipart uploads (uploadId, parts, etc.)
interface MultipartUploadState {
  uploadId: string;
  bucket: string;
  key: string;
  parts: Array<{ PartNumber: number; ETag: string }>;
  createdAt: number;
}

const activeUploads = new Map<string, MultipartUploadState>();

// Middleware
app.use(express.json({ limit: "50mb" }));
app.use(express.static(path.join(__dirname, "../public")));
app.use(express.static(STATIC_DIR));

// Routes
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "../public/index.html"));
});

app.get("/upload", (req, res) => {
  res.sendFile(path.join(__dirname, "../public/upload.html"));
});

app.get("/health", (req, res) => {
  res.json({
    status: "ok",
    timestamp: new Date().toISOString(),
    environment: CONFIG.SERVER.ENV,
  });
});

/**
 * Helper: Get ephemeral Realtime token from Azure OpenAI
 * Uses the GA Realtime client_secrets endpoint described in the Azure docs:
 * https://learn.microsoft.com/en-us/azure/ai-foundry/openai/how-to/realtime-audio-webrtc?view=foundry-classic
 */
async function getEphemeralToken(): Promise<string> {
  const endpoint = CONFIG.AZURE_OPENAI.ENDPOINT.replace(/\/$/, "");

  // Per Azure docs, client_secrets endpoint does NOT take api-version in the URL:
  //   https://{resource}.openai.azure.com/openai/v1/realtime/client_secrets
  const url = `${endpoint}/openai/v1/realtime/client_secrets`;

  const sessionConfig = {
    session: {
      type: "realtime",
      model: CONFIG.AZURE_OPENAI.DEPLOYMENT,
      instructions: interviewerPrompt({
        candidateName: "Abhishek",
        jobTitle: "Software Engineer",
        requiredSkills: "JavaScript, React, Node.js, MongoDB",
        companyName: "Mithila Stack",
        compensation: "INR 15-25K per month",
        highestQualification: "Bachelor of Technology",
        lowerworkex: "2",
        upperworkex: "5",
        location: "Darbhanga, Bihar",
        workType: "full time (on site)",
        languageCheckEnabled: false,
      }),
      audio: {
        output: {
          voice: "marin",
        },
      },
    },
  };

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "api-key": CONFIG.AZURE_OPENAI.API_KEY,
      "Content-Type": "application/json",
    } as any,
    body: JSON.stringify(sessionConfig),
  });

  if (!response.ok) {
    const text = await response.text();
    console.error("Failed to get ephemeral token:", response.status, text);
    throw new Error(`Failed to get ephemeral token: ${response.status}`);
  }

  const data: any = await response.json();
  // Azure sample shows the token in the `value` field.
  const token = data?.value ?? data?.client_secret?.value;
  if (!token) {
    console.error("Ephemeral token missing from response:", data);
    throw new Error("Ephemeral token missing from response");
  }

  return token;
}

/**
 * Helper: Analyze CV text using Azure OpenAI chat model (gpt-35-turbo by default).
 * This produces a compact profile that we feed into the Realtime interviewer.
 */
async function analyzeCvText(rawText: string): Promise<string> {
  const endpoint = CONFIG.AZURE_OPENAI.ENDPOINT.replace(/\/$/, "");
  const deployment = CONFIG.AZURE_OPENAI.CHAT_DEPLOYMENT;
  const apiVersion = CONFIG.AZURE_OPENAI.CHAT_API_VERSION;

  // Trim extremely long CVs before sending to chat model
  const MAX_INPUT_CHARS = 20000;
  const text =
    rawText.length > MAX_INPUT_CHARS
      ? rawText.slice(0, MAX_INPUT_CHARS)
      : rawText;

  const url = `${endpoint}/openai/deployments/${deployment}/chat/completions?api-version=${apiVersion}`;

  const body = {
    messages: [
      {
        role: "system",
        content: interviewerPrompt({
          candidateName: "Abhishek",
          jobTitle: "Software Engineer",
          requiredSkills: "JavaScript, React, Node.js, MongoDB",
          companyName: "Mithila Stack",
          compensation: "INR 15-25K per month",
          highestQualification: "Bachelor of Technology",
          lowerworkex: "2",
          upperworkex: "5",
          location: "Darbhanga, Bihar",
          workType: "full time (on site)",
          languageCheckEnabled: false,
        }),
      },
      {
        role: "user",
        content: text,
      },
    ],
    max_tokens: 512,
    temperature: 0.3,
  };

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "api-key": CONFIG.AZURE_OPENAI.API_KEY,
      "Content-Type": "application/json",
    } as any,
    body: JSON.stringify(body),
  });

  const json: any = await response.json();

  if (!response.ok) {
    console.error("CV analysis error:", response.status, JSON.stringify(json));
    throw new Error(`CV analysis failed: ${response.status}`);
  }

  const content =
    json?.choices?.[0]?.message?.content ??
    json?.choices?.[0]?.message?.parts?.[0]?.text ??
    "";

  if (!content || typeof content !== "string") {
    throw new Error("CV analysis response missing content");
  }

  return content;
}

/**
 * Endpoint for client to retrieve an ephemeral token (optional).
 * In many setups, you proxy SDP via /connect so the client never sees the token.
 */
app.get("/token", async (req, res) => {
  try {
    const token = await getEphemeralToken();
    res.json({ token });
  } catch (error: any) {
    console.error("Error in /token:", error);
    res.status(500).json({
      error: "Failed to generate token",
      details: String(error?.message ?? error),
    });
  }
});

/**
 * Endpoint to analyze CV text using gpt-35-turbo and return a compact profile.
 * Client sends { text: string }, server returns { profileText: string }.
 */
app.post("/cv-analyze", async (req, res) => {
  try {
    const { text } = req.body as { text?: string };
    if (!text || text.trim().length === 0) {
      return res.status(400).json({ error: "Missing CV text" });
    }

    console.log("Received CV text for analysis, length:", text.length);
    const profileText = await analyzeCvText(text);

    res.json({ profileText });
  } catch (error: any) {
    console.error("Error in /cv-analyze:", error);
    res.status(500).json({
      error: "Failed to analyze CV",
      details: String(error?.message ?? error),
    });
  }
});

/**
 * Initialize multipart upload for streaming video chunks or generic file uploads.
 * Accepts optional: { fileName?: string, contentType?: string, folder?: string }
 * Returns: { sessionId, uploadId, bucket, key }
 */
app.post("/init-upload", async (req, res) => {
  try {
    const { fileName, contentType, folder } = req.body as {
      fileName?: string;
      contentType?: string;
      folder?: string;
    };

    const timestamp = Date.now();
    const sessionId =
      "session-" +
      timestamp.toString(36) +
      "-" +
      Math.random().toString(36).slice(2, 8);

    const bucketName = CONFIG.S3.BUCKET_NAME;

    // Determine key and content type
    let key: string;
    let finalContentType: string;

    if (fileName && folder) {
      // Generic file upload with custom folder
      key = `${folder}/${sessionId}-${fileName}`;
      finalContentType = contentType || "application/octet-stream";
    } else if (fileName) {
      // Generic file upload to root
      key = `uploads/${sessionId}-${fileName}`;
      finalContentType = contentType || "application/octet-stream";
    } else {
      // Default: video for interview sessions
      key = `session_vid/${sessionId}.webm`;
      finalContentType = "video/webm";
    }

    const command = new CreateMultipartUploadCommand({
      Bucket: bucketName,
      Key: key,
      ContentType: finalContentType,
    });

    const response = await s3Client.send(command);
    const uploadId = response.UploadId;

    if (!uploadId) {
      throw new Error("Failed to create multipart upload");
    }

    activeUploads.set(sessionId, {
      uploadId,
      bucket: bucketName,
      key: key,
      parts: [],
      createdAt: timestamp,
    });

    res.json({
      sessionId,
      uploadId,
      bucket: bucketName,
      key: key,
    });
  } catch (error: any) {
    console.error("Error initializing multipart upload:", error);
    res.status(500).json({
      error: "Failed to initialize upload",
      details: String(error?.message ?? error),
    });
  }
});

/**
 * Upload a video chunk as a part in multipart upload.
 * Expects: { sessionId, partNumber, chunkBase64 }
 * Returns: { partNumber, etag }
 */
app.post("/upload-chunk", async (req, res) => {
  try {
    const { sessionId, partNumber, chunkBase64 } = req.body as {
      sessionId?: string;
      partNumber?: number;
      chunkBase64?: string;
    };

    if (!sessionId || partNumber === undefined || !chunkBase64) {
      return res.status(400).json({
        error: "Missing sessionId, partNumber, or chunkBase64",
      });
    }

    console.log(
      "Received chunkBase64 for upload, length:",
      chunkBase64?.length
    );

    const uploadState = activeUploads.get(sessionId);
    if (!uploadState) {
      return res.status(404).json({ error: "Upload session not found" });
    }

    const buffer = Buffer.from(chunkBase64, "base64");

    const command = new UploadPartCommand({
      Bucket: uploadState.bucket,
      Key: uploadState.key,
      UploadId: uploadState.uploadId,
      PartNumber: partNumber,
      Body: buffer,
    });

    const response = await s3Client.send(command);
    const etag = response.ETag;

    if (!etag) {
      throw new Error("Failed to upload part");
    }

    uploadState.parts.push({
      PartNumber: partNumber,
      ETag: etag,
    });

    res.json({
      partNumber,
      etag,
    });
  } catch (error: any) {
    console.error("Error uploading chunk:", error);
    res.status(500).json({
      error: "Failed to upload chunk",
      details: String(error?.message ?? error),
    });
  }
});

/**
 * Complete multipart upload and save transcript + session log.
 * Expects: { sessionId, transcript?: string }
 * Returns: { sessionId, video: { url, bucket, key }, transcript: {...}, logFile }
 */
app.post("/complete-upload", async (req, res) => {
  try {
    const { sessionId, transcript, proctoringEvents } = req.body as {
      sessionId?: string;
      transcript?: string;
      proctoringEvents?: string;
    };

    if (!sessionId) {
      return res.status(400).json({ error: "Missing sessionId" });
    }

    const uploadState = activeUploads.get(sessionId);
    if (!uploadState) {
      return res.status(404).json({ error: "Upload session not found" });
    }

    console.log("Upload state:", uploadState);

    // Sort parts by PartNumber
    uploadState.parts.sort((a, b) => a.PartNumber - b.PartNumber);

    // Complete multipart upload
    const completeCommand = new CompleteMultipartUploadCommand({
      Bucket: uploadState.bucket,
      Key: uploadState.key,
      UploadId: uploadState.uploadId,
      MultipartUpload: {
        Parts: uploadState.parts,
      },
    });

    await s3Client.send(completeCommand);

    const buildUrl = (bucket: string, key: string) => {
      return `https://${bucket}.s3.${CONFIG.S3.REGION
        }.amazonaws.com/${encodeURIComponent(key)}`;
    };

    const videoUrl = buildUrl(uploadState.bucket, uploadState.key);

    // Upload transcript if provided
    let transcriptUrl: string | null = null;
    let transcriptS3Key: string | null = null;

    if (transcript && transcript.trim().length > 0) {
      const transcriptKey = `session_transcript/${sessionId}.txt`;
      const transcriptUpload = new Upload({
        client: s3Client,
        params: {
          Bucket: uploadState.bucket,
          Key: transcriptKey,
          Body: Buffer.from(transcript, "utf8"),
          ContentType: "text/plain; charset=utf-8",
        },
      });
      await transcriptUpload.done();
      transcriptUrl = buildUrl(uploadState.bucket, transcriptKey);
      transcriptS3Key = transcriptKey;
    }

    // Upload proctoring events log if provided
    let proctoringEventsUrl: string | null = null;
    let proctoringEventsS3Key: string | null = null;

    if (proctoringEvents && proctoringEvents.trim().length > 0) {
      const proctoringKey = `session_logs/${sessionId}_proctoring.txt`;
      const proctoringUpload = new Upload({
        client: s3Client,
        params: {
          Bucket: uploadState.bucket,
          Key: proctoringKey,
          Body: Buffer.from(proctoringEvents, "utf8"),
          ContentType: "text/plain; charset=utf-8",
        },
      });
      await proctoringUpload.done();
      proctoringEventsUrl = buildUrl(uploadState.bucket, proctoringKey);
      proctoringEventsS3Key = proctoringKey;
    }

    // Write per-session JSON log
    const log = {
      sessionId,
      createdAt: new Date(uploadState.createdAt).toISOString(),
      video: {
        bucket: uploadState.bucket,
        key: uploadState.key,
        url: videoUrl,
      },
      transcript: transcriptUrl
        ? {
          bucket: uploadState.bucket,
          key: transcriptS3Key,
          url: transcriptUrl,
        }
        : null,
      proctoringEvents: proctoringEventsUrl
        ? {
          bucket: uploadState.bucket,
          key: proctoringEventsS3Key,
          url: proctoringEventsUrl,
        }
        : null,
    };

    // Ensure directory exists before writing (robust check)
    try {
      if (!fs.existsSync(SESSION_LOG_DIR)) {
        fs.mkdirSync(SESSION_LOG_DIR, { recursive: true });
        console.log(`Created session log directory: ${SESSION_LOG_DIR}`);
      }

      // Double-check directory exists
      if (!fs.existsSync(SESSION_LOG_DIR)) {
        throw new Error(
          `Failed to create session log directory: ${SESSION_LOG_DIR}`
        );
      }

      const logPath = path.join(SESSION_LOG_DIR, `${sessionId}.json`);
      fs.writeFileSync(logPath, JSON.stringify(log, null, 2), "utf8");
      console.log(`Session log saved: ${logPath}`);

      // Clean up
      activeUploads.delete(sessionId);

      res.json({
        ok: true,
        sessionId,
        video: log.video,
        transcript: log.transcript,
        logFile: path.relative(STATIC_DIR, logPath),
      });
    } catch (writeError) {
      console.error(`Failed to write session log:`, writeError);
      // Continue even if log write fails, but log the error

      // Clean up
      activeUploads.delete(sessionId);

      res.json({
        ok: true,
        sessionId,
        video: log.video,
        transcript: log.transcript,
        logFile: null,
      });
    }
  } catch (error: any) {
    console.error("Error completing upload:", error);
    res.status(500).json({
      error: "Failed to complete upload",
      details: String(error?.message ?? error),
    });
  }
});

/**
 * Legacy endpoint - kept for backwards compatibility but not recommended.
 * Upload recorded interview session (video+audio) and transcript to S3.
 * Expects JSON: { videoBase64: string, transcript?: string }
 * - Video is stored in S3 bucket CONFIG.S3.BUCKET_NAME under key session_vid/session-<id>.webm
 * - Transcript is stored in same bucket under key session_transcript/session-<id>.txt
 * - A JSON log with S3 URLs/keys is written per session under ./static/session_logs/
 */
app.post("/upload-session", async (req, res) => {
  try {
    const { videoBase64, transcript } = req.body as {
      videoBase64?: string;
      transcript?: string;
    };

    console.log(
      "Received videoBase64 for upload, length:",
      videoBase64?.length
    );

    if (!videoBase64) {
      return res.status(400).json({ error: "Missing videoBase64" });
    }

    const buffer = Buffer.from(videoBase64, "base64");
    const timestamp = Date.now();
    const sessionId =
      "session-" +
      timestamp.toString(36) +
      "-" +
      Math.random().toString(36).slice(2, 8);

    // Single bucket, separate folders (prefixes) for video and transcript
    const bucketName = CONFIG.S3.BUCKET_NAME;
    const videoKey = `session_vid/${sessionId}.webm`;
    const transcriptKey = `session_transcript/${sessionId}.txt`;

    const buildUrl = (bucket: string, key: string) => {
      return `https://${bucket}.s3.${CONFIG.S3.REGION
        }.amazonaws.com/${encodeURIComponent(key)}`;
    };

    // Upload video using high-level Upload helper (multipart when large)
    const videoUpload = new Upload({
      client: s3Client,
      params: {
        Bucket: bucketName,
        Key: videoKey,
        Body: buffer,
        ContentType: "video/webm",
      },
    });

    await videoUpload.done();

    let transcriptUrl: string | null = null;
    let transcriptS3Key: string | null = null;

    if (transcript && transcript.trim().length > 0) {
      const transcriptUpload = new Upload({
        client: s3Client,
        params: {
          Bucket: bucketName,
          Key: transcriptKey,
          Body: Buffer.from(transcript, "utf8"),
          ContentType: "text/plain; charset=utf-8",
        },
      });
      await transcriptUpload.done();
      transcriptUrl = buildUrl(bucketName, transcriptKey);
      transcriptS3Key = transcriptKey;
    }

    const videoUrl = buildUrl(bucketName, videoKey);

    // Write per-session JSON log on server
    const log = {
      sessionId,
      createdAt: new Date(timestamp).toISOString(),
      video: {
        bucket: bucketName,
        key: videoKey,
        url: videoUrl,
      },
      transcript: transcriptUrl
        ? {
          bucket: bucketName,
          key: transcriptS3Key,
          url: transcriptUrl,
        }
        : null,
    };

    // Ensure directory exists before writing (robust check)
    try {
      if (!fs.existsSync(SESSION_LOG_DIR)) {
        fs.mkdirSync(SESSION_LOG_DIR, { recursive: true });
        console.log(`Created session log directory: ${SESSION_LOG_DIR}`);
      }

      // Double-check directory exists
      if (!fs.existsSync(SESSION_LOG_DIR)) {
        throw new Error(
          `Failed to create session log directory: ${SESSION_LOG_DIR}`
        );
      }

      const logPath = path.join(SESSION_LOG_DIR, `${sessionId}.json`);
      fs.writeFileSync(logPath, JSON.stringify(log, null, 2), "utf8");
      console.log(`Session log saved: ${logPath}`);

      res.json({
        ok: true,
        sessionId,
        video: log.video,
        transcript: log.transcript,
        logFile: path.relative(STATIC_DIR, logPath),
      });
    } catch (writeError) {
      console.error(`Failed to write session log:`, writeError);
      // Continue even if log write fails, but log the error
      // Still return response without logFile
      res.json({
        ok: true,
        sessionId,
        video: log.video,
        transcript: log.transcript,
        logFile: null,
      });
    }
  } catch (error: any) {
    console.error("Error in /upload-session:", error);
    res.status(500).json({
      error: "Failed to upload session to S3",
      details: String(error?.message ?? error),
    });
  }
});

/**
 * WebRTC SDP negotiation endpoint.
 * The browser sends its offer SDP; we:
 *  1. Get an ephemeral token
 *  2. Call Azure Realtime /calls endpoint with that SDP
 *  3. Return the answer SDP back to the browser
 */
app.post("/connect", async (req, res) => {
  try {
    const { sdp } = req.body as { sdp?: string };
    if (!sdp) {
      return res.status(400).json({ error: "Missing SDP in request body" });
    }

    const endpoint = CONFIG.AZURE_OPENAI.ENDPOINT.replace(/\/$/, "");
    const apiVersion = CONFIG.AZURE_OPENAI.API_VERSION;
    const callsUrl = `${endpoint}/openai/v1/realtime/calls?api-version=${apiVersion}`;

    const token = await getEphemeralToken();

    const azureResponse = await fetch(callsUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/sdp",
      } as any,
      body: sdp,
    });

    const answerSdp = await azureResponse.text();

    if (!azureResponse.ok) {
      console.error("Azure /calls error:", azureResponse.status, answerSdp);
      return res.status(azureResponse.status).send(answerSdp);
    }

    res.type("text/plain").send(answerSdp);
  } catch (error: any) {
    console.error("Error in /connect:", error);
    res.status(500).json({
      error: "Failed to complete SDP negotiation",
      details: String(error?.message ?? error),
    });
  }
});

// WebSocket connection handler (kept for backwards compatibility / future use)
wss.on("connection", (ws: WebSocket, req) => {
  const requestUrl = req.url || "";
  const isProctoring = requestUrl.includes("/proctoring");

  // Handle proctoring WebSocket connections
  if (isProctoring) {
    console.log("Proctoring client connected");

    // Store proctoring events by session ID
    const proctoringSessions = new Map<
      string,
      Array<{
        type: string;
        timestamp: number;
        data: Record<string, unknown>;
      }>
    >();

    ws.on("message", (data: RawData) => {
      try {
        const message = JSON.parse(data.toString());
        console.log("Proctoring event:", message);

        if (message.type === "proctoring.event") {
          const { sessionId, eventType, eventData } = message;

          if (!sessionId) {
            console.warn("Proctoring event missing sessionId");
            return;
          }

          // Store event
          if (!proctoringSessions.has(sessionId)) {
            proctoringSessions.set(sessionId, []);
          }
          const events = proctoringSessions.get(sessionId)!;
          events.push({
            type: eventType,
            timestamp: Date.now(),
            data: eventData,
          });

          // Log unusual activities
          if (eventType === "tab_switch" || eventType === "multiple_faces") {
            console.warn(
              `⚠️ Proctoring alert [${sessionId}]: ${eventType}`,
              eventData
            );
          }

          // Send acknowledgment
          ws.send(
            JSON.stringify({
              type: "proctoring.ack",
              sessionId,
              eventType,
              timestamp: Date.now(),
            })
          );
        } else if (message.type === "proctoring.get_events") {
          // Return events for a session
          const { sessionId } = message;
          const events = proctoringSessions.get(sessionId) || [];
          ws.send(
            JSON.stringify({
              type: "proctoring.events",
              sessionId,
              events,
            })
          );
        }
      } catch (error) {
        console.error("Error processing proctoring message:", error);
        ws.send(
          JSON.stringify({
            type: "error",
            message: "Error processing proctoring message",
          })
        );
      }
    });

    ws.on("close", () => {
      console.log("Proctoring client disconnected");
      // Optionally persist events to file/database here
    });

    ws.on("error", (error) => {
      console.error("Proctoring WebSocket error:", error);
    });

    // Send connection confirmation
    ws.send(
      JSON.stringify({
        type: "proctoring.connected",
        timestamp: Date.now(),
      })
    );

    return;
  }

  // Original RealtimeService handler
  console.log("Client connected");

  const realtimeService = new RealtimeService(ws);

  // Connect to OpenAI Realtime API over WebSocket (may not be enabled in all Azure environments)
  realtimeService.connect({
    model: "gpt-4-realtime-preview-2024-12-19",
    modalities: ["text", "audio"],
    instructions:
      "You are a helpful audio assistant. Respond naturally to user queries.",
  });

  // Handle messages from client
  ws.on("message", (data: RawData) => {
    try {
      const message = JSON.parse(data.toString());
      console.log("Message from client:", message);
      realtimeService.handleClientMessage(message);
    } catch (error) {
      console.error("Error processing message:", error);
      ws.send(
        JSON.stringify({
          type: "error",
          message: "Error processing message",
        })
      );
    }
  });

  // Handle client disconnect
  ws.on("close", () => {
    console.log("Client disconnected");
    realtimeService.disconnect();
  });

  // Handle client errors
  ws.on("error", (error) => {
    console.error("WebSocket error:", error);
    realtimeService.disconnect();
  });
});

// Start server
const PORT = CONFIG.SERVER.PORT;
const HOST = CONFIG.SERVER.HOST;

server.listen(PORT, HOST, () => {
  console.log(`🚀 Server running at http://${HOST}:${PORT}`);
  console.log(`📊 Health check: http://${HOST}:${PORT}/health`);
  console.log(`🎤 WebRTC /connect endpoint: http://${HOST}:${PORT}/connect`);
});
