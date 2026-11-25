export const DISPLAY_MODE_KEY = "captureDisplayMode";

export function normalizeDisplayMode(value) {
  return value === "sidepanel" ? "sidepanel" : "popup";
}

export function actionBehaviorForDisplayMode(value) {
  const mode = normalizeDisplayMode(value);
  return mode === "sidepanel"
    ? { popup: "", openPanelOnActionClick: true }
    : { popup: "popup.html", openPanelOnActionClick: false };
}
