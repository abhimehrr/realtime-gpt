import { useRef, useState, type DragEvent } from "react";
import { Link } from "react-router-dom";
import "./App.css";
import { BASE_URL, MIN_PART_SIZE, type UploadResult } from "./App";

export function UploadPage() {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [progress, setProgress] = useState(0);
  const [partsUploaded, setPartsUploaded] = useState(0);
  const [uploadSpeed, setUploadSpeed] = useState("-");
  const [statusText, setStatusText] = useState("Initializing upload...");
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState<UploadResult>(null);

  const uploadStateRef = useRef({
    sessionId: "",
    uploadId: "",
    partNumber: 0,
    uploadedBytes: 0,
    startTime: 0,
    cancelled: false,
  });

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadAreaRef = useRef<HTMLDivElement | null>(null);

  const formatBytes = (bytes: number) => {
    if (bytes === 0) return "0 Bytes";
    const k = 1024;
    const sizes = ["Bytes", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${Math.round((bytes / Math.pow(k, i)) * 100) / 100} ${sizes[i]}`;
  };

  const toBase64 = (arrayBuffer: ArrayBuffer) => {
    const bytes = new Uint8Array(arrayBuffer);
    let binary = "";
    for (let i = 0; i < bytes.byteLength; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  };

  const handleFileSelect = (file: File) => {
    setSelectedFile(file);
    setResult(null);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    uploadAreaRef.current?.classList.remove("dragover");
    if (e.dataTransfer.files.length > 0) {
      handleFileSelect(e.dataTransfer.files[0]);
    }
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    uploadAreaRef.current?.classList.add("dragover");
  };

  const handleDragLeave = () => {
    uploadAreaRef.current?.classList.remove("dragover");
  };

  const startUpload = async () => {
    if (!selectedFile) return;
    setUploading(true);
    setResult(null);
    setProgress(0);
    setPartsUploaded(0);
    setUploadSpeed("-");
    uploadStateRef.current.cancelled = false;
    uploadStateRef.current.uploadedBytes = 0;
    uploadStateRef.current.partNumber = 0;
    uploadStateRef.current.startTime = Date.now();
    setStatusText("Initializing multipart upload...");

    try {
      const initResp = await fetch(`${BASE_URL}/init-upload`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileName: selectedFile.name,
          contentType: selectedFile.type || "application/octet-stream",
          folder: "uploads",
        }),
      });

      if (!initResp.ok) {
        throw new Error(`Failed to initialize upload: ${initResp.status}`);
      }

      const initData = await initResp.json();
      uploadStateRef.current.sessionId = initData.sessionId;
      uploadStateRef.current.uploadId = initData.uploadId;

      setStatusText("Uploading file in parts...");
      const fileSize = selectedFile.size;
      let offset = 0;
      const chunkSize = MIN_PART_SIZE;

      while (offset < fileSize && !uploadStateRef.current.cancelled) {
        const chunk = selectedFile.slice(offset, offset + chunkSize);
        const arrayBuffer = await chunk.arrayBuffer();
        const chunkBase64 = toBase64(arrayBuffer);

        uploadStateRef.current.partNumber += 1;

        const chunkResp = await fetch(`${BASE_URL}/upload-chunk`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId: uploadStateRef.current.sessionId,
            partNumber: uploadStateRef.current.partNumber,
            chunkBase64,
          }),
        });

        if (!chunkResp.ok) {
          const errorText = await chunkResp.text();
          throw new Error(
            `Failed to upload part ${uploadStateRef.current.partNumber}: ${errorText}`
          );
        }

        uploadStateRef.current.uploadedBytes += chunk.size;
        const progressValue =
          (uploadStateRef.current.uploadedBytes / fileSize) * 100;
        setProgress(progressValue);
        setPartsUploaded(uploadStateRef.current.partNumber);

        const elapsed = (Date.now() - uploadStateRef.current.startTime) / 1000;
        const speed =
          uploadStateRef.current.uploadedBytes / Math.max(elapsed, 1);
        setUploadSpeed(`${formatBytes(speed)}/s`);

        setStatusText(
          `Uploading part ${
            uploadStateRef.current.partNumber
          }... (${formatBytes(
            uploadStateRef.current.uploadedBytes
          )} / ${formatBytes(fileSize)})`
        );

        offset += chunkSize;
      }

      if (uploadStateRef.current.cancelled) {
        setResult({ type: "error", message: "Upload cancelled by user" });
        setStatusText("Upload cancelled");
        return;
      }

      setStatusText("Completing upload...");
      const completeResp = await fetch(`${BASE_URL}/complete-upload`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: uploadStateRef.current.sessionId,
        }),
      });

      if (!completeResp.ok) {
        const errorText = await completeResp.text();
        throw new Error(`Failed to complete upload: ${errorText}`);
      }

      const completeData = await completeResp.json();
      setProgress(100);
      setStatusText("Upload completed!");
      setResult({
        type: "success",
        url: completeData.video.url,
        bucket: completeData.video.bucket,
        key: completeData.video.key,
        sessionId: completeData.sessionId,
      });
    } catch (error) {
      console.error("Upload error:", error);
      setResult({
        type: "error",
        message: "❌ Upload failed: " + (error as Error).message,
      });
      setStatusText("Upload failed");
    } finally {
      setUploading(false);
      uploadStateRef.current.cancelled = false;
    }
  };

  const cancelUpload = () => {
    uploadStateRef.current.cancelled = true;
    setStatusText("Cancelling upload...");
  };

  return (
    <div className="page-shell upload-page">
      <div className="page-content">
        <div className="container">
          <Link to="/" className="back-link">
            ← Back to Interview
          </Link>
          <h1 style={{ margin: "0 0 10px", fontSize: 28 }}>📤 File Upload</h1>
          <p className="muted" style={{ marginBottom: 20 }}>
            Upload large files to S3 using multipart upload
          </p>

          <div
            className="upload-area"
            ref={uploadAreaRef}
            onClick={() => fileInputRef.current?.click()}
            onDrop={handleDrop}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
          >
            <div className="upload-icon">📁</div>
            <div className="upload-text">
              Click to select file or drag and drop
            </div>
            <div className="upload-hint">Supports files of any size</div>
            <input
              ref={fileInputRef}
              type="file"
              style={{ display: "none" }}
              onChange={(e) => {
                if (e.target.files?.length) {
                  handleFileSelect(e.target.files[0]);
                }
              }}
            />
          </div>

          <div className={`file-info ${selectedFile ? "active" : ""}`}>
            {selectedFile && (
              <>
                <div className="file-name">{selectedFile.name}</div>
                <div className="file-size">
                  {formatBytes(selectedFile.size)}
                </div>
              </>
            )}
          </div>

          <div
            className={`progress-container ${
              uploading || progress > 0 ? "active" : ""
            }`}
          >
            <div className="progress-bar">
              <div className="progress-fill" style={{ width: `${progress}%` }}>
                {Math.round(progress)}%
              </div>
            </div>
            <div className="progress-text">{statusText}</div>
            <div className="upload-stats">
              <div className="stat-item">
                <div className="stat-label">Parts Uploaded</div>
                <div className="stat-value">{partsUploaded}</div>
              </div>
              <div className="stat-item">
                <div className="stat-label">Upload Speed</div>
                <div className="stat-value">{uploadSpeed}</div>
              </div>
            </div>
          </div>

          <button
            className="btn-primary"
            onClick={startUpload}
            disabled={!selectedFile || uploading}
          >
            {uploading ? "Uploading…" : "Start Upload"}
          </button>
          <button
            className="btn-secondary"
            onClick={cancelUpload}
            disabled={!uploading}
            style={{ marginTop: 10 }}
          >
            Cancel Upload
          </button>

          <div
            className={`result ${
              result?.type === "success"
                ? "success"
                : result?.type === "error"
                ? "error"
                : ""
            }`}
          >
            {result?.type === "success" && (
              <>
                <strong>✅ Upload Successful!</strong>
                <div className="result-url">
                  <strong>File URL:</strong>
                  <br />
                  <a href={result.url} target="_blank" rel="noreferrer">
                    {result.url}
                  </a>
                </div>
                <div style={{ marginTop: 10, fontSize: 12 }}>
                  Session ID: {result.sessionId}
                  <br />
                  Bucket: {result.bucket}
                  <br />
                  Key: {result.key}
                </div>
              </>
            )}
            {result?.type === "error" && <>{result.message}</>}
          </div>
        </div>
      </div>
    </div>
  );
}
