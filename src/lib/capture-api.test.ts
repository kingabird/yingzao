import assert from "node:assert/strict";
import test from "node:test";
import { captureCorsHeaders, isAllowedCaptureOrigin, isSameOriginRequest } from "./capture-api";
import * as captureApi from "./capture-api";

test("capture API accepts its own origin and Chrome extension origins", () => {
  const requestUrl = "http://127.0.0.1:3000/api/captures";

  assert.equal(isAllowedCaptureOrigin(requestUrl, "http://127.0.0.1:3000"), true);
  assert.equal(isAllowedCaptureOrigin(requestUrl, "http://localhost:3000"), true);
  assert.equal(isAllowedCaptureOrigin(requestUrl, "chrome-extension://abcdefghijklmnopabcdefghijklmnop"), true);
  assert.equal(isAllowedCaptureOrigin(requestUrl, null), true);
});

test("capture API rejects unrelated web origins", () => {
  assert.equal(isAllowedCaptureOrigin("http://127.0.0.1:3000/api/captures", "https://malicious.example"), false);
});

test("capture CORS echoes only an allowed extension origin", () => {
  assert.deepEqual(captureCorsHeaders("chrome-extension://abcdefghijklmnopabcdefghijklmnop"), {
    "access-control-allow-origin": "chrome-extension://abcdefghijklmnopabcdefghijklmnop",
    "access-control-allow-methods": "POST, OPTIONS",
    "access-control-allow-headers": "content-type",
    vary: "Origin",
  });
  assert.deepEqual(captureCorsHeaders("https://malicious.example"), {});
});

test("Codex organizer allows only the Yingzao origin", () => {
  const requestUrl = "http://127.0.0.1:3000/api/prompts/organize";
  assert.equal(isSameOriginRequest(requestUrl, "http://127.0.0.1:3000"), true);
  assert.equal(isSameOriginRequest(requestUrl, null), true);
  assert.equal(isSameOriginRequest(requestUrl, "chrome-extension://abcdefghijklmnopabcdefghijklmnop"), false);
  assert.equal(isSameOriginRequest(requestUrl, "https://malicious.example"), false);
});

test("Codex organizer treats localhost aliases on the same port as one loopback origin", () => {
  assert.equal(isSameOriginRequest("http://localhost:3100/api/captures/1/organize", "http://127.0.0.1:3100"), true);
  assert.equal(isSameOriginRequest("http://127.0.0.1:3100/api/captures/1/organize", "http://localhost:3100"), true);
  assert.equal(isSameOriginRequest("http://localhost:3100/api/captures/1/organize", "http://127.0.0.1:3000"), false);
});

test("Finder reveal accepts an opaque origin only when its referrer is the local app", () => {
  const canReveal = (captureApi as Record<string, unknown>).isTrustedLocalPageRequest;
  assert.equal(typeof canReveal, "function");
  const check = canReveal as (requestUrl: string, origin: string | null, referer: string | null) => boolean;
  const requestUrl = "http://127.0.0.1:3000/api/prompts/prompt-1/reveal-image";
  assert.equal(check(requestUrl, "null", "http://127.0.0.1:3000/prompts/prompt-1"), true);
  assert.equal(check(requestUrl, "null", "https://malicious.example/page"), false);
  assert.equal(check(requestUrl, "chrome-extension://abcdefghijklmnopabcdefghijklmnop", null), false);
});
