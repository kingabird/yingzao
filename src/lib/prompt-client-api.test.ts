import assert from "node:assert/strict";
import test from "node:test";
import type { Prompt, PromptInput } from "./prompts";
import {
  createPromptRecord,
  deletePromptRecord,
  getPromptDetail,
  linkCaptureToPrompt,
  revealPromptImage,
  updatePromptRecord,
  updatePromptArticleLink,
  uploadPromptResult,
  uploadPromptSourceAsset,
} from "./prompt-client-api";

const prompt = {
  id: "prompt / 1",
  title: "测试提示词",
  category: "测试",
  tags: [],
  status: "draft",
  mediaType: "image",
  parameters: {},
  generation: { kind: "image", mode: "generate", settings: { count: 1, referenceAssets: [] } },
  positive: "主体",
  negative: "",
  isFavorite: false,
  sourceText: "",
  source: "",
  note: "",
  example: { kind: "gradient", theme: "ember", caption: "" },
  results: [],
  projectIds: [],
  createdAt: "2026-08-19T00:00:00.000Z",
  updatedAt: "2026-08-19T00:00:00.000Z",
  versions: [],
} as Prompt;

type FetchCall = { input: RequestInfo | URL; init?: RequestInit };

function queueFetcher(responses: Response[], calls: FetchCall[]) {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ input, init });
    const response = responses.shift();
    assert.ok(response, "unexpected fetch call");
    return response;
  }) as typeof fetch;
}

test("prompt detail loads the record and optional ready assets through encoded paths", async () => {
  const calls: FetchCall[] = [];
  const fetcher = queueFetcher([
    Response.json(prompt),
    Response.json({ assets: [{ id: "asset-1", status: "ready", createdAt: "2026-08-19T00:00:00.000Z" }] }),
    Response.json({ poses: [{ id: "pose-1", name: "交叉腿坐姿", variants: [] }] }),
  ], calls);

  const detail = await getPromptDetail(prompt.id, fetcher);

  assert.deepEqual(detail.prompt, prompt);
  assert.equal(detail.assets.length, 1);
  assert.equal(detail.poses.length, 1);
  assert.deepEqual(calls.map((call) => call.input), [
    "/api/prompts/prompt%20%2F%201",
    "/api/prompts/prompt%20%2F%201/assets",
    "/api/pose-assets",
  ]);
  assert.deepEqual(calls.map((call) => call.init), [{ cache: "no-store" }, { cache: "no-store" }, { cache: "no-store" }]);
});

test("prompt updates leave video links to the video association API", async () => {
  const calls: FetchCall[] = [];
  const fetcher = queueFetcher([Response.json(prompt), Response.json(prompt)], calls);
  const input = prompt as unknown as PromptInput;

  await createPromptRecord(input, fetcher);
  await updatePromptRecord(prompt.id, input, fetcher);

  assert.equal(calls[0]?.input, "/api/prompts");
  assert.equal(calls[0]?.init?.method, "POST");
  assert.deepEqual(calls[0]?.init?.headers, { "content-type": "application/json" });
  assert.equal(calls[1]?.input, "/api/prompts/prompt%20%2F%201");
  assert.equal(calls[1]?.init?.method, "PUT");
  assert.equal(calls[1]?.init?.body, JSON.stringify({ ...input, projectIds: undefined }));
});

test("capture linking and image reveal use JSON patch and post endpoints", async () => {
  const calls: FetchCall[] = [];
  const fetcher = queueFetcher([Response.json({}), Response.json({})], calls);

  await linkCaptureToPrompt("capture / 1", prompt.id, fetcher);
  await revealPromptImage(prompt.id, { resultId: "result / 1" }, fetcher);

  assert.equal(calls[0]?.input, "/api/captures/capture%20%2F%201");
  assert.equal(calls[0]?.init?.method, "PATCH");
  assert.equal(calls[0]?.init?.body, JSON.stringify({ promptId: prompt.id }));
  assert.equal(calls[1]?.input, "/api/prompts/prompt%20%2F%201/reveal-image");
  assert.equal(calls[1]?.init?.method, "POST");
  assert.equal(calls[1]?.init?.body, JSON.stringify({ resultId: "result / 1" }));
});

test("article linking uses the dedicated prompt endpoint", async () => {
  const calls: FetchCall[] = [];
  const fetcher = queueFetcher([Response.json({ ...prompt, articleId: "article-1" }), Response.json(prompt)], calls);

  await updatePromptArticleLink(prompt.id, "article-1", fetcher);
  await updatePromptArticleLink(prompt.id, undefined, fetcher);

  assert.deepEqual(calls.map((call) => ({ input: call.input, method: call.init?.method, body: call.init?.body })), [
    { input: "/api/prompts/prompt%20%2F%201/article-link", method: "POST", body: JSON.stringify({ articleId: "article-1" }) },
    { input: "/api/prompts/prompt%20%2F%201/article-link", method: "DELETE", body: JSON.stringify({}) },
  ]);
});

test("source and result uploads leave multipart content type to the browser", async () => {
  const calls: FetchCall[] = [];
  const fetcher = queueFetcher([
    Response.json({ asset: { id: "asset-1" } }),
    Response.json({ prompt, result: { id: "result-1" } }),
  ], calls);
  const file = new File(["image"], "reference.png", { type: "image/png" });

  await uploadPromptSourceAsset(prompt.id, file, fetcher);
  await uploadPromptResult(prompt.id, file, fetcher);

  assert.equal(calls[0]?.input, "/api/prompts/prompt%20%2F%201/assets");
  assert.equal(calls[1]?.input, "/api/prompts/prompt%20%2F%201/results");
  for (const call of calls) {
    assert.equal(call.init?.method, "POST");
    assert.equal(call.init?.headers, undefined);
    assert.ok(call.init?.body instanceof FormData);
    assert.equal((call.init?.body as FormData).get("file"), file);
  }
});

test("prompt deletion accepts its bodyless success response", async () => {
  const calls: FetchCall[] = [];

  await deletePromptRecord(prompt.id, queueFetcher([new Response(null, { status: 204 })], calls));

  assert.deepEqual(calls, [{
    input: "/api/prompts/prompt%20%2F%201",
    init: { method: "DELETE" },
  }]);
});
