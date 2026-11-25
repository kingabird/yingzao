export type ImageCandidate = {
  url?: string;
  width?: number;
  height?: number;
  alt?: string;
};

export type RankedImageCandidate = {
  url: string;
  width: number;
  height: number;
  alt: string;
};

export type VideoCandidate = {
  url?: string;
  kind?: "direct" | "hls";
  groupKey?: string;
  width?: number;
  height?: number;
  bitrate?: number;
  durationSec?: number;
  posterUrl?: string;
  audioSourceUrl?: string;
  mediaRole?: "video" | "audio";
  container?: string;
  hasAudio?: boolean;
};

export type RankedVideoVariant = {
  url: string;
  kind: "direct" | "hls";
  width: number;
  height: number;
  bitrate: number;
  durationSec: number;
  posterUrl: string;
  audioSourceUrl: string;
  container: string;
  hasAudio?: boolean;
};

export type RankedVideoGroup = { key: string; variants: RankedVideoVariant[] };

export type ObservedMediaDetails = {
  url?: string;
  type?: string;
  contentType?: string;
  tabId?: number;
  documentUrl?: string;
  initiator?: string;
};

export type ObservedMedia = {
  url: string;
  kind: "direct" | "hls";
  tabId: number;
  observedAt: number;
  mediaRole?: "video" | "audio";
  groupKey?: string;
  width?: number;
  height?: number;
  bitrate?: number;
  durationSec?: number;
  container?: string;
};

export function rankImageCandidates(candidates: readonly ImageCandidate[] | unknown, limit?: number): RankedImageCandidate[];
export function groupVideoCandidates(candidates: readonly VideoCandidate[] | unknown, limit?: number): RankedVideoGroup[];
export function classifyObservedMedia(details: ObservedMediaDetails | null | undefined): ObservedMedia | undefined;
export function scanPageMedia(): { images: RankedImageCandidate[]; videos: RankedVideoVariant[] };
