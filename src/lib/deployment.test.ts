import assert from "node:assert/strict";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { authenticationRequired, isLocalOnlyPath, localFeaturesEnabled } from "./deployment";
import { protectRequest } from "./auth-gateway";
import { createSessionToken, type AuthConfig } from "./auth";

test("explicit local mode needs no password; unconfigured deployments require login", () => {
  const previous = process.env.YINGZAO_DEPLOYMENT_TARGET;
  process.env.YINGZAO_DEPLOYMENT_TARGET = "local";
  try {
  assert.equal(authenticationRequired({}), true);
  assert.equal(authenticationRequired({ YINGZAO_DEPLOYMENT_TARGET: "server" }), true);
  assert.equal(authenticationRequired({ YINGZAO_DEPLOYMENT_TARGET: "local" }), false);
  for (const path of ["/", "/prompts", "/api/prompts", "/api/assets/a/file", "/tools/video-narration"]) {
    const response = protectRequest(new NextRequest(`http://localhost:3000${path}`), null, false);
    assert.equal(response.headers.get("x-middleware-next"), "1", path);
    assert.match(response.headers.get("cache-control") || "", /no-store/);
  }
  const login = protectRequest(new NextRequest("http://localhost:3000/login?next=/prompts"), null, false);
  assert.equal(new URL(login.headers.get("location")!).pathname, "/prompts");
  const spoofed = new NextRequest("http://localhost:3000/api/prompts", { headers: { host: "localhost:3000", "x-forwarded-for": "127.0.0.1" } });
  assert.equal(protectRequest(spoofed, null, authenticationRequired({ YINGZAO_DEPLOYMENT_TARGET: "server" })).status, 503);
  } finally {
    if (previous === undefined) delete process.env.YINGZAO_DEPLOYMENT_TARGET; else process.env.YINGZAO_DEPLOYMENT_TARGET = previous;
  }
});

test("cloud mode excludes Mac features while keeping content and Codex CLI routes", () => {
  assert.equal(localFeaturesEnabled({}), false);
  assert.equal(localFeaturesEnabled({ YINGZAO_DEPLOYMENT_TARGET: "local" }), true);
  assert.equal(localFeaturesEnabled({ YINGZAO_DEPLOYMENT_TARGET: "server" }), false);
  for (const path of ["/tools/video-narration", "/api/tools/video-narration/job/file", "/api/codex-bridge/dispatch", "/api/articles/a/reveal-folder/", "/api/prompts/a/%72eveal-image"]) assert.equal(isLocalOnlyPath(path), true, path);
  for (const path of ["/api/articles", "/api/pose-assets/a/variants/b/file", "/api/captures/a/organize", "/api/extra/cases/a/analysis"]) assert.equal(isLocalOnlyPath(path), false, path);
});

test("cloud feature denial remains behind login and leaves normal routes available", () => {
  const previous = process.env.YINGZAO_DEPLOYMENT_TARGET;
  process.env.YINGZAO_DEPLOYMENT_TARGET = "server";
  try {
    const config: AuthConfig = { username: "fixture", passwordHash: "fixture", sessionSecret: "fixture-secret" };
    const url = "https://studio.example.org/api/codex-bridge/dispatch";
    assert.equal(protectRequest(new NextRequest(url, { method: "POST" }), config).status, 401);
    const headers = { cookie: `yingzao_session=${createSessionToken(config)}` };
    assert.equal(protectRequest(new NextRequest(url, { method: "POST", headers }), config).status, 404);
    assert.equal(protectRequest(new NextRequest("https://studio.example.org/api/articles", { headers }), config).headers.get("x-middleware-next"), "1");
  } finally {
    if (previous === undefined) delete process.env.YINGZAO_DEPLOYMENT_TARGET; else process.env.YINGZAO_DEPLOYMENT_TARGET = previous;
  }
});
