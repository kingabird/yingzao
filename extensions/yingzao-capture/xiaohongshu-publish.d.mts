export type XiaohongshuPublicationMode = "image" | "long-form";

export type XiaohongshuPublishCommand = {
  publicationId: string;
  handoffToken: string;
  localBase: "http://127.0.0.1:3000" | "http://localhost:3000";
};

export function buildXiaohongshuPublishUrl(mode: XiaohongshuPublicationMode): string;
export function normalizeXiaohongshuPublishCommand(value: unknown): XiaohongshuPublishCommand | undefined;
