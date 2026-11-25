import { buildSelectionCapture } from "./capture-payload.mjs";

export const SERVICE_TARGET_KEY = "yingzaoServiceTarget";
export function normalizeServiceTarget(value) { return value === "cloud" ? "cloud" : "local"; }
export function serviceBases(value) {
  return normalizeServiceTarget(value) === "cloud" ? ["https://studio.example.org"] : ["http://127.0.0.1:3000", "http://localhost:3000"];
}
export function sessionForTarget(session, value) {
  const serviceTarget = normalizeServiceTarget(value);
  if (normalizeServiceTarget(session?.serviceTarget) === serviceTarget) return session;
  return { ...session, serviceTarget, capture: undefined, pendingCapture: session?.rawText ? buildSelectionCapture(session.rawText, session.sourceUrl, session.sourceUrl) : undefined, error: "已切换映造位置，请在对应网站登录后保存。" };
}
