import { randomUUID } from "node:crypto";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { createJsonRepository } from "./json-repository";
import { createMediaStorageKey, mediaRootPath, resolveMediaStorageKey } from "./media-storage";

export type ArticleType = "article" | "carousel";
export type ArticleStatus = "draft" | "completed";

export type ArticleImage = {
  id: string;
  fileName: string;
  mimeType: string;
  byteSize: number;
  sequence: number;
  createdAt: string;
};

export type Article = {
  id: string;
  href: string;
  type: ArticleType;
  title: string;
  summary: string;
  sourceUrl: string;
  body: string;
  caption: string;
  writingPrompt: string;
  status: ArticleStatus;
  images: ArticleImage[];
  createdAt: string;
  updatedAt: string;
};

export type ArticleInput = Pick<Article, "type" | "title" | "summary" | "sourceUrl" | "body" | "caption" | "status"> & {
  writingPrompt?: string;
};
type NormalizedArticleInput = Omit<ArticleInput, "writingPrompt"> & { writingPrompt: string };
export type ArticleImageInput = { name: string; type: string; bytes: Uint8Array };
export type ArticleWriteOptions = {
  storagePath?: string;
  mediaRoot?: string;
  idFactory?: () => string;
  imageIdFactory?: () => string;
  now?: () => string;
};

type ArticleStore = { articles: Article[] };
const imageTypes = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/avif": "avif" } as const;
export const MAX_ARTICLE_IMAGE_BYTES = 20 * 1024 * 1024;

export class ArticleValidationError extends Error {}

function defaultStoragePath() { return process.env.YINGZAO_ARTICLES_PATH || join(process.cwd(), "data", "articles.json"); }
function paths(options: ArticleWriteOptions = {}) { return { storagePath: options.storagePath || defaultStoragePath(), mediaRoot: options.mediaRoot || mediaRootPath() }; }
function requiredText(value: unknown, field: string) {
  if (typeof value !== "string" || !value.trim()) throw new ArticleValidationError(`${field}不能为空`);
  return value.trim();
}
function optionalText(value: unknown, field: string) {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") throw new ArticleValidationError(`${field}必须是文本`);
  return value.trim();
}
function sourceUrl(value: unknown) {
  const normalized = optionalText(value, "来源地址");
  if (!normalized) return "";
  try {
    const parsed = new URL(normalized);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") throw new Error("unsupported protocol");
  } catch {
    throw new ArticleValidationError("来源地址必须是有效的 HTTP 或 HTTPS 地址");
  }
  return normalized;
}
function normalizeInput(input: ArticleInput): NormalizedArticleInput {
  if (!input || typeof input !== "object") throw new ArticleValidationError("文章格式无效");
  if (input.type !== "article" && input.type !== "carousel") throw new ArticleValidationError("文章类型无效");
  if (input.status !== "draft" && input.status !== "completed") throw new ArticleValidationError("文章状态无效");
  return { type: input.type, title: requiredText(input.title, "文章标题"), summary: optionalText(input.summary, "文章摘要"), sourceUrl: sourceUrl(input.sourceUrl), body: optionalText(input.body, "文章正文"), caption: optionalText(input.caption, "轮播说明"), writingPrompt: optionalText(input.writingPrompt, "写作提示词"), status: input.status };
}
function validateCompletion(input: ArticleInput, images: ArticleImage[]) {
  if (input.status !== "completed") return;
  if (input.type === "article" && !input.body) throw new ArticleValidationError("普通文章完成前需要填写正文");
  if (input.type === "carousel" && (!images.length || !input.caption)) throw new ArticleValidationError("轮播文章完成前需要至少一张图片和一段说明");
}
function safeId(value: string, field: string) {
  const normalized = requiredText(value, field);
  if (basename(normalized) !== normalized || normalized === "." || normalized === "..") throw new ArticleValidationError(`${field}无效`);
  return normalized;
}
function validateStore(value: unknown): ArticleStore {
  if (!value || typeof value !== "object" || !Array.isArray((value as Partial<ArticleStore>).articles)) {
    throw new ArticleValidationError("文章资料库格式无效");
  }
  return {
    articles: (value as ArticleStore).articles.map((article) => ({
      ...article,
      sourceUrl: sourceUrl((article as Partial<Article>).sourceUrl),
      writingPrompt: optionalText((article as Partial<Article>).writingPrompt, "写作提示词"),
    })),
  };
}

function repository(storagePath: string) {
  return createJsonRepository<ArticleStore>({
    storagePath,
    schemaVersion: 1,
    defaultValue: () => ({ articles: [] }),
    migrations: { 0: (value) => value },
    validate: validateStore,
  });
}

function readStore(storagePath: string) {
  return repository(storagePath).read();
}

function updateStore<T>(
  storagePath: string,
  operation: (store: ArticleStore) => Promise<{ value: ArticleStore; result: T }> | { value: ArticleStore; result: T },
) {
  return repository(storagePath).update(operation);
}
function imageMetadata(input: ArticleImageInput) {
  const extension = imageTypes[input.type as keyof typeof imageTypes];
  if (!extension) throw new ArticleValidationError("仅支持 JPEG、PNG、WebP、GIF 或 AVIF 图片");
  if (!input.bytes.byteLength) throw new ArticleValidationError("文章图片不能为空");
  if (input.bytes.byteLength > MAX_ARTICLE_IMAGE_BYTES) throw new ArticleValidationError("文章图片不能超过 20 MB");
  return { extension, mimeType: input.type };
}
export function articleImagePath(articleId: string, fileName: string, root = mediaRootPath()) {
  return resolveMediaStorageKey(createMediaStorageKey("generated/articles", safeId(articleId, "文章编号"), safeId(fileName, "文章图片文件名")), root);
}
export function articleFolderPath(articleId: string, root = mediaRootPath()) {
  return dirname(articleImagePath(articleId, ".folder", root));
}
export function articleImageUrl(articleId: string, imageId: string) { return `/api/articles/${encodeURIComponent(articleId)}/images/${encodeURIComponent(imageId)}/file`; }
export async function listArticles(storagePath = defaultStoragePath()) { return (await readStore(storagePath)).articles.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.title.localeCompare(b.title, "zh-CN")); }
export async function getArticleById(id: string, storagePath = defaultStoragePath()) { return (await readStore(storagePath)).articles.find((article) => article.id === id); }
export async function createArticle(input: ArticleInput, options: ArticleWriteOptions = {}) {
  const { storagePath } = paths(options);
  return updateStore(storagePath, (store) => {
    const normalized = normalizeInput(input);
    const id = safeId((options.idFactory || randomUUID)(), "文章编号");
    if (store.articles.some((article) => article.id === id)) throw new ArticleValidationError("文章编号重复");
    const timestamp = (options.now || (() => new Date().toISOString()))();
    const article: Article = { id, href: `/wechat/articles/${encodeURIComponent(id)}`, ...normalized, images: [], createdAt: timestamp, updatedAt: timestamp };
    return { value: { articles: [...store.articles, article] }, result: article };
  });
}
export async function updateArticle(id: string, input: ArticleInput, options: ArticleWriteOptions = {}) {
  const { storagePath } = paths(options);
  return updateStore(storagePath, (store) => {
    const articleId = safeId(id, "文章编号");
    const normalized = normalizeInput(input);
    const index = store.articles.findIndex((article) => article.id === articleId);
    if (index < 0) return { value: store, result: undefined };
    const existing = store.articles[index];
    validateCompletion(normalized, existing.images);
    const updated: Article = { ...existing, ...normalized, updatedAt: (options.now || (() => new Date().toISOString()))() };
    const articles = [...store.articles]; articles[index] = updated;
    return { value: { articles }, result: updated };
  });
}
export async function addArticleImages(id: string, inputs: ArticleImageInput[], options: ArticleWriteOptions = {}) {
  const { storagePath, mediaRoot } = paths(options);
  if (!inputs.length) throw new ArticleValidationError("至少选择一张文章图片");
  const normalized = inputs.map(imageMetadata);
  const publishedFiles: string[] = [];
  try {
    return await updateStore(storagePath, async (store) => {
      const articleId = safeId(id, "文章编号");
      const index = store.articles.findIndex((article) => article.id === articleId);
      if (index < 0) throw new ArticleValidationError("文章不存在");
      const article = store.articles[index];
      const timestamp = (options.now || (() => new Date().toISOString()))();
      const images = inputs.map((input, offset) => {
        const imageId = safeId((options.imageIdFactory || randomUUID)(), "文章图片编号");
        if (article.images.some((image) => image.id === imageId)) throw new ArticleValidationError("文章图片编号重复");
        return { id: imageId, fileName: `${imageId}.${normalized[offset].extension}`, mimeType: normalized[offset].mimeType, byteSize: input.bytes.byteLength, sequence: article.images.length + offset + 1, createdAt: timestamp };
      });
      for (const [index, image] of images.entries()) {
        const filePath = articleImagePath(articleId, image.fileName, mediaRoot);
        await mkdir(dirname(filePath), { recursive: true });
        const pendingPath = `${filePath}.${randomUUID()}.pending`;
        await writeFile(pendingPath, inputs[index].bytes);
        await rename(pendingPath, filePath);
        publishedFiles.push(filePath);
      }
      const updated: Article = { ...article, images: [...article.images, ...images], updatedAt: timestamp };
      const articles = [...store.articles]; articles[index] = updated;
      return { value: { articles }, result: images };
    });
  } catch (error) {
    await Promise.all(publishedFiles.map((filePath) => rm(filePath, { force: true })));
    throw error;
  }
}
export async function reorderArticleImages(id: string, imageIds: unknown, options: ArticleWriteOptions = {}) {
  const { storagePath } = paths(options);
  return updateStore(storagePath, (store) => {
    const articleId = safeId(id, "文章编号");
    if (!Array.isArray(imageIds) || imageIds.some((imageId) => typeof imageId !== "string")) {
      throw new ArticleValidationError("图片顺序必须包含当前文章的全部图片且不能重复");
    }
    const normalizedImageIds = imageIds.map((imageId) => safeId(imageId, "文章图片编号"));
    const index = store.articles.findIndex((article) => article.id === articleId);
    if (index < 0) return { value: store, result: undefined };
    const article = store.articles[index];
    const requestedIds = new Set(normalizedImageIds);
    if (
      requestedIds.size !== normalizedImageIds.length
      || normalizedImageIds.length !== article.images.length
      || article.images.some((image) => !requestedIds.has(image.id))
    ) {
      throw new ArticleValidationError("图片顺序必须包含当前文章的全部图片且不能重复");
    }
    const imagesById = new Map(article.images.map((image) => [image.id, image]));
    const images = normalizedImageIds.map((imageId, sequence) => ({ ...imagesById.get(imageId)!, sequence: sequence + 1 }));
    const updated = { ...article, images, updatedAt: (options.now || (() => new Date().toISOString()))() };
    const articles = [...store.articles]; articles[index] = updated;
    return { value: { articles }, result: updated };
  });
}
export async function removeArticleImage(id: string, imageId: string, options: ArticleWriteOptions = {}) {
  const { storagePath, mediaRoot } = paths(options);
  return updateStore(storagePath, async (store) => {
    const articleId = safeId(id, "文章编号"); const normalizedImageId = safeId(imageId, "文章图片编号");
    const index = store.articles.findIndex((article) => article.id === articleId);
    if (index < 0) return { value: store, result: undefined };
    const article = store.articles[index]; const image = article.images.find((item) => item.id === normalizedImageId);
    if (!image) return { value: store, result: undefined };
    await rm(articleImagePath(articleId, image.fileName, mediaRoot), { force: true });
    const images = article.images.filter((item) => item.id !== normalizedImageId).map((item, sequence) => ({ ...item, sequence: sequence + 1 }));
    const updated = { ...article, images, updatedAt: (options.now || (() => new Date().toISOString()))() };
    const articles = [...store.articles]; articles[index] = updated;
    return { value: { articles }, result: updated };
  });
}
export async function deleteArticle(id: string, options: ArticleWriteOptions = {}) {
  const { storagePath, mediaRoot } = paths(options);
  const articleId = safeId(id, "文章编号");
  const deleted = await updateStore(storagePath, (store) => {
    if (!store.articles.some((article) => article.id === articleId)) return { value: store, result: false };
    return {
      value: { articles: store.articles.filter((article) => article.id !== articleId) },
      result: true,
    };
  });
  if (deleted) await rm(articleFolderPath(articleId, mediaRoot), { recursive: true, force: true });
  return deleted;
}
export async function getArticleImage(articleId: string, imageId: string, storagePath = defaultStoragePath()) {
  const article = await getArticleById(safeId(articleId, "文章编号"), storagePath);
  const image = article?.images.find((item) => item.id === safeId(imageId, "文章图片编号"));
  return article && image ? { article, image } : undefined;
}
