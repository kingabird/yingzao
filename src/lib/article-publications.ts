import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { copyFile, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { articleImagePath, getArticleById, type Article } from "./articles";
import { createMediaStorageKey, mediaRootPath, resolveMediaStorageKey } from "./media-storage";

export type ArticlePublicationMode = "image" | "long-form";
export type ArticlePublicationState = "prepared" | "opening" | "filling" | "awaiting-confirmation" | "failed";
export type ArticlePublicationPlatform = "xiaohongshu" | "douyin";

export type ArticlePublicationImage = {
  id: string;
  fileName: string;
  mimeType: string;
  byteSize: number;
  sequence: number;
};

export type ArticlePublication = {
  id: string;
  articleId: string;
  platform: ArticlePublicationPlatform;
  sourceUpdatedAt: string;
  contentHash: string;
  mode: ArticlePublicationMode;
  payload: {
    title: string;
    text: string;
    sourceUrl: string;
    images: ArticlePublicationImage[];
  };
  state: ArticlePublicationState;
  error: string;
  createdAt: string;
  updatedAt: string;
};

type StoredArticlePublication = ArticlePublication & {
  handoffTokenHash: string;
  handoffExpiresAt: string;
};

type ArticlePublicationStore = { publications: StoredArticlePublication[] };

export type ArticlePublicationOptions = {
  articlesStoragePath?: string;
  publicationsStoragePath?: string;
  mediaRoot?: string;
  idFactory?: () => string;
  tokenFactory?: () => string;
  now?: () => string;
};

const queues = new Map<string, Promise<void>>();
const HANDOFF_TTL_MS = 10 * 60 * 1000;
const PUBLICATION_RETENTION_MS = 72 * 60 * 60 * 1000;
const xiaohongshuImageTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
const douyinImageTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
const stateTransitions: Record<ArticlePublicationState, readonly ArticlePublicationState[]> = {
  prepared: ["opening", "failed"],
  opening: ["filling", "failed"],
  filling: ["awaiting-confirmation", "failed"],
  "awaiting-confirmation": ["opening", "failed"],
  failed: ["opening"],
};

export class ArticlePublicationValidationError extends Error {}
export class ArticlePublicationAuthorizationError extends Error {}

function defaultArticlesStoragePath() {
  return process.env.YINGZAO_ARTICLES_PATH || join(process.cwd(), "data", "articles.json");
}

function defaultPublicationsStoragePath() {
  return process.env.YINGZAO_ARTICLE_PUBLICATIONS_PATH || join(process.cwd(), "data", "article-publications.json");
}

function paths(options: ArticlePublicationOptions = {}) {
  return {
    articlesStoragePath: options.articlesStoragePath || defaultArticlesStoragePath(),
    publicationsStoragePath: options.publicationsStoragePath || defaultPublicationsStoragePath(),
    mediaRoot: options.mediaRoot || mediaRootPath(),
  };
}

function requiredId(value: string, field: string) {
  const normalized = typeof value === "string" ? value.trim() : "";
  if (!normalized || basename(normalized) !== normalized || normalized === "." || normalized === "..") {
    throw new ArticlePublicationValidationError(`${field}无效`);
  }
  return normalized;
}

function tokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function publicPublication(publication: StoredArticlePublication): ArticlePublication {
  return {
    id: publication.id,
    articleId: publication.articleId,
    platform: publication.platform,
    sourceUpdatedAt: publication.sourceUpdatedAt,
    contentHash: publication.contentHash,
    mode: publication.mode,
    payload: publication.payload,
    state: publication.state,
    error: publication.error,
    createdAt: publication.createdAt,
    updatedAt: publication.updatedAt,
  };
}

function publicationImagePath(publicationId: string, fileName: string, root: string) {
  return resolveMediaStorageKey(
    createMediaStorageKey(
      "generated/article-publications",
      requiredId(publicationId, "发布任务编号"),
      requiredId(fileName, "发布图片文件名"),
    ),
    root,
  );
}

async function readStore(storagePath: string): Promise<ArticlePublicationStore> {
  try {
    const parsed = JSON.parse(await readFile(storagePath, "utf8")) as Partial<ArticlePublicationStore>;
    if (!Array.isArray(parsed.publications)) throw new ArticlePublicationValidationError("文章发布记录格式无效");
    return { publications: parsed.publications as StoredArticlePublication[] };
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return { publications: [] };
    throw error;
  }
}

async function writeStore(storagePath: string, store: ArticlePublicationStore) {
  await mkdir(dirname(storagePath), { recursive: true });
  const pendingPath = `${storagePath}.${randomUUID()}.pending`;
  await writeFile(pendingPath, `${JSON.stringify(store, null, 2)}\n`, "utf8");
  await rename(pendingPath, storagePath);
}

function locked<T>(storagePath: string, operation: () => Promise<T>) {
  const previous = queues.get(storagePath) || Promise.resolve();
  const result = previous.then(operation, operation);
  queues.set(storagePath, result.then(() => undefined, () => undefined));
  return result;
}

function snapshotForArticle(article: Article, platform: ArticlePublicationPlatform) {
  const platformLabel = platform === "xiaohongshu" ? "小红书" : "抖音";
  if (article.status !== "completed") throw new ArticlePublicationValidationError(`文章完成后才能发布到${platformLabel}`);
  const images = [...article.images]
    .sort((left, right) => left.sequence - right.sequence)
    .map(({ id, fileName, mimeType, byteSize, sequence }) => ({ id, fileName, mimeType, byteSize, sequence }));
  const text = article.type === "carousel" ? article.caption : article.body;
  const mode: ArticlePublicationMode = platform === "douyin" || article.type === "carousel" || images.length ? "image" : "long-form";
  if (mode === "image" && !images.length) throw new ArticlePublicationValidationError("图文发布前需要至少一张图片");
  if (platform === "xiaohongshu" && mode === "image" && images.some((image) => !xiaohongshuImageTypes.has(image.mimeType))) {
    throw new ArticlePublicationValidationError("小红书图文仅支持 JPEG、PNG 或 WebP 图片，请先替换 GIF 或 AVIF 图片");
  }
  if (platform === "douyin" && images.some((image) => !douyinImageTypes.has(image.mimeType))) {
    throw new ArticlePublicationValidationError("抖音图文仅支持 JPEG、PNG 或 WebP 图片，请先替换 GIF 或 AVIF 图片");
  }
  if (platform === "douyin" && images.length > 35) {
    throw new ArticlePublicationValidationError("抖音图文最多支持 35 张图片");
  }
  if (!text.trim()) throw new ArticlePublicationValidationError(`发布到${platformLabel}前需要填写正文或轮播说明`);
  const payload = { title: article.title, text, sourceUrl: "", images };
  const contentHash = createHash("sha256").update(JSON.stringify({ mode, payload })).digest("hex");
  return { mode, payload, contentHash };
}

function handoffExpiry(now: string) {
  return new Date(new Date(now).getTime() + HANDOFF_TTL_MS).toISOString();
}

async function prepareArticlePublication(
  platform: ArticlePublicationPlatform,
  articleId: string,
  options: ArticlePublicationOptions = {},
) {
  const { articlesStoragePath, publicationsStoragePath, mediaRoot } = paths(options);
  return locked(publicationsStoragePath, async () => {
    const normalizedArticleId = requiredId(articleId, "文章编号");
    const article = await getArticleById(normalizedArticleId, articlesStoragePath);
    if (!article) throw new ArticlePublicationValidationError("文章不存在");
    const snapshot = snapshotForArticle(article, platform);
    const store = await readStore(publicationsStoragePath);
    const now = (options.now || (() => new Date().toISOString()))();
    const handoffToken = (options.tokenFactory || (() => randomBytes(32).toString("base64url")))();
    if (!handoffToken.trim()) throw new ArticlePublicationValidationError("发布令牌无效");
    const existingIndex = store.publications.findIndex((publication) =>
      publication.platform === platform
      && publication.articleId === normalizedArticleId
      && publication.contentHash === snapshot.contentHash,
    );

    if (existingIndex >= 0) {
      const existing = store.publications[existingIndex];
      const updated: StoredArticlePublication = {
        ...existing,
        state: "prepared",
        error: "",
        updatedAt: now,
        handoffTokenHash: tokenHash(handoffToken),
        handoffExpiresAt: handoffExpiry(now),
      };
      const publications = [...store.publications];
      publications[existingIndex] = updated;
      await writeStore(publicationsStoragePath, { publications });
      return { publication: publicPublication(updated), handoffToken };
    }

    const id = requiredId((options.idFactory || randomUUID)(), "发布任务编号");
    if (store.publications.some((publication) => publication.id === id)) {
      throw new ArticlePublicationValidationError("发布任务编号重复");
    }
    const publicationDirectory = join(mediaRoot, "generated", "article-publications", id);
    try {
      for (const image of snapshot.payload.images) {
        const destination = publicationImagePath(id, image.fileName, mediaRoot);
        await mkdir(dirname(destination), { recursive: true });
        await copyFile(articleImagePath(article.id, image.fileName, mediaRoot), destination);
      }
      const publication: StoredArticlePublication = {
        id,
        articleId: article.id,
        platform,
        sourceUpdatedAt: article.updatedAt,
        contentHash: snapshot.contentHash,
        mode: snapshot.mode,
        payload: snapshot.payload,
        state: "prepared",
        error: "",
        createdAt: now,
        updatedAt: now,
        handoffTokenHash: tokenHash(handoffToken),
        handoffExpiresAt: handoffExpiry(now),
      };
      await writeStore(publicationsStoragePath, { publications: [...store.publications, publication] });
      return { publication: publicPublication(publication), handoffToken };
    } catch (error) {
      await rm(publicationDirectory, { recursive: true, force: true });
      throw error;
    }
  });
}

export function prepareXiaohongshuPublication(articleId: string, options: ArticlePublicationOptions = {}) {
  return prepareArticlePublication("xiaohongshu", articleId, options);
}

export function prepareDouyinPublication(articleId: string, options: ArticlePublicationOptions = {}) {
  return prepareArticlePublication("douyin", articleId, options);
}

export async function getArticlePublication(id: string, storagePath = defaultPublicationsStoragePath()) {
  const publicationId = requiredId(id, "发布任务编号");
  const publication = (await readStore(storagePath)).publications.find((item) => item.id === publicationId);
  return publication ? publicPublication(publication) : undefined;
}

export async function authorizeArticlePublication(id: string, token: string, options: ArticlePublicationOptions = {}) {
  const { publicationsStoragePath } = paths(options);
  const publicationId = requiredId(id, "发布任务编号");
  const publication = (await readStore(publicationsStoragePath)).publications.find((item) => item.id === publicationId);
  if (!publication || typeof token !== "string" || !token) throw new ArticlePublicationAuthorizationError("发布任务授权无效");
  const provided = Buffer.from(tokenHash(token), "hex");
  const expected = Buffer.from(publication.handoffTokenHash, "hex");
  const now = new Date((options.now || (() => new Date().toISOString()))()).getTime();
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected) || now > new Date(publication.handoffExpiresAt).getTime()) {
    throw new ArticlePublicationAuthorizationError("发布任务授权已失效，请回到映造重新发起");
  }
  return publicPublication(publication);
}

export async function updateArticlePublicationState(
  id: string,
  state: ArticlePublicationState,
  errorMessage = "",
  options: ArticlePublicationOptions = {},
) {
  const { publicationsStoragePath } = paths(options);
  return locked(publicationsStoragePath, async () => {
    const publicationId = requiredId(id, "发布任务编号");
    const store = await readStore(publicationsStoragePath);
    const index = store.publications.findIndex((item) => item.id === publicationId);
    if (index < 0) return undefined;
    const current = store.publications[index];
    if (!stateTransitions[current.state]?.includes(state)) {
      throw new ArticlePublicationValidationError(`发布任务不能从 ${current.state} 更新为 ${state}`);
    }
    const updated: StoredArticlePublication = {
      ...current,
      state,
      error: state === "failed" ? String(errorMessage || "自动填充失败") : "",
      updatedAt: (options.now || (() => new Date().toISOString()))(),
    };
    const publications = [...store.publications];
    publications[index] = updated;
    await writeStore(publicationsStoragePath, { publications });
    return publicPublication(updated);
  });
}

export async function getAuthorizedArticlePublicationImage(
  publicationId: string,
  imageId: string,
  token: string,
  options: ArticlePublicationOptions = {},
) {
  const publication = await authorizeArticlePublication(publicationId, token, options);
  const normalizedImageId = requiredId(imageId, "发布图片编号");
  const image = publication.payload.images.find((item) => item.id === normalizedImageId);
  if (!image) return undefined;
  return {
    publication,
    image,
    filePath: publicationImagePath(publication.id, image.fileName, paths(options).mediaRoot),
  };
}

export async function cleanupExpiredArticlePublications(options: ArticlePublicationOptions = {}) {
  const { publicationsStoragePath, mediaRoot } = paths(options);
  return locked(publicationsStoragePath, async () => {
    const store = await readStore(publicationsStoragePath);
    const now = new Date((options.now || (() => new Date().toISOString()))()).getTime();
    if (!Number.isFinite(now)) throw new ArticlePublicationValidationError("清理时间无效");
    const cutoff = now - PUBLICATION_RETENTION_MS;
    const expired = store.publications.filter((publication) => {
      const updatedAt = new Date(publication.updatedAt).getTime();
      return Number.isFinite(updatedAt) && updatedAt < cutoff;
    });
    if (!expired.length) return { removed: 0 };

    const expiredIds = new Set(expired.map((publication) => publication.id));
    await Promise.all(expired.map((publication) => rm(
      join(mediaRoot, "generated", "article-publications", requiredId(publication.id, "发布任务编号")),
      { recursive: true, force: true },
    )));
    await writeStore(publicationsStoragePath, {
      publications: store.publications.filter((publication) => !expiredIds.has(publication.id)),
    });
    return { removed: expired.length };
  });
}
