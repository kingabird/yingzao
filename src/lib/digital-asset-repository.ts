import { join } from "node:path";
import { createJsonRepository } from "./json-repository";
import { mediaRootPath } from "./media-storage";
import { DigitalAssetValidationError } from "./digital-asset-validation";
import type { DigitalAssetStore, DigitalAssetWriteOptions } from "./digital-asset-types";

export function defaultStoragePath() {
  return process.env.YINGZAO_DIGITAL_ASSETS_PATH || join(process.cwd(), "data", "digital-assets.json");
}

export function paths(options: DigitalAssetWriteOptions = {}) {
  const storagePath = options.storagePath || defaultStoragePath();
  return { storagePath, mediaRoot: options.mediaRoot || mediaRootPath() };
}

export function repository(storagePath: string) {
  return createJsonRepository<DigitalAssetStore>({
    storagePath, schemaVersion: 1, defaultValue: () => ({ assets: [] }),
    migrations: { 0: (value) => value },
    validate(value) {
      const parsed = value as DigitalAssetStore;
      if (!parsed || !Array.isArray(parsed.assets)) throw new DigitalAssetValidationError("数字资产资料库格式无效");
      return { assets: parsed.assets.map((asset) => {
        if (!asset || typeof asset.id !== "string" || typeof asset.name !== "string" || !Array.isArray(asset.references)
          || !Number.isSafeInteger(asset.revision) || asset.revision < 1) throw new DigitalAssetValidationError("数字资产记录格式无效");
        return { ...asset,
          projectLinks: Array.isArray(asset.projectLinks) ? asset.projectLinks : [],
          videoProjectLinks: Array.isArray(asset.videoProjectLinks) ? asset.videoProjectLinks : [],
          promptLinks: Array.isArray(asset.promptLinks) ? asset.promptLinks : [],
        };
      }) };
    },
  });
}

export function readStore(storagePath: string) { return repository(storagePath).read(); }
