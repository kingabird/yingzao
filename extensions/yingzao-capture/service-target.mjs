import { buildSelectionCapture } from "./capture-payload.mjs";

export const LOCAL_SERVICE_BASES = Object.freeze(["http://127.0.0.1:3000", "http://localhost:3000"]);

export function localCaptureSession(session) {
  if (session?.serviceTarget !== "cloud") return session;

  return {
    ...session,
    serviceTarget: "local",
    capture: undefined,
    pendingCapture: session.rawText ? buildSelectionCapture(session.rawText, session.sourceUrl, session.sourceUrl) : undefined,
    error: "已切换到本机，可手动保存旧会话中的文字。",
  };
}
