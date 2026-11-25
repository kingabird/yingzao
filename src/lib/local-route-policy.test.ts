import assert from "node:assert/strict";
import test from "node:test";
import { POST as createArticle } from "@/app/api/articles/route";
import { POST as addArticleImages } from "@/app/api/articles/[id]/images/route";
import { POST as prepareArticlePublication } from "@/app/api/articles/[id]/publications/xiaohongshu/route";
import { POST as createDigitalAsset } from "@/app/api/digital-assets/route";
import { POST as createPrompt } from "@/app/api/prompts/route";
import { POST as createPoseAsset } from "@/app/api/pose-assets/route";
import { POST as createVideoProject } from "@/app/api/video-projects/route";
import { DELETE as deleteAsset } from "@/app/api/assets/[id]/route";
import { DELETE as deleteCapture } from "@/app/api/captures/[id]/route";
import { POST as organizeCapture } from "@/app/api/captures/[id]/organize/route";
import { POST as createCapture } from "@/app/api/captures/route";
import { POST as createMediaDownload } from "@/app/api/media/downloads/route";
import { POST as dispatchToCodex } from "@/app/api/codex-bridge/dispatch/route";
import { trustedRequest } from "./test-request";

const routeCases = [
  ["article", createArticle, "/api/articles"],
  ["digital asset", createDigitalAsset, "/api/digital-assets"],
  ["pose asset", createPoseAsset, "/api/pose-assets"],
  ["prompt", createPrompt, "/api/prompts"],
  ["video project", createVideoProject, "/api/video-projects"],
  ["Codex image bridge", dispatchToCodex, "/api/codex-bridge/dispatch"],
] as const;

for (const [label, handler, path] of routeCases) {
  test(`${label} mutations reject requests without a trusted browser source`, async () => {
    const response = await handler(new Request(`http://127.0.0.1:3000${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    }));

    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), {
      error: "不允许从这个来源修改映造数据",
      code: "untrusted_origin",
    });
  });

  test(`${label} mutations reject non-JSON request bodies`, async () => {
    const response = await handler(trustedRequest(path, {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: "{}",
    }));

    assert.equal(response.status, 415);
    assert.deepEqual(await response.json(), {
      error: "请求内容类型不受支持",
      code: "unsupported_media_type",
    });
  });
}

test("multipart routes reject an untrusted source before parsing form data", async () => {
  const response = await addArticleImages(new Request("http://127.0.0.1:3000/api/articles/article-1/images", {
    method: "POST",
    body: new FormData(),
  }), { params: Promise.resolve({ id: "article-1" }) });

  assert.equal(response.status, 403);
  assert.equal((await response.json()).code, "untrusted_origin");
});

test("bodyless routes reject an unexpected request body", async () => {
  const response = await prepareArticlePublication(trustedRequest("/api/articles/article-1/publications/xiaohongshu", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}",
  }), { params: Promise.resolve({ id: "article-1" }) });

  assert.equal(response.status, 415);
  assert.equal((await response.json()).code, "unsupported_media_type");
});

test("extension mutations retain CORS headers on structured policy failures", async () => {
  const origin = "chrome-extension://abcdefghijklmnopabcdefghijklmnop";
  for (const [handler, path] of [
    [createCapture, "/api/captures"],
    [createMediaDownload, "/api/media/downloads"],
  ] as const) {
    const response = await handler(new Request(`http://127.0.0.1:3000${path}`, {
      method: "POST",
      headers: { origin, "content-type": "text/plain" },
      body: "{}",
    }));
    assert.equal(response.status, 415);
    assert.equal((await response.json()).code, "unsupported_media_type");
    assert.equal(response.headers.get("access-control-allow-origin"), origin);
  }
});

test("page-only capture mutations reject extension or missing sources", async () => {
  const extensionRequest = new Request("http://127.0.0.1:3000/api/captures/capture-1/organize", {
    method: "POST",
    headers: {
      origin: "chrome-extension://abcdefghijklmnopabcdefghijklmnop",
      "content-type": "application/json",
    },
    body: "{}",
  });
  const organizeResponse = await organizeCapture(extensionRequest, { params: Promise.resolve({ id: "capture-1" }) });
  assert.equal(organizeResponse.status, 403);
  assert.equal((await organizeResponse.json()).code, "untrusted_origin");

  const deleteResponse = await deleteCapture(new Request("http://127.0.0.1:3000/api/captures/missing", {
    method: "DELETE",
  }), { params: Promise.resolve({ id: "missing" }) });
  assert.equal(deleteResponse.status, 403);
  assert.equal((await deleteResponse.json()).code, "untrusted_origin");
});

test("asset deletion keeps the explicit extension capability", async () => {
  const response = await deleteAsset(new Request("http://127.0.0.1:3000/api/assets/missing", {
    method: "DELETE",
    headers: { origin: "chrome-extension://abcdefghijklmnopabcdefghijklmnop" },
  }), { params: Promise.resolve({ id: "missing" }) });
  assert.equal(response.status, 404);
  assert.equal((await response.json()).code, "asset_not_found");
});
