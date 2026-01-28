import { BrowserRouter, Route, Routes } from "react-router-dom";
import "./App.css";
import { InterviewPage } from "./interview-page";
import { UploadPage } from "./contact";
import { ProctoringPage } from "./proctoring";

export type ChatMessage = { role: "user" | "assistant"; text: string };

export const MIN_PART_SIZE = 5 * 1024 * 1024; // 5MB minimum chunk
export const BASE_URL = "http://localhost:3000";

export type UploadResult =
  | {
      type: "success";
      url: string;
      bucket: string;
      key: string;
      sessionId: string;
      message?: string;
    }
  | { type: "error"; message: string }
  | null;

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<InterviewPage />} />
        <Route path="/upload" element={<UploadPage />} />
        <Route path="/proctoring" element={<ProctoringPage />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
