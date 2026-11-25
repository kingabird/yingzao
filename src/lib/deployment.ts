import { requiresAuthentication } from "./runtime-policy.mjs";

export function localFeaturesEnabled(environment: Record<string, string | undefined> = process.env) {
  return environment.YINGZAO_DEPLOYMENT_TARGET === "local";
}

// Decide from server configuration, never from Host or forwarded request headers.
// An unconfigured Linux deployment must still fail closed.
export function authenticationRequired(environment: Record<string, string | undefined> = process.env) {
  return requiresAuthentication(environment);
}

export function isLocalOnlyPath(path: string) {
  try { path = decodeURIComponent(path); } catch { return true; }
  path = path.replace(/\/+$/, "");
  return path === "/tools/video-narration" || path.startsWith("/tools/video-narration/")
    || path === "/api/tools/video-narration" || path.startsWith("/api/tools/video-narration/")
    || path === "/api/codex-bridge/dispatch"
    || (path.startsWith("/api/") && /\/(reveal-image|reveal-folder)$/.test(path));
}
