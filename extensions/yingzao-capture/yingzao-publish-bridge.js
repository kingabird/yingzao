(() => {
  if (globalThis.__yingzaoXiaohongshuBridgeInstalled) return;
  globalThis.__yingzaoXiaohongshuBridgeInstalled = true;
  const allowedOrigins = new Set(["http://127.0.0.1:3000", "http://localhost:3000", "https://studio.example.org"]);

  window.addEventListener("message", (event) => {
    if (event.source !== window || event.origin !== window.location.origin || !allowedOrigins.has(event.origin)) return;
    const message = event.data;
    const platform = message?.type === "YINGZAO_XHS_PREPARE"
      ? "xiaohongshu"
      : message?.type === "YINGZAO_DOUYIN_PREPARE"
        ? "douyin"
        : "";
    if (!platform) return;
    const responseType = platform === "xiaohongshu" ? "YINGZAO_XHS_BRIDGE_ACK" : "YINGZAO_DOUYIN_BRIDGE_ACK";
    void chrome.runtime.sendMessage({
      type: `prepare-${platform}-publication`,
      publicationId: message.publicationId,
      handoffToken: message.handoffToken,
      publicationSource: message.publicationSource,
      localBase: event.origin,
    }).then((response) => {
      window.postMessage({
        type: responseType,
        requestId: message.requestId,
        ok: Boolean(response?.ok),
        error: response?.error || "",
      }, event.origin);
    }).catch(() => {
      window.postMessage({
        type: responseType,
        requestId: message.requestId,
        ok: false,
        error: "映造助手未响应，请在 Chrome 扩展页重新加载映造助手",
      }, event.origin);
    });
  });
})();
