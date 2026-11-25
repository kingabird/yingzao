import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  ArticleValidationError,
  addArticleImages,
  articleFolderPath,
  createArticle,
  deleteArticle,
  getArticleById,
  listArticles,
  removeArticleImage,
  reorderArticleImages,
  updateArticle,
} from "./articles";

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "yingzao-articles-"));
  return { root, storagePath: join(root, "articles.json"), mediaRoot: join(root, "media") };
}

const normalArticle = {
  type: "article" as const,
  title: "从灵感到系统",
  summary: "一篇带图片的长文。",
  sourceUrl: "https://example.com/articles/design-system",
  body: "第一段\n\n第二段",
  caption: "",
  status: "draft" as const,
};

test("creates and updates local article records with a stable article href", async () => {
  const { root, storagePath } = await fixture();
  try {
    const created = await createArticle(normalArticle, { storagePath, idFactory: () => "article-a", now: () => "2026-08-13T10:00:00.000Z" });
    assert.deepEqual(created, {
      id: "article-a", href: "/wechat/articles/article-a", ...normalArticle, writingPrompt: "", images: [], createdAt: "2026-08-13T10:00:00.000Z", updatedAt: "2026-08-13T10:00:00.000Z",
    });
    const updated = await updateArticle(created.id, { ...normalArticle, title: "从灵感到视觉系统", status: "completed" }, { storagePath, now: () => "2026-08-13T11:00:00.000Z" });
    assert.equal(updated?.title, "从灵感到视觉系统");
    assert.equal(updated?.status, "completed");
    assert.equal(updated?.sourceUrl, normalArticle.sourceUrl);
    assert.equal((await listArticles(storagePath))[0]?.id, created.id);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("accepts only HTTP or HTTPS article source URLs", async () => {
  const { root, storagePath } = await fixture();
  try {
    await assert.rejects(
      createArticle({ ...normalArticle, sourceUrl: "file:///tmp/article" }, { storagePath }),
      (error) => error instanceof ArticleValidationError && /HTTP/.test(error.message),
    );
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("hydrates legacy records without rewriting them and upgrades with a backup on first write", async () => {
  const { root, storagePath } = await fixture();
  try {
    const legacy = {
      id: "legacy-a",
      href: "/wechat/articles/legacy-a",
      type: "article",
      title: "旧文章",
      summary: "",
      body: "正文",
      caption: "",
      status: "draft",
      images: [],
      createdAt: "2026-08-13T10:00:00.000Z",
      updatedAt: "2026-08-13T10:00:00.000Z",
    };
    const legacyText = `${JSON.stringify({ articles: [legacy] }, null, 2)}\n`;
    await writeFile(storagePath, legacyText, "utf8");
    const [hydrated] = await listArticles(storagePath);
    assert.equal(hydrated?.sourceUrl, "");
    assert.equal(hydrated?.writingPrompt, "");
    assert.equal(await readFile(storagePath, "utf8"), legacyText);

    await updateArticle(legacy.id, {
      ...normalArticle,
      title: "升级后的旧文章",
      sourceUrl: "",
    }, { storagePath, now: () => "2026-08-13T11:00:00.000Z" });

    const upgraded = JSON.parse(await readFile(storagePath, "utf8"));
    assert.equal(upgraded.schemaVersion, 1);
    assert.equal(upgraded.revision, 1);
    assert.equal(upgraded.articles[0].title, "升级后的旧文章");
    const backups = await readdir(`${storagePath}.backups`);
    assert.equal(backups.length, 1);
    assert.equal(await readFile(join(`${storagePath}.backups`, backups[0]), "utf8"), legacyText);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("stores an editable writing prompt separately from carousel publishable copy", async () => {
  const { root, storagePath } = await fixture();
  try {
    const created = await createArticle({
      ...normalArticle,
      type: "carousel",
      body: "",
      caption: "最终轮播说明",
      writingPrompt: "  只描述图片中可以确认的信息。  ",
    }, { storagePath, idFactory: () => "carousel-prompt" });

    assert.equal(created.writingPrompt, "只描述图片中可以确认的信息。");
    assert.equal(created.caption, "最终轮播说明");
    assert.equal((await getArticleById(created.id, storagePath))?.writingPrompt, "只描述图片中可以确认的信息。");
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("requires carousel images and a caption before a record can be marked completed", async () => {
  const { root, storagePath } = await fixture();
  try {
    const carousel = await createArticle({ ...normalArticle, type: "carousel", body: "", caption: "" }, { storagePath, idFactory: () => "carousel-a" });
    await assert.rejects(updateArticle(carousel.id, { ...carousel, status: "completed" }, { storagePath }), (error) => error instanceof ArticleValidationError && /轮播文章/.test(error.message));
    const normal = await createArticle({ ...normalArticle, body: "" }, { storagePath, idFactory: () => "normal-a" });
    await assert.rejects(updateArticle(normal.id, { ...normal, status: "completed" }, { storagePath }), (error) => error instanceof ArticleValidationError && /正文/.test(error.message));
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("stores and deletes only article-owned image files", async () => {
  const { root, storagePath, mediaRoot } = await fixture();
  try {
    const article = await createArticle(normalArticle, { storagePath, idFactory: () => "article-a" });
    const [image] = await addArticleImages(article.id, [{ name: "cover.png", type: "image/png", bytes: new Uint8Array([1, 2, 3]) }], { storagePath, mediaRoot, imageIdFactory: () => "image-a" });
    assert.equal(image.fileName, "image-a.png");
    assert.deepEqual([...await readFile(join(mediaRoot, "generated", "articles", article.id, image.fileName))], [1, 2, 3]);
    await removeArticleImage(article.id, image.id, { storagePath, mediaRoot });
    assert.equal((await getArticleById(article.id, storagePath))?.images.length, 0);
    await assert.rejects(readFile(join(mediaRoot, "generated", "articles", article.id, image.fileName)), /ENOENT/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("resolves an article-owned media folder without accepting path traversal", () => {
  assert.equal(
    articleFolderPath("article-a", "/tmp/yingzao-media"),
    "/tmp/yingzao-media/generated/articles/article-a",
  );
  assert.throws(() => articleFolderPath("../outside", "/tmp/yingzao-media"), ArticleValidationError);
});

test("reorders every article image without changing its identity or file metadata", async () => {
  const { root, storagePath, mediaRoot } = await fixture();
  try {
    const article = await createArticle(normalArticle, { storagePath, idFactory: () => "article-a" });
    const imageIds = ["image-a", "image-b", "image-c"];
    await addArticleImages(article.id, [
      { name: "a.png", type: "image/png", bytes: new Uint8Array([1]) },
      { name: "b.png", type: "image/png", bytes: new Uint8Array([2]) },
      { name: "c.png", type: "image/png", bytes: new Uint8Array([3]) },
    ], { storagePath, mediaRoot, imageIdFactory: () => imageIds.shift() ?? "unexpected" });

    const reordered = await reorderArticleImages(article.id, ["image-c", "image-a", "image-b"], { storagePath, mediaRoot, now: () => "2026-08-20T05:00:00.000Z" });
    assert.deepEqual(reordered?.images.map(({ id, sequence, fileName }) => ({ id, sequence, fileName })), [
      { id: "image-c", sequence: 1, fileName: "image-c.png" },
      { id: "image-a", sequence: 2, fileName: "image-a.png" },
      { id: "image-b", sequence: 3, fileName: "image-b.png" },
    ]);
    assert.equal(reordered?.updatedAt, "2026-08-20T05:00:00.000Z");

    await assert.rejects(
      reorderArticleImages(article.id, ["image-a", "image-a", "image-c"], { storagePath, mediaRoot }),
      (error) => error instanceof ArticleValidationError,
    );
    await assert.rejects(
      reorderArticleImages(article.id, ["image-a", "image-b"], { storagePath, mediaRoot }),
      (error) => error instanceof ArticleValidationError,
    );
    assert.deepEqual((await getArticleById(article.id, storagePath))?.images.map((image) => image.id), ["image-c", "image-a", "image-b"]);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("deleting an article removes its owned media directory and rejects unsupported images", async () => {
  const { root, storagePath, mediaRoot } = await fixture();
  try {
    const article = await createArticle(normalArticle, { storagePath, idFactory: () => "article-a" });
    await assert.rejects(addArticleImages(article.id, [{ name: "note.txt", type: "text/plain", bytes: new Uint8Array([1]) }], { storagePath, mediaRoot }), /仅支持/);
    await addArticleImages(article.id, [{ name: "cover.png", type: "image/png", bytes: new Uint8Array([1]) }], { storagePath, mediaRoot, imageIdFactory: () => "image-a" });
    assert.equal(await deleteArticle(article.id, { storagePath, mediaRoot }), true);
    assert.equal(await getArticleById(article.id, storagePath), undefined);
    await assert.rejects(readFile(join(mediaRoot, "generated", "articles", article.id, "image-a.png")), /ENOENT/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
