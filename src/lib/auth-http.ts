import { NextRequest, NextResponse } from "next/server";
import { AUTH_COOKIE, createSessionToken, readAuthConfig, safeReturnPath, SESSION_SECONDS, verifyPassword, verifySessionToken, type AuthConfig } from "./auth";
import { privateResponse } from "./auth-gateway";
import { assertTrustedMutationRequest, LocalRequestPolicyError } from "./local-request-policy";

export function createLoginLimiter(limit = 10, windowMs = 15 * 60 * 1000) {
  let startedAt = 0, attempts = 0, active = false;
  return {
    begin(now = Date.now()) {
      if (now - startedAt >= windowMs) { startedAt = now; attempts = 0; }
      if (active || attempts >= limit) return false;
      attempts++; active = true; return true;
    },
    finish(success: boolean) { active = false; if (success) attempts = 0; },
  };
}
type LoginLimiter = ReturnType<typeof createLoginLimiter>;
const runtime = globalThis as typeof globalThis & { __yingzaoLoginLimiter?: LoginLimiter };
const defaultLimiter = runtime.__yingzaoLoginLimiter ||= createLoginLimiter();

function errorResponse(status: number, code: string, error: string) {
  return privateResponse(NextResponse.json({ error, code }, { status }));
}

function cookieOptions(request: NextRequest) {
  return { httpOnly: true, sameSite: "lax" as const, path: "/", secure: process.env.YINGZAO_AUTH_COOKIE_SECURE === "true" || request.nextUrl.protocol === "https:" || request.headers.get("x-forwarded-proto") === "https" };
}

async function readLoginBody(request: Request): Promise<Record<string, unknown>> {
  const reader = request.body?.getReader();
  if (!reader) throw new Error("invalid body");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 4096) { await reader.cancel(); throw new Error("body too large"); }
      chunks.push(value);
    }
    const value = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("invalid body");
    return value;
  } finally { reader.releaseLock(); }
}

export async function loginResponse(request: NextRequest, { config = readAuthConfig(), limiter = defaultLimiter }: { config?: AuthConfig | null; limiter?: LoginLimiter } = {}) {
  try { assertTrustedMutationRequest(request, { contentType: "json" }); }
  catch (error) {
    return error instanceof LocalRequestPolicyError ? errorResponse(error.status, error.code, error.message) : errorResponse(403, "untrusted_origin", "请求来源无效");
  }
  if (!config) return errorResponse(503, "authentication_not_configured", "登录暂未配置，请联系管理员");
  if (!limiter.begin()) {
    const response = errorResponse(429, "login_rate_limited", "尝试次数过多，请稍后再试");
    response.headers.set("retry-after", "900");
    return response;
  }
  let success = false;
  try {
    const body = await readLoginBody(request);
    if (typeof body.username !== "string" || body.username.length > 64 || typeof body.password !== "string" || !body.password || body.password.length > 512) return errorResponse(400, "invalid_login", "请填写账号和密码");
    const valid = await verifyPassword(body.password, config.passwordHash);
    if (!valid || body.username !== config.username) return errorResponse(401, "invalid_credentials", "账号或密码不正确");
    const response = privateResponse(NextResponse.json({ next: safeReturnPath(body.next) }));
    response.cookies.set(AUTH_COOKIE, createSessionToken(config), { ...cookieOptions(request), maxAge: SESSION_SECONDS });
    success = true;
    return response;
  } catch { return errorResponse(400, "invalid_login", "无法处理登录请求，请重试"); }
  finally { limiter.finish(success); }
}

export function logoutResponse(request: NextRequest, config = readAuthConfig()) {
  try { assertTrustedMutationRequest(request); }
  catch { return errorResponse(403, "untrusted_origin", "请求来源无效"); }
  if (!verifySessionToken(request.cookies.get(AUTH_COOKIE)?.value, config)) return errorResponse(401, "authentication_required", "请先登录映造");
  const response = privateResponse(NextResponse.json({ ok: true }));
  response.cookies.set(AUTH_COOKIE, "", { ...cookieOptions(request), maxAge: 0 });
  response.headers.set("clear-site-data", '"cache"');
  return response;
}
