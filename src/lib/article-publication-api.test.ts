import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { GET as getPublication } from "@/app/api/article-publications/[id]/route";
import { PATCH as patchPublication } from "@/app/api/article-publications/[id]/events/route";
import { GET as getHandoff } from "@/app/api/article-publications/[id]/handoff/route";
import { GET as getPublicationImage, OPTIONS as optionsPublicationImage } from "@/app/api/article-publications/[id]/images/[imageId]/route";
import { POST as prepareDouyinPublication } from "@/app/api/articles/[id]/publications/douyin/route";
import { POST as preparePublication } from "@/app/api/articles/[id]/publications/xiaohongshu/route";
import { addArticleImages, createArticle, updateArticle } from "./articles";
import { trustedRequest } from "./test-request";

test("publication API prepares, authorizes, streams, and advances a Xiaohongshu handoff", async () => {
  const root = await mkdtemp(join(tmpdir(), "yingzao-publication-api-"));
  const previous = {
    articles: process.env.YINGZAO_ARTICLES_PATH,
    publications: process.env.YINGZAO_ARTICLE_PUBLICATIONS_PATH,
    media: process.env.YINGZAO_MEDIA_PATH,
  };
  process.env.YINGZAO_ARTICLES_PATH = join(root, "articles.json");
  process.env.YINGZAO_ARTICLE_PUBLICATIONS_PATH = join(root, "article-publications.json");
  process.env.YINGZAO_MEDIA_PATH = join(root, "media");

  try {
    const input = {
      type: "carousel" as const,
      title: "API 图文",
      summary: "",
      sourceUrl: "",
      body: "",
      caption: "API 正文",
      status: "draft" as const,
    };
    const article = await createArticle(input, { idFactory: () => "article-api" });
    await addArticleImages(article.id, [
      { name: "cover.png", type: "image/png", bytes: new Uint8Array([1, 2, 3]) },
    ], { imageIdFactory: () => "image-api" });
    await updateArticle(article.id, { ...input, status: "completed" });

    const preparedResponse = await preparePublication(trustedRequest(`/api/articles/${article.id}/publications/xiaohongshu`, { method: "POST" }), {
      params: Promise.resolve({ id: article.id }),
    });
    assert.equal(preparedResponse.status, 201);
    const prepared = await preparedResponse.json() as { publication: { id: string }; handoffToken: string };
    const authorization = { authorization: `Bearer ${prepared.handoffToken}` };

    const missingCapability = await patchPublication(new Request("http://localhost/api", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ state: "opening" }),
    }), { params: Promise.resolve({ id: prepared.publication.id }) });
    assert.equal(missingCapability.status, 401);
    assert.equal((await missingCapability.json()).code, "missing_capability");

    const invalidContentType = await patchPublication(new Request("http://localhost/api", {
      method: "PATCH",
      headers: { ...authorization, "content-type": "text/plain" },
      body: JSON.stringify({ state: "opening" }),
    }), { params: Promise.resolve({ id: prepared.publication.id }) });
    assert.equal(invalidContentType.status, 415);
    assert.equal((await invalidContentType.json()).code, "unsupported_media_type");

    const handoffResponse = await getHandoff(new Request("http://localhost/api", { headers: authorization }), {
      params: Promise.resolve({ id: prepared.publication.id }),
    });
    assert.equal(handoffResponse.status, 200);
    assert.equal((await handoffResponse.json()).payload.title, input.title);

    assert.equal(optionsPublicationImage(new Request("http://localhost/api", {
      headers: { origin: "https://creator.xiaohongshu.com" },
    })).headers.get("access-control-allow-origin"), "https://creator.xiaohongshu.com");
    const imageResponse = await getPublicationImage(new Request("http://localhost/api", { headers: authorization }), {
      params: Promise.resolve({ id: prepared.publication.id, imageId: "image-api" }),
    });
    assert.equal(imageResponse.status, 200);
    assert.deepEqual([...new Uint8Array(await imageResponse.arrayBuffer())], [1, 2, 3]);

    for (const state of ["opening", "filling", "awaiting-confirmation"] as const) {
      const response = await patchPublication(new Request("http://localhost/api", {
        method: "PATCH",
        headers: { ...authorization, origin: "https://creator.xiaohongshu.com", "content-type": "application/json" },
        body: JSON.stringify({ state }),
      }), { params: Promise.resolve({ id: prepared.publication.id }) });
      assert.equal(response.status, 200);
    }

    const statusResponse = await getPublication(new Request("http://localhost/api"), {
      params: Promise.resolve({ id: prepared.publication.id }),
    });
    assert.equal((await statusResponse.json()).state, "awaiting-confirmation");
  } finally {
    if (previous.articles === undefined) delete process.env.YINGZAO_ARTICLES_PATH;
    else process.env.YINGZAO_ARTICLES_PATH = previous.articles;
    if (previous.publications === undefined) delete process.env.YINGZAO_ARTICLE_PUBLICATIONS_PATH;
    else process.env.YINGZAO_ARTICLE_PUBLICATIONS_PATH = previous.publications;
    if (previous.media === undefined) delete process.env.YINGZAO_MEDIA_PATH;
    else process.env.YINGZAO_MEDIA_PATH = previous.media;
    await rm(root, { recursive: true, force: true });
  }
});

test("publication API prepares a Douyin handoff and allows its creator origin to read images", async () => {
  const root = await mkdtemp(join(tmpdir(), "yingzao-douyin-publication-api-"));
  const previous = {
    articles: process.env.YINGZAO_ARTICLES_PATH,
    publications: process.env.YINGZAO_ARTICLE_PUBLICATIONS_PATH,
    media: process.env.YINGZAO_MEDIA_PATH,
  };
  process.env.YINGZAO_ARTICLES_PATH = join(root, "articles.json");
  process.env.YINGZAO_ARTICLE_PUBLICATIONS_PATH = join(root, "article-publications.json");
  process.env.YINGZAO_MEDIA_PATH = join(root, "media");

  try {
    const input = {
      type: "carousel" as const,
      title: "抖音 API 图文",
      summary: "",
      sourceUrl: "",
      body: "",
      caption: "抖音 API 正文",
      status: "draft" as const,
    };
    const article = await createArticle(input, { idFactory: () => "article-douyin-api" });
    await addArticleImages(article.id, [
      { name: "cover.png", type: "image/png", bytes: new Uint8Array([6, 6, 6]) },
    ], { imageIdFactory: () => "image-douyin-api" });
    await updateArticle(article.id, { ...input, status: "completed" });

    const preparedResponse = await prepareDouyinPublication(
      trustedRequest(`/api/articles/${article.id}/publications/douyin`, { method: "POST" }),
      { params: Promise.resolve({ id: article.id }) },
    );
    assert.equal(preparedResponse.status, 201);
    const prepared = await preparedResponse.json() as {
      publication: { id: string; platform: string };
      handoffToken: string;
    };
    assert.equal(prepared.publication.platform, "douyin");

    const authorization = { authorization: `Bearer ${prepared.handoffToken}` };
    const douyinOrigin = "https://creator.douyin.com";
    assert.equal(optionsPublicationImage(new Request("http://localhost/api", {
      headers: { origin: douyinOrigin },
    })).headers.get("access-control-allow-origin"), douyinOrigin);
    const imageResponse = await getPublicationImage(new Request("http://localhost/api", {
      headers: { ...authorization, origin: douyinOrigin },
    }), { params: Promise.resolve({ id: prepared.publication.id, imageId: "image-douyin-api" }) });
    assert.equal(imageResponse.status, 200);
    assert.equal(imageResponse.headers.get("access-control-allow-origin"), douyinOrigin);
    assert.deepEqual([...new Uint8Array(await imageResponse.arrayBuffer())], [6, 6, 6]);

    const untrustedOrigin = "https://attacker.test";
    assert.equal(optionsPublicationImage(new Request("http://localhost/api", {
      headers: { origin: untrustedOrigin },
    })).headers.get("access-control-allow-origin"), null);
  } finally {
    if (previous.articles === undefined) delete process.env.YINGZAO_ARTICLES_PATH;
    else process.env.YINGZAO_ARTICLES_PATH = previous.articles;
    if (previous.publications === undefined) delete process.env.YINGZAO_ARTICLE_PUBLICATIONS_PATH;
    else process.env.YINGZAO_ARTICLE_PUBLICATIONS_PATH = previous.publications;
    if (previous.media === undefined) delete process.env.YINGZAO_MEDIA_PATH;
    else process.env.YINGZAO_MEDIA_PATH = previous.media;
    await rm(root, { recursive: true, force: true });
  }
});
