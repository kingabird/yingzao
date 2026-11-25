import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, rename, rmdir, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { createMediaStorageKey, mediaRootPath, resolveMediaStorageKey } from "./media-storage";
import { createJsonRepository } from "./json-repository";

export type AssetKind = "image" | "video";
export type AssetStatus = "queued" | "downloading" | "ready" | "failed" | "missing";
export type MediaTransport = "direct" | "hls";

export type MediaDescriptor = {
  kind: AssetKind;
  transport: MediaTransport;
  sourceUrl: string;
  audioSourceUrl: string;
  sourcePageUrl: string;
  width: number;
  height: number;
  bitrate: number;
  durationSec: number;
  posterUrl: string;
};

export type Asset = MediaDescriptor & {
  id: string;
  captureId: string;
  promptId?: string;
  status: AssetStatus;
  localFileName: string;
  mimeType: string;
  byteSize: number;
  error: string;
  createdAt: string;
  updatedAt: string;
};

type AssetLibrary = { assets: Asset[] };
export type AssetStorageOptions = {
  storagePath?: string;
  mediaRoot?: string;
  taskRoot?: string;
};
export type AssetStorageInput = AssetStorageOptions | string;
export class AssetValidationError extends Error {}

const uploadedImageTypes = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
} as const;
const maxUploadedImageBytes = 20 * 1024 * 1024;

function storagePaths(input: AssetStorageInput = {}) {
  if (typeof input === "string") {
    return {
      storagePath: join(input, "source-assets.json"),
      mediaRoot: join(input, "media"),
      taskRoot: join(input, "tasks"),
    };
  }
  return {
    storagePath: resolve(input.storagePath || process.env.YINGZAO_SOURCE_ASSETS_PATH || join(process.cwd(), "data", "source-assets.json")),
    mediaRoot: resolve(input.mediaRoot || mediaRootPath()),
    taskRoot: resolve(input.taskRoot || join(process.cwd(), ".runtime", "asset-tasks")),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function text(value: unknown, field: string, required = false) {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") throw new AssetValidationError(`${field}必须是文本`);
  const result = value.trim();
  if (required && !result) throw new AssetValidationError(`${field}不能为空`);
  return result;
}

function webUrl(value: unknown, field: string, required = false) {
  const result = text(value, field, required);
  if (!result) return "";
  try {
    const url = new URL(result);
    if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error();
    return url.toString();
  } catch {
    throw new AssetValidationError(`${field}必须是有效的 HTTP 或 HTTPS 地址`);
  }
}

function size(value: unknown) {
  if (value === undefined || value === null || value === "") return 0;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) throw new AssetValidationError("媒体尺寸必须是非负数字");
  return value;
}

export function validateMediaDescriptor(value: unknown): MediaDescriptor {
  if (!isRecord(value) || (value.kind !== "image" && value.kind !== "video")) throw new AssetValidationError("媒体类型无效");
  const transport = value.kind === "image" ? "direct" : value.transport;
  if (transport !== "direct" && transport !== "hls") throw new AssetValidationError("视频传输类型无效");
  const sourceUrl = webUrl(value.sourceUrl, "媒体地址", true);
  if (value.kind === "video" && transport === "direct" && /\/amplify_video\/\d+\/(?:aud\/mp4a|vid\/(?:avc1|hvc1))\/0\/0\//i.test(new URL(sourceUrl).pathname)) {
    throw new AssetValidationError("这个地址是 HLS 初始化片段，不是完整视频");
  }
  return {
    kind: value.kind,
    transport,
    sourceUrl,
    audioSourceUrl: value.kind === "video" ? webUrl(value.audioSourceUrl, "音频地址") : "",
    sourcePageUrl: webUrl(value.sourcePageUrl, "来源网页"),
    width: size(value.width),
    height: size(value.height),
    bitrate: size(value.bitrate),
    durationSec: size(value.durationSec),
    posterUrl: webUrl(value.posterUrl, "视频封面"),
  };
}

function repository(storagePath: string) {
  return createJsonRepository<AssetLibrary>({
    storagePath, schemaVersion: 1, defaultValue: () => ({ assets: [] }),
    persistDefaultOnRead: true,
    migrations: { 0: value => value },
    validate(value) {
      if (!isRecord(value) || !Array.isArray(value.assets)) throw new AssetValidationError("网页素材索引格式无效");
      return { assets: value.assets as Asset[] };
    },
  });
}

function readLibrary(storagePath: string) {
  return repository(storagePath).read();
}

export async function createAssetJob(captureId: string, value: unknown, promptId?: string, options: AssetStorageInput = {}) {
  const descriptor = validateMediaDescriptor(value);
  const { storagePath } = storagePaths(options);
  return repository(storagePath).transaction(async (library, commit) => {
    const existing = library.assets.find((item) => item.captureId === captureId && item.sourceUrl === descriptor.sourceUrl && (item.audioSourceUrl || "") === descriptor.audioSourceUrl && item.transport === descriptor.transport);
    if (existing) return { asset: existing, reused: true };
    const now = new Date().toISOString();
    const asset: Asset = { id: randomUUID(), captureId, ...(promptId ? { promptId } : {}), ...descriptor, status: "queued", localFileName: "", mimeType: "", byteSize: 0, error: "", createdAt: now, updatedAt: now };
    library.assets.unshift(asset);
    await commit(library);
    return { asset, reused: false };
  });
}

export async function createPromptImageAsset(promptId: string, file: { name: string; type: string; bytes: Uint8Array }, options: AssetStorageInput = {}) {
  const normalizedPromptId = promptId.trim();
  if (!normalizedPromptId) throw new AssetValidationError("提示词编号不能为空");
  const extension = uploadedImageTypes[file.type as keyof typeof uploadedImageTypes];
  if (!extension) throw new AssetValidationError("仅支持 JPEG、PNG、WebP、GIF 或 AVIF 图片");
  if (!file.bytes.byteLength) throw new AssetValidationError("图片文件不能为空");
  if (file.bytes.byteLength > maxUploadedImageBytes) throw new AssetValidationError("图片不能超过 20 MB");

  const { storagePath, mediaRoot } = storagePaths(options);
  return repository(storagePath).transaction(async (library, commit) => {
    const id = randomUUID();
    const localFileName = `${id}.${extension}`;
    const filePath = assetDestinationFilePath({ id, promptId: normalizedPromptId, localFileName }, { mediaRoot });
    const filesDirectory = dirname(filePath);
    const temporaryPath = `${filePath}.${randomUUID()}.tmp`;
    const now = new Date().toISOString();
    const asset: Asset = {
      id,
      captureId: `manual:${normalizedPromptId}`,
      promptId: normalizedPromptId,
      kind: "image",
      transport: "direct",
      sourceUrl: `manual://prompt/${encodeURIComponent(normalizedPromptId)}/${id}`,
      audioSourceUrl: "",
      sourcePageUrl: "",
      width: 0,
      height: 0,
      bitrate: 0,
      durationSec: 0,
      posterUrl: "",
      status: "ready",
      localFileName,
      mimeType: file.type,
      byteSize: file.bytes.byteLength,
      error: "",
      createdAt: now,
      updatedAt: now,
    };

    await mkdir(filesDirectory, { recursive: true });
    await writeFile(temporaryPath, file.bytes);
    await rename(temporaryPath, filePath);
    try {
      library.assets.unshift(asset);
      await commit(library);
      return asset;
    } catch (error) {
      await rm(filePath, { force: true });
      throw error;
    }
  });
}

export async function getAsset(id: string, options: AssetStorageInput = {}) {
  return (await readLibrary(storagePaths(options).storagePath)).assets.find((item) => item.id === id);
}

export async function listAssetsForCapture(captureId: string, options: AssetStorageInput = {}) {
  return (await readLibrary(storagePaths(options).storagePath)).assets.filter((item) => item.captureId === captureId);
}

export async function listAssetsForPrompt(promptId: string, options: AssetStorageInput = {}) {
  return (await readLibrary(storagePaths(options).storagePath)).assets.filter((item) => item.promptId === promptId);
}

export async function listPromptPreviewAssets(promptIds: string[], options: AssetStorageInput = {}): Promise<Record<string, import("./prompt-preview").PromptPreviewAsset>> {
  const ids = new Set(promptIds);
  const previews: Record<string, import("./prompt-preview").PromptPreviewAsset> = {};
  for (const asset of (await readLibrary(storagePaths(options).storagePath)).assets) {
    if (!asset.promptId || !ids.has(asset.promptId) || asset.kind !== "image" || asset.status !== "ready") continue;
    const current = previews[asset.promptId];
    if (current && current.createdAt >= asset.createdAt) continue;
    previews[asset.promptId] = {
      id: asset.id,
      kind: asset.kind,
      status: asset.status,
      width: asset.width,
      height: asset.height,
      createdAt: asset.createdAt,
    };
  }
  return previews;
}

export async function updateAsset(id: string, changes: Partial<Pick<Asset, "status" | "promptId" | "localFileName" | "mimeType" | "byteSize" | "width" | "height" | "durationSec" | "error">>, options: AssetStorageInput = {}) {
  if (changes.localFileName && basename(changes.localFileName) !== changes.localFileName) throw new AssetValidationError("本地文件名无效");
  const { storagePath } = storagePaths(options);
  return repository(storagePath).transaction(async (library, commit) => {
    const asset = library.assets.find((item) => item.id === id);
    if (!asset) return undefined;
    const changesPrompt = Object.prototype.hasOwnProperty.call(changes, "promptId");
    const nextPromptId = changes.promptId?.trim() || undefined;
    const undo = changesPrompt && asset.promptId !== nextPromptId ? await relocateAssetFile(asset, nextPromptId, options) : undefined;
    try {
      Object.assign(asset, changes, { promptId: changesPrompt ? nextPromptId : asset.promptId, updatedAt: new Date().toISOString() });
      if (changesPrompt && !nextPromptId) delete asset.promptId;
      await commit(library);
      return asset;
    } catch (error) {
      if (undo) await undo();
      throw error;
    }
  });
}

export async function publishAssetDownload(
  id: string,
  localFileName: string,
  result: { mimeType: string; byteSize: number },
  options: AssetStorageInput = {},
) {
  if (!id || basename(id) !== id) throw new AssetValidationError("素材编号无效");
  if (!localFileName || basename(localFileName) !== localFileName) throw new AssetValidationError("本地文件名无效");
  const { storagePath, taskRoot } = storagePaths(options);
  return repository(storagePath).transaction(async (library, commit) => {
    const asset = library.assets.find((item) => item.id === id);
    if (!asset) throw new AssetValidationError("素材不存在");
    const stagedFile = join(taskRoot, id, localFileName);
    if (!existsSync(stagedFile)) throw new AssetValidationError("素材下载文件不存在");
    const destination = assetDestinationFilePath({ ...asset, localFileName }, options);
    if (existsSync(destination)) throw new AssetValidationError(`素材目标文件已存在：${localFileName}`);
    await mkdir(dirname(destination), { recursive: true });
    await rename(stagedFile, destination);
    try {
      Object.assign(asset, {
        status: "ready",
        localFileName,
        mimeType: result.mimeType,
        byteSize: result.byteSize,
        error: "",
        updatedAt: new Date().toISOString(),
      });
      await commit(library);
      return asset;
    } catch (error) {
      await mkdir(dirname(stagedFile), { recursive: true });
      await rename(destination, stagedFile);
      await pruneEmptyOwner(destination);
      throw error;
    }
  });
}

export async function linkCaptureAssetsToPrompt(captureId: string, promptId: string, options: AssetStorageInput = {}) {
  const normalizedPromptId = promptId.trim();
  if (!normalizedPromptId) throw new AssetValidationError("提示词编号不能为空");
  const { storagePath } = storagePaths(options);
  return repository(storagePath).transaction(async (library, commit) => {
    let count = 0;
    const undos: Array<() => Promise<void>> = [];
    try {
      for (const asset of library.assets) {
        if (asset.captureId === captureId && asset.promptId !== normalizedPromptId) {
          undos.push(await relocateAssetFile(asset, normalizedPromptId, options));
          asset.promptId = normalizedPromptId;
          asset.updatedAt = new Date().toISOString();
          count += 1;
        }
      }
      if (count) await commit(library);
      return count;
    } catch (error) {
      await rollbackRelocations(undos);
      throw error;
    }
  });
}

export async function unlinkAssetsFromPrompt(promptId: string, options: AssetStorageInput = {}) {
  const { storagePath } = storagePaths(options);
  return repository(storagePath).transaction(async (library, commit) => {
    let count = 0;
    const undos: Array<() => Promise<void>> = [];
    try {
      for (const asset of library.assets) {
        if (asset.promptId !== promptId) continue;
        undos.push(await relocateAssetFile(asset, undefined, options));
        delete asset.promptId;
        asset.updatedAt = new Date().toISOString();
        count += 1;
      }
      if (count) await commit(library);
      return count;
    } catch (error) {
      await rollbackRelocations(undos);
      throw error;
    }
  });
}

async function pruneEmptyOwner(filePath: string) {
  await rmdir(dirname(filePath)).catch((error) => {
    if (!(error instanceof Error && "code" in error && (error.code === "ENOENT" || error.code === "ENOTEMPTY"))) throw error;
  });
}

async function relocateAssetFile(asset: Asset, promptId: string | undefined, options: AssetStorageInput) {
  if (!asset.localFileName) return async () => undefined;
  const source = assetFilePath(asset, options);
  if (!existsSync(source)) return async () => undefined;
  const destination = assetDestinationFilePath({ ...asset, promptId }, options);
  if (source === destination) return async () => undefined;
  if (existsSync(destination)) throw new AssetValidationError(`素材目标文件已存在：${asset.localFileName}`);
  await mkdir(dirname(destination), { recursive: true });
  await rename(source, destination);
  await pruneEmptyOwner(source);
  return async () => {
    await mkdir(dirname(source), { recursive: true });
    await rename(destination, source);
    await pruneEmptyOwner(destination);
  };
}

async function rollbackRelocations(undos: Array<() => Promise<void>>) {
  let rollbackError: unknown;
  for (const undo of undos.reverse()) {
    try { await undo(); } catch (error) { rollbackError ??= error; }
  }
  if (rollbackError) throw rollbackError;
}

type StagedArtifact = { original: string; staged: string; directory: boolean };

async function stageAssetArtifacts(asset: Asset, options: AssetStorageInput, staged: StagedArtifact[]) {
  const { mediaRoot, taskRoot } = storagePaths(options);
  const candidates: Array<{ original: string; directory: boolean }> = [];
  if (asset.localFileName) {
    const files = new Set([
      assetDestinationFilePath(asset, { mediaRoot }),
      legacyAssetFilePath(asset, { mediaRoot }),
    ]);
    for (const file of files) {
      candidates.push({ original: file, directory: false });
    }
  }
  if (!asset.id || basename(asset.id) !== asset.id || asset.id === "." || asset.id === "..") throw new AssetValidationError("素材编号无效");
  candidates.push({ original: join(taskRoot, asset.id), directory: true });
  for (const candidate of candidates) {
    const destination = `${candidate.original}.${randomUUID()}.deleting`;
    try {
      await rename(candidate.original, destination);
      staged.push({ ...candidate, staged: destination });
    } catch (error) {
      if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
    }
  }
}

async function deleteAssetRecords(library: AssetLibrary, assets: Asset[], commit: (value: AssetLibrary) => Promise<void>, options: AssetStorageInput) {
  const staged: StagedArtifact[] = [];
  try {
    for (const asset of assets) await stageAssetArtifacts(asset, options, staged);
    const ids = new Set(assets.map(asset => asset.id));
    await commit({ assets: library.assets.filter(asset => !ids.has(asset.id)) });
  } catch (error) {
    await rollbackRelocations(staged.map(item => () => rename(item.staged, item.original)));
    throw error;
  }
  // The index is committed. A cleanup failure must never restore unindexed files.
  for (const item of staged) {
    await rm(item.staged, { recursive: item.directory, force: true });
    if (!item.directory) await pruneEmptyOwner(item.original);
  }
}

export async function deleteAssetsForPrompt(promptId: string, options: AssetStorageInput = {}) {
  const { storagePath } = storagePaths(options);
  return repository(storagePath).transaction(async (library, commit) => {
    const assets = library.assets.filter((asset) => asset.promptId === promptId);
    if (assets.length === 0) return 0;
    await deleteAssetRecords(library, assets, commit, options);
    return assets.length;
  });
}

export async function deleteAsset(id: string, options: AssetStorageInput = {}) {
  const { storagePath } = storagePaths(options);
  return repository(storagePath).transaction(async (library, commit) => {
    const index = library.assets.findIndex((item) => item.id === id);
    if (index === -1) return false;
    await deleteAssetRecords(library, [library.assets[index]], commit, options);
    return true;
  });
}

export function assetStoragePaths(options: AssetStorageInput = {}) {
  return storagePaths(options);
}

export function assetDestinationFilePath(asset: Pick<Asset, "id" | "promptId" | "localFileName">, options: AssetStorageInput = {}) {
  if (!asset.localFileName || basename(asset.localFileName) !== asset.localFileName) throw new AssetValidationError("素材本地文件名无效");
  const { mediaRoot } = storagePaths(options);
  const ownerId = asset.promptId?.trim() || "_inbox";
  return resolveMediaStorageKey(createMediaStorageKey("source-assets", ownerId, asset.localFileName), mediaRoot);
}

export function legacyAssetFilePath(asset: Pick<Asset, "id" | "localFileName">, options: AssetStorageInput = {}) {
  if (!asset.localFileName || basename(asset.localFileName) !== asset.localFileName) throw new AssetValidationError("素材本地文件名无效");
  const { mediaRoot } = storagePaths(options);
  return resolveMediaStorageKey(createMediaStorageKey("source-assets", asset.id, asset.localFileName), mediaRoot);
}

export function assetFilePath(asset: Pick<Asset, "id" | "promptId" | "localFileName">, options: AssetStorageInput = {}) {
  const destination = assetDestinationFilePath(asset, options);
  if (existsSync(destination)) return destination;
  const legacy = legacyAssetFilePath(asset, options);
  return existsSync(legacy) ? legacy : destination;
}
