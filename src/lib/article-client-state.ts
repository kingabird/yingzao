import { orderedArticles } from "./article-view";
import type { Article, ArticleType } from "./articles";

export type ArticleClientFilter = "all" | ArticleType;

export function articleClientSelection(
  articles: Article[],
  filter: ArticleClientFilter,
  query: string,
) {
  const normalizedQuery = query.toLocaleLowerCase();
  return orderedArticles(articles).filter(
    (article) =>
      (filter === "all" || article.type === filter)
      && `${article.title} ${article.summary}`.toLocaleLowerCase().includes(normalizedQuery),
  );
}

export function upsertArticleInLibrary(articles: Article[], article: Article) {
  return [article, ...articles.filter((item) => item.id !== article.id)];
}

export function removeArticleFromLibrary(articles: Article[], articleId: string) {
  return articles.filter((item) => item.id !== articleId);
}

export function moveArticleImage(images: Article["images"], imageId: string, targetImageId: string) {
  const sourceIndex = images.findIndex((image) => image.id === imageId);
  const targetIndex = images.findIndex((image) => image.id === targetImageId);
  if (sourceIndex < 0 || targetIndex < 0 || sourceIndex === targetIndex) return images;
  const nextImages = [...images];
  const [movedImage] = nextImages.splice(sourceIndex, 1);
  nextImages.splice(targetIndex, 0, movedImage);
  return nextImages.map((image, index) => ({ ...image, sequence: index + 1 }));
}

export function articleImageDragOffset(startX: number, startY: number, clientX: number, clientY: number) {
  return { x: clientX - startX, y: clientY - startY };
}
