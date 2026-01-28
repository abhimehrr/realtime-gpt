import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import "./App.css";
import { BASE_URL, MIN_PART_SIZE, type ChatMessage } from "./App";
import * as blazeface from "@tensorflow-models/blazeface";
import "@tensorflow/tfjs-core";
import "@tensorflow/tfjs-backend-webgl";

export function InterviewPage() {
  const [connected, setConnected] = useState(false);
  const [logs, setLogs] = useState<string[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [textInput, setTextInput] = useState("");
  const [isStarting, setIsStarting] = useState(false);
  const [isSessionActive, setIsSessionActive] = useState(false);
  const [cvRawText, setCvRawText] = useState("");
  const [cvProfileText, setCvProfileText] = useState("");
  const [cvFileName, setCvFileName] = useState("");
  const [proctoringEvents, setProctoringEvents] = useState<
    Array<{ type: string; timestamp: number; message: string }>
  >([]);

  const peerConnectionRef = useRef<RTCPeerConnection | null>(null);
  const dataChannelRef = useRef<RTCDataChannel | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const audioElementRef = useRef<HTMLAudioElement | null>(null);
  const transcriptLogRef = useRef("");
  const sessionIdRef = useRef("");
  const uploadIdRef = useRef("");
  const partNumberRef = useRef(0);
  const pendingChunksRef = useRef<
    { partNumber: number; chunkBase64: string }[]
  >([]);
  const chunkBufferRef = useRef<Blob[]>([]);
  const logContainerRef = useRef<HTMLDivElement | null>(null);
  const chatContainerRef = useRef<HTMLDivElement | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const stoppingRef = useRef(false);
  const proctoringWsRef = useRef<WebSocket | null>(null);
  const faceDetectionModelRef = useRef<blazeface.BlazeFaceModel | null>(null);
  const faceDetectionIntervalRef = useRef<number | null>(null);
  const lastTabSwitchTimeRef = useRef<number>(0);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayCanvasStreamRef = useRef<MediaStream | null>(null);
  const sessionStartTimeRef = useRef<number>(0);
  const proctoringEventsLogRef = useRef<string>(""); // Store all events as text log
  const lastUnusualActivityTimeRef = useRef<number>(0);
  const UNUSUAL_ACTIVITY_TIMEOUT = 5000; // Show red status for 5 seconds after unusual activity

  const scrollLogToBottom = useCallback(() => {
    requestAnimationFrame(() => {
      if (logContainerRef.current) {
        logContainerRef.current.scrollTop =
          logContainerRef.current.scrollHeight;
      }
    });
  }, []);

  const scrollChatToBottom = useCallback(() => {
    requestAnimationFrame(() => {
      if (chatContainerRef.current) {
        chatContainerRef.current.scrollTop =
          chatContainerRef.current.scrollHeight;
      }
    });
  }, []);

  const logMessage = useCallback(
    (message: string) => {
      setLogs((prev) => [...prev, message]);
      console.log(message);
      scrollLogToBottom();
    },
    [scrollLogToBottom]
  );

  const addChatMessage = useCallback(
    (text: string, role: ChatMessage["role"]) => {
      setChatMessages((prev) => [...prev, { role, text }]);
      scrollChatToBottom();
    },
    [scrollChatToBottom]
  );

  const resetSessionState = useCallback(() => {
    setConnected(false);
    setIsSessionActive(false);
    setIsStarting(false);
    sessionIdRef.current = "";
    uploadIdRef.current = "";
    partNumberRef.current = 0;
    pendingChunksRef.current = [];
    chunkBufferRef.current = [];
    stoppingRef.current = false;

    // Clean up audio resources
    if (audioElementRef.current) {
      audioElementRef.current.srcObject = null;
      audioElementRef.current.pause();
      if (audioElementRef.current.parentNode) {
        audioElementRef.current.parentNode.removeChild(audioElementRef.current);
      }
      audioElementRef.current = null;
    }

    if (audioContextRef.current && audioContextRef.current.state !== "closed") {
      audioContextRef.current.close().catch(console.error);
      audioContextRef.current = null;
    }

    // Clean up proctoring
    if (faceDetectionIntervalRef.current !== null) {
      clearInterval(faceDetectionIntervalRef.current);
      faceDetectionIntervalRef.current = null;
    }
    if (proctoringWsRef.current) {
      proctoringWsRef.current.close();
      proctoringWsRef.current = null;
    }
    if (overlayCanvasStreamRef.current) {
      // Stop draw interval if stored
      const stream = overlayCanvasStreamRef.current as MediaStream & {
        drawInterval?: number;
      };
      if (stream.drawInterval) {
        clearInterval(stream.drawInterval);
      }
      overlayCanvasStreamRef.current.getTracks().forEach((track) => track.stop());
      overlayCanvasStreamRef.current = null;
    }
    setProctoringEvents([]);
    sessionStartTimeRef.current = 0;
    proctoringEventsLogRef.current = "";
    lastUnusualActivityTimeRef.current = 0;
  }, []);

  // Draw proctoring event on canvas overlay (real-time status at bottom)
  const drawEventOnCanvas = useCallback(() => {
    const canvas = overlayCanvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Get video dimensions
    const video = localVideoRef.current;
    if (!video || video.videoWidth === 0) return;

    // Set canvas size to match video
    if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
    }

    // Clear previous content
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (sessionStartTimeRef.current === 0) return;

    // Check for unusual activity in the last few seconds (real-time)
    const now = Date.now();
    const recentUnusualEvents = proctoringEvents.filter((e) => {
      const isUnusual = e.type === "multiple_faces" || e.type === "tab_switch" || e.type === "no_face";
      const isRecent = now - e.timestamp < UNUSUAL_ACTIVITY_TIMEOUT;
      return isUnusual && isRecent;
    });

    const hasUnusualActivity = recentUnusualEvents.length > 0 || 
                               (now - lastUnusualActivityTimeRef.current < UNUSUAL_ACTIVITY_TIMEOUT);

    // Get the most recent unusual activity name
    let activityName = "";
    if (hasUnusualActivity && recentUnusualEvents.length > 0) {
      // Get the most recent event
      const mostRecentEvent = recentUnusualEvents[recentUnusualEvents.length - 1];
      activityName = mostRecentEvent.message;
    }

    // Draw single event tracking box at the bottom
    const boxPadding = 15;
    const boxWidth = canvas.width - boxPadding * 2;
    const boxHeight = hasUnusualActivity && activityName ? 70 : 50; // Taller if showing activity name
    const boxX = boxPadding;
    const boxY = canvas.height - boxHeight - boxPadding;

    // Draw semi-transparent background box (50% opacity)
    ctx.fillStyle = "rgba(0, 0, 0, 0.5)";
    ctx.fillRect(boxX, boxY, boxWidth, boxHeight);

    // Draw border (green or red based on current status)
    const borderColor = hasUnusualActivity ? "#ff6b6b" : "#51cf66";
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 3;
    ctx.strokeRect(boxX, boxY, boxWidth, boxHeight);

    // Status text
    const statusText = hasUnusualActivity 
      ? "⚠️ Unusual Activity Detected"
      : "✓ No Activity (Normal)";
    const statusColor = hasUnusualActivity ? "#ff6b6b" : "#51cf66";

    // Draw status text
    ctx.font = `bold 18px Arial`;
    ctx.textBaseline = "top";
    ctx.fillStyle = statusColor;
    const textX = boxX + boxWidth / 2;
    const statusY = boxY + 12;
    ctx.textAlign = "center";
    ctx.fillText(statusText, textX, statusY);

    // Draw activity name if unusual activity is detected
    if (hasUnusualActivity && activityName) {
      ctx.font = `16px Arial`;
      ctx.fillStyle = "#ffffff";
      const activityY = statusY + 28;
      // Truncate long activity names
      const maxWidth = boxWidth - 20;
      let displayName = activityName;
      const metrics = ctx.measureText(displayName);
      if (metrics.width > maxWidth) {
        // Truncate and add ellipsis
        while (ctx.measureText(displayName + "...").width > maxWidth && displayName.length > 0) {
          displayName = displayName.slice(0, -1);
        }
        displayName += "...";
      }
      ctx.fillText(displayName, textX, activityY);
    }

    ctx.textAlign = "left"; // Reset alignment
  }, [proctoringEvents]);

  // Send proctoring event to server and update UI
  const sendProctoringEvent = useCallback(
    (eventType: string, eventData: Record<string, unknown>) => {
      const timestamp = Date.now();
      let message = "";

      // Create user-friendly message
      if (eventType === "multiple_faces") {
        const faceCount = eventData.faceCount as number;
        message = `Multiple faces detected (${faceCount})`;
      } else if (eventType === "tab_switch") {
        message = "Tab switched or window minimized";
      } else if (eventType === "no_face") {
        message = "No face detected";
      } else {
        message = `Event: ${eventType}`;
      }

      // Track unusual activity timestamp
      const isUnusual = eventType === "multiple_faces" || eventType === "tab_switch" || eventType === "no_face";
      if (isUnusual) {
        lastUnusualActivityTimeRef.current = timestamp;
      }

      // Format timestamp for log
      const elapsed = sessionStartTimeRef.current > 0 
        ? Math.floor((timestamp - sessionStartTimeRef.current) / 1000)
        : 0;
      const minutes = Math.floor(elapsed / 60);
      const seconds = elapsed % 60;
      const timeStr = `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
      const logEntry = `[${timeStr}] ${eventType.toUpperCase()}: ${message}\n`;

      // Add to log file
      proctoringEventsLogRef.current += logEntry;

      // Add to state
      setProctoringEvents((prev) => {
        const newEvents = [...prev, { type: eventType, timestamp, message }];
        // Draw on canvas after state update
        setTimeout(() => {
          drawEventOnCanvas();
        }, 100);
        return newEvents;
      });

      // Send to server
      if (
        !proctoringWsRef.current ||
        proctoringWsRef.current.readyState !== WebSocket.OPEN
      ) {
        console.warn("Proctoring WebSocket not connected, skipping event");
        return;
      }

      if (!sessionIdRef.current) {
        console.warn("No session ID, skipping proctoring event");
        return;
      }

      try {
        proctoringWsRef.current.send(
          JSON.stringify({
            type: "proctoring.event",
            sessionId: sessionIdRef.current,
            eventType,
            eventData,
            timestamp,
          })
        );
      } catch (error) {
        console.error("Error sending proctoring event:", error);
      }
    },
    [drawEventOnCanvas]
  );

  // Initialize face detection model
  const initializeFaceDetection = useCallback(async () => {
    try {
      logMessage("🔍 Loading face detection model...");
      const model = await blazeface.load();
      faceDetectionModelRef.current = model;
      logMessage("✅ Face detection model loaded");
      return true;
    } catch (error) {
      console.error("Error loading face detection model:", error);
      logMessage("❌ Failed to load face detection model");
      return false;
    }
  }, [logMessage]);

  // Start face detection monitoring
  const startFaceDetection = useCallback(() => {
    if (!faceDetectionModelRef.current || !localVideoRef.current) {
      return;
    }

    const video = localVideoRef.current;
    if (faceDetectionIntervalRef.current !== null) {
      clearInterval(faceDetectionIntervalRef.current);
    }

    faceDetectionIntervalRef.current = window.setInterval(async () => {
      if (
        !faceDetectionModelRef.current ||
        !video ||
        video.readyState !== video.HAVE_ENOUGH_DATA ||
        video.videoWidth === 0 ||
        video.videoHeight === 0
      ) {
        return;
      }

      try {
        const predictions = await faceDetectionModelRef.current.estimateFaces(
          video,
          false
        );

        const faceCount = predictions.length;
        if (faceCount > 1) {
          // Unusual activity: more than one face detected
          sendProctoringEvent("multiple_faces", {
            faceCount,
            timestamp: Date.now(),
          });
          logMessage(
            `⚠️ Proctoring alert: Multiple faces detected (${faceCount})`
          );
        } else if (faceCount === 0) {
          // No face detected - could be unusual but less critical
          sendProctoringEvent("no_face", {
            timestamp: Date.now(),
          });
        }
      } catch (error) {
        console.error("Error during face detection:", error);
      }
    }, 2000); // Check every 2 seconds
  }, [sendProctoringEvent, logMessage]);

  // Initialize proctoring WebSocket connection
  const initializeProctoring = useCallback(async () => {
    if (!sessionIdRef.current) {
      console.warn("Cannot initialize proctoring: no session ID");
      return;
    }

    try {
      const wsUrl = BASE_URL.replace("http://", "ws://").replace("https://", "wss://");
      const ws = new WebSocket(`${wsUrl}/proctoring`);
      proctoringWsRef.current = ws;

      ws.onopen = () => {
        logMessage("✅ Proctoring WebSocket connected");
      };

      ws.onmessage = (event) => {
        try {
          const message = JSON.parse(event.data);
          if (message.type === "proctoring.connected") {
            logMessage("✅ Proctoring system ready");
          } else if (message.type === "proctoring.ack") {
            // Event acknowledged by server
            console.log("Proctoring event acknowledged:", message);
          }
        } catch (error) {
          console.error("Error parsing proctoring message:", error);
        }
      };

      ws.onerror = (error) => {
        console.error("Proctoring WebSocket error:", error);
        logMessage("❌ Proctoring WebSocket error");
      };

      ws.onclose = () => {
        logMessage("🔴 Proctoring WebSocket closed");
      };
    } catch (error) {
      console.error("Error initializing proctoring:", error);
      logMessage("❌ Failed to initialize proctoring");
    }
  }, [logMessage]);

  const stopSession = useCallback(() => {
    if (stoppingRef.current) return;
    stoppingRef.current = true;

    // Store session info before cleanup (needed for upload completion)
    const currentSessionId = sessionIdRef.current;
    const currentUploadId = uploadIdRef.current;
    const hasActiveUpload = currentSessionId && currentUploadId;

    try {
      dataChannelRef.current?.close();
      peerConnectionRef.current?.close();
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (
        mediaRecorderRef.current &&
        mediaRecorderRef.current.state !== "inactive"
      ) {
        // Stop recording - this will trigger onstop handler which completes upload
        mediaRecorderRef.current.stop();
        
        // Wait a bit for onstop to start, but don't clear sessionId/uploadId yet
        // They will be cleared in the onstop handler's finally block
        if (hasActiveUpload) {
          logMessage("📼 Stopping recording, upload will complete automatically...");
        }
      } else if (!hasActiveUpload) {
        // No active recording, safe to reset immediately
        resetSessionState();
        logMessage("🔴 Session closed");
        return;
      }
    } catch (error) {
      console.error(error);
    }

    peerConnectionRef.current = null;
    dataChannelRef.current = null;
    localStreamRef.current = null;

    // Only reset state if there's no active upload
    // If there is an upload, let onstop handler complete it first
    if (!hasActiveUpload) {
      resetSessionState();
      logMessage("🔴 Session closed");
    } else {
      // Clear other state but keep sessionId/uploadId for upload completion
      setConnected(false);
      setIsSessionActive(false);
      setIsStarting(false);
      stoppingRef.current = false;
      logMessage("🔴 Session closing, waiting for upload to complete...");
    }
  }, [logMessage, resetSessionState]);

  useEffect(() => {
    const handleBeforeUnload = () => stopSession();
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      handleBeforeUnload();
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [stopSession]);

  // Tab switch detection
  useEffect(() => {
    if (!isSessionActive) return;

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        const now = Date.now();
        // Throttle: only send event if at least 1 second has passed since last switch
        if (now - lastTabSwitchTimeRef.current > 1000) {
          lastTabSwitchTimeRef.current = now;
          sendProctoringEvent("tab_switch", {
            timestamp: now,
            reason: "tab_hidden",
          });
          logMessage("⚠️ Proctoring alert: Tab switched or minimized");
        }
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [isSessionActive, sendProctoringEvent, logMessage]);

  // Redraw canvas overlay when events change or periodically to show status (real-time)
  useEffect(() => {
    if (!isSessionActive) {
      // Clear canvas when session is not active
      const canvas = overlayCanvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
        }
      }
      return;
    }

    // Draw immediately when events change
    drawEventOnCanvas();

    // Also redraw periodically to ensure status indicator is always visible and updates in real-time
    const redrawInterval = setInterval(() => {
      drawEventOnCanvas();
    }, 500); // Update every 500ms for real-time feel

    return () => {
      clearInterval(redrawInterval);
    };
  }, [proctoringEvents, isSessionActive, drawEventOnCanvas]);

  const handleCvChange = async (file: File | null) => {
    if (!file) {
      setCvFileName("");
      setCvRawText("");
      setCvProfileText("");
      return;
    }

    setCvFileName(file.name);
    const reader = new FileReader();
    reader.onload = async () => {
      const text = typeof reader.result === "string" ? reader.result : "";
      const MAX_CV_CHARS = 20000;
      const trimmed =
        text.length > MAX_CV_CHARS ? text.slice(0, MAX_CV_CHARS) : text;

      setCvRawText(trimmed);
      setCvProfileText("");
      logMessage(
        `📄 CV loaded (${file.name}, ${file.size} bytes). Raw length: ${text.length} chars. Sending ${trimmed.length} chars to gpt-35-turbo for analysis...`
      );

      try {
        const resp = await fetch(`${BASE_URL}/cv-analyze`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: trimmed }),
        });

        if (!resp.ok) {
          const errText = await resp.text();
          logMessage(`❌ CV analysis failed: ${resp.status} – ${errText}`);
          setCvProfileText("");
          return;
        }

        const data = await resp.json();
        const profile = data.profileText || "";
        setCvProfileText(profile);
        if (!profile) {
          logMessage("❌ CV analysis returned empty profile text");
        } else {
          logMessage(
            `✅ CV analyzed by gpt-35-turbo. Profile length: ${profile.length} characters. This summary + raw excerpt will be used for interview questions.`
          );
        }
      } catch (err) {
        console.error(err);
        logMessage(
          "❌ Error calling /cv-analyze; interview will fall back to generic mode."
        );
        setCvProfileText("");
      }
    };
    reader.onerror = () => {
      logMessage("❌ Failed to read CV file");
      setCvRawText("");
      setCvProfileText("");
    };

    reader.readAsText(file);
  };

  const startSession = async () => {
    if (isStarting || isSessionActive) return;
    setIsStarting(true);
    setChatMessages([]);
    setLogs([]);
    transcriptLogRef.current = "";

    try {
      logMessage("🎙️ Requesting camera + microphone access...");
      const localStream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: true,
      });
      localStreamRef.current = localStream;
      logMessage("✅ Media access granted");

      if (localVideoRef.current) {
        localVideoRef.current.srcObject = localStream;
      }

      const peerConnection = new RTCPeerConnection();
      peerConnectionRef.current = peerConnection;

      localStream
        .getAudioTracks()
        .forEach((track) => peerConnection.addTrack(track, localStream));

      // Create and store audio context in ref
      const audioContext = new (window.AudioContext ||
        (window as typeof window & { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext)();
      audioContextRef.current = audioContext;

      // Resume audio context if suspended (browser autoplay policy)
      if (audioContext.state === "suspended") {
        await audioContext.resume();
        logMessage("🔊 Audio context resumed");
      }

      const destination = audioContext.createMediaStreamDestination();
      const micSource = audioContext.createMediaStreamSource(localStream);
      micSource.connect(destination);

      // Create and store audio element in ref
      const audioElement = document.createElement("audio");
      audioElement.autoplay = true;
      audioElement.setAttribute("playsinline", "true");
      document.body.appendChild(audioElement);
      audioElementRef.current = audioElement;

      peerConnection.ontrack = async (event) => {
        logMessage("🎵 Remote audio track received");
        if (
          event.streams.length > 0 &&
          audioElementRef.current &&
          audioContextRef.current
        ) {
          const remoteStream = event.streams[0];
          audioElementRef.current.srcObject = remoteStream;

          // Ensure audio context is running
          if (audioContextRef.current.state === "suspended") {
            await audioContextRef.current.resume();
            logMessage("🔊 Audio context resumed on remote track");
          }

          // Ensure audio element plays
          try {
            await audioElementRef.current.play();
          } catch (e) {
            console.warn("Audio play failed (may need user interaction):", e);
          }

          try {
            const remoteSource =
              audioContextRef.current.createMediaStreamSource(remoteStream);
            remoteSource.connect(destination);
            logMessage("✅ Remote audio connected to mixing destination");
          } catch (e) {
            console.error("Failed to mix remote audio into recording", e);
          }
        }
      };

      // Create composite canvas that combines video + overlay for recording
      const compositeCanvas = document.createElement("canvas");
      const compositeCtx = compositeCanvas.getContext("2d");
      if (!compositeCtx) {
        throw new Error("Failed to get canvas context");
      }

      // Set canvas size to match video
      const video = localVideoRef.current;
      if (video) {
        video.addEventListener("loadedmetadata", () => {
          compositeCanvas.width = video.videoWidth || 640;
          compositeCanvas.height = video.videoHeight || 480;
          if (overlayCanvasRef.current) {
            overlayCanvasRef.current.width = video.videoWidth || 640;
            overlayCanvasRef.current.height = video.videoHeight || 480;
          }
        });
      }

      // Function to draw video frame + overlay
      const drawCompositeFrame = () => {
        if (!video || !compositeCtx) return;

        if (video.readyState >= 2 && video.videoWidth > 0) {
          // Update canvas size if video dimensions changed
          if (
            compositeCanvas.width !== video.videoWidth ||
            compositeCanvas.height !== video.videoHeight
          ) {
            compositeCanvas.width = video.videoWidth;
            compositeCanvas.height = video.videoHeight;
            if (overlayCanvasRef.current) {
              overlayCanvasRef.current.width = video.videoWidth;
              overlayCanvasRef.current.height = video.videoHeight;
            }
          }

          // Draw video frame (mirrored for selfie mode)
          compositeCtx.save();
          compositeCtx.scale(-1, 1); // Mirror horizontally
          compositeCtx.drawImage(
            video,
            -compositeCanvas.width,
            0,
            compositeCanvas.width,
            compositeCanvas.height
          );
          compositeCtx.restore();

          // Draw overlay on top
          if (overlayCanvasRef.current) {
            compositeCtx.drawImage(
              overlayCanvasRef.current,
              0,
              0,
              compositeCanvas.width,
              compositeCanvas.height
            );
          }
        }
      };

      // Start drawing loop
      const drawInterval = setInterval(drawCompositeFrame, 33); // ~30 FPS

      // Capture composite canvas stream
      const canvasStream = compositeCanvas.captureStream(30);
      overlayCanvasStreamRef.current = canvasStream;

      // Store interval ref for cleanup
      (overlayCanvasStreamRef.current as MediaStream & { drawInterval?: number }).drawInterval =
        drawInterval;

      // Use composite canvas stream instead of original video
      const mixedStream = new MediaStream([
        ...canvasStream.getVideoTracks(),
        ...destination.stream.getAudioTracks(),
      ]);

      logMessage("📤 Initializing multipart upload to S3...");
      const initResp = await fetch(`${BASE_URL}/init-upload`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });

      if (!initResp.ok) {
        const t = await initResp.text();
        throw new Error(
          `Failed to initialize upload: ${initResp.status} – ${t}`
        );
      }

      const initData = await initResp.json();
      sessionIdRef.current = initData.sessionId;
      uploadIdRef.current = initData.uploadId;
      partNumberRef.current = 0;
      pendingChunksRef.current = [];
      chunkBufferRef.current = [];
      sessionStartTimeRef.current = Date.now();
      logMessage(
        `✅ Multipart upload initialized. Session ID: ${sessionIdRef.current}, Upload ID: ${uploadIdRef.current}`
      );

      // Initialize proctoring system
      logMessage("🔍 Initializing proctoring system...");
      await initializeFaceDetection();
      await initializeProctoring();

      const mediaRecorder = new MediaRecorder(mixedStream, {
        mimeType: "video/webm;codecs=vp8,opus",
      });
      mediaRecorderRef.current = mediaRecorder;

      const uploadBufferedChunk = async (
        chunks: Blob[],
        isLastPart = false
      ): Promise<boolean> => {
        if (chunks.length === 0) return false;

        const combinedBlob = new Blob(chunks, { type: "video/webm" });
        const totalSize = combinedBlob.size;

        if (!isLastPart && totalSize < MIN_PART_SIZE) {
          logMessage(
            `📦 Buffering chunk (${totalSize} bytes, need ${MIN_PART_SIZE} bytes minimum)...`
          );
          return false;
        }

        partNumberRef.current += 1;
        const currentPart = partNumberRef.current;
        logMessage(
          `📤 Uploading part ${currentPart} (${totalSize} bytes${
            isLastPart ? ", final part" : ""
          })...`
        );

        try {
          const arrayBuffer = await combinedBlob.arrayBuffer();
          const bytes = new Uint8Array(arrayBuffer);
          let binary = "";
          for (let i = 0; i < bytes.byteLength; i++) {
            binary += String.fromCharCode(bytes[i]);
          }
          const chunkBase64 = btoa(binary);

          const chunkResp = await fetch(`${BASE_URL}/upload-chunk`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              sessionId: sessionIdRef.current,
              partNumber: currentPart,
              chunkBase64,
            }),
          });

          if (!chunkResp.ok) {
            const t = await chunkResp.text();
            logMessage(
              `⚠️ Failed to upload part ${currentPart}: ${chunkResp.status} – ${t}`
            );
            pendingChunksRef.current.push({
              partNumber: currentPart,
              chunkBase64,
            });
            return false;
          }

          const chunkData = await chunkResp.json();
          logMessage(
            `✅ Part ${currentPart} uploaded (ETag: ${chunkData.etag})`
          );
          return true;
        } catch (e) {
          console.error(`Error uploading part ${partNumberRef.current}:`, e);
          logMessage(`⚠️ Error uploading part ${partNumberRef.current}`);
          return false;
        }
      };

      mediaRecorder.ondataavailable = async (event) => {
        if (!event.data || event.data.size === 0) return;

        chunkBufferRef.current.push(event.data);
        const bufferSize = chunkBufferRef.current.reduce(
          (sum, chunk) => sum + chunk.size,
          0
        );

        if (bufferSize >= MIN_PART_SIZE) {
          const success = await uploadBufferedChunk(
            chunkBufferRef.current,
            false
          );
          if (success) {
            chunkBufferRef.current = [];
          }
        } else {
          logMessage(
            `📦 Buffered chunk (${event.data.size} bytes, total buffer: ${bufferSize} bytes)...`
          );
        }
      };

      mediaRecorder.onstop = async () => {
        if (!sessionIdRef.current || !uploadIdRef.current) {
          logMessage("⚠️ No active upload session to complete");
          return;
        }

        try {
          if (chunkBufferRef.current.length > 0) {
            logMessage(
              `📤 Uploading final buffered chunk (${chunkBufferRef.current.reduce(
                (sum, c) => sum + c.size,
                0
              )} bytes)...`
            );
            await uploadBufferedChunk(chunkBufferRef.current, true);
            chunkBufferRef.current = [];
          }

          if (pendingChunksRef.current.length > 0) {
            logMessage(
              `🔄 Retrying ${pendingChunksRef.current.length} pending parts...`
            );
            for (const pending of pendingChunksRef.current) {
              try {
                const arrayBuffer = await new Blob([
                  pending.chunkBase64,
                ]).arrayBuffer();
                const bytes = new Uint8Array(arrayBuffer);
                let binary = "";
                for (let i = 0; i < bytes.byteLength; i++) {
                  binary += String.fromCharCode(bytes[i]);
                }
                const chunkBase64 = btoa(binary);

                const chunkResp = await fetch(`${BASE_URL}/upload-chunk`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    sessionId: sessionIdRef.current,
                    partNumber: pending.partNumber,
                    chunkBase64,
                  }),
                });

                if (chunkResp.ok) {
                  logMessage(
                    `✅ Retry successful for part ${pending.partNumber}`
                  );
                }
              } catch (e) {
                console.error(
                  `Retry failed for part ${pending.partNumber}:`,
                  e
                );
              }
            }
          }

          logMessage(
            `📼 Completing multipart upload and uploading transcript (${transcriptLogRef.current.length} chars)...`
          );

          const completeResp = await fetch(`${BASE_URL}/complete-upload`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              sessionId: sessionIdRef.current,
              transcript: transcriptLogRef.current,
              proctoringEvents: proctoringEventsLogRef.current,
            }),
          });

          if (!completeResp.ok) {
            const t = await completeResp.text();
            logMessage(
              `⚠️ Failed to complete upload: ${completeResp.status} – ${t}`
            );
          } else {
            const data = await completeResp.json();
            logMessage(
              `✅ Session ${sessionIdRef.current} completed. Video: ${
                data.video?.url
              }, Transcript: ${data.transcript ? data.transcript.url : "none"}`
            );
          }
        } catch (e) {
          console.error(e);
          logMessage("⚠️ Error while completing upload.");
        } finally {
          sessionIdRef.current = "";
          uploadIdRef.current = "";
          partNumberRef.current = 0;
          pendingChunksRef.current = [];
        }
      };

      peerConnection.onconnectionstatechange = () => {
        logMessage("🔗 Connection state: " + peerConnection.connectionState);
        const isConnected = peerConnection.connectionState === "connected";
        setConnected(isConnected);
      };

      peerConnection.oniceconnectionstatechange = () => {
        logMessage(
          "🧊 ICE connection state: " + peerConnection.iceConnectionState
        );
      };

      const dataChannel = peerConnection.createDataChannel("realtime");
      dataChannelRef.current = dataChannel;
      logMessage("📡 Data channel created");

  //     dataChannel.addEventListener("open", () => {
  //       logMessage("✅ Data channel open – starting interview flow");

  //       const hasProfile = !!cvProfileText && cvProfileText.length > 0;
  //       const hasRaw = !!cvRawText && cvRawText.length > 0;
  //       const combinedCvContext =
  //         hasProfile || hasRaw
  //           ? [
  //               hasProfile ? "ANALYZED CV PROFILE:\n" + cvProfileText : "",
  //               hasRaw
  //                 ? "\n\nRAW CV EXCERPT (first part of the CV text):\n" +
  //                   cvRawText
  //                 : "",
  //             ].join("")
  //           : "";


  // //       const instructionsText = combinedCvContext
  // //         ? `You are a professional English-speaking technical interviewer.
  // // You ALWAYS speak only in English.
  // // If the candidate speaks in any other language, answer ONLY in English and politely remind them to respond in English.
  
  // // You are interviewing this candidate based STRICTLY on the CV information below.
  // // Ask one question at a time, wait for their (spoken or typed) answer, then ask the next.
  // // Focus your questions on the candidate's actual skills, technologies, projects, and experiences from this CV.
  // // You may ask occasional follow-up or clarifying questions, but do not invent skills that are not present in the CV.
  
  // // Here is ALL CV-RELATED CONTEXT (analyzed profile first, then a raw excerpt):
  
  // // ${combinedCvContext}`
  // //         : `You are a professional English-speaking technical interviewer.
  // // You ALWAYS speak only in English.
  // // If the candidate speaks in any other language, answer ONLY in English and politely remind them to respond in English.
  
  // // Ask one question at a time, wait for their (spoken or typed) answer, then ask the next.
  // // Focus on understanding the candidate's technical skills, experience, and problem-solving approach.`;

  // //       const sessionUpdateEvent = {
  // //         type: "session.update",
  // //         session: {
  // //           instructions: instructionsText,
  // //         },
  // //       };

  // //       dataChannel.send(JSON.stringify(sessionUpdateEvent));

  //       // if (combinedCvContext) {
  //       //   const systemCvEvent = {
  //       //     type: "conversation.item.create",
  //       //     item: {
  //       //       type: "message",
  //       //       role: "system",
  //       //       content: [
  //       //         {
  //       //           type: "input_text",
  //       //           text:
  //       //             "The following content is the candidate CV context (analyzed profile plus raw excerpt). Use it to tailor your interview questions:\n\n" +
  //       //             combinedCvContext,
  //       //         },
  //       //       ],
  //       //     },
  //       //   };
  //       //   dataChannel.send(JSON.stringify(systemCvEvent));
  //       // }

  //       const userEvent = {
  //         type: "conversation.item.create",
  //         item: {
  //           type: "message",
  //           role: "user",
  //           content: [
  //             {
  //               type: "input_text",
  //               text: "Please start the interview now.",
  //             },
  //           ],
  //         },
  //       };

  //       addChatMessage("Please start the interview now.", "user");
  //       dataChannel.send(JSON.stringify(userEvent));
  //       dataChannel.send(JSON.stringify({ type: "response.create" }));
  //     });

      dataChannel.addEventListener("message", (event) => {
        try {
          const realtimeEvent = JSON.parse(event.data);
          logMessage("📥 Event: " + realtimeEvent.type);

          if (realtimeEvent.type === "response.output_text.delta") {
            const delta = realtimeEvent.delta || "";
            addChatMessage(delta, "assistant");
            transcriptLogRef.current += `AI: ${delta}\n`;
          } else if (
            realtimeEvent.type === "response.output_audio_transcript.done"
          ) {
            if (realtimeEvent.transcript) {
              addChatMessage(realtimeEvent.transcript, "assistant");
              transcriptLogRef.current += `AI (audio transcript): ${realtimeEvent.transcript}\n`;
            }
          } else if (realtimeEvent.type === "error") {
            logMessage(
              "❌ Error from model: " + (realtimeEvent.error?.message || "")
            );
          }
        } catch (e) {
          console.error("Failed to parse Realtime event", e);
        }
      });

      dataChannel.addEventListener("close", () => {
        logMessage("❌ Data channel closed");
      });

      dataChannel.addEventListener("error", (error) => {
        logMessage("❌ Data channel error: " + error);
      });

      const offer = await peerConnection.createOffer();
      await peerConnection.setLocalDescription(offer);
      logMessage("🤝 Created local SDP offer");

      // Start recording with timeslice (5 seconds) to get chunks during interview
      if (mediaRecorder.state === "inactive") {
        mediaRecorder.start(5000);
        logMessage("📼 Recording started (streaming chunks to S3)");
      }

      logMessage("📤 Sending SDP offer to /connect for Azure negotiation...");
      const connectResponse = await fetch(`${BASE_URL}/connect`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ sdp: offer.sdp }),
      });

      if (!connectResponse.ok) {
        const errorText = await connectResponse.text();
        logMessage(
          "❌ /connect failed: " + connectResponse.status + " – " + errorText
        );
        throw new Error("Connect failed");
      }

      const answerSdp = await connectResponse.text();
      logMessage(
        "✅ Received SDP answer from Azure, length: " + answerSdp.length
      );

      const answer: RTCSessionDescriptionInit = {
        type: "answer",
        sdp: answerSdp,
      };
      await peerConnection.setRemoteDescription(answer);
      logMessage("✅ Remote description set; WebRTC session established");

      // Ensure audio element is ready to play after connection is established
      if (audioElementRef.current) {
        audioElementRef.current.play().catch((e) => {
          console.warn(
            "Audio autoplay prevented, user interaction required:",
            e
          );
        });
      }

      setIsSessionActive(true);
      
      // Start face detection after session is active and video is ready
      if (localVideoRef.current) {
        const startDetectionWhenReady = () => {
          if (localVideoRef.current && localVideoRef.current.readyState >= 2) {
            startFaceDetection();
            localVideoRef.current.removeEventListener("loadeddata", startDetectionWhenReady);
          }
        };
        if (localVideoRef.current.readyState >= 2) {
          startFaceDetection();
        } else {
          localVideoRef.current.addEventListener("loadeddata", startDetectionWhenReady);
        }
      }
    } catch (error) {
      console.error("Error starting session:", error);
      logMessage("❌ Error starting session: " + (error as Error).message);
      resetSessionState();
    } finally {
      setIsStarting(false);
    }
  };

  const handleSendText = () => {
    const text = textInput.trim();
    if (
      !text ||
      !dataChannelRef.current ||
      dataChannelRef.current.readyState !== "open"
    ) {
      return;
    }

    addChatMessage(text, "user");
    transcriptLogRef.current += `User: ${text}\n`;
    setTextInput("");

    const event = {
      type: "conversation.item.create",
      item: {
        type: "message",
        role: "user",
        content: [
          {
            type: "input_text",
            text,
          },
        ],
      },
    };

    dataChannelRef.current.send(JSON.stringify(event));
    dataChannelRef.current.send(JSON.stringify({ type: "response.create" }));
  };

  return (
    <div className="page-shell interview-page">
      <div className="page-content">
        <div className="nav-links">
          <Link to="/">Interview</Link>
          <Link to="/upload">Upload</Link>
        </div>
        <div className="container">
          <div className="header">
            <h1>Azure GPT Realtime – WebRTC</h1>
            <div className="status">
              <div
                className={`status-indicator ${connected ? "connected" : ""}`}
                aria-label={connected ? "Connected" : "Idle"}
              />
              <span>{connected ? "Connected" : "Idle"}</span>
            </div>
          </div>

          <div className="main">
            <div className="left">
              <h3 className="section-title">Session Log</h3>
              <div className="log-container" ref={logContainerRef}>
                {logs.map((log, idx) => (
                  <p key={`${log}-${idx}`}>{log}</p>
                ))}
              </div>
              <div style={{ marginTop: 12 }}>
                <h3 className="section-title" style={{ marginBottom: 6 }}>
                  Video Preview
                </h3>
                <div style={{ position: "relative" }}>
                  <video
                    ref={localVideoRef}
                    autoPlay
                    muted
                    playsInline
                    className="video-preview"
                    style={{
                      transform: "scaleX(-1)", // Mirror video for selfie mode
                    }}
                  />
                  {/* Overlay canvas visible in real-time (also composited in recording) */}
                  <canvas
                    ref={overlayCanvasRef}
                    style={{
                      position: "absolute",
                      top: 0,
                      left: 0,
                      width: "100%",
                      height: "100%",
                      pointerEvents: "none", // Allow clicks to pass through
                    }}
                  />
                </div>
                {/* Proctoring Events Display */}
                {isSessionActive && (
                  <div
                    style={{
                      marginTop: 8,
                      padding: 12,
                      backgroundColor: "#1e1e2f",
                      borderRadius: 8,
                      maxHeight: 150,
                      overflowY: "auto",
                    }}
                  >
                    <h4
                      style={{
                        margin: "0 0 8px 0",
                        fontSize: 14,
                        color: "#f8f9fa",
                        fontWeight: "bold",
                      }}
                    >
                      Proctoring Events
                    </h4>
                    {proctoringEvents.length === 0 ? (
                      <p style={{ margin: 0, fontSize: 12, color: "#868e96" }}>
                        No events detected
                      </p>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                        {proctoringEvents.slice(-10).reverse().map((event, idx) => {
                          const elapsed = Math.floor(
                            (event.timestamp - sessionStartTimeRef.current) / 1000
                          );
                          const minutes = Math.floor(elapsed / 60);
                          const seconds = elapsed % 60;
                          const timeStr = `${minutes}:${String(seconds).padStart(2, "0")}`;
                          const isAlert =
                            event.type === "multiple_faces" || event.type === "tab_switch";
                          return (
                            <div
                              key={`${event.timestamp}-${idx}`}
                              style={{
                                padding: 6,
                                backgroundColor: isAlert
                                  ? "rgba(255, 107, 107, 0.2)"
                                  : "rgba(255, 217, 61, 0.2)",
                                borderRadius: 4,
                                borderLeft: `3px solid ${isAlert ? "#ff6b6b" : "#ffd93d"}`,
                              }}
                            >
                              <span
                                style={{
                                  fontSize: 11,
                                  color: "#868e96",
                                  fontFamily: "monospace",
                                  marginRight: 8,
                                }}
                              >
                                [{timeStr}]
                              </span>
                              <span
                                style={{
                                  fontSize: 12,
                                  color: "#f8f9fa",
                                }}
                              >
                                {event.message}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="right">
              <h3 className="section-title">Interview Chat</h3>

              <div style={{ marginBottom: 8 }}>
                <label
                  htmlFor="cvInput"
                  style={{ display: "block", fontSize: 13, marginBottom: 4 }}
                >
                  Upload your CV (plain text / PDF exported as text):
                </label>
                <input
                  ref={fileInputRef}
                  id="cvInput"
                  type="file"
                  accept=".txt,.md,.pdf"
                  style={{ display: "block" }}
                  onChange={(e) => handleCvChange(e.target.files?.[0] || null)}
                />
                <small className="cv-hint">
                  The AI interviewer will read your CV text and tailor questions
                  to your skills.
                </small>
                {cvFileName && (
                  <div className="muted" style={{ marginTop: 6 }}>
                    Loaded: {cvFileName}
                  </div>
                )}
              </div>

              <div className="chat-messages" ref={chatContainerRef}>
                {chatMessages.map((msg, idx) => (
                  <div
                    key={`${msg.text}-${idx}`}
                    className={`message ${msg.role}`}
                  >
                    {msg.text}
                  </div>
                ))}
              </div>
              <div className="input-row" style={{ marginTop: 8 }}>
                <input
                  className="text-input"
                  type="text"
                  placeholder="You can also type answers or messages to the interviewer…"
                  value={textInput}
                  onChange={(e) => setTextInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleSendText();
                    }
                  }}
                  disabled={!connected}
                />
                <button
                  className="btn-secondary"
                  onClick={handleSendText}
                  disabled={!connected}
                  type="button"
                >
                  Send
                </button>
              </div>
              <div className="controls" style={{ marginTop: 12 }}>
                <button
                  className="btn-primary"
                  onClick={startSession}
                  disabled={isStarting || isSessionActive}
                  type="button"
                >
                  🎤 {isStarting ? "Starting..." : "Start Interview"}
                </button>
                <button
                  className="btn-danger"
                  onClick={stopSession}
                  disabled={!isSessionActive}
                  type="button"
                >
                  ⏹️ Stop Interview
                </button>
              </div>
              <p className="subtext">
                This uses Azure GPT Realtime with WebRTC to run a live,
                voice-based interview. Speak your answers after each question.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
