import { isChromeExtensionOrigin, isLocalRequestOrigin, isTrustedLocalRequestSource } from "./local-request-policy";

export function isAllowedCaptureOrigin(requestUrl: string, origin: string | null) {
  if (!origin) return true;
  return isLocalRequestOrigin(requestUrl, origin) || isChromeExtensionOrigin(origin);
}

export function captureCorsHeaders(origin: string | null): Record<string, string> {
  if (!isChromeExtensionOrigin(origin)) return {};
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-methods": "POST, OPTIONS",
    "access-control-allow-headers": "content-type",
    vary: "Origin",
  };
}

export function assetCorsHeaders(origin: string | null): Record<string, string> {
  if (!isChromeExtensionOrigin(origin)) return {};
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
    "access-control-allow-headers": "content-type",
    vary: "Origin",
  };
}

export function isSameOriginRequest(requestUrl: string, origin: string | null) {
  if (!origin) return true;
  return isLocalRequestOrigin(requestUrl, origin);
}

export function isTrustedLocalPageRequest(requestUrl: string, origin: string | null, referer: string | null) {
  return isTrustedLocalRequestSource(requestUrl, origin, referer);
}
