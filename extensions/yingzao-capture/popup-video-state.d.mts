export type VideoVariant = {
  kind?: string;
  url: string;
  previewUrl?: string;
  posterUrl?: string;
  width?: number;
  height?: number;
  bitrate?: number;
};

export type VideoGroup = {
  key: string;
  posterUrl?: string;
  variants: VideoVariant[];
};

export function qualityLabel(variant: Partial<VideoVariant> | null | undefined): string;
export function emptyVideoMessage(sourceUrl: string | null | undefined): string;
export function mergeInspectedVideoGroups(existing: readonly VideoGroup[] | unknown, inspected: readonly VideoGroup[] | unknown): VideoGroup[];
export function previewSource(variant: VideoVariant | null | undefined, asset?: { status?: string; assetId?: string }): { mode: "direct" | "hls" | "local"; url: string };
export function nextActivePreview(currentKey: string, requestedKey: string): string;
