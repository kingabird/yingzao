import type { DigitalAssetKind } from "./digital-asset-schema";

export type DigitalAssetStatus = "active" | "archived";

export type DigitalAssetTargetType = "project" | "video-project" | "prompt";

export type DigitalAssetSource = {
  type: "manual" | "prompt-result" | "external";
  targetId?: string;
  parentId?: string;
  originalUrl?: string;
};

export type DigitalAssetReference = {
  id: string;
  label: string;
  role: string;
  fileName: string;
  mimeType: string;
  byteSize: number;
  createdAt: string;
  sourceAssetId?: string;
  outfitGroupId?: string;
};

export type DigitalAssetOutfitGroup = {
  id: string;
  name: string;
  coverReferenceId?: string;
  sourceAssetId?: string;
};

export type DigitalAssetOutfitGroupInput = {
  groupId?: string;
  name: string;
  referenceIds?: string[];
  coverReferenceId?: string;
  sourceAssetId?: string;
};

export type DigitalAssetLink = {
  targetId: string;
  role: string;
  note: string;
  referenceIds: string[];
  createdAt: string;
};

export type DigitalAsset = {
  id: string;
  slug: string;
  href: string;
  name: string;
  kind: DigitalAssetKind;
  summary: string;
  aliases: string[];
  tags: string[];
  status: DigitalAssetStatus;
  source: DigitalAssetSource;
  profile: Record<string, string>;
  references: DigitalAssetReference[];
  outfitGroups?: DigitalAssetOutfitGroup[];
  projectLinks: DigitalAssetLink[];
  videoProjectLinks: DigitalAssetLink[];
  promptLinks: DigitalAssetLink[];
  revision: number;
  createdAt: string;
  updatedAt: string;
};

export type DigitalAssetInput = {
  name: string;
  kind: DigitalAssetKind;
  summary?: string;
  aliases?: string[];
  tags?: string[];
  profile?: Record<string, string>;
  source?: DigitalAssetSource;
};

export type DigitalAssetReferenceInput = {
  name: string;
  type: string;
  bytes: Uint8Array;
  label: string;
  role: string;
  sourceAssetId?: string;
  outfitGroupId?: string;
};

export type DigitalAssetReferenceMetadataInput = {
  label?: string;
  role: string;
};

export type DigitalAssetLinkInput = {
  targetType: DigitalAssetTargetType;
  targetId: string;
  role: string;
  note: string;
  referenceIds?: string[];
};

export type DigitalAssetWriteOptions = {
  expectedRevision?: unknown;
  storagePath?: string;
  mediaRoot?: string;
  promptStoragePath?: string;
  projectStoragePath?: string;
  videoProjectStoragePath?: string;
  idFactory?: () => string;
  referenceIdFactory?: () => string;
  now?: () => string;
};

export type DigitalAssetContextSnapshot = {
  assetId: string;
  revision: number;
  name: string;
  kind: DigitalAssetKind;
  profile: Record<string, string>;
  referenceIds: string[];
  role: string;
  note: string;
};

export type DigitalAssetContext = { text: string; snapshots: DigitalAssetContextSnapshot[] };

export type DigitalAssetStore = { assets: DigitalAsset[] };
