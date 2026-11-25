import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { DELETE, POST } from "../app/api/prompts/[id]/article-link/route";
import { createArticle, updateArticle } from "./articles";
import { createPromptWithId, getPrompt } from "./prompts";
import { trustedJsonRequest } from "./test-request";

const promptInput = {
  isFavorite: false, title: "文章配图", category: "图片", tags: [], status: "draft" as const, mediaType: "image" as const,
  parameters: {}, generation: { kind: "image" as const, mode: "generate" as const, settings: { count: 1, referenceAssets: [] } },
  positive: "文章配图", negative: "", sourceText: "", source: "", note: "",
  example: { kind: "gradient" as const, theme: "ember", caption: "测试" }, results: [], projectIds: [],
};

test("prompt article link route only accepts completed articles and supports unlinking", async () => {
  const root = await mkdtemp(join(tmpdir(), "yingzao-prompt-article-link-"));
  const previousPrompts = process.env.YINGZAO_PROMPTS_PATH;
  const previousArticles = process.env.YINGZAO_ARTICLES_PATH;
  process.env.YINGZAO_PROMPTS_PATH = join(root, "prompts.json");
  process.env.YINGZAO_ARTICLES_PATH = join(root, "articles.json");
  try {
    const prompt = await createPromptWithId("prompt-1", promptInput);
    const articleInput = { type: "article" as const, title: "已发布文章", summary: "", sourceUrl: "", body: "正文", caption: "", status: "draft" as const };
    const article = await createArticle(articleInput, { idFactory: () => "article-1" });
    const context = { params: Promise.resolve({ id: prompt.id }) };

    const draftResponse = await POST(trustedJsonRequest("/api/prompts/prompt-1/article-link", "POST", { articleId: article.id }), context);
    assert.equal(draftResponse.status, 400);

    await updateArticle(article.id, { ...articleInput, status: "completed" });
    assert.equal((await POST(trustedJsonRequest("/api/prompts/prompt-1/article-link", "POST", { articleId: article.id }), context)).status, 200);
    assert.equal((await getPrompt(prompt.id))?.articleId, article.id);

    assert.equal((await DELETE(trustedJsonRequest("/api/prompts/prompt-1/article-link", "DELETE", {}), context)).status, 200);
    assert.equal((await getPrompt(prompt.id))?.articleId, undefined);
  } finally {
    if (previousPrompts === undefined) delete process.env.YINGZAO_PROMPTS_PATH; else process.env.YINGZAO_PROMPTS_PATH = previousPrompts;
    if (previousArticles === undefined) delete process.env.YINGZAO_ARTICLES_PATH; else process.env.YINGZAO_ARTICLES_PATH = previousArticles;
    await rm(root, { recursive: true, force: true });
  }
});
