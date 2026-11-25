import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { copyFile, mkdir, open, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join, relative } from "node:path";
import {
  assetDestinationFilePath,
  assetStoragePaths,
  legacyAssetFilePath,
  type Asset,
  type AssetStorageInput,
} from "./assets";
import { resolveMediaStorageKey } from "./media-storage";

export type SourceAssetMigrationEntry = {
  assetId: string;
  source: string;
  destination: string;
  byteSize: number;
  sha256: string;
  disposition: "copy" | "existing";
};

export type SourceAssetMigrationMissing = {
  assetId: string;
  localFileName: string;
  status: string;
};

export type SourceAssetMigrationPlan = {
  entries: SourceAssetMigrationEntry[];
  missing: SourceAssetMigrationMissing[];
};

export type SourceAssetMigrationManifest = SourceAssetMigrationPlan & {
  version: 1;
  runId: string;
  createdAt: string;
  summary: { copied: number; existing: number; missing: number };
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

async function exists(filePath: string) {
  try { await stat(filePath); return true; } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return false;
    throw error;
  }
}

async function sha256(filePath: string) {
  return new Promise<string>((resolve, reject) => {
    const hash = createHash("sha256");
    const stream = createReadStream(filePath);
    stream.on("error", reject);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("end", () => resolve(hash.digest("hex")));
  });
}

function migrationRoot(options: AssetStorageInput) {
  return join(dirname(assetStoragePaths(options).taskRoot), "source-asset-folder-migrations");
}

function safeRunId(value: string) {
  const normalized = value.trim();
  if (!normalized || normalized === "." || normalized === ".." || basename(normalized) !== normalized || normalized.includes("\0")) {
    throw new Error("迁移批次编号无效");
  }
  return normalized;
}

async function readAssets(options: AssetStorageInput) {
  const parsed: unknown = JSON.parse(await readFile(assetStoragePaths(options).storagePath, "utf8"));
  if (!isRecord(parsed) || !Array.isArray(parsed.assets)) throw new Error("网页素材索引格式无效");
  return parsed.assets.map((value) => {
    if (!isRecord(value) || typeof value.id !== "string") throw new Error("源素材编号无效");
    if (value.promptId !== undefined && typeof value.promptId !== "string") throw new Error(`源素材提示词编号无效：${value.id}`);
    if (value.localFileName !== undefined && typeof value.localFileName !== "string") throw new Error(`源素材文件名无效：${value.id}`);
    return value as Pick<Asset, "id" | "promptId" | "localFileName" | "status">;
  });
}

export async function planSourceAssetFolderMigration(options: AssetStorageInput = {}): Promise<SourceAssetMigrationPlan> {
  const { mediaRoot } = assetStoragePaths(options);
  const entries: SourceAssetMigrationEntry[] = [];
  const missing: SourceAssetMigrationMissing[] = [];
  for (const asset of await readAssets(options)) {
    if (!asset.localFileName) continue;
    const sourcePath = legacyAssetFilePath(asset, options);
    const destinationPath = assetDestinationFilePath(asset, options);
    const sourceExists = await exists(sourcePath);
    const destinationExists = await exists(destinationPath);
    if (!sourceExists && !destinationExists) {
      missing.push({ assetId: asset.id, localFileName: asset.localFileName, status: asset.status || "" });
      continue;
    }

    const selectedPath = destinationExists ? destinationPath : sourcePath;
    const selectedHash = await sha256(selectedPath);
    if (sourceExists && destinationExists && await sha256(sourcePath) !== selectedHash) {
      throw new Error(`素材内容冲突：${asset.id}`);
    }
    const info = await stat(selectedPath);
    entries.push({
      assetId: asset.id,
      source: relative(mediaRoot, sourceExists ? sourcePath : destinationPath),
      destination: relative(mediaRoot, destinationPath),
      byteSize: info.size,
      sha256: selectedHash,
      disposition: destinationExists ? "existing" : "copy",
    });
  }
  return { entries, missing };
}

async function writeJsonAtomic(filePath: string, value: unknown, suffix: string) {
  const pending = `${filePath}.${suffix}.pending`;
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(pending, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  await rename(pending, filePath);
}

export async function applySourceAssetFolderMigration(
  options: AssetStorageInput = {},
  settings: { runId?: string } = {},
): Promise<SourceAssetMigrationManifest> {
  const runId = safeRunId(settings.runId || `${new Date().toISOString().replace(/[:.]/g, "-")}-${randomUUID().slice(0, 8)}`);
  const root = migrationRoot(options);
  await mkdir(root, { recursive: true });
  const lockPath = join(root, ".lock");
  const lock = await open(lockPath, "wx").catch((error) => {
    if (error instanceof Error && "code" in error && error.code === "EEXIST") throw new Error("参考素材目录迁移正在运行或锁文件尚未清理");
    throw error;
  });
  try {
    const plan = await planSourceAssetFolderMigration(options);
    const { mediaRoot } = assetStoragePaths(options);
    for (const entry of plan.entries) {
      if (entry.disposition !== "copy") continue;
      const source = resolveMediaStorageKey(entry.source, mediaRoot);
      const destination = resolveMediaStorageKey(entry.destination, mediaRoot);
      const pending = `${destination}.${runId}.pending`;
      await mkdir(dirname(destination), { recursive: true });
      try {
        await copyFile(source, pending);
        const info = await stat(pending);
        if (info.size !== entry.byteSize || await sha256(pending) !== entry.sha256) throw new Error(`素材复制校验失败：${entry.assetId}`);
        await rename(pending, destination);
      } finally {
        await rm(pending, { force: true });
      }
    }
    const manifest: SourceAssetMigrationManifest = {
      version: 1,
      runId,
      createdAt: new Date().toISOString(),
      summary: {
        copied: plan.entries.filter((entry) => entry.disposition === "copy").length,
        existing: plan.entries.filter((entry) => entry.disposition === "existing").length,
        missing: plan.missing.length,
      },
      ...plan,
    };
    await writeJsonAtomic(join(root, runId, "manifest.json"), manifest, runId);
    return manifest;
  } finally {
    await lock.close();
    await rm(lockPath, { force: true });
  }
}

async function readManifest(options: AssetStorageInput, requestedRunId?: string) {
  const root = migrationRoot(options);
  const runId = requestedRunId ? safeRunId(requestedRunId) : "";
  if (!runId) {
    const candidates: SourceAssetMigrationManifest[] = [];
    for (const candidate of await readdir(root).catch(() => [] as string[])) {
      const filePath = join(root, candidate, "manifest.json");
      if (await exists(filePath)) candidates.push(JSON.parse(await readFile(filePath, "utf8")) as SourceAssetMigrationManifest);
    }
    candidates.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    if (!candidates[0]) throw new Error("找不到参考素材目录迁移清单");
    return candidates[0];
  }
  return JSON.parse(await readFile(join(root, runId, "manifest.json"), "utf8")) as SourceAssetMigrationManifest;
}

export async function verifySourceAssetFolderMigration(options: AssetStorageInput = {}, runId?: string) {
  const manifest = await readManifest(options, runId);
  const { mediaRoot } = assetStoragePaths(options);
  const errors: string[] = [];
  for (const entry of manifest.entries) {
    const destination = resolveMediaStorageKey(entry.destination, mediaRoot);
    if (!await exists(destination)) {
      errors.push(`缺少文件：${entry.destination}`);
      continue;
    }
    const info = await stat(destination);
    if (info.size !== entry.byteSize) errors.push(`文件大小不一致：${entry.destination}`);
    else if (await sha256(destination) !== entry.sha256) errors.push(`校验和不一致：${entry.destination}`);
  }
  return { ok: errors.length === 0, errors, manifest };
}
