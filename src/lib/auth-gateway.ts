import { NextRequest, NextResponse } from "next/server";
import { AUTH_COOKIE, readAuthConfig, safeReturnPath, verifySessionToken, type AuthConfig } from "./auth";
import { isChromeExtensionOrigin } from "./local-request-policy";
import { authenticationRequired, isLocalOnlyPath, localFeaturesEnabled } from "./deployment";

export function privateResponse<T extends Response>(response: T): T {
  response.headers.set("cache-control", "private, no-store");
  response.headers.set("referrer-policy", "same-origin");
  return response;
}

export function protectRequest(request: NextRequest, config: AuthConfig | null = readAuthConfig(), requireAuthentication = authenticationRequired()) {
  const path = request.nextUrl.pathname;
  const reading = request.method === "GET" || request.method === "HEAD";
  if (reading && (path.startsWith("/_next/static/") || path === "/favicon.ico")) return NextResponse.next();
  const authenticated = !requireAuthentication || verifySessionToken(request.cookies.get(AUTH_COOKIE)?.value, config);
  // Preflight has no cookies or content. The subsequent request still needs login.
  if (request.method === "OPTIONS" && path.startsWith("/api/") && isChromeExtensionOrigin(request.headers.get("origin"))) {
    const response = privateResponse(NextResponse.next());
    response.headers.set("access-control-allow-credentials", "true");
    return response;
  }
  if (path === "/login" && reading) {
    return privateResponse(authenticated
      ? NextResponse.redirect(new URL(safeReturnPath(request.nextUrl.searchParams.get("next")), request.url))
      : NextResponse.next());
  }
  if (path === "/api/auth/login" && request.method === "POST") return privateResponse(NextResponse.next());
  if (!authenticated) {
    if (path === "/api" || path.startsWith("/api/") || path === "/_next/image") {
      return privateResponse(NextResponse.json({ error: config ? "请先登录映造" : "登录暂未配置，请联系管理员", code: config ? "authentication_required" : "authentication_not_configured" }, { status: config ? 401 : 503 }));
    }
    const login = new URL("/login", request.url);
    const next = safeReturnPath(`${path}${request.nextUrl.search}`);
    if (next !== "/") login.searchParams.set("next", next);
    return privateResponse(NextResponse.redirect(login));
  }
  if (!localFeaturesEnabled() && isLocalOnlyPath(path)) {
    return privateResponse(NextResponse.json({ error: "此功能仅在 Mac 本机提供", code: "local_feature_unavailable" }, { status: 404 }));
  }
  // Private images are fetched directly. Never serve the optimizer's shared cache.
  if (path === "/_next/image") return privateResponse(new NextResponse(null, { status: 404 }));
  const response = privateResponse(NextResponse.next());
  if (isChromeExtensionOrigin(request.headers.get("origin"))) response.headers.set("access-control-allow-credentials", "true");
  return response;
}
