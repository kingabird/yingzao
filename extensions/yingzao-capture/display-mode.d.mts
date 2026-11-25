export const DISPLAY_MODE_KEY: "captureDisplayMode";
export type CaptureDisplayMode = "popup" | "sidepanel";
export function normalizeDisplayMode(value: unknown): CaptureDisplayMode;
export function actionBehaviorForDisplayMode(value: unknown): {
  popup: "" | "popup.html";
  openPanelOnActionClick: boolean;
};
