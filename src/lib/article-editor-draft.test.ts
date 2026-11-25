import assert from "node:assert/strict";
import test from "node:test";
import { createArticleEditorDraft, DEFAULT_ARTICLE_HASHTAGS } from "./article-editor-draft";
import type { Article } from "./articles";

const expectedHashtags = [
  "#AI创作 #AI摄影",
  "#时尚摄影 #人像摄影 #高跟鞋穿搭 #通勤穿搭 #OOTD",
].join("\n");

test("new article drafts include the default hashtags in the active content field", () => {
  assert.equal(DEFAULT_ARTICLE_HASHTAGS, expectedHashtags);
  assert.equal(createArticleEditorDraft(null, "article").body, expectedHashtags);
  assert.equal(createArticleEditorDraft(null, "article").caption, "");
  assert.equal(createArticleEditorDraft(null, "carousel").body, "");
  assert.equal(createArticleEditorDraft(null, "carousel").caption, expectedHashtags);
});

test("new carousel drafts include an editable AI writing prompt without placing it in publishable copy", () => {
  const draft = createArticleEditorDraft(null, "carousel");

  assert.match(draft.writingPrompt, /图片是内容主体/);
  assert.match(draft.writingPrompt, /标题备选/);
  assert.match(draft.writingPrompt, /轮播说明/);
  assert.match(draft.writingPrompt, /标签/);
  assert.doesNotMatch(draft.caption, /图片是内容主体/);
  assert.equal(createArticleEditorDraft(null, "article").writingPrompt, "");
});

test("editing an existing article preserves its content without injecting default hashtags", () => {
  const existing: Article = {
    id: "article-existing",
    href: "/wechat/articles/article-existing",
    type: "article",
    title: "已有文章",
    summary: "",
    sourceUrl: "",
    body: "已有正文",
    caption: "",
    writingPrompt: "已有写作提示词",
    status: "draft",
    images: [],
    createdAt: "2026-08-29T00:00:00.000Z",
    updatedAt: "2026-08-29T00:00:00.000Z",
  };

  assert.deepEqual(createArticleEditorDraft(existing, "carousel"), {
    type: "article",
    title: "已有文章",
    summary: "",
    sourceUrl: "",
    body: "已有正文",
    caption: "",
    writingPrompt: "已有写作提示词",
    status: "draft",
  });
});
