import { spawn } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readdir, rm, stat } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import { apiError } from "./api-response";
import { parseDigitalAssetSource, resolveDigitalAssetSource, type DigitalAssetSourceOptions, type DigitalAssetSourceRequest } from "./digital-asset-api";
import { DigitalAssetValidationError, getDigitalAssetReferenceFile, MAX_DIGITAL_ASSET_IMAGE_BYTES } from "./digital-assets";
import { getPoseVariantFile, PoseAssetValidationError } from "./pose-assets";

export type CodexBridgeImageSource =
  | { type: "digital-asset-reference"; assetId: string; referenceId: string }
  | { type: "pose-variant"; poseId: string; variantId: string }
  | DigitalAssetSourceRequest;

export type CodexBridgeTarget = "current" | "new";

type BridgePaths = {
  taskRoot?: string;
};

type BridgeSourceOptions = DigitalAssetSourceOptions & {
  digitalAssetStoragePath?: string;
  poseStoragePath?: string;
};

type DispatchOptions = BridgePaths & BridgeSourceOptions & {
  now?: () => Date;
  cwd?: string;
  openDraft?: (url: string) => Promise<void>;
  openCurrentDraft?: (prompt: string) => Promise<void>;
};

type CommandRunner = (command: string, args: string[]) => Promise<void>;

const MAX_CODEX_BRIDGE_IMAGES = 10;
const DRAFT_FILE_TTL_MS = 24 * 60 * 60 * 1000;
const DEFAULT_MESSAGE = "请根据我补充的具体生成要求使用这些参考图，并严格区分资产身份控制与动作控制。";
const supportedExtensions = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif"]);

export class CodexImageBridgeError extends Error {
  constructor(public status: 400 | 404 | 409 | 502 | 503, public code: string, message: string) {
    super(message);
    this.name = "CodexImageBridgeError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function opaqueId(value: unknown, label: string) {
  if (typeof value !== "string" || !value.trim() || basename(value.trim()) !== value.trim() || value === "." || value === "..") {
    throw new CodexImageBridgeError(400, "invalid_image_source", `${label}无效`);
  }
  return value.trim();
}

function taskRoot(path?: string) {
  return path || join(process.cwd(), ".runtime", "codex-bridge-tasks");
}

export function parseCodexBridgeImageSource(value: unknown): CodexBridgeImageSource {
  if (!isRecord(value)) throw new CodexImageBridgeError(400, "invalid_image_source", "图片来源格式无效");
  if (value.type === "digital-asset-reference") {
    return {
      type: value.type,
      assetId: opaqueId(value.assetId, "数字资产编号"),
      referenceId: opaqueId(value.referenceId, "参考图编号"),
    };
  }
  if (value.type === "pose-variant") {
    return {
      type: value.type,
      poseId: opaqueId(value.poseId, "动作编号"),
      variantId: opaqueId(value.variantId, "动作版本编号"),
    };
  }
  try {
    return parseDigitalAssetSource(value);
  } catch (error) {
    throw new CodexImageBridgeError(400, "invalid_image_source", error instanceof Error ? error.message : "图片来源格式无效");
  }
}

export function parseCodexBridgeDispatch(value: unknown): { target: CodexBridgeTarget; message: string; images: CodexBridgeImageSource[] } {
  if (!isRecord(value) || (value.target !== "current" && value.target !== "new")) {
    throw new CodexImageBridgeError(400, "invalid_target", "请选择当前任务或新任务");
  }
  if (!Array.isArray(value.images) || value.images.length < 1 || value.images.length > MAX_CODEX_BRIDGE_IMAGES) {
    throw new CodexImageBridgeError(400, "invalid_images", `请选择 1–${MAX_CODEX_BRIDGE_IMAGES} 张图片`);
  }
  const message = value.message === undefined ? DEFAULT_MESSAGE : typeof value.message === "string" ? value.message.trim() : "";
  if (!message) throw new CodexImageBridgeError(400, "invalid_message", "发送说明不能为空");
  if (message.length > 4000) throw new CodexImageBridgeError(400, "invalid_message", "发送说明不能超过 4000 个字符");
  return { target: value.target, message, images: value.images.map(parseCodexBridgeImageSource) };
}

async function resolveBridgeImage(source: CodexBridgeImageSource, options: BridgeSourceOptions) {
  if (source.type === "pose-variant") {
    const resolved = await getPoseVariantFile(source.poseId, source.variantId, { storagePath: options.poseStoragePath, mediaRoot: options.mediaRoot });
    if (!resolved) throw new CodexImageBridgeError(404, "image_not_found", "未找到指定的动作参考图");
    if (resolved.pose.status === "archived") throw new CodexImageBridgeError(409, "archived_pose", "已归档动作不能发送到 Codex");
    return {
      filePath: resolved.filePath,
      fileName: resolved.variant.fileName,
      mimeType: resolved.variant.mimeType,
      label: `${resolved.pose.name} · ${resolved.variant.label}`,
    };
  }
  if (source.type !== "digital-asset-reference") return resolveDigitalAssetSource(source, options);
  const resolved = await getDigitalAssetReferenceFile(source.assetId, source.referenceId, {
    storagePath: options.digitalAssetStoragePath,
    mediaRoot: options.mediaRoot,
  });
  if (!resolved) throw new CodexImageBridgeError(404, "image_not_found", "未找到指定的数字资产参考图");
  if (!resolved.reference.mimeType.startsWith("image/")) throw new CodexImageBridgeError(409, "unsupported_image", "数字资产参考文件不是图片");
  return {
    filePath: resolved.filePath,
    fileName: resolved.reference.fileName,
    mimeType: resolved.reference.mimeType,
    label: `${resolved.asset.name} · ${resolved.reference.label}`,
  };
}

async function stageImages(sources: CodexBridgeImageSource[], options: BridgePaths & BridgeSourceOptions) {
  const root = taskRoot(options.taskRoot);
  await mkdir(root, { recursive: true });
  await pruneExpiredDrafts(root, new Date());
  const directory = await mkdtemp(join(root, "handoff-"));
  try {
    const imagePaths: string[] = [];
    const labels: string[] = [];
    for (const [index, source] of sources.entries()) {
      const resolved = await resolveBridgeImage(source, options);
      const info = await stat(resolved.filePath).catch(() => undefined);
      const extension = extname(resolved.fileName).toLowerCase();
      if (!info?.isFile()) throw new CodexImageBridgeError(404, "image_file_missing", "图片文件不存在");
      if (!supportedExtensions.has(extension) || !resolved.mimeType.startsWith("image/")) {
        throw new CodexImageBridgeError(409, "unsupported_image", "仅支持 JPEG、PNG、WebP、GIF 或 AVIF 图片");
      }
      if (!info.size || info.size > MAX_DIGITAL_ASSET_IMAGE_BYTES) {
        throw new CodexImageBridgeError(409, "invalid_image_size", "单张图片必须小于 20 MB");
      }
      const target = join(directory, `${String(index + 1).padStart(2, "0")}${extension === ".jpeg" ? ".jpg" : extension}`);
      await copyFile(resolved.filePath, target);
      imagePaths.push(target);
      labels.push(resolved.label);
    }
    return { directory, imagePaths, labels, cleanup: () => rm(directory, { recursive: true, force: true }) };
  } catch (error) {
    await rm(directory, { recursive: true, force: true });
    if (error instanceof CodexImageBridgeError || error instanceof DigitalAssetValidationError || error instanceof PoseAssetValidationError) throw error;
    throw new CodexImageBridgeError(502, "image_stage_failed", error instanceof Error ? error.message : "无法暂存待发送图片");
  }
}

async function pruneExpiredDrafts(root: string, now: Date) {
  const entries = await readdir(root, { withFileTypes: true }).catch(() => []);
  await Promise.all(entries.filter((entry) => entry.isDirectory() && entry.name.startsWith("handoff-")).map(async (entry) => {
    const path = join(root, entry.name);
    const info = await stat(path).catch(() => undefined);
    if (info && now.getTime() - info.mtimeMs >= DRAFT_FILE_TTL_MS) await rm(path, { recursive: true, force: true });
  }));
}

function markdownLabel(value: string) {
  return value.replace(/[\[\]\\]/g, " ").replace(/\s+/g, " ").trim() || "参考图";
}

export function buildCodexDraftPrompt(message: string, imagePaths: string[], labels: string[]) {
  const mentions = imagePaths.map((path, index) => `[${markdownLabel(labels[index] || `参考图 ${index + 1}`)}](${path})`);
  return `${mentions.join("\n")}\n\n${message}`;
}

export function buildCodexDraftUrl({ cwd, prompt }: { cwd: string; prompt: string }) {
  const url = new URL("codex://new");
  url.searchParams.set("path", cwd);
  url.searchParams.set("prompt", prompt);
  return url.toString();
}

async function runAppleScript(command: string, args: string[]) {
  await new Promise<void>((resolve, reject) => {
    const child = spawn(command, args, { shell: false, stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    const timeout = setTimeout(() => {
      child.kill("SIGTERM");
      reject(new CodexImageBridgeError(503, "codex_current_draft_timeout", "放入 Codex 当前对话输入框超时"));
    }, 15000);
    timeout.unref();
    child.stderr.on("data", (chunk: Buffer) => { stderr = `${stderr}${chunk.toString("utf8")}`.slice(-8000); });
    child.once("error", (error) => {
      clearTimeout(timeout);
      reject(new CodexImageBridgeError(503, "codex_unavailable", `无法打开 Codex：${error.message}`));
    });
    child.once("close", (code) => {
      clearTimeout(timeout);
      if (code === 0) resolve();
      else reject(new CodexImageBridgeError(502, "codex_current_draft_failed", stderr.trim().split("\n").slice(-2).join(" ") || "无法控制 Codex 当前对话输入框；请检查 macOS 辅助功能权限"));
    });
  });
}

export async function openCurrentCodexDraft(prompt: string, runCommand: CommandRunner = runAppleScript) {
  await runCommand("/usr/bin/osascript", [
    "-e", "on run argv",
    "-e", "set draftText to item 1 of argv",
    "-e", "set priorClipboard to the clipboard",
    "-e", "try",
    "-e", "set the clipboard to draftText",
    "-e", "tell application \"ChatGPT\" to activate",
    "-e", "delay 0.35",
    "-e", "tell application \"System Events\"",
    "-e", "if not (exists process \"ChatGPT\") then error \"Codex 未运行\"",
    "-e", "tell process \"ChatGPT\"",
    "-e", "if not frontmost then error \"无法激活 Codex\"",
    "-e", "keystroke \"v\" using command down",
    "-e", "end tell",
    "-e", "end tell",
    "-e", "delay 0.2",
    "-e", "on error errorMessage number errorNumber",
    "-e", "set the clipboard to priorClipboard",
    "-e", "error errorMessage number errorNumber",
    "-e", "end try",
    "-e", "set the clipboard to priorClipboard",
    "-e", "end run",
    "--", prompt,
  ]);
}

async function openCodexDraft(url: string) {
  await new Promise<void>((resolve, reject) => {
    const child = spawn("/usr/bin/open", [url], { shell: false, stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    const timeout = setTimeout(() => {
      child.kill("SIGTERM");
      reject(new CodexImageBridgeError(503, "codex_draft_timeout", "打开 Codex 输入框超时"));
    }, 15000);
    timeout.unref();
    child.stderr.on("data", (chunk: Buffer) => { stderr = `${stderr}${chunk.toString("utf8")}`.slice(-8000); });
    child.once("error", (error) => {
      clearTimeout(timeout);
      reject(new CodexImageBridgeError(503, "codex_unavailable", `无法打开 Codex：${error.message}`));
    });
    child.once("close", (code) => {
      clearTimeout(timeout);
      if (code === 0) resolve();
      else reject(new CodexImageBridgeError(502, "codex_draft_failed", stderr.trim().split("\n").slice(-2).join(" ") || `无法打开 Codex 输入框（退出码 ${code}）`));
    });
  });
}

export async function dispatchImagesToCodex(raw: unknown, options: DispatchOptions = {}) {
  const input = parseCodexBridgeDispatch(raw);
  const staged = await stageImages(input.images, options);
  try {
    const prompt = buildCodexDraftPrompt(input.message, staged.imagePaths, staged.labels);
    if (input.target === "current") {
      await (options.openCurrentDraft || openCurrentCodexDraft)(prompt);
    } else {
      const url = buildCodexDraftUrl({ cwd: options.cwd || process.cwd(), prompt });
      await (options.openDraft || openCodexDraft)(url);
    }
    return {
      target: input.target,
      imageCount: staged.imagePaths.length,
      prepared: true as const,
      expiresAt: new Date((options.now || (() => new Date()))().getTime() + DRAFT_FILE_TTL_MS).toISOString(),
    };
  } catch (error) {
    await staged.cleanup();
    throw error;
  }
}

export function codexBridgeErrorResponse(error: unknown) {
  if (error instanceof CodexImageBridgeError) return apiError(error.status, error.code, error.message);
  if (error instanceof DigitalAssetValidationError) return apiError(409, "invalid_image_source", error.message);
  if (error instanceof PoseAssetValidationError) return apiError(409, "invalid_pose_source", error.message);
  return undefined;
}
