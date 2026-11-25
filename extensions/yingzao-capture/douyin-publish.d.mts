export type DouyinPublishCommand = {
  publicationId: string;
  handoffToken: string;
  localBase: "http://127.0.0.1:3000" | "http://localhost:3000";
};

export function buildDouyinPublishUrl(): string;
export function normalizeDouyinPublishCommand(value: unknown): DouyinPublishCommand | undefined;
