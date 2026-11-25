import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { createJsonRepository } from "./json-repository";

export type CaptureKind = "text" | "image" | "page";
export type CaptureStatus = "inbox" | "converted";

export type Capture = {
  id: string;
  kind: CaptureKind;
  rawText: string;
  sourceTitle: string;
  sourceUrl: string;
  imageUrl: string;
  capturedAt: string;
  status: CaptureStatus;
  promptId?: string;
};

export type CaptureLibrary = { captures: Capture[] };
type CaptureInput = Pick<Capture, "kind" | "rawText" | "sourceTitle" | "sourceUrl" | "imageUrl">;

export class CaptureValidationError extends Error {}

function defaultStoragePath() {
  return process.env.YINGZAO_CAPTURES_PATH || join(process.cwd(), "data", "captures.json");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function readText(value: unknown, field: string, maxLength: number) {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") throw new CaptureValidationError(`${field}必须是文本`);
  const text = value.trim();
  if (text.length > maxLength) throw new CaptureValidationError(`${field}不能超过 ${maxLength} 个字符`);
  return text;
}

function readWebUrl(value: unknown, field: string) {
  const text = readText(value, field, 4000);
  if (!text) return "";
  try {
    const url = new URL(text);
    if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("unsupported protocol");
    return url.toString();
  } catch {
    throw new CaptureValidationError(`${field}必须是有效的 HTTP 或 HTTPS 地址`);
  }
}

function validateCaptureInput(value: unknown): CaptureInput {
  if (!isRecord(value)) throw new CaptureValidationError("采集数据格式无效");
  if (value.kind !== "text" && value.kind !== "image" && value.kind !== "page") throw new CaptureValidationError("采集类型无效");

  const rawText = readText(value.rawText, "采集正文", 30000);
  const sourceTitle = readText(value.sourceTitle, "来源标题", 500);
  const sourceUrl = readWebUrl(value.sourceUrl, "来源网址");
  const imageUrl = readWebUrl(value.imageUrl, "图片网址");
  if (!rawText && !sourceUrl && !imageUrl) throw new CaptureValidationError("采集内容不能为空");

  return { kind: value.kind, rawText, sourceTitle, sourceUrl, imageUrl };
}

function validateLibrary(value: unknown): CaptureLibrary {
  if (!isRecord(value) || !Array.isArray(value.captures)) throw new Error("提示词采集箱文件格式无效");
  return value as CaptureLibrary;
}

function repository(storagePath: string) {
  return createJsonRepository<CaptureLibrary>({
    storagePath,
    schemaVersion: 1,
    defaultValue: () => ({ captures: [] }),
    migrations: { 0: (value) => value },
    validate: validateLibrary,
    persistDefaultOnRead: true,
  });
}

export async function readCaptureLibrary(storagePath = defaultStoragePath()): Promise<CaptureLibrary> {
  return repository(storagePath).read();
}

export async function getCapture(id: string, storagePath = defaultStoragePath()) {
  return (await readCaptureLibrary(storagePath)).captures.find((capture) => capture.id === id);
}

export async function createCapture(value: unknown, storagePath = defaultStoragePath()): Promise<Capture> {
  const input = validateCaptureInput(value);
  return repository(storagePath).update((library) => {
    const capture: Capture = {
      id: randomUUID(),
      ...input,
      capturedAt: new Date().toISOString(),
      status: "inbox",
    };
    return { value: { captures: [capture, ...library.captures] }, result: capture };
  });
}

export async function updateCaptureRawText(id: string, rawText: unknown, storagePath = defaultStoragePath()) {
  const text = readText(rawText, "采集正文", 60000);
  if (!text) throw new CaptureValidationError("采集正文不能为空");
  return repository(storagePath).update((library) => {
    const index = library.captures.findIndex((item) => item.id === id);
    if (index < 0) return { value: library, result: undefined };
    const capture = { ...library.captures[index], rawText: text };
    const captures = [...library.captures];
    captures[index] = capture;
    return { value: { captures }, result: capture };
  });
}

export async function markCaptureConverted(id: string, promptId: string, storagePath = defaultStoragePath()) {
  return repository(storagePath).update((library) => {
    const index = library.captures.findIndex((item) => item.id === id);
    if (index < 0) return { value: library, result: undefined };
    const capture: Capture = { ...library.captures[index], status: "converted", promptId };
    const captures = [...library.captures];
    captures[index] = capture;
    return { value: { captures }, result: capture };
  });
}

export async function unlinkCapturesFromPrompt(promptId: string, storagePath = defaultStoragePath()) {
  return repository(storagePath).update((library) => {
    let count = 0;
    const captures = library.captures.map((capture) => {
      if (capture.promptId !== promptId) return capture;
      count += 1;
      const unlinked: Capture = { ...capture, status: "inbox" };
      delete unlinked.promptId;
      return unlinked;
    });
    return { value: count ? { captures } : library, result: count };
  });
}

export async function deleteCapturesForPrompt(promptId: string, storagePath = defaultStoragePath()) {
  return repository(storagePath).update((library) => {
    const count = library.captures.filter((capture) => capture.promptId === promptId).length;
    if (count === 0) return { value: library, result: 0 };
    return {
      value: { captures: library.captures.filter((capture) => capture.promptId !== promptId) },
      result: count,
    };
  });
}

export async function deleteCapture(id: string, storagePath = defaultStoragePath()) {
  return repository(storagePath).update((library) => {
    const index = library.captures.findIndex((capture) => capture.id === id);
    if (index === -1) return { value: library, result: false };
    return {
      value: { captures: library.captures.filter((capture) => capture.id !== id) },
      result: true,
    };
  });
}
