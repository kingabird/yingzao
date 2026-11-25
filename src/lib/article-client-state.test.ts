import assert from "node:assert/strict";
import test from "node:test";
import type { Article } from "./articles";
import {
  articleImageDragOffset,
  articleClientSelection,
  moveArticleImage,
  removeArticleFromLibrary,
  upsertArticleInLibrary,
} from "./article-client-state";

function article(id: string, patch: Partial<Article> = {}): Article {
  return {
    id,
    href: `/wechat/articles/${id}`,
    type: "article",
    title: `文章 ${id}`,
    summary: "",
    sourceUrl: "",
    body: "正文",
    caption: "",
    writingPrompt: "",
    status: "draft",
    images: [],
    createdAt: "2026-08-19T00:00:00.000Z",
    updatedAt: "2026-08-19T00:00:00.000Z",
    ...patch,
  };
}

test("article client selection combines ordering, type, and query", () => {
  const records = [
    article("old", { title: "旧文章", updatedAt: "2026-08-18T00:00:00.000Z" }),
    article("carousel", { type: "carousel", title: "通勤图文", updatedAt: "2026-08-19T02:00:00.000Z" }),
    article("new", { title: "通勤文章", updatedAt: "2026-08-19T03:00:00.000Z" }),
  ];

  assert.deepEqual(articleClientSelection(records, "all", "通勤").map((item) => item.id), ["new", "carousel"]);
  assert.deepEqual(articleClientSelection(records, "carousel", "通勤").map((item) => item.id), ["carousel"]);
  assert.deepEqual(articleClientSelection(records, "article", "图文"), []);
});

test("article library upsert replaces one record without mutating the prior list", () => {
  const original = [article("a"), article("b")];
  const updated = article("b", { title: "更新后的 B" });
  const next = upsertArticleInLibrary(original, updated);

  assert.deepEqual(next.map((item) => item.id), ["b", "a"]);
  assert.equal(next[0]?.title, "更新后的 B");
  assert.deepEqual(original.map((item) => item.title), ["文章 a", "文章 b"]);
});

test("article library deletion removes one record without mutating the prior list", () => {
  const original = [article("a"), article("b")];
  const next = removeArticleFromLibrary(original, "a");

  assert.deepEqual(next.map((item) => item.id), ["b"]);
  assert.deepEqual(original.map((item) => item.id), ["a", "b"]);
});

test("moving an article image inserts it at the target position and resequences a new list", () => {
  const images: Article["images"] = ["a", "b", "c"].map((id, index) => ({
    id,
    fileName: `${id}.png`,
    mimeType: "image/png",
    byteSize: index + 1,
    sequence: index + 1,
    createdAt: "2026-08-20T00:00:00.000Z",
  }));
  const moved = moveArticleImage(images, "a", "c");

  assert.deepEqual(moved.map(({ id, sequence }) => ({ id, sequence })), [
    { id: "b", sequence: 1 },
    { id: "c", sequence: 2 },
    { id: "a", sequence: 3 },
  ]);
  assert.deepEqual(images.map(({ id, sequence }) => ({ id, sequence })), [
    { id: "a", sequence: 1 },
    { id: "b", sequence: 2 },
    { id: "c", sequence: 3 },
  ]);
  assert.equal(moveArticleImage(images, "missing", "b"), images);
});

test("article image drag offset follows the pointer from its starting position", () => {
  assert.deepEqual(articleImageDragOffset(352, 500, 477, 456), { x: 125, y: -44 });
});
