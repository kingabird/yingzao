import { createBrowserId } from "./browser-id";

export type PublicationPlatform = "xiaohongshu" | "douyin";
export const publicationPlatforms = {
  xiaohongshu: { label: "小红书", type: "YINGZAO_XHS_PREPARE", ack: "YINGZAO_XHS_BRIDGE_ACK", fillTimeout: 90_000 },
  douyin: { label: "抖音", type: "YINGZAO_DOUYIN_PREPARE", ack: "YINGZAO_DOUYIN_BRIDGE_ACK", fillTimeout: 150_000 },
} as const;

type HandoffOptions = {
  platform: PublicationPlatform;
  publicationId: string;
  handoffToken: string;
  publicationSource?: "pose";
  signal?: AbortSignal;
  timeoutMs?: number;
};

export function handoffPublication({ platform, publicationId, handoffToken, publicationSource, signal, timeoutMs = 5000 }: HandoffOptions) {
  const { label, type, ack } = publicationPlatforms[platform];
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) { reject(signal.reason); return; }
    const requestId = createBrowserId();
    function cleanup() {
      window.clearTimeout(timeout);
      window.removeEventListener("message", onMessage);
      signal?.removeEventListener("abort", onAbort);
    }
    function fail(error: unknown) { cleanup(); reject(error); }
    function onAbort() { fail(signal?.reason); }
    function onMessage(event: MessageEvent) {
      if (event.source !== window || event.origin !== window.location.origin || !event.data || typeof event.data !== "object") return;
      const response = event.data as { type?: string; requestId?: string; ok?: boolean; error?: string };
      if (response.type !== ack || response.requestId !== requestId) return;
      cleanup();
      if (response.ok) resolve();
      else reject(new Error(response.error || `映造助手无法打开${label}`));
    }
    const timeout = window.setTimeout(() => fail(new Error("映造助手未响应，请在 Chrome 扩展页重新加载映造助手后重试")), timeoutMs);
    window.addEventListener("message", onMessage);
    signal?.addEventListener("abort", onAbort, { once: true });
    try {
      window.postMessage({ type, requestId, publicationId, handoffToken, ...(publicationSource ? { publicationSource } : {}) }, window.location.origin);
    } catch (error) { fail(error); }
  });
}

function delay(milliseconds: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) { reject(signal.reason); return; }
    const timer = window.setTimeout(() => { signal?.removeEventListener("abort", onAbort); resolve(); }, milliseconds);
    function onAbort() { window.clearTimeout(timer); reject(signal?.reason); }
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export async function waitForPublicationFill<T extends { state: string }>(platform: PublicationPlatform, load: () => Promise<T>, signal?: AbortSignal) {
  const { label, fillTimeout } = publicationPlatforms[platform];
  const deadline = Date.now() + fillTimeout;
  while (Date.now() < deadline) {
    signal?.throwIfAborted();
    const publication = await load();
    signal?.throwIfAborted();
    if (publication.state === "awaiting-confirmation" || publication.state === "failed") return publication;
    await delay(750, signal);
  }
  throw new Error(`${label}页面已打开，但暂未确认填充完成，请在发布页检查当前状态`);
}
