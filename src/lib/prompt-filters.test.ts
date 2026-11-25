import assert from "node:assert/strict";
import test from "node:test";
import type { Prompt } from "./prompts";
import { filterPrompts } from "./prompt-filters";
import { toPromptSummary } from "./prompt-summary";

function makePrompt(overrides: Partial<Prompt>): Prompt {
  return {
    id: "prompt-1",
    isFavorite: false,
    title: "雨后城市",
    category: "城市摄影",
    tags: ["夜景", "反射"],
    status: "draft",
    mediaType: "image",
    parameters: { aspectRatio: "16:9", styleHint: "电影感" },
    generation: { kind: "image", mode: "generate", settings: { count: 1, referenceAssets: [] } },
    positive: "雨后的街道与霓虹反射",
    negative: "",
    sourceText: "",
    source: "",
    note: "",
    example: { kind: "gradient", theme: "neon", caption: "" },
    results: [],
    projectIds: [],
    createdAt: "2026-07-30T08:00:00.000Z",
    updatedAt: "2026-07-31T08:00:00.000Z",
    versions: [],
    ...overrides,
  };
}

const prompts = [
  makePrompt({ id: "city", title: "雨后城市", category: "城市摄影", tags: ["夜景", "反射"] }),
  makePrompt({ id: "landscape", isFavorite: true, title: "宋画晨雾", category: "传统艺术", tags: ["山水", "水墨"], status: "published", model: "Midjourney v7", positive: "宋代山水长卷", mediaType: "video", generation: { kind: "video", mode: "text-to-video", settings: { durationSec: 5, referenceAssetIds: [] } } }),
];

test("filterPrompts combines query, category, tag, status, and media type", () => {
  const result = filterPrompts(prompts, {
    query: "宋代",
    category: "传统艺术",
    tag: "水墨",
    status: "published",
    mediaType: "video",
    favorite: "全部",
  });

  assert.deepEqual(result.map((prompt) => prompt.id), ["landscape"]);
});

test("filterPrompts treats every 全部 value as unrestricted", () => {
  const result = filterPrompts(prompts, {
    query: "",
    category: "全部",
    tag: "全部",
    status: "全部",
    mediaType: "全部",
    favorite: "全部",
  });

  assert.deepEqual(result.map((prompt) => prompt.id), ["city", "landscape"]);
});

test("filterPrompts can show only favorites", () => {
  const result = filterPrompts(prompts, {
    query: "",
    category: "全部",
    tag: "全部",
    status: "全部",
    mediaType: "全部",
    favorite: "已收藏",
  });

  assert.deepEqual(result.map((prompt) => prompt.id), ["landscape"]);
});

test("list summaries retain full current-text search and only the selected preview", () => {
  const prompt = makePrompt({ positive: "lighting", positiveZh: "柔和侧逆光", sourceText: "采集原文", versions: [{ id: "old", savedAt: "2026-08-01", positive: "旧正文", negative: "", note: "" }], results: [
    { id: "image", kind: "image", file: { fileName: "image.png", mimeType: "image/png", byteSize: 4000 }, createdAt: "2026-08-01" },
    { id: "video", kind: "video", url: "/video.mp4", createdAt: "2026-08-02" },
  ] });
  const summary = toPromptSummary(prompt);
  assert.equal(summary.resultCount, 2);
  assert.equal(summary.preview?.url, "/api/prompts/prompt-1/results/image/file");
  for (const key of ["versions", "results", "sourceText", "generation"]) assert.equal(key in summary, false);
  for (const query of ["逆光", "LIGHTING", "反射", "城市", "旧正文"]) {
    const filters = { query, category: "全部", tag: "全部", status: "全部", mediaType: "全部", favorite: "全部" } as const;
    assert.deepEqual(filterPrompts([summary], filters).map(p => p.id), filterPrompts([prompt], filters).map(p => p.id));
  }
  const downloaded = toPromptSummary(makePrompt({}), { id: "source", kind: "image", status: "ready", width: 600, height: 1200, createdAt: "2026-08-01" });
  assert.deepEqual(downloaded.preview, { url: "/api/assets/source/file", origin: "downloaded", isPortrait: true });
});
