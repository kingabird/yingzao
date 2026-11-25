import type { DigitalAsset } from "@/lib/digital-assets";
import type { PoseAsset } from "@/lib/pose-assets";

export function digitalAssetFixture(overrides: Partial<DigitalAsset> = {}): DigitalAsset {
  return {
    id: "asset-1",
    slug: "li-wu",
    href: "/digital-assets/li-wu",
    name: "黎雾",
    kind: "character",
    summary: "角色资产",
    aliases: [],
    tags: [],
    status: "active",
    source: { type: "manual" },
    profile: {},
    references: [
      { id: "front", label: "正面标准照", role: "identity", fileName: "front.png", mimeType: "image/png", byteSize: 10, createdAt: "2026-08-30T00:00:00.000Z" },
      { id: "pose", label: "站姿参考", role: "pose", fileName: "pose.png", mimeType: "image/png", byteSize: 10, createdAt: "2026-08-30T00:00:00.000Z" },
    ],
    projectLinks: [],
    videoProjectLinks: [],
    promptLinks: [],
    revision: 1,
    createdAt: "2026-08-30T00:00:00.000Z",
    updatedAt: "2026-08-30T00:00:00.000Z",
    ...overrides,
  };
}

export function poseAssetFixture(overrides: Partial<PoseAsset> = {}): PoseAsset {
  return {
    id: "pose-1",
    slug: "seated-pose",
    href: "/poses/seated-pose",
    name: "托腮并腿坐姿",
    summary: "",
    tags: [],
    status: "active",
    revision: 1,
    primaryVariantId: "neutral-standard",
    variants: [
      { id: "original", role: "original", label: "原始参考", fileName: "original.jpg", mimeType: "image/jpeg", byteSize: 10, createdAt: "2026-08-30T00:00:00.000Z" },
      { id: "neutral-standard", role: "neutral", label: "中性人体 · neutral-articulated-v1", fileName: "neutral.png", mimeType: "image/png", byteSize: 10, createdAt: "2026-08-30T00:00:00.000Z" },
    ],
    createdAt: "2026-08-30T00:00:00.000Z",
    updatedAt: "2026-08-30T00:00:00.000Z",
    ...overrides,
  };
}
