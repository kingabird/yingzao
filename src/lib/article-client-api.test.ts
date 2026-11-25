import assert from "node:assert/strict";
import test from "node:test";
import type { Article, ArticleInput } from "./articles";
import * as ArticleClientApi from "./article-client-api";
import {
  createArticleRecord,
  deleteArticleRecord,
  listArticleRecords,
  prepareDouyinPublication,
  prepareXiaohongshuPublication,
  revealArticleFolder,
  reorderArticleImagesRecord,
  updateArticleRecord,
  uploadArticleImages,
} from "./article-client-api";

const article: Article = {
  id: "article / 1",
  href: "/wechat/articles/article%20%2F%201",
  type: "article",
  title: "测试文章",
  summary: "摘要",
  sourceUrl: "",
  body: "正文",
  caption: "",
  writingPrompt: "",
  status: "draft",
  images: [],
  createdAt: "2026-08-19T00:00:00.000Z",
  updatedAt: "2026-08-19T00:00:00.000Z",
};

const draft: ArticleInput = {
  type: article.type,
  title: article.title,
  summary: article.summary,
  sourceUrl: article.sourceUrl,
  body: article.body,
  caption: article.caption,
  status: article.status,
};

type FetchCall = { input: RequestInfo | URL; init?: RequestInit };

function recordingFetcher(response: Response, calls: FetchCall[]) {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ input, init });
    return response.clone();
  }) as typeof fetch;
}

test("article client reads the list response through the typed endpoint", async () => {
  const calls: FetchCall[] = [];
  const records = await listArticleRecords(recordingFetcher(Response.json({ articles: [article] }), calls));

  assert.deepEqual(records, [article]);
  assert.deepEqual(calls, [{ input: "/api/articles", init: { cache: "no-store" } }]);
});

test("article client creates and updates JSON records with encoded identifiers", async () => {
  const calls: FetchCall[] = [];
  const fetcher = recordingFetcher(Response.json(article), calls);

  await createArticleRecord(draft, fetcher);
  await updateArticleRecord(article.id, { ...draft, status: "completed" }, fetcher);

  assert.equal(calls[0]?.input, "/api/articles");
  assert.equal(calls[0]?.init?.method, "POST");
  assert.deepEqual(calls[0]?.init?.headers, { "content-type": "application/json" });
  assert.equal(calls[0]?.init?.body, JSON.stringify(draft));
  assert.equal(calls[1]?.input, "/api/articles/article%20%2F%201");
  assert.equal(calls[1]?.init?.method, "PATCH");
  assert.equal(calls[1]?.init?.body, JSON.stringify({ ...draft, status: "completed" }));
});

test("article image upload leaves the multipart boundary to the browser", async () => {
  const calls: FetchCall[] = [];
  const file = new File(["image"], "cover.png", { type: "image/png" });

  await uploadArticleImages(article.id, [file], recordingFetcher(Response.json({ images: [] }), calls));

  assert.equal(calls[0]?.input, "/api/articles/article%20%2F%201/images");
  assert.equal(calls[0]?.init?.method, "POST");
  assert.equal(calls[0]?.init?.headers, undefined);
  assert.ok(calls[0]?.init?.body instanceof FormData);
  assert.deepEqual((calls[0]?.init?.body as FormData).getAll("files"), [file]);
});

test("article image reorder sends the complete ordered id list as JSON", async () => {
  const calls: FetchCall[] = [];
  await reorderArticleImagesRecord(
    article.id,
    ["image-c", "image-a", "image-b"],
    recordingFetcher(Response.json(article), calls),
  );

  assert.deepEqual(calls, [{
    input: "/api/articles/article%20%2F%201/images",
    init: {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ imageIds: ["image-c", "image-a", "image-b"] }),
    },
  }]);
});

test("article deletion expects a bodyless response", async () => {
  const calls: FetchCall[] = [];
  await deleteArticleRecord(
    article.id,
    recordingFetcher(new Response(null, { status: 204 }), calls),
  );

  assert.deepEqual(calls, [{
    input: "/api/articles/article%20%2F%201",
    init: { method: "DELETE" },
  }]);
});

test("article folder reveal uses a bodyless POST with an encoded identifier", async () => {
  const calls: FetchCall[] = [];
  const result = await revealArticleFolder(
    article.id,
    recordingFetcher(Response.json({ opened: true }), calls),
  );

  assert.deepEqual(result, { opened: true });
  assert.deepEqual(calls, [{
    input: "/api/articles/article%20%2F%201/reveal-folder",
    init: { method: "POST" },
  }]);
});

test("publication preparation uses a bodyless POST and returns the handoff", async () => {
  const calls: FetchCall[] = [];
  const handoff = { publication: { id: "publication-1" }, handoffToken: "secret" };
  const result = await prepareXiaohongshuPublication(
    article.id,
    recordingFetcher(Response.json(handoff), calls),
  );

  assert.deepEqual(result, handoff);
  assert.deepEqual(calls, [{
    input: "/api/articles/article%20%2F%201/publications/xiaohongshu",
    init: { method: "POST" },
  }]);
});

test("Douyin publication preparation uses its platform endpoint", async () => {
  const calls: FetchCall[] = [];
  const handoff = { publication: { id: "publication-douyin" }, handoffToken: "secret" };
  const result = await prepareDouyinPublication(
    article.id,
    recordingFetcher(Response.json(handoff), calls),
  );

  assert.deepEqual(result, handoff);
  assert.deepEqual(calls, [{
    input: "/api/articles/article%20%2F%201/publications/douyin",
    init: { method: "POST" },
  }]);
});

test("article client does not expose WeChat publication preparation", () => {
  assert.equal("prepareWechatPublication" in ArticleClientApi, false);
});
