import assert from "node:assert/strict";
import { scryptSync } from "node:crypto";
import test from "node:test";
import { NextRequest } from "next/server";
import { AUTH_COOKIE, createPasswordHash, createSessionToken, readAuthConfig, safeReturnPath, verifyPassword, verifySessionToken } from "./auth";
import { protectRequest as protectWithMode } from "./auth-gateway";
import { createLoginLimiter, loginResponse, logoutResponse } from "./auth-http";

// Exercise the required-auth boundary independently of the test host's OS.
const protectRequest = (request: NextRequest, config: Parameters<typeof protectWithMode>[1]) => protectWithMode(request, config, true);

const password = "isolated-auth-fixture-password";
const salt = "12345678901234567890123456789012";
const passwordHash = `scrypt:${salt}:${scryptSync(password, Buffer.from(salt, "hex"), 64, { N: 131072, r: 8, p: 1, maxmem: 256 * 1024 * 1024 }).toString("hex")}`;
const config = { username: "admin", passwordHash, sessionSecret: "a-fixture-secret-with-at-least-32-characters" };
const loginRequest = (body: unknown, origin = "http://localhost:3000") => new NextRequest("http://localhost:3000/api/auth/login", {
  method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify(body),
});

test("configuration fails closed and password verification uses a salted hash", async () => {
  assert.equal(readAuthConfig({}), null);
  assert.equal(readAuthConfig({ YINGZAO_AUTH_USERNAME: "admin", YINGZAO_AUTH_PASSWORD_HASH: passwordHash, YINGZAO_AUTH_SECRET: "short" }), null);
  assert.equal(await verifyPassword(password, passwordHash), true);
  assert.equal(await verifyPassword("incorrect", passwordHash), false);
  assert.equal(await verifyPassword(password, "invalid"), false);
  assert.notEqual(await createPasswordHash(password), passwordHash);
});

test("sessions reject tampering, expiry, future issuance and configuration rotation", () => {
  const token = createSessionToken(config, 1000);
  assert.equal(verifySessionToken(token, config, 1001), true);
  assert.equal(verifySessionToken(token + "x", config, 1001), false);
  assert.equal(verifySessionToken(token, config, 1000 + 12 * 3600), false);
  assert.equal(verifySessionToken(token, config, 999), false);
  assert.equal(verifySessionToken(token, { ...config, passwordHash: passwordHash.replace(/.$/, "0") }, 1001), false);
  assert.equal(verifySessionToken(token, { ...config, username: "another" }, 1001), false);
  assert.equal(verifySessionToken(token, { ...config, sessionSecret: config.sessionSecret + "x" }, 1001), false);
});

test("return URLs cannot redirect outside the workspace or back to authentication endpoints", () => {
  assert.equal(safeReturnPath("/prompts?q=sky"), "/prompts?q=sky");
  for (const path of ["https://evil.example", "//evil.example", "/\\evil.example", "/%2f%2fevil.example", "/%5cevil.example", "/login", "/api/auth/login", "/_next/image", "/%0aevil", "/%ZZ"]) {
    assert.equal(safeReturnPath(path), "/", path);
  }
});

test("every content path is gated, including media, public assets, RSC and capability links", () => {
  for (const path of ["/", "/prompts", "/protected/share-token", "/api/prompts", "/api/prompts/a/results/b/file", "/api/pose-publications/a/handoff?token=valid", "/generated/private.png", "/fashion-studio-guide/index.html", "/_next/image?url=%2Fapi%2Fassets%2Fa%2Ffile&w=640&q=75", "/prompts?_rsc=abc"]) {
    const request = new NextRequest(`http://localhost:3000${path}`, { headers: { "x-middleware-subrequest": "proxy:proxy:proxy:proxy:proxy", authorization: "Bearer standalone-capability" } });
    const response = protectRequest(request, config);
    assert.equal(response.status, path.startsWith("/api/") || path.startsWith("/_next/image") ? 401 : 307, path);
    assert.equal(response.headers.get("cache-control"), "private, no-store", path);
  }
  assert.equal(protectRequest(new NextRequest("http://localhost:3000/api/prompts"), null).status, 503);
  for (const path of ["/login", "/favicon.ico", "/_next/static/chunks/login.js"]) {
    assert.equal(protectRequest(new NextRequest(`http://localhost:3000${path}`), config).status, 200, path);
  }
});

test("valid sessions permit content, keep it private, and never enable the image optimizer", () => {
  const headers = { cookie: `${AUTH_COOKIE}=${createSessionToken(config)}` };
  assert.equal(protectRequest(new NextRequest("http://localhost:3000/api/prompts", { headers }), config).status, 200);
  assert.equal(protectRequest(new NextRequest("http://localhost:3000/login", { headers }), config).status, 307);
  assert.equal(protectRequest(new NextRequest("http://localhost:3000/_next/image?url=/api/assets/a/file", { headers }), config).status, 404);
});

test("login rejects incorrect credentials and cross-site attempts, then issues a protected cookie", async () => {
  const limiter = createLoginLimiter();
  const options = { config, limiter };
  assert.equal((await loginResponse(loginRequest({ username: "admin", password }, "https://evil.example"), options)).status, 403);
  assert.equal((await loginResponse(loginRequest({ username: "other", password }), options)).status, 401);
  assert.equal((await loginResponse(loginRequest({ username: "admin", password: "incorrect" }), options)).status, 401);
  const response = await loginResponse(loginRequest({ username: "admin", password, next: "//evil.example" }), options);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { next: "/" });
  const cookie = response.headers.get("set-cookie") || "";
  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /SameSite=lax/i);
  assert.match(cookie, /Path=\//i);
  assert.doesNotMatch(cookie, /Domain=/i);
  const token = cookie.match(/yingzao_session=([^;]+)/)?.[1];
  assert.equal(verifySessionToken(token, config), true);
  const httpsLogin = new NextRequest("https://workspace.example/api/auth/login", { method: "POST", headers: { origin: "https://workspace.example", "content-type": "application/json" }, body: JSON.stringify({ username: "admin", password }) });
  assert.match((await loginResponse(httpsLogin, options)).headers.get("set-cookie") || "", /Secure/i);
});

test("login is bounded and rate limited, and logout requires a valid session and trusted source", async () => {
  const limiter = createLoginLimiter(2, 60000);
  const options = { config, limiter };
  await loginResponse(loginRequest({ username: "admin", password: "incorrect" }), options);
  await loginResponse(loginRequest({ username: "admin", password: "incorrect" }), options);
  assert.equal((await loginResponse(loginRequest({ username: "admin", password }), options)).status, 429);
  assert.equal((await loginResponse(loginRequest({ username: "admin", password }), { config: null, limiter: createLoginLimiter() })).status, 503);
  assert.equal((await loginResponse(loginRequest({ username: "admin", password: "x".repeat(5000) }), { config, limiter: createLoginLimiter() })).status, 400);
  const token = createSessionToken(config);
  const logout = (origin: string, cookie?: string) => new NextRequest("http://localhost:3000/api/auth/logout", { method: "POST", headers: { origin, ...(cookie ? { cookie } : {}) } });
  assert.equal(logoutResponse(logout("https://evil.example", `${AUTH_COOKIE}=${token}`), config).status, 403);
  assert.equal(logoutResponse(logout("http://localhost:3000"), config).status, 401);
  assert.match(logoutResponse(logout("http://localhost:3000", `${AUTH_COOKIE}=${token}`), config).headers.get("set-cookie") || "", /Max-Age=0/i);
});

test("extension preflight carries no content and its real request must still be logged in", () => {
  const origin = "chrome-extension://abcdefghijklmnopabcdefghijklmnop";
  const path = "http://localhost:3000/api/captures";
  const options = protectRequest(new NextRequest(path, { method: "OPTIONS", headers: { origin } }), config);
  assert.equal(options.status, 200);
  assert.equal(options.headers.get("access-control-allow-credentials"), "true");
  assert.equal(protectRequest(new NextRequest(path, { method: "POST", headers: { origin } }), config).status, 401);
  const cookie = `${AUTH_COOKIE}=${createSessionToken(config)}`;
  assert.equal(protectRequest(new NextRequest(path, { method: "POST", headers: { origin, cookie } }), config).status, 200);
});
