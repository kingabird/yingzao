import assert from "node:assert/strict";
import test from "node:test";
import { assertTrustedMutationRequest, LocalRequestPolicyError } from "./local-request-policy";

const extensionOrigin = "chrome-extension://abcdefghijklmnopabcdefghijklmnop";

function jsonRequest(headers: HeadersInit = {}) {
  return new Request("http://127.0.0.1:3000/api/prompts", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: "{}",
  });
}

function isPolicyError(status: number, code: string) {
  return (error: unknown) => error instanceof LocalRequestPolicyError
    && error.status === status
    && error.code === code;
}

test("same-origin JSON accepts loopback aliases and a local Referer fallback", () => {
  assert.doesNotThrow(() => assertTrustedMutationRequest(jsonRequest({ origin: "http://localhost:3000" }), { contentType: "json" }));
  assert.doesNotThrow(() => assertTrustedMutationRequest(jsonRequest({ referer: "http://localhost:3000/prompts" }), { contentType: "json" }));
  assert.doesNotThrow(() => assertTrustedMutationRequest(jsonRequest({ origin: "null", referer: "http://127.0.0.1:3000/prompts" }), { contentType: "json" }));
});

test("ordinary writes reject missing, opaque, foreign, and malformed sources", () => {
  for (const request of [
    jsonRequest(),
    jsonRequest({ origin: "null" }),
    jsonRequest({ origin: "https://malicious.example" }),
    jsonRequest({ origin: "not a URL" }),
    jsonRequest({ origin: "https://malicious.example", referer: "http://127.0.0.1:3000/prompts" }),
  ]) {
    assert.throws(() => assertTrustedMutationRequest(request, { contentType: "json" }), isPolicyError(403, "untrusted_origin"));
  }
});

test("configured domain writes require exact origins and the actual Host", t => {
  const previous = process.env.YINGZAO_TRUSTED_ORIGINS;
  t.after(() => {
    if (previous === undefined) delete process.env.YINGZAO_TRUSTED_ORIGINS;
    else process.env.YINGZAO_TRUSTED_ORIGINS = previous;
  });
  process.env.YINGZAO_TRUSTED_ORIGINS = "http://yingzao.me:3000, https://studio.example";
  for (const headers of [
    { origin: "http://yingzao.me:3000", host: "yingzao.me:3000" },
    { referer: "http://yingzao.me:3000/prompts/combinations", host: "yingzao.me:3000" },
    { origin: "https://studio.example", host: "studio.example" },
  ] as Record<string, string>[]) assert.doesNotThrow(() => assertTrustedMutationRequest(jsonRequest(headers), { contentType: "json" }));
  for (const headers of [
    { origin: "http://unknown.example:3000", host: "unknown.example:3000" },
    { origin: "http://yingzao.me:3001", host: "yingzao.me:3001" },
    { origin: "https://yingzao.me:3000", host: "yingzao.me:3000" },
    { origin: "http://yingzao.me:3000", host: "127.0.0.1:3000" },
    { origin: "http://yingzao.me:3000", "x-forwarded-host": "yingzao.me:3000" },
    { origin: "https://malicious.example", host: "yingzao.me:3000", referer: "http://yingzao.me:3000/prompts" },
  ] as Record<string, string>[]) assert.throws(() => assertTrustedMutationRequest(jsonRequest(headers), { contentType: "json" }), isPolicyError(403, "untrusted_origin"));
  process.env.YINGZAO_TRUSTED_ORIGINS = "*, http://yingzao.me:3000/path, invalid";
  assert.throws(() => assertTrustedMutationRequest(jsonRequest({ origin: "http://yingzao.me:3000", host: "yingzao.me:3000" }), { contentType: "json" }), isPolicyError(403, "untrusted_origin"));
});

test("extension origins require the explicit extension policy", () => {
  assert.throws(
    () => assertTrustedMutationRequest(jsonRequest({ origin: extensionOrigin }), { contentType: "json" }),
    isPolicyError(403, "untrusted_origin"),
  );
  assert.doesNotThrow(() => assertTrustedMutationRequest(
    jsonRequest({ origin: extensionOrigin }),
    { source: "same-origin-or-extension", contentType: "json" },
  ));
  assert.throws(
    () => assertTrustedMutationRequest(jsonRequest({ origin: "chrome-extension://invalid" }), { source: "same-origin-or-extension", contentType: "json" }),
    isPolicyError(403, "untrusted_origin"),
  );
});

test("bearer capability mode requires a non-empty Bearer credential without trusting source headers", () => {
  assert.throws(
    () => assertTrustedMutationRequest(jsonRequest(), { source: "bearer-capability", contentType: "json" }),
    isPolicyError(401, "missing_capability"),
  );
  assert.throws(
    () => assertTrustedMutationRequest(jsonRequest({ authorization: "Bearer   " }), { source: "bearer-capability", contentType: "json" }),
    isPolicyError(401, "missing_capability"),
  );
  assert.doesNotThrow(() => assertTrustedMutationRequest(
    jsonRequest({ authorization: "Bearer capability-token", origin: "https://malicious.example" }),
    { source: "bearer-capability", contentType: "json" },
  ));
});

test("content policies distinguish JSON, multipart with a boundary, and bodyless requests", () => {
  assert.throws(
    () => assertTrustedMutationRequest(new Request("http://localhost:3000/api/prompts", {
      method: "POST",
      headers: { origin: "http://localhost:3000", "content-type": "text/plain" },
      body: "{}",
    }), { contentType: "json" }),
    isPolicyError(415, "unsupported_media_type"),
  );

  const form = new FormData();
  form.set("file", new File(["x"], "x.png", { type: "image/png" }));
  assert.doesNotThrow(() => assertTrustedMutationRequest(new Request("http://localhost:3000/api/upload", {
    method: "POST",
    headers: { origin: "http://localhost:3000" },
    body: form,
  }), { contentType: "multipart" }));
  assert.throws(
    () => assertTrustedMutationRequest(new Request("http://localhost:3000/api/upload", {
      method: "POST",
      headers: { origin: "http://localhost:3000", "content-type": "multipart/form-data" },
      body: "x",
    }), { contentType: "multipart" }),
    isPolicyError(415, "unsupported_media_type"),
  );

  assert.doesNotThrow(() => assertTrustedMutationRequest(new Request("http://localhost:3000/api/action", {
    method: "DELETE",
    headers: { origin: "http://localhost:3000" },
  }), { contentType: "none" }));
  assert.throws(
    () => assertTrustedMutationRequest(new Request("http://localhost:3000/api/action", {
      method: "POST",
      headers: { origin: "http://localhost:3000", "content-type": "application/json" },
      body: "{}",
    }), { contentType: "none" }),
    isPolicyError(415, "unsupported_media_type"),
  );
});

test("bodyless policy accepts a framework-provided empty stream without a body declaration", () => {
  const emptyBody = new ReadableStream({
    start(controller) {
      controller.close();
    },
  });
  const request = new Request("http://localhost:3000/api/action", {
    method: "DELETE",
    headers: { origin: "http://localhost:3000" },
    body: emptyBody,
    duplex: "half",
  } as RequestInit & { duplex: "half" });

  assert.doesNotThrow(() => assertTrustedMutationRequest(request, { contentType: "none" }));
});

test("bodyless policy rejects a declared non-empty request body without a content type", () => {
  const request = new Request("http://localhost:3000/api/action", {
    method: "DELETE",
    headers: { origin: "http://localhost:3000", "content-length": "2" },
  });

  assert.throws(
    () => assertTrustedMutationRequest(request, { contentType: "none" }),
    isPolicyError(415, "unsupported_media_type"),
  );
});
