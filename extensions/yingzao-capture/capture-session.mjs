export function applySelectionToSession(session, payload) {
  if (!payload?.rawText) return session;
  if (session?.rawText === payload.rawText && session?.sourceUrl === payload.sourceUrl) return session;

  return {
    ...(session || {}),
    rawText: payload.rawText,
    sourceUrl: payload.sourceUrl,
    capture: undefined,
    pendingCapture: payload,
    error: "",
  };
}
