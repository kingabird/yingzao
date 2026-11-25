export type PopupMediaSession<Image, VideoGroup> = {
  images?: readonly Image[];
  imageLimit?: number;
  videoGroups?: readonly VideoGroup[];
  expandedVideos?: boolean;
};

export type PopupDownloadState = {
  status: string;
  assetId?: string;
  error?: string;
};

export type PopupDownloadAction = {
  key: string;
  status: string;
  assetId?: string;
  error?: string;
};

export function mediaItemKey(kind: string, url: string): string;
export function visibleMedia<Image, VideoGroup>(session: PopupMediaSession<Image, VideoGroup> | null | undefined): { images: Image[]; videoGroups: VideoGroup[] };
export function nextImageLimit<Image>(session: Pick<PopupMediaSession<Image, unknown>, "images" | "imageLimit"> | null | undefined, pageSize?: number): number;
export function reducePopupDownloads(state: Record<string, PopupDownloadState>, action: PopupDownloadAction): Record<string, PopupDownloadState>;
