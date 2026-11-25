import { articleDeepLink } from "./article-navigation";

export type HomeItem = {
  id: string;
  kind: "video" | "article" | "prompt";
  title: string;
  href: string;
  updatedAt: string;
  updatedLabel: string;
  state: string;
  previewUrl?: string;
  previewIsPortrait?: boolean;
};

export type GenerationJob = {
  id: string;
  title: string;
  state: string;
  updatedAt: string;
};

export type HomeContentSummary = {
  id: string;
  title: string;
  href?: string;
  updatedAt: string;
  updatedLabel?: string;
  status: string;
  previewUrl?: string;
  previewIsPortrait?: boolean;
};

export type HomeVideoSummary = Pick<HomeContentSummary, "id" | "title" | "href" | "updatedAt" | "updatedLabel" | "previewUrl" | "previewIsPortrait"> & {
  progress: number;
};

export type HomeOverview = {
  updates: HomeItem[];
  continueItems: HomeItem[];
  jobs: GenerationJob[];
};

export type HomeOverviewInput = {
  videos: readonly HomeVideoSummary[];
  prompts: readonly HomeContentSummary[];
  articles: readonly HomeContentSummary[];
  jobs: readonly GenerationJob[];
};

type HomeOverviewOptions = {
  now?: Date;
};

const HOME_TIME_ZONE = "Asia/Shanghai";
const homeDateFormatter = new Intl.DateTimeFormat("zh-CN", {
  day: "numeric",
  month: "numeric",
  timeZone: HOME_TIME_ZONE,
  year: "numeric",
});
const homeTimeFormatter = new Intl.DateTimeFormat("zh-CN", {
  hour: "2-digit",
  hourCycle: "h23",
  minute: "2-digit",
  timeZone: HOME_TIME_ZONE,
});

function contentState(status: string) {
  if (status === "draft") return "草稿";
  if (status === "published") return "已发布";
  if (status === "completed") return "已完成";
  return status;
}

function localDateParts(value: Date) {
  const parts = homeDateFormatter.formatToParts(value);
  return {
    day: Number(parts.find((part) => part.type === "day")?.value),
    month: Number(parts.find((part) => part.type === "month")?.value),
    year: Number(parts.find((part) => part.type === "year")?.value),
  };
}

function localDayNumber(value: Date) {
  const parts = localDateParts(value);
  return Date.UTC(parts.year, parts.month - 1, parts.day) / 86_400_000;
}

function fallbackUpdatedLabel(updatedAt: string, now: Date) {
  const updated = new Date(updatedAt);
  if (Number.isNaN(updated.getTime())) return updatedAt;
  const updatedParts = localDateParts(updated);
  const nowParts = localDateParts(now);
  const dayDifference = localDayNumber(now) - localDayNumber(updated);
  if (dayDifference === 0) return `今天 ${homeTimeFormatter.format(updated)}`;
  if (dayDifference === 1) return `昨天 ${homeTimeFormatter.format(updated)}`;
  if (updatedParts.year === nowParts.year) return `${updatedParts.month} 月 ${updatedParts.day} 日`;
  return `${updatedParts.year} 年 ${updatedParts.month} 月 ${updatedParts.day} 日`;
}

function sortValue(updatedAt: string) {
  const parsed = Date.parse(updatedAt);
  return Number.isNaN(parsed) ? Number.MIN_SAFE_INTEGER : parsed;
}

type HomeVideoPreviewSource = {
  id: string;
  aspectRatio: string;
  activeVersionId?: string;
  shots: readonly { id: string; frames: readonly { id: string }[] }[];
};


type HomeArticlePreviewSource = {
  id: string;
  images: readonly { id: string; sequence: number }[];
};

export function resolveVideoHomePreview(project: HomeVideoPreviewSource) {
  const cover = project.shots.flatMap((shot) => shot.frames.map((frame) => ({ shotId: shot.id, frameId: frame.id })))[0];
  if (!cover) return {};
  const version = project.activeVersionId ? `?version=${encodeURIComponent(project.activeVersionId)}` : "";
  return {
    previewUrl: `/api/video-projects/${encodeURIComponent(project.id)}/shots/${encodeURIComponent(cover.shotId)}/frames/${encodeURIComponent(cover.frameId)}/file${version}`,
    previewIsPortrait: project.aspectRatio === "9:16",
  };
}

export function resolveArticleHomePreview(article: HomeArticlePreviewSource) {
  const cover = [...article.images].sort((left, right) => left.sequence - right.sequence)[0];
  return cover
    ? { previewUrl: `/api/articles/${encodeURIComponent(article.id)}/images/${encodeURIComponent(cover.id)}/file` }
    : {};
}

function makeContentItem(kind: HomeItem["kind"], content: HomeContentSummary, now: Date): HomeItem {
  return {
    ...content,
    updatedLabel: content.updatedLabel ?? fallbackUpdatedLabel(content.updatedAt, now),
    kind,
    href: content.href ?? (kind === "prompt" ? `/prompts/${content.id}` : kind === "article" ? articleDeepLink(content.id) : `/prompts/${content.id}`),
    state: contentState(content.status),
  };
}

function isContinuable(item: HomeItem) {
  return item.kind === "video" ? item.state !== "已完成" : item.state === "草稿";
}

export function buildHomeOverview({ videos, prompts, articles, jobs }: HomeOverviewInput, { now = new Date() }: HomeOverviewOptions = {}): HomeOverview {
  const videoItems = videos.map<HomeItem>((video) => ({
    id: video.id,
    kind: "video",
    title: video.title,
    href: video.href ?? `/videos/${video.id}`,
    updatedAt: video.updatedAt,
    updatedLabel: video.updatedLabel ?? fallbackUpdatedLabel(video.updatedAt, now),
    state: video.progress >= 100 ? "已完成" : `制作中 ${video.progress}%`,
    previewUrl: video.previewUrl,
    previewIsPortrait: video.previewIsPortrait,
  }));
  const promptItems = prompts.map((prompt) => makeContentItem("prompt", prompt, now));
  const articleItems = articles.map((article) => makeContentItem("article", article, now));
  const contentItems = [...videoItems, ...promptItems, ...articleItems];
  const sortedItems = [...contentItems].sort((left, right) => sortValue(right.updatedAt) - sortValue(left.updatedAt));
  const continueItems = sortedItems.filter(isContinuable).slice(0, 4);
  const continueKeys = new Set(continueItems.map((item) => `${item.kind}:${item.id}`));

  return {
    updates: sortedItems.filter((item) => !continueKeys.has(`${item.kind}:${item.id}`)).slice(0, 4),
    continueItems,
    jobs: [...jobs],
  };
}
