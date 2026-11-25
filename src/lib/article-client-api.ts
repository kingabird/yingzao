import { requestEmpty, requestJson } from "./api-client";
import type { ArticlePublication } from "./article-publications";
import type { Article, ArticleInput } from "./articles";

function articlePath(articleId: string) {
  return `/api/articles/${encodeURIComponent(articleId)}`;
}

export function listArticleRecords(fetcher: typeof fetch = fetch) {
  return requestJson<{ articles: Article[] }>("/api/articles", { cache: "no-store" }, {
    fallbackMessage: "无法读取文章",
    fetcher,
  }).then((payload) => payload.articles);
}

export function getArticleRecord(articleId: string, fetcher: typeof fetch = fetch) {
  return requestJson<Article>(articlePath(articleId), { cache: "no-store" }, {
    fallbackMessage: "无法读取文章",
    fetcher,
  });
}

export function createArticleRecord(input: ArticleInput, fetcher: typeof fetch = fetch) {
  return requestJson<Article>("/api/articles", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  }, { fallbackMessage: "无法创建文章", fetcher });
}

export function updateArticleRecord(articleId: string, input: ArticleInput, fetcher: typeof fetch = fetch) {
  return requestJson<Article>(articlePath(articleId), {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  }, { fallbackMessage: "无法保存文章", fetcher });
}

export function uploadArticleImages(articleId: string, files: File[], fetcher: typeof fetch = fetch) {
  const body = new FormData();
  files.forEach((file) => body.append("files", file));
  return requestJson<{ images: Article["images"] }>(`${articlePath(articleId)}/images`, {
    method: "POST",
    body,
  }, { fallbackMessage: "图片上传失败", fetcher });
}

export function reorderArticleImagesRecord(articleId: string, imageIds: string[], fetcher: typeof fetch = fetch) {
  return requestJson<Article>(`${articlePath(articleId)}/images`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ imageIds }),
  }, { fallbackMessage: "无法保存图片顺序", fetcher });
}

export function deleteArticleImage(articleId: string, imageId: string, fetcher: typeof fetch = fetch) {
  return requestJson<Article>(`${articlePath(articleId)}/images/${encodeURIComponent(imageId)}`, {
    method: "DELETE",
  }, { fallbackMessage: "无法删除图片", fetcher });
}

export function deleteArticleRecord(articleId: string, fetcher: typeof fetch = fetch) {
  return requestEmpty(articlePath(articleId), { method: "DELETE" }, {
    fallbackMessage: "无法删除文章",
    fetcher,
  });
}

export function revealArticleFolder(articleId: string, fetcher: typeof fetch = fetch) {
  return requestJson<{ opened: boolean }>(`${articlePath(articleId)}/reveal-folder`, { method: "POST" }, {
    fallbackMessage: "无法打开文章文件夹",
    fetcher,
  });
}

export function prepareXiaohongshuPublication(articleId: string, fetcher: typeof fetch = fetch) {
  return requestJson<{ publication: ArticlePublication; handoffToken: string }>(
    `${articlePath(articleId)}/publications/xiaohongshu`,
    { method: "POST" },
    { fallbackMessage: "无法准备小红书发布任务", fetcher },
  );
}

export function prepareDouyinPublication(articleId: string, fetcher: typeof fetch = fetch) {
  return requestJson<{ publication: ArticlePublication; handoffToken: string }>(
    `${articlePath(articleId)}/publications/douyin`,
    { method: "POST" },
    { fallbackMessage: "无法准备抖音发布任务", fetcher },
  );
}

export function getArticlePublication(publicationId: string, fetcher: typeof fetch = fetch, signal?: AbortSignal) {
  return requestJson<ArticlePublication>(
    `/api/article-publications/${encodeURIComponent(publicationId)}`,
    { cache: "no-store", signal },
    { fallbackMessage: "无法读取文章填充状态", fetcher },
  );
}
