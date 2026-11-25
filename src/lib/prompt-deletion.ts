import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { deleteAssetsForPrompt, type AssetStorageInput } from "./assets";
import { deleteCapture, deleteCapturesForPrompt } from "./captures";
import { removePromptLinksFromDigitalAssets, type DigitalAssetWriteOptions } from "./digital-assets";
import { deleteGeneratedPromptFiles } from "./generated-prompt-results";
import { createJsonRepository } from "./json-repository";
import { deletePrompt, getPrompt } from "./prompts";

export const PROMPT_DELETION_STEPS = [
  "digital-asset-links",
  "source-assets",
  "captures",
  "generated-media",
  "prompt-record",
] as const;

export type PromptDeletionStep = typeof PROMPT_DELETION_STEPS[number];
export type PromptDeletionStatus = "processing" | "failed" | "completed";

export type PromptDeletionOperation = {
  id: string;
  promptId: string;
  captureId?: string;
  status: PromptDeletionStatus;
  currentStep?: PromptDeletionStep;
  completedSteps: PromptDeletionStep[];
  attempts: number;
  error?: string;
  createdAt: string;
  updatedAt: string;
};

export type PromptDeletionJournal = { operations: PromptDeletionOperation[] };
export type PromptDeletionTarget = { id: string; captureId?: string };

export type PromptDeletionDependencies = {
  loadPrompt: (promptId: string) => Promise<PromptDeletionTarget | undefined>;
  removeDigitalAssetLinks: (target: PromptDeletionTarget) => Promise<unknown>;
  deleteSourceAssets: (target: PromptDeletionTarget) => Promise<unknown>;
  deleteCaptures: (target: PromptDeletionTarget) => Promise<unknown>;
  deleteGeneratedMedia: (target: PromptDeletionTarget) => Promise<unknown>;
  deletePromptRecord: (target: PromptDeletionTarget) => Promise<boolean>;
};

export type PromptDeletionOptions = {
  journalPath?: string;
  promptsPath?: string;
  sourceAssets?: AssetStorageInput;
  capturesPath?: string;
  digitalAssets?: DigitalAssetWriteOptions;
  mediaRoot?: string;
  dependencies?: PromptDeletionDependencies;
  idFactory?: () => string;
  now?: () => string;
};

function defaultJournalPath() {
  return process.env.YINGZAO_PROMPT_DELETIONS_PATH || join(process.cwd(), "data", "operations", "prompt-deletions.json");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function requiredText(value: unknown, field: string) {
  if (typeof value !== "string" || !value.trim()) throw new Error(`${field}不能为空`);
  return value.trim();
}

function optionalText(value: unknown, field: string) {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") throw new Error(`${field}必须是文本`);
  return value.trim() || undefined;
}

function validateStep(value: unknown, field: string): PromptDeletionStep {
  if (!PROMPT_DELETION_STEPS.includes(value as PromptDeletionStep)) throw new Error(`${field}无效`);
  return value as PromptDeletionStep;
}

function validateJournal(value: unknown): PromptDeletionJournal {
  if (!isRecord(value) || !Array.isArray(value.operations)) throw new Error("提示词删除日志格式无效");
  return {
    operations: value.operations.map((operation, index) => {
      if (!isRecord(operation)) throw new Error(`提示词删除操作 ${index + 1} 格式无效`);
      if (operation.status !== "processing" && operation.status !== "failed" && operation.status !== "completed") {
        throw new Error(`提示词删除操作 ${index + 1} 状态无效`);
      }
      if (!Array.isArray(operation.completedSteps)) throw new Error(`提示词删除操作 ${index + 1} 步骤无效`);
      const completedSteps = operation.completedSteps.map((step) => validateStep(step, "已完成删除步骤"));
      if (new Set(completedSteps).size !== completedSteps.length) throw new Error("已完成删除步骤不能重复");
      if (!Number.isInteger(operation.attempts) || Number(operation.attempts) < 0) throw new Error("提示词删除尝试次数无效");
      const captureId = optionalText(operation.captureId, "采集编号");
      const currentStep = operation.currentStep === undefined ? undefined : validateStep(operation.currentStep, "当前删除步骤");
      const error = optionalText(operation.error, "删除错误");
      return {
        id: requiredText(operation.id, "删除操作编号"),
        promptId: requiredText(operation.promptId, "提示词编号"),
        ...(captureId ? { captureId } : {}),
        status: operation.status,
        ...(currentStep ? { currentStep } : {}),
        completedSteps,
        attempts: Number(operation.attempts),
        ...(error ? { error } : {}),
        createdAt: requiredText(operation.createdAt, "删除操作创建时间"),
        updatedAt: requiredText(operation.updatedAt, "删除操作更新时间"),
      };
    }),
  };
}

function journalRepository(storagePath: string) {
  return createJsonRepository<PromptDeletionJournal>({
    storagePath,
    schemaVersion: 1,
    defaultValue: () => ({ operations: [] }),
    migrations: { 0: (value) => value },
    validate: validateJournal,
  });
}

export function readPromptDeletionJournal(storagePath = defaultJournalPath()) {
  return journalRepository(storagePath).read();
}

function defaultDependencies(options: PromptDeletionOptions): PromptDeletionDependencies {
  return {
    loadPrompt: async (promptId) => {
      const prompt = await getPrompt(promptId, options.promptsPath);
      return prompt ? { id: prompt.id, ...(prompt.captureId ? { captureId: prompt.captureId } : {}) } : undefined;
    },
    removeDigitalAssetLinks: async (target) => removePromptLinksFromDigitalAssets(target.id, options.digitalAssets),
    deleteSourceAssets: async (target) => deleteAssetsForPrompt(target.id, options.sourceAssets),
    deleteCaptures: async (target) => {
      await deleteCapturesForPrompt(target.id, options.capturesPath);
      if (target.captureId) await deleteCapture(target.captureId, options.capturesPath);
    },
    deleteGeneratedMedia: async (target) => deleteGeneratedPromptFiles(target.id, options.mediaRoot),
    deletePromptRecord: async (target) => deletePrompt(target.id, options.promptsPath),
  };
}

function safeErrorMessage(error: unknown) {
  const message = error instanceof Error ? error.message : "未知删除错误";
  return message.slice(0, 2_000);
}

export async function deletePromptCompletely(promptId: string, options: PromptDeletionOptions = {}) {
  const normalizedPromptId = requiredText(promptId, "提示词编号");
  const storagePath = options.journalPath || defaultJournalPath();
  const repository = journalRepository(storagePath);
  const dependencies = options.dependencies || defaultDependencies(options);
  const now = options.now || (() => new Date().toISOString());
  const idFactory = options.idFactory || randomUUID;

  let operation = (await repository.read()).operations.find((item) => item.promptId === normalizedPromptId);
  if (operation?.status === "completed") return true;

  if (!operation) {
    const target = await dependencies.loadPrompt(normalizedPromptId);
    if (!target) return false;
    operation = await repository.update((journal) => {
      const existing = journal.operations.find((item) => item.promptId === normalizedPromptId);
      if (existing) return { value: journal, result: existing };
      const timestamp = now();
      const created: PromptDeletionOperation = {
        id: idFactory(),
        promptId: normalizedPromptId,
        ...(target.captureId ? { captureId: target.captureId } : {}),
        status: "processing",
        completedSteps: [],
        attempts: 0,
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      return { value: { operations: [...journal.operations, created] }, result: created };
    });
  }

  const updateOperation = (change: (current: PromptDeletionOperation) => PromptDeletionOperation) => repository.update((journal) => {
    const index = journal.operations.findIndex((item) => item.id === operation?.id);
    if (index < 0) throw new Error("提示词删除操作不存在");
    const operations = [...journal.operations];
    operations[index] = change(operations[index]);
    return { value: { operations }, result: operations[index] };
  });

  operation = await updateOperation((current) => ({
    ...current,
    status: "processing",
    attempts: current.attempts + 1,
    updatedAt: now(),
    error: undefined,
  }));
  const target: PromptDeletionTarget = { id: operation.promptId, ...(operation.captureId ? { captureId: operation.captureId } : {}) };
  const handlers: Record<PromptDeletionStep, (target: PromptDeletionTarget) => Promise<unknown>> = {
    "digital-asset-links": dependencies.removeDigitalAssetLinks,
    "source-assets": dependencies.deleteSourceAssets,
    captures: dependencies.deleteCaptures,
    "generated-media": dependencies.deleteGeneratedMedia,
    "prompt-record": dependencies.deletePromptRecord,
  };

  for (const step of PROMPT_DELETION_STEPS) {
    if (operation.completedSteps.includes(step)) continue;
    operation = await updateOperation((current) => ({ ...current, status: "processing", currentStep: step, updatedAt: now(), error: undefined }));
    try {
      await handlers[step](target);
    } catch (error) {
      operation = await updateOperation((current) => ({ ...current, status: "failed", currentStep: step, updatedAt: now(), error: safeErrorMessage(error) }));
      throw error;
    }
    operation = await updateOperation((current) => ({
      ...current,
      status: "processing",
      currentStep: undefined,
      completedSteps: [...current.completedSteps, step],
      updatedAt: now(),
      error: undefined,
    }));
  }

  await updateOperation((current) => ({ ...current, status: "completed", currentStep: undefined, updatedAt: now(), error: undefined }));
  return true;
}
