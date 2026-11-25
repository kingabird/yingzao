import assert from "node:assert/strict";
import test from "node:test";
import * as ArticleView from "./article-view";

const { articlePreviewText, articleStatusLabel, resolveCarouselIndex } = ArticleView;

test("formats article labels and selects the relevant preview text", () => {
  assert.equal(articleStatusLabel({ status: "draft" }), "草稿");
  assert.equal(articlePreviewText({ type: "carousel", summary: "", body: "", caption: "一段说明" }), "一段说明");
  assert.equal(articlePreviewText({ type: "article", summary: "摘要", body: "正文", caption: "" }), "摘要");
});

test("wraps carousel navigation at both ends", () => {
  assert.equal(resolveCarouselIndex(4, 0, -1), 3);
  assert.equal(resolveCarouselIndex(4, 3, 1), 0);
  assert.equal(resolveCarouselIndex(0, 0, 1), 0);
});

test("formats the active carousel image position for the reader overlay", () => {
  const positionLabel = (ArticleView as typeof ArticleView & {
    articleCarouselPositionLabel?: (imageIds: readonly string[], activeImageId: string) => string;
  }).articleCarouselPositionLabel;
  assert.equal(typeof positionLabel, "function");
  if (!positionLabel) return;

  const imageIds = Array.from({ length: 10 }, (_, index) => `image-${index + 1}`);
  assert.equal(positionLabel(imageIds, "image-4"), "4/10");
  assert.equal(positionLabel(imageIds, "missing-image"), "1/10");
  assert.equal(positionLabel([], ""), "0/0");
});

test("requires confirmation before a completed article can start Xiaohongshu filling", () => {
  const transition = (ArticleView as typeof ArticleView & {
    transitionXiaohongshuFillConfirmation?: (
      state: { articleId: string } | null,
      event: { type: "request"; article: { id: string; status: "draft" | "completed" } } | { type: "cancel" } | { type: "confirm" },
    ) => { state: { articleId: string } | null; confirmedArticleId: string };
  }).transitionXiaohongshuFillConfirmation;
  assert.equal(typeof transition, "function");
  if (!transition) return;

  const requested = transition(null, { type: "request", article: { id: "article-a", status: "completed" } });
  assert.deepEqual(requested, { state: { articleId: "article-a" }, confirmedArticleId: "" });
  assert.deepEqual(transition(requested.state, { type: "cancel" }), { state: null, confirmedArticleId: "" });
  assert.deepEqual(transition(requested.state, { type: "confirm" }), { state: null, confirmedArticleId: "article-a" });
  assert.deepEqual(
    transition(null, { type: "request", article: { id: "article-draft", status: "draft" } }),
    { state: null, confirmedArticleId: "" },
  );
});

test("only offers Douyin filling confirmation for completed articles with images", () => {
  const transition = (ArticleView as typeof ArticleView & {
    transitionDouyinFillConfirmation?: (
      state: { articleId: string } | null,
      event: { type: "request"; article: { id: string; status: "draft" | "completed"; images: unknown[] } } | { type: "cancel" } | { type: "confirm" },
    ) => { state: { articleId: string } | null; confirmedArticleId: string };
  }).transitionDouyinFillConfirmation;
  assert.equal(typeof transition, "function");
  if (!transition) return;

  const requested = transition(null, { type: "request", article: { id: "article-a", status: "completed", images: [{}] } });
  assert.deepEqual(requested, { state: { articleId: "article-a" }, confirmedArticleId: "" });
  assert.deepEqual(transition(requested.state, { type: "confirm" }), { state: null, confirmedArticleId: "article-a" });
  assert.deepEqual(
    transition(null, { type: "request", article: { id: "article-no-image", status: "completed", images: [] } }),
    { state: null, confirmedArticleId: "" },
  );
});

test("does not expose a WeChat publication confirmation flow", () => {
  assert.equal("transitionWechatFillConfirmation" in ArticleView, false);
});
