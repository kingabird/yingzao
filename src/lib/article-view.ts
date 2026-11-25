import type { Article, ArticleType } from "./articles";

export const ARTICLE_TYPE_LABELS: Record<ArticleType, string> = { article: "普通文章", carousel: "图文轮播" };

export function articleStatusLabel(article: Pick<Article, "status">) { return article.status === "completed" ? "已完成" : "草稿"; }
export function articlePreviewText(article: Pick<Article, "type" | "summary" | "body" | "caption">) {
  return article.summary || (article.type === "carousel" ? article.caption : article.body) || "尚未填写摘要";
}
export function resolveCarouselIndex(length: number, activeIndex: number, delta: -1 | 1) {
  if (length < 1) return 0;
  return (activeIndex + delta + length) % length;
}
export function articleCarouselPositionLabel(imageIds: readonly string[], activeImageId: string) {
  if (!imageIds.length) return "0/0";
  const activeIndex = imageIds.indexOf(activeImageId);
  return `${activeIndex < 0 ? 1 : activeIndex + 1}/${imageIds.length}`;
}
export function orderedArticles(articles: readonly Article[]) { return [...articles].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt) || left.title.localeCompare(right.title, "zh-CN")); }

export type XiaohongshuFillConfirmationState = { articleId: string } | null;
export type XiaohongshuFillConfirmationEvent =
  | { type: "request"; article: Pick<Article, "id" | "status"> }
  | { type: "cancel" }
  | { type: "confirm" };

export function transitionXiaohongshuFillConfirmation(
  state: XiaohongshuFillConfirmationState,
  event: XiaohongshuFillConfirmationEvent,
) {
  if (event.type === "request") {
    return event.article.status === "completed"
      ? { state: { articleId: event.article.id }, confirmedArticleId: "" }
      : { state: null, confirmedArticleId: "" };
  }
  if (event.type === "confirm") {
    return { state: null, confirmedArticleId: state?.articleId || "" };
  }
  return { state: null, confirmedArticleId: "" };
}

export type DouyinFillConfirmationState = { articleId: string } | null;
export type DouyinFillConfirmationEvent =
  | { type: "request"; article: Pick<Article, "id" | "status" | "images"> }
  | { type: "cancel" }
  | { type: "confirm" };

export function transitionDouyinFillConfirmation(
  state: DouyinFillConfirmationState,
  event: DouyinFillConfirmationEvent,
) {
  if (event.type === "request") {
    return event.article.status === "completed" && event.article.images.length > 0
      ? { state: { articleId: event.article.id }, confirmedArticleId: "" }
      : { state: null, confirmedArticleId: "" };
  }
  if (event.type === "confirm") {
    return { state: null, confirmedArticleId: state?.articleId || "" };
  }
  return { state: null, confirmedArticleId: "" };
}
