export const TOPIC_CATEGORIES = ["插画与东方美学", "建筑与空间", "静物与海报", "穿搭与色彩", "人像与电影感", "季节与日常情绪", "街头与城市", "人物写真", "服饰造型", "动作参考", "艺术灵感"] as const;
export const REVIEW_LABELS = { card: "仅读搜索卡片", link: "已核对链接与身份", detail: "已核对图片与正文" } as const;
export type RadarReview = { level: keyof typeof REVIEW_LABELS; checkedAt: string; note: string };
export type RadarSample = { id: string; title: string; url: string; author: string; likes: string | null; publishedAt: string | null; review?: RadarReview };
export type RadarQuery = { keyword: string; observedAt: string; sort: string | null; period: string | null; status: "completed" | "partial" | "failed"; issue?: string; samples: RadarSample[] };
export type RadarBatch = { id: string; source: string; queries: RadarQuery[] };
export const SIGNAL_LABELS = { platform: "平台趋势线索", editorial: "编辑专题", forecast: "年度预测", search: "站内搜索样本" } as const;
export const FEEDBACK_LABELS = { interested: "想做", dismissed: "不感兴趣", done: "做过了" } as const;
export type TopicFeedback = keyof typeof FEEDBACK_LABELS;
export type RadarSource = {
  title: string;
  url: string;
  publisher: string;
  publishedAt: string;
  period: string;
  region: string;
  observedAt: string;
  evidence: string;
  review?: RadarReview;
  author?: string;
  likes?: string | null;
};
export type RadarTopic = {
  key: string;
  title: string;
  category: typeof TOPIC_CATEGORIES[number];
  signal: keyof typeof SIGNAL_LABELS;
  rationale: string;
  angle: string;
  format: string;
  shots: string[];
  keywords: string[];
  sources: RadarSource[];
  placement?: "priority" | "backup";
  backupReason?: string;
  sampleIds?: string[];
};
export type RadarReport = {
  schemaVersion: 1;
  id: string;
  generatedAt: string;
  title: string;
  summary: string;
  coverage: string;
  limitations: string[];
  topics: RadarTopic[];
  batch?: RadarBatch;
};

export class RadarValidationError extends Error {}

export function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new RadarValidationError("选题数据格式无效");
  return value as Record<string, unknown>;
}

function text(value: unknown, maximum = 1500): string {
  if (typeof value !== "string" || !value.trim() || value.length > maximum) throw new RadarValidationError("选题文本为空或过长");
  return value.trim();
}

export function radarId(value: unknown): string {
  const result = text(value, 100);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(result)) throw new RadarValidationError("选题编号无效");
  return result;
}

function timestamp(value: unknown): string {
  const result = text(value, 50);
  if (!/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(result) || Number.isNaN(Date.parse(result))) throw new RadarValidationError("选题时间无效");
  return result;
}

function list<T>(value: unknown, parse: (item: unknown) => T, maximum: number, minimum = 1): T[] {
  if (!Array.isArray(value) || value.length < minimum || value.length > maximum) throw new RadarValidationError("选题列表为空或过长");
  return value.map(parse);
}

function webUrl(value: unknown) {
  const url = text(value, 4000);
  try {
    const parsed = new URL(url);
    if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password) throw new Error();
  } catch { throw new RadarValidationError("来源必须是有效网页地址"); }
  return url;
}

function review(value: unknown): RadarReview {
  const item = record(value);
  if (!(typeof item.level === "string" && Object.hasOwn(REVIEW_LABELS, item.level))) throw new RadarValidationError("来源核对状态无效");
  return { level: item.level as RadarReview["level"], checkedAt: timestamp(item.checkedAt), note: text(item.note, 500) };
}

function likes(value: unknown) {
  if (value === null) return null;
  const result = text(value, 30);
  if (!/^\d[\d,.]*(?:万|千|亿|[kKwW])?\+?$/.test(result)) throw new RadarValidationError("点赞显示值无效");
  return result;
}

export function parseRadarBatch(value: unknown): RadarBatch {
  const item = record(value);
  const queries = list(item.queries, (value): RadarQuery => {
    const query = record(value);
    if (!["completed", "partial", "failed"].includes(String(query.status))) throw new RadarValidationError("采集结果状态无效");
    const samples = list(query.samples, (value): RadarSample => {
      const row = record(value);
      return { id: radarId(row.id), title: text(row.title, 500), url: webUrl(row.url), author: text(row.author, 100), likes: likes(row.likes), publishedAt: row.publishedAt === null ? null : text(row.publishedAt, 100), ...(row.review === undefined ? {} : { review: review(row.review) }) };
    }, 50, 0);
    if (new Set(samples.map((row) => row.id)).size !== samples.length) throw new RadarValidationError("单词样本编号重复");
    if (query.status === "failed" && samples.length) throw new RadarValidationError("失败的搜索不能携带成功样本");
    return { keyword: text(query.keyword, 100), observedAt: timestamp(query.observedAt), sort: query.sort === null ? null : text(query.sort, 100), period: query.period === null ? null : text(query.period, 100), status: query.status as RadarQuery["status"], ...(query.status === "completed" ? {} : { issue: text(query.issue, 500) }), samples };
  }, 10);
  if (new Set(queries.map((query) => query.keyword)).size !== queries.length) throw new RadarValidationError("批次关键词重复");
  return { id: radarId(item.id), source: text(item.source, 100), queries };
}

export function radarBatchStats(batch: RadarBatch) {
  const samples = batch.queries.flatMap((query) => query.samples);
  return { raw: samples.length, unique: new Set(samples.map((sample) => sample.id)).size };
}

function source(value: unknown): RadarSource {
  const item = record(value);
  return { title: text(item.title, 300), url: webUrl(item.url), publisher: text(item.publisher, 100), publishedAt: text(item.publishedAt, 100), period: text(item.period, 300), region: text(item.region, 300), observedAt: timestamp(item.observedAt), evidence: text(item.evidence), ...(item.review === undefined ? {} : { review: review(item.review) }), ...(item.author === undefined ? {} : { author: text(item.author, 100) }), ...(item.likes === undefined ? {} : { likes: likes(item.likes) }) };
}

function topic(value: unknown): RadarTopic {
  const item = record(value);
  const category = TOPIC_CATEGORIES.find((entry) => entry === item.category);
  const signal = Object.keys(SIGNAL_LABELS).find((entry) => entry === item.signal) as RadarTopic["signal"] | undefined;
  if (!category || !signal) throw new RadarValidationError("选题分类或依据类型无效");
  if (item.placement !== undefined && item.placement !== "priority" && item.placement !== "backup") throw new RadarValidationError("选题推荐分组无效");
  return { key: radarId(item.key), title: text(item.title, 160), category, signal, rationale: text(item.rationale), angle: text(item.angle), format: text(item.format, 300), shots: list(item.shots, (entry) => text(entry, 400), 8), keywords: list(item.keywords, (entry) => text(entry, 100), 8), sources: list(item.sources, source, 6), ...(item.placement === undefined ? {} : { placement: item.placement as RadarTopic["placement"] }), ...(item.placement === "backup" ? { backupReason: text(item.backupReason, 500) } : {}), ...(item.sampleIds === undefined ? {} : { sampleIds: [...new Set(list(item.sampleIds, radarId, 50))] }) };
}

export function parseRadarReport(value: unknown): RadarReport {
  const item = record(value);
  if (item.schemaVersion !== 1) throw new RadarValidationError("选题简报版本不支持");
  const batch = item.batch === undefined ? undefined : parseRadarBatch(item.batch);
  const topics = list(item.topics, topic, 12, batch ? 0 : 1);
  if (new Set(topics.map((entry) => entry.key)).size !== topics.length) throw new RadarValidationError("选题重复，请先合并同类主题");
  const generatedAt = timestamp(item.generatedAt);
  if (topics.some((entry) => entry.sources.some((reference) => Date.parse(reference.observedAt) > Date.parse(generatedAt)))) throw new RadarValidationError("来源核对时间晚于简报时间");
  const samples = batch?.queries.flatMap((query) => query.samples) ?? [];
  const sampleIds = new Set(samples.map((sample) => sample.id));
  if (topics.some((entry) => entry.sampleIds?.some((id) => !sampleIds.has(id)))) throw new RadarValidationError("选题引用了批次之外的样本");
  const reviews = [...samples.map((sample) => sample.review), ...topics.flatMap((entry) => entry.sources.map((source) => source.review))];
  if (batch?.queries.some((query) => Date.parse(query.observedAt) > Date.parse(generatedAt)) || reviews.some((review) => review && Date.parse(review.checkedAt) > Date.parse(generatedAt))) throw new RadarValidationError("采集或核对时间晚于简报时间");
  return { schemaVersion: 1, id: radarId(item.id), generatedAt, title: text(item.title, 160), summary: text(item.summary), coverage: text(item.coverage), limitations: list(item.limitations, (entry) => text(entry), 8), topics, ...(batch ? { batch } : {}) };
}

export function parseFeedback(value: unknown): TopicFeedback | null {
  if (value === null) return null;
  if (value === "interested" || value === "dismissed" || value === "done") return value;
  throw new RadarValidationError("选题标记无效");
}
