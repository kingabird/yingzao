import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { CaptureImportPartialError, importCaptureAsPrompt, importFormattedCaptureAsPrompt } from "./capture-import";
import { defaultCodexOrganizerOptions, type CodexOrganizerOptions } from "./codex-organizer-options";
import { formatCaptureTextWithCodex } from "./capture-formatting";
import { getCapture, updateCaptureRawText } from "./captures";

export const MAX_CONCURRENT_CAPTURE_ORGANIZATIONS = 3;

export type CaptureOrganizationJobStatus = "queued" | "running" | "succeeded" | "failed" | "cancelled";
export type CaptureImportWorkflow = "codex-organize" | "format-import";
export type CaptureImportStage = "" | "organizing" | "formatting" | "extracting" | "importing";

export type CaptureOrganizationJob = {
  id: string;
  captureId: string;
  workflow: CaptureImportWorkflow;
  stage: CaptureImportStage;
  status: CaptureOrganizationJobStatus;
  promptId: string;
  partial: boolean;
  error: string;
  createdAt: string;
  updatedAt: string;
  workerId: string;
} & CodexOrganizerOptions;

type CaptureOrganizationJobLibrary = { jobs: CaptureOrganizationJob[] };
type JobResult = { promptId: string; partial?: boolean; error?: string };
type JobRunner = (captureId: string, signal: AbortSignal, options: CodexOrganizerOptions, context: { workflow: CaptureImportWorkflow; setStage: (stage: CaptureImportStage) => Promise<void> }) => Promise<JobResult>;

const writeQueues = new Map<string, Promise<void>>();

function locked<T>(storagePath: string, operation: () => Promise<T>) {
  const previous = writeQueues.get(storagePath) ?? Promise.resolve();
  const result = previous.then(operation, operation);
  writeQueues.set(storagePath, result.then(() => undefined, () => undefined));
  return result;
}

function defaultStoragePath() {
  return process.env.YINGZAO_CAPTURE_ORGANIZATION_JOBS_PATH || join(process.cwd(), "data", "capture-organization-jobs.json");
}

function normalizeError(error: unknown) {
  return (error instanceof Error ? error.message : "整理并入库失败").trim().slice(0, 1000) || "整理并入库失败";
}

function isJob(value: unknown): value is CaptureOrganizationJob {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const job = value as Record<string, unknown>;
  return typeof job.id === "string"
    && typeof job.captureId === "string"
    && (job.workflow === undefined || job.workflow === "codex-organize" || job.workflow === "format-import")
    && (job.stage === undefined || job.stage === "" || ["organizing", "formatting", "extracting", "importing"].includes(String(job.stage)))
    && ["queued", "running", "succeeded", "failed", "cancelled"].includes(String(job.status))
    && typeof job.promptId === "string"
    && typeof job.partial === "boolean"
    && typeof job.error === "string"
    && typeof job.createdAt === "string"
    && typeof job.updatedAt === "string"
    && typeof job.workerId === "string"
    && (job.model === undefined || job.model === "gpt-5.6-terra" || job.model === "gpt-5.6-sol")
    && (job.reasoningEffort === undefined || ["low", "medium", "high"].includes(String(job.reasoningEffort)));
}

async function readLibrary(storagePath: string): Promise<CaptureOrganizationJobLibrary> {
  try {
    const value = JSON.parse(await readFile(storagePath, "utf8")) as { jobs?: unknown };
    if (!Array.isArray(value.jobs) || !value.jobs.every(isJob)) throw new Error("整理任务文件格式无效");
    return { jobs: value.jobs.map((job) => ({ ...defaultCodexOrganizerOptions, ...job, workflow: job.workflow ?? "codex-organize", stage: job.stage ?? "" })) };
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
    const library = { jobs: [] };
    await writeLibrary(library, storagePath);
    return library;
  }
}

async function writeLibrary(library: CaptureOrganizationJobLibrary, storagePath: string) {
  await mkdir(dirname(storagePath), { recursive: true });
  const pendingPath = `${storagePath}.${randomUUID()}.tmp`;
  await writeFile(pendingPath, `${JSON.stringify(library, null, 2)}\n`, "utf8");
  await rename(pendingPath, storagePath);
}

async function defaultRunner(captureId: string, signal: AbortSignal, options: CodexOrganizerOptions, context: { workflow: CaptureImportWorkflow; setStage: (stage: CaptureImportStage) => Promise<void> }): Promise<JobResult> {
  try {
    if (context.workflow === "format-import") {
      const capture = await getCapture(captureId);
      if (!capture) throw new Error("没有找到这条采集内容");
      const formattedText = await formatCaptureTextWithCodex({ sourceText: capture.rawText, ...options }, signal);
      if (formattedText !== capture.rawText && !await updateCaptureRawText(captureId, formattedText)) {
        throw new Error("格式整理完成前，这条采集内容已被删除");
      }
      await context.setStage("extracting");
      const result = await importFormattedCaptureAsPrompt(captureId, signal, undefined, options);
      return { promptId: result.prompt.id };
    }
    const result = await importCaptureAsPrompt(captureId, signal, undefined, options);
    return { promptId: result.prompt.id };
  } catch (error) {
    if (error instanceof CaptureImportPartialError) return { promptId: error.promptId, partial: true, error: error.message };
    throw error;
  }
}

export function createCaptureOrganizationScheduler({
  storagePath = defaultStoragePath(),
  run = defaultRunner,
  maxConcurrent = MAX_CONCURRENT_CAPTURE_ORGANIZATIONS,
}: {
  storagePath?: string;
  run?: JobRunner;
  maxConcurrent?: number;
} = {}) {
  if (!Number.isInteger(maxConcurrent) || maxConcurrent < 1) throw new Error("整理并发数必须是正整数");

  const workerId = randomUUID();
  const controllers = new Map<string, AbortController>();
  let active = 0;
  let draining = false;
  let recovered = false;

  async function updateJob(id: string, update: (job: CaptureOrganizationJob) => void) {
    return locked(storagePath, async () => {
      const library = await readLibrary(storagePath);
      const job = library.jobs.find((item) => item.id === id);
      if (!job) return undefined;
      update(job);
      job.updatedAt = new Date().toISOString();
      await writeLibrary(library, storagePath);
      return { ...job };
    });
  }

  async function recover() {
    if (recovered) return;
    await locked(storagePath, async () => {
      const library = await readLibrary(storagePath);
      let changed = false;
      for (const job of library.jobs) {
        if (job.status === "running" && job.workerId !== workerId) {
          job.status = "queued";
          job.workerId = "";
          job.updatedAt = new Date().toISOString();
          changed = true;
        }
      }
      if (changed) await writeLibrary(library, storagePath);
    });
    recovered = true;
  }

  async function takeNext() {
    return locked(storagePath, async () => {
      const library = await readLibrary(storagePath);
      const job = library.jobs.find((item) => item.status === "queued");
      if (!job) return undefined;
      job.status = "running";
      job.stage = job.workflow === "format-import" ? "formatting" : "organizing";
      job.workerId = workerId;
      job.updatedAt = new Date().toISOString();
      await writeLibrary(library, storagePath);
      return { ...job };
    });
  }

  async function runJob(job: CaptureOrganizationJob) {
    const controller = new AbortController();
    controllers.set(job.id, controller);
    try {
      const result = await run(job.captureId, controller.signal, { model: job.model, reasoningEffort: job.reasoningEffort }, {
        workflow: job.workflow,
        setStage: async (stage) => { await updateJob(job.id, (current) => { current.stage = stage; }); },
      });
      await updateJob(job.id, (current) => {
        if (current.status !== "running" || current.workerId !== workerId) return;
        current.status = "succeeded";
        current.promptId = result.promptId;
        current.partial = Boolean(result.partial);
        current.error = result.error ?? "";
        current.workerId = "";
        current.stage = "";
      });
    } catch (error) {
      if (controller.signal.aborted) return;
      await updateJob(job.id, (current) => {
        if (current.status !== "running" || current.workerId !== workerId) return;
        current.status = "failed";
        current.error = normalizeError(error);
        current.workerId = "";
        current.stage = "";
      });
    } finally {
      controllers.delete(job.id);
    }
  }

  async function drain() {
    if (draining) return;
    draining = true;
    try {
      while (active < maxConcurrent) {
        const job = await takeNext();
        if (!job) break;
        active += 1;
        void runJob(job).finally(() => {
          active -= 1;
          void drain();
        });
      }
    } finally {
      draining = false;
    }
  }

  async function list() {
    await recover();
    const jobs = (await readLibrary(storagePath)).jobs.map((job) => ({ ...job }));
    void drain();
    return jobs;
  }

  async function enqueue(captureId: string, options: CodexOrganizerOptions = defaultCodexOrganizerOptions, workflow: CaptureImportWorkflow = "codex-organize") {
    const normalizedId = captureId.trim();
    if (!normalizedId) throw new Error("采集编号不能为空");
    await recover();
    const job = await locked(storagePath, async () => {
      const library = await readLibrary(storagePath);
      const existing = library.jobs.find((item) => item.captureId === normalizedId && (item.status === "queued" || item.status === "running"));
      if (existing) return { ...existing };
      const now = new Date().toISOString();
      const created: CaptureOrganizationJob = {
        id: randomUUID(), captureId: normalizedId, workflow, stage: "", status: "queued", promptId: "", partial: false, error: "", createdAt: now, updatedAt: now, workerId: "", ...options,
      };
      library.jobs.unshift(created);
      await writeLibrary(library, storagePath);
      return { ...created };
    });
    void drain();
    return job;
  }

  async function cancel(captureId: string, workflow?: CaptureImportWorkflow) {
    await recover();
    let cancelledJobId = "";
    const job = await locked(storagePath, async () => {
      const library = await readLibrary(storagePath);
      const current = library.jobs.find((item) => item.captureId === captureId && (!workflow || item.workflow === workflow) && (item.status === "queued" || item.status === "running"));
      if (!current) return undefined;
      current.status = "cancelled";
      current.error = "已取消整理";
      current.workerId = "";
      current.stage = "";
      current.updatedAt = new Date().toISOString();
      cancelledJobId = current.id;
      await writeLibrary(library, storagePath);
      return { ...current };
    });
    if (cancelledJobId) controllers.get(cancelledJobId)?.abort();
    return job;
  }

  return { enqueue, list, cancel };
}

const scheduler = createCaptureOrganizationScheduler();

export const enqueueCaptureOrganization = scheduler.enqueue;
export const listCaptureOrganizationJobs = scheduler.list;
export const cancelCaptureOrganization = (captureId: string) => scheduler.cancel(captureId, "codex-organize");
export const enqueueCaptureFormatImport = (captureId: string, options: CodexOrganizerOptions = defaultCodexOrganizerOptions) => scheduler.enqueue(captureId, options, "format-import");
export const cancelCaptureFormatImport = (captureId: string) => scheduler.cancel(captureId, "format-import");
