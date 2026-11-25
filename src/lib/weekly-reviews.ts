import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

export type WeeklyReviewStatus = "verified" | "partial" | "unverified";

export type WeeklyReview = {
  week: string;
  title: string;
  generatedAt: string;
  coverage: string;
  status: WeeklyReviewStatus;
  summary: string;
  highlights: string[];
  nextAction: string;
  body: string;
};

export type WeeklyReviewList = { reviews: WeeklyReview[]; invalidFiles: string[] };

export class WeeklyReviewValidationError extends Error {}

const WEEK_PATTERN = /^\d{4}-W(?:0[1-9]|[1-4]\d|5[0-3])$/;

function defaultStoragePath() {
  return process.env.YINGZAO_WEEKLY_REVIEWS_PATH || join(process.cwd(), "data", "weekly-reviews");
}

function requiredValue(values: Map<string, string>, key: string) {
  const value = values.get(key)?.trim();
  if (!value) throw new WeeklyReviewValidationError(`${key}不能为空`);
  return value;
}

function limitedValue(values: Map<string, string>, key: string, maximumLength: number) {
  const value = requiredValue(values, key);
  if (value.length > maximumLength) throw new WeeklyReviewValidationError(`${key}过长`);
  return value;
}

function readHighlights(values: Map<string, string>) {
  const highlights = limitedValue(values, "highlights", 160).split("|").map((item) => item.trim()).filter(Boolean);
  if (!highlights.length || highlights.length > 3 || highlights.some((item) => item.length > 48)) {
    throw new WeeklyReviewValidationError("highlights格式无效");
  }
  return highlights;
}

function parseReview(source: string, expectedWeek: string): WeeklyReview {
  const matched = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(source);
  if (!matched) throw new WeeklyReviewValidationError("front matter 格式无效");

  const values = new Map<string, string>();
  for (const line of matched[1].split(/\r?\n/)) {
    const separator = line.indexOf(":");
    if (separator === -1) throw new WeeklyReviewValidationError("front matter 字段格式无效");
    values.set(line.slice(0, separator).trim(), line.slice(separator + 1).trim());
  }

  const week = requiredValue(values, "week");
  if (!WEEK_PATTERN.test(week)) throw new WeeklyReviewValidationError("周次格式无效");
  if (week !== expectedWeek) throw new WeeklyReviewValidationError("文件名与周次不一致");

  const generatedAt = requiredValue(values, "generated_at");
  if (Number.isNaN(Date.parse(generatedAt))) throw new WeeklyReviewValidationError("生成时间格式无效");

  const status = requiredValue(values, "status");
  if (status !== "verified" && status !== "partial" && status !== "unverified") {
    throw new WeeklyReviewValidationError("状态无效");
  }

  return {
    week,
    title: requiredValue(values, "title"),
    generatedAt,
    coverage: requiredValue(values, "coverage"),
    status,
    summary: limitedValue(values, "summary", 120),
    highlights: readHighlights(values),
    nextAction: limitedValue(values, "next_action", 120),
    body: matched[2].trim(),
  };
}

async function readReviewFile(fileName: string, storagePath: string) {
  const expectedWeek = fileName.slice(0, -3);
  return parseReview(await readFile(join(storagePath, fileName), "utf8"), expectedWeek);
}

export async function readWeeklyReviews(storagePath = defaultStoragePath()): Promise<WeeklyReviewList> {
  let entries: string[];
  try {
    entries = await readdir(storagePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { reviews: [], invalidFiles: [] };
    throw error;
  }

  const files = entries.filter((entry) => entry.endsWith(".md") && !entry.startsWith("."));
  const results = await Promise.all(files.map(async (fileName) => {
    try {
      return { fileName, review: await readReviewFile(fileName, storagePath) };
    } catch {
      return { fileName, review: undefined };
    }
  }));

  return {
    reviews: results.flatMap(({ review }) => review ? [review] : []).sort((left, right) => right.week.localeCompare(left.week)),
    invalidFiles: results.flatMap(({ fileName, review }) => review ? [] : [fileName]).sort(),
  };
}

export async function getWeeklyReview(week: string, storagePath = defaultStoragePath()): Promise<WeeklyReview | undefined> {
  if (!WEEK_PATTERN.test(week)) throw new WeeklyReviewValidationError("周次格式无效");
  try {
    return await readReviewFile(`${week}.md`, storagePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}
