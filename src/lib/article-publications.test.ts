import assert from "node:assert/strict";
import { access, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { addArticleImages, createArticle, updateArticle } from "./articles";
import * as ArticlePublications from "./article-publications";
import {
  ArticlePublicationAuthorizationError,
  ArticlePublicationValidationError,
  authorizeArticlePublication,
  getArticlePublication,
  prepareDouyinPublication,
  prepareXiaohongshuPublication,
  updateArticlePublicationState,
} from "./article-publications";

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "yingzao-article-publications-"));
  return {
    root,
    articlesStoragePath: join(root, "articles.json"),
    publicationsStoragePath: join(root, "article-publications.json"),
    mediaRoot: join(root, "media"),
  };
}

const carouselInput = {
  type: "carousel" as const,
  title: "从灵感到视觉系统",
  summary: "发布摘要",
  sourceUrl: "https://example.com/source",
  body: "",
  caption: "第一段\n\n第二段",
  status: "draft" as const,
};

test("prepares an immutable Xiaohongshu image-note snapshot with owned media", async () => {
  const paths = await fixture();
  try {
    const article = await createArticle(carouselInput, {
      storagePath: paths.articlesStoragePath,
      idFactory: () => "article-a",
      now: () => "2026-08-19T08:00:00.000Z",
    });
    await addArticleImages(article.id, [
      { name: "one.png", type: "image/png", bytes: new Uint8Array([1, 2, 3]) },
      { name: "two.jpg", type: "image/jpeg", bytes: new Uint8Array([4, 5]) },
    ], {
      storagePath: paths.articlesStoragePath,
      mediaRoot: paths.mediaRoot,
      imageIdFactory: (() => {
        const ids = ["image-a", "image-b"];
        return () => ids.shift() || "missing";
      })(),
      now: () => "2026-08-19T08:01:00.000Z",
    });
    await updateArticle(article.id, { ...carouselInput, status: "completed" }, {
      storagePath: paths.articlesStoragePath,
      now: () => "2026-08-19T08:02:00.000Z",
    });

    const prepared = await prepareXiaohongshuPublication(article.id, {
      ...paths,
      idFactory: () => "publication-a",
      tokenFactory: () => "secret-token",
      now: () => "2026-08-19T08:03:00.000Z",
    });

    assert.equal(prepared.publication.mode, "image");
    assert.equal(prepared.publication.payload.text, carouselInput.caption);
    assert.equal(prepared.publication.payload.sourceUrl, "");
    assert.deepEqual(prepared.publication.payload.images.map((image) => image.id), ["image-a", "image-b"]);
    assert.equal(prepared.handoffToken, "secret-token");
    assert.deepEqual(
      [...await readFile(join(paths.mediaRoot, "generated", "article-publications", "publication-a", "image-a.png"))],
      [1, 2, 3],
    );

    const authorized = await authorizeArticlePublication("publication-a", "secret-token", {
      ...paths,
      now: () => "2026-08-19T08:04:00.000Z",
    });
    assert.equal(authorized.id, "publication-a");
    await assert.rejects(
      authorizeArticlePublication("publication-a", "wrong-token", paths),
      (error) => error instanceof ArticlePublicationAuthorizationError,
    );
  } finally {
    await rm(paths.root, { recursive: true, force: true });
  }
});

test("reuses the same content snapshot while rotating the handoff token", async () => {
  const paths = await fixture();
  try {
    const article = await createArticle({
      type: "article",
      title: "一篇长文",
      summary: "",
      sourceUrl: "",
      body: "长文正文",
      caption: "",
      status: "completed",
    }, {
      storagePath: paths.articlesStoragePath,
      idFactory: () => "article-a",
      now: () => "2026-08-19T08:00:00.000Z",
    });
    const tokens = ["first-token", "second-token"];
    const ids = ["publication-a", "publication-b"];
    const options = {
      ...paths,
      idFactory: () => ids.shift() || "publication-c",
      tokenFactory: () => tokens.shift() || "third-token",
    };

    const first = await prepareXiaohongshuPublication(article.id, {
      ...options,
      now: () => "2026-08-19T08:01:00.000Z",
    });
    const second = await prepareXiaohongshuPublication(article.id, {
      ...options,
      now: () => "2026-08-19T08:02:00.000Z",
    });

    assert.equal(first.publication.id, "publication-a");
    assert.equal(second.publication.id, "publication-a");
    assert.equal(second.handoffToken, "second-token");
    assert.equal(second.publication.mode, "long-form");
    await assert.rejects(
      authorizeArticlePublication("publication-a", "first-token", paths),
      (error) => error instanceof ArticlePublicationAuthorizationError,
    );
    assert.equal((await getArticlePublication("publication-b", paths.publicationsStoragePath)), undefined);
  } finally {
    await rm(paths.root, { recursive: true, force: true });
  }
});

test("rejects drafts and only accepts forward handoff states", async () => {
  const paths = await fixture();
  try {
    const draft = await createArticle({ ...carouselInput, title: "未完成文章" }, {
      storagePath: paths.articlesStoragePath,
      idFactory: () => "article-draft",
    });
    await assert.rejects(
      prepareXiaohongshuPublication(draft.id, paths),
      (error) => error instanceof ArticlePublicationValidationError && /完成/.test(error.message),
    );

    const article = await createArticle({
      type: "article",
      title: "完成文章",
      summary: "",
      sourceUrl: "",
      body: "正文",
      caption: "",
      status: "completed",
    }, {
      storagePath: paths.articlesStoragePath,
      idFactory: () => "article-a",
    });
    const prepared = await prepareXiaohongshuPublication(article.id, {
      ...paths,
      idFactory: () => "publication-a",
      tokenFactory: () => "secret-token",
    });
    const opening = await updateArticlePublicationState(prepared.publication.id, "opening", "", {
      ...paths,
      now: () => "2026-08-19T08:01:00.000Z",
    });
    const filling = await updateArticlePublicationState(prepared.publication.id, "filling", "", {
      ...paths,
      now: () => "2026-08-19T08:02:00.000Z",
    });
    const pending = await updateArticlePublicationState(prepared.publication.id, "awaiting-confirmation", "", {
      ...paths,
      now: () => "2026-08-19T08:03:00.000Z",
    });
    assert.equal(opening?.state, "opening");
    assert.equal(filling?.state, "filling");
    assert.equal(pending?.state, "awaiting-confirmation");
    await assert.rejects(
      updateArticlePublicationState(prepared.publication.id, "prepared", "", paths),
      (error) => error instanceof ArticlePublicationValidationError,
    );
  } finally {
    await rm(paths.root, { recursive: true, force: true });
  }
});

test("rejects article image formats that the Xiaohongshu web publisher does not accept", async () => {
  const paths = await fixture();
  try {
    const article = await createArticle({ ...carouselInput, title: "不支持的图片", status: "draft" }, {
      storagePath: paths.articlesStoragePath,
      idFactory: () => "article-gif",
    });
    await addArticleImages(article.id, [
      { name: "animated.gif", type: "image/gif", bytes: new Uint8Array([1, 2, 3]) },
    ], {
      storagePath: paths.articlesStoragePath,
      mediaRoot: paths.mediaRoot,
      imageIdFactory: () => "image-gif",
    });
    await updateArticle(article.id, { ...carouselInput, title: "不支持的图片", status: "completed" }, {
      storagePath: paths.articlesStoragePath,
    });
    await assert.rejects(
      prepareXiaohongshuPublication(article.id, paths),
      (error) => error instanceof ArticlePublicationValidationError && /JPEG、PNG 或 WebP/.test(error.message),
    );
  } finally {
    await rm(paths.root, { recursive: true, force: true });
  }
});

test("prepares a Douyin image publication independently from the Xiaohongshu snapshot", async () => {
  const paths = await fixture();
  try {
    const article = await createArticle({ ...carouselInput, status: "draft" }, {
      storagePath: paths.articlesStoragePath,
      idFactory: () => "article-douyin",
    });
    await addArticleImages(article.id, [
      { name: "cover.png", type: "image/png", bytes: new Uint8Array([8, 6, 8]) },
    ], {
      storagePath: paths.articlesStoragePath,
      mediaRoot: paths.mediaRoot,
      imageIdFactory: () => "image-douyin",
    });
    await updateArticle(article.id, { ...carouselInput, status: "completed" }, {
      storagePath: paths.articlesStoragePath,
    });
    const ids = ["publication-xhs", "publication-douyin"];
    const options = {
      ...paths,
      idFactory: () => ids.shift() || "publication-extra",
      tokenFactory: () => "secret-token",
    };

    const xiaohongshu = await prepareXiaohongshuPublication(article.id, options);
    const douyin = await prepareDouyinPublication(article.id, options);

    assert.equal(xiaohongshu.publication.platform, "xiaohongshu");
    assert.equal(douyin.publication.platform, "douyin");
    assert.equal(douyin.publication.id, "publication-douyin");
    assert.equal(douyin.publication.mode, "image");
    assert.equal(douyin.publication.payload.text, carouselInput.caption);
    assert.deepEqual(
      [...await readFile(join(paths.mediaRoot, "generated", "article-publications", "publication-douyin", "image-douyin.png"))],
      [8, 6, 8],
    );
  } finally {
    await rm(paths.root, { recursive: true, force: true });
  }
});

test("rejects text-only articles before preparing a Douyin publication", async () => {
  const paths = await fixture();
  try {
    const article = await createArticle({
      type: "article",
      title: "没有图片",
      summary: "",
      sourceUrl: "",
      body: "正文",
      caption: "",
      status: "completed",
    }, {
      storagePath: paths.articlesStoragePath,
      idFactory: () => "article-text-only",
    });

    await assert.rejects(
      prepareDouyinPublication(article.id, paths),
      (error) => error instanceof ArticlePublicationValidationError && /至少一张图片/.test(error.message),
    );
  } finally {
    await rm(paths.root, { recursive: true, force: true });
  }
});

test("removes article publication snapshots older than 72 hours without touching source media", async () => {
  const paths = await fixture();
  try {
    const article = await createArticle({ ...carouselInput, status: "draft" }, {
      storagePath: paths.articlesStoragePath,
      idFactory: () => "article-retention",
    });
    await addArticleImages(article.id, [
      { name: "cover.png", type: "image/png", bytes: new Uint8Array([7, 2, 7]) },
    ], {
      storagePath: paths.articlesStoragePath,
      mediaRoot: paths.mediaRoot,
      imageIdFactory: () => "image-retention",
    });
    await updateArticle(article.id, { ...carouselInput, status: "completed" }, {
      storagePath: paths.articlesStoragePath,
    });
    const ids = ["publication-expired", "publication-boundary"];
    const options = {
      ...paths,
      idFactory: () => ids.shift() || "publication-extra",
      tokenFactory: () => "retention-token",
    };
    await prepareXiaohongshuPublication(article.id, {
      ...options,
      now: () => "2026-08-31T23:59:59.999Z",
    });
    await prepareDouyinPublication(article.id, {
      ...options,
      now: () => "2026-09-01T00:00:00.000Z",
    });

    const cleanup = Reflect.get(ArticlePublications, "cleanupExpiredArticlePublications");
    assert.equal(typeof cleanup, "function");
    const result = await cleanup({ ...paths, now: () => "2026-09-04T00:00:00.000Z" });

    assert.deepEqual(result, { removed: 1 });
    assert.equal(await getArticlePublication("publication-expired", paths.publicationsStoragePath), undefined);
    assert.equal((await getArticlePublication("publication-boundary", paths.publicationsStoragePath))?.id, "publication-boundary");
    await assert.rejects(access(join(paths.mediaRoot, "generated", "article-publications", "publication-expired")), /ENOENT/);
    await access(join(paths.mediaRoot, "generated", "article-publications", "publication-boundary", "image-retention.png"));
    await access(join(paths.mediaRoot, "generated", "articles", article.id, "image-retention.png"));
    assert.deepEqual(await cleanup({ ...paths, now: () => "2026-09-04T00:00:00.000Z" }), { removed: 0 });
  } finally {
    await rm(paths.root, { recursive: true, force: true });
  }
});
