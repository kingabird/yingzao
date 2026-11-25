import { readdir, readFile, mkdir, writeFile, link, unlink } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { createJsonRepository } from "./json-repository";
import { selectRadarTopics } from "./topic-radar-exclusions";
import { parseFeedback, parseRadarReport, radarId, record, RadarValidationError, type RadarReport, type TopicFeedback } from "./topic-radar-schema";

export function radarReportsPath() {
  return process.env.YINGZAO_RADAR_REPORTS_PATH || join(process.cwd(), "data", "topic-radar", "reports");
}

export async function readRadarReports(storagePath = radarReportsPath()) {
  let files: string[];
  try { files = await readdir(storagePath); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { reports: [] as RadarReport[], invalidFiles: [] as string[] };
    throw error;
  }
  const results = await Promise.all(files.filter((name) => name.endsWith(".json")).map(async (name) => {
    try {
      const report = parseRadarReport(JSON.parse(await readFile(join(storagePath, name), "utf8")));
      if (name !== `${report.id}.json`) throw new RadarValidationError("文件名与简报编号不一致");
      return { report, name };
    } catch { return { report: undefined, name }; }
  }));
  return {
    reports: results.flatMap(({ report }) => report ? [report] : []).sort((a, b) => Date.parse(b.generatedAt) - Date.parse(a.generatedAt)),
    invalidFiles: results.filter(({ report }) => !report).map(({ name }) => name),
  };
}

// Publish a completely written file without ever replacing an earlier report.
export async function publishRadarReport(value: unknown, storagePath = radarReportsPath()) {
  const report = parseRadarReport(value);
  const { excluded } = selectRadarTopics(report);
  if (excluded.length) throw new RadarValidationError(`选题引用了自有账号，须排除后重新整理：${excluded.map((topic) => topic.title).join("、")}`);
  await mkdir(storagePath, { recursive: true });
  const pending = join(storagePath, `.${report.id}-${randomUUID()}.pending`);
  try {
    await writeFile(pending, `${JSON.stringify(report, null, 2)}\n`, { flag: "wx" });
    await link(pending, join(storagePath, `${report.id}.json`));
  } finally { await unlink(pending).catch(() => {}); }
  return report;
}

type FeedbackLibrary = { feedback: Record<string, TopicFeedback> };
function feedbackRepository(storagePath = process.env.YINGZAO_RADAR_FEEDBACK_PATH || join(process.cwd(), "data", "topic-radar-feedback.json")) {
  return createJsonRepository<FeedbackLibrary>({
    storagePath, schemaVersion: 1, defaultValue: () => ({ feedback: {} }),
    validate(value) {
      const input = record(record(value).feedback);
      const feedback: Record<string, TopicFeedback> = {};
      for (const [key, status] of Object.entries(input)) {
        const parsed = parseFeedback(status);
        if (!parsed) throw new RadarValidationError("已保存的标记无效");
        feedback[radarId(key)] = parsed;
      }
      return { feedback };
    },
  });
}

export async function readRadarFeedback(storagePath?: string) {
  return (await feedbackRepository(storagePath).read()).feedback;
}

export async function saveRadarFeedback(value: unknown, options: { reportsPath?: string; feedbackPath?: string } = {}) {
  const input = record(value);
  const reportId = radarId(input.reportId);
  const key = radarId(input.key);
  const status = parseFeedback(input.status);
  const { reports } = await readRadarReports(options.reportsPath);
  const report = reports.find((report) => report.id === reportId);
  if (!report || !selectRadarTopics(report).topics.some((topic) => topic.key === key)) throw new RadarValidationError("找不到这条选题，请刷新后重试");
  return feedbackRepository(options.feedbackPath).update((library) => {
    const feedback = { ...library.feedback };
    if (status === null) delete feedback[key];
    else feedback[key] = status;
    return { value: { feedback }, result: feedback };
  });
}
