import { DIGITAL_ASSET_KIND_LABELS, type DigitalAsset } from "./digital-assets";
import { selectPromptPreview, type PromptPreviewAsset } from "./prompt-preview";
import type { Prompt } from "./prompts";
import type { VideoProject } from "./video-projects";

export type VideoAssociationSource = "explicit" | "frame" | "both";

export type VideoRelatedPrompt = {
  id: string;
  href: string;
  title: string;
  category: string;
  status: string;
  resultCount: number;
  associationSource: VideoAssociationSource;
  canRemove: boolean;
};

export type VideoRelatedDigitalAsset = {
  id: string;
  href: string;
  name: string;
  kind: string;
  referenceCount: number;
  revision: number;
  associationSource: VideoAssociationSource;
  canRemove: boolean;
};

export type VideoPromptAssociationOption = Pick<VideoRelatedPrompt, "id" | "href" | "title" | "category" | "status" | "resultCount"> & {
  previewUrl?: string;
  previewIsPortrait?: boolean;
};

export type VideoDigitalAssetAssociationOption = {
  id: string;
  href: string;
  name: string;
  kind: string;
  status: DigitalAsset["status"];
  revision: number;
  references: Array<{ id: string; label: string; category: string; url: string }>;
  link?: { role: string; note: string; referenceIds: string[] };
};

function associationSource(explicit: boolean, frame: boolean): VideoAssociationSource {
  return explicit && frame ? "both" : explicit ? "explicit" : "frame";
}

export function createVideoPromptAssociationOption(prompt: Prompt, previewAsset?: PromptPreviewAsset): VideoPromptAssociationOption {
  const preview = selectPromptPreview(prompt, previewAsset);
  return {
    id: prompt.id,
    href: `/prompts/${prompt.id}`,
    title: prompt.title,
    category: prompt.category,
    status: prompt.status === "published" ? "已发布" : "草稿",
    resultCount: prompt.results.length,
    ...(preview ? { previewUrl: preview.url, previewIsPortrait: preview.isPortrait } : {}),
  };
}

export function collectVideoProjectAssociations(project: VideoProject, prompts: Prompt[], assets: DigitalAsset[]) {
  const frameSources = project.shots.flatMap((shot) => shot.frames.map((frame) => frame.source));
  const referencedPromptIds = new Set(frameSources.filter((source) => source.type === "prompt-result").map((source) => source.parentId));
  const referencedAssetIds = new Set(frameSources.filter((source) => source.type === "digital-asset-reference").map((source) => source.parentId));

  const relatedPrompts: VideoRelatedPrompt[] = prompts.flatMap((prompt) => {
    const explicit = prompt.projectIds.includes(project.id);
    const frame = referencedPromptIds.has(prompt.id);
    if (!explicit && !frame) return [];
    return [{
      id: prompt.id,
      href: `/prompts/${prompt.id}`,
      title: prompt.title,
      category: prompt.category,
      status: prompt.status === "published" ? "已发布" : "草稿",
      resultCount: prompt.results.length,
      associationSource: associationSource(explicit, frame),
      canRemove: explicit,
    }];
  });

  const relatedAssets: VideoRelatedDigitalAsset[] = assets.flatMap((asset) => {
    const explicit = asset.videoProjectLinks.some((link) => link.targetId === project.id);
    const frame = referencedAssetIds.has(asset.id);
    if (!explicit && !frame) return [];
    return [{
      id: asset.id,
      href: asset.href,
      name: asset.name,
      kind: DIGITAL_ASSET_KIND_LABELS[asset.kind],
      referenceCount: asset.references.length,
      revision: asset.revision,
      associationSource: associationSource(explicit, frame),
      canRemove: explicit,
    }];
  });

  return { prompts: relatedPrompts, assets: relatedAssets };
}
