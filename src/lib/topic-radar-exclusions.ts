import type { RadarReport } from "./topic-radar-schema";

// User-confirmed own accounts. Match author names exactly, never note titles.
export const RADAR_OWN_XHS_ACCOUNTS = ["乔万尼的罐头"] as const;

type AuthoredSource = { url: string; author?: string; publisher?: string };
const normalize = (value: string) => value.normalize("NFKC").trim();

function xhsUrl(value: string) {
  try {
    const url = new URL(value);
    return url.hostname === "xiaohongshu.com" || url.hostname.endsWith(".xiaohongshu.com") ? url : undefined;
  } catch { return undefined; }
}

export function isOwnRadarSource(source: AuthoredSource) {
  if (!xhsUrl(source.url)) return false;
  const author = source.author ?? source.publisher?.match(/^小红书\s*·\s*(.+)$/)?.[1] ?? source.publisher ?? "";
  return RADAR_OWN_XHS_ACCOUNTS.some((name) => normalize(author) === normalize(name));
}

function noteId(value: string) {
  return xhsUrl(value)?.pathname.match(/^\/(?:explore|search_result)\/([a-f0-9]{24})\/?$/)?.[1];
}

export function selectRadarTopics(report: RadarReport) {
  const ownSamples = report.batch?.queries.flatMap((query) => query.samples).filter(isOwnRadarSource) ?? [];
  const sampleIds = new Set(ownSamples.map((sample) => sample.id));
  const noteIds = new Set(ownSamples.flatMap((sample) => noteId(sample.url) ?? []));
  const excluded = report.topics.filter((topic) => topic.sampleIds?.some((id) => sampleIds.has(id)) || topic.sources.some((source) => {
    const id = noteId(source.url);
    return isOwnRadarSource(source) || (id !== undefined && noteIds.has(id));
  }));
  const excludedKeys = new Set(excluded.map((topic) => topic.key));
  // Even a mixed-source topic needs editorial review: its angle/rationale may
  // depend on the own-account source. Do not silently keep that derived text.
  return { topics: report.topics.filter((topic) => !excludedKeys.has(topic.key)), excluded };
}
