import { spawn } from "node:child_process";
import { accessSync, constants } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { delimiter, join } from "node:path";
import { defaultCodexOrganizerOptions, type CodexOrganizerOptions } from "./codex-organizer-options";

export class CodexOrganizerError extends Error {}

const bundledMacCodexPath = "/Applications/ChatGPT.app/Contents/Resources/codex";

function isExecutableFile(path: string) {
  try {
    accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export function resolveCodexBinary({
  environment = process.env,
  platform = process.platform,
  isExecutable = isExecutableFile,
}: {
  environment?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
  isExecutable?: (path: string) => boolean;
} = {}) {
  const configured = environment.YINGZAO_CODEX_BIN?.trim();
  if (configured) return configured;

  for (const directory of (environment.PATH || "").split(delimiter).filter(Boolean)) {
    const candidate = join(directory, "codex");
    if (isExecutable(candidate)) return candidate;
  }

  if (platform === "darwin" && isExecutable(bundledMacCodexPath)) return bundledMacCodexPath;
  return "codex";
}

export function buildCodexOrganizerArgs(schemaPath: string, workdir: string, options: CodexOrganizerOptions = defaultCodexOrganizerOptions) {
  return [
    "-m", options.model,
    "-c", `model_reasoning_effort="${options.reasoningEffort}"`,
    "--disable", "shell_tool",
    "--disable", "multi_agent",
    "--disable", "browser_use",
    "--disable", "computer_use",
    "--disable", "image_generation",
    "--disable", "apps",
    "--disable", "plugins",
    "-c", 'web_search="disabled"',
    "--sandbox", "read-only",
    "--ask-for-approval", "never",
    "-C", workdir,
    "exec",
    "--ephemeral",
    "--ignore-user-config",
    "--ignore-rules",
    "--skip-git-repo-check",
    "--output-schema", schemaPath,
    "--color", "never",
    "-",
  ];
}

function organizerEnvironment() {
  const allowed = [
    "PATH", "HOME", "USER", "LOGNAME", "LANG", "LC_ALL", "TMPDIR", "CODEX_HOME",
    "HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "NO_PROXY", "SSL_CERT_FILE", "SSL_CERT_DIR",
  ];
  const environment: NodeJS.ProcessEnv = { NODE_ENV: process.env.NODE_ENV };
  for (const key of allowed) {
    if (process.env[key] !== undefined) environment[key] = process.env[key];
  }
  return environment;
}

function positiveInteger(value: string | undefined, fallback: number) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export function createConcurrencyLimiter(maxConcurrent: number) {
  if (!Number.isInteger(maxConcurrent) || maxConcurrent < 1) throw new Error("并发数必须是正整数");
  let active = 0;
  const waiters: Array<() => void> = [];

  return async function limit<T>(task: () => Promise<T>) {
    if (active >= maxConcurrent) await new Promise<void>((resolve) => waiters.push(resolve));
    active += 1;
    try {
      return await task();
    } finally {
      active -= 1;
      waiters.shift()?.();
    }
  };
}

const limitCodexRuns = createConcurrencyLimiter(positiveInteger(process.env.YINGZAO_CODEX_CONCURRENCY, 3));

export async function runCodexStructuredOutput<T>({
  prompt,
  schema,
  parse,
  signal,
  options = defaultCodexOrganizerOptions,
}: {
  prompt: string;
  schema: object;
  parse: (output: string) => T;
  signal?: AbortSignal;
  options?: CodexOrganizerOptions;
}): Promise<T> {
  return limitCodexRuns(async () => {
    if (signal?.aborted) throw new CodexOrganizerError("整理任务已取消");

    const taskRoot = join(process.cwd(), "data", ".codex-tasks");
    await mkdir(taskRoot, { recursive: true });
    const workdir = await mkdtemp(join(taskRoot, "prompt-organizer-"));
    const schemaPath = join(workdir, "output.schema.json");
    const runnerPath = join(process.cwd(), "scripts", "codex-organizer-runner.mjs");
    const binary = resolveCodexBinary();
    const timeoutMs = positiveInteger(process.env.YINGZAO_CODEX_TIMEOUT_MS, 120000);
    const maxOutputBytes = 256 * 1024;

    try {
      await writeFile(schemaPath, `${JSON.stringify(schema, null, 2)}\n`, "utf8");
      const output = await new Promise<string>((resolve, reject) => {
        const child = spawn(process.execPath, [runnerPath, binary, ...buildCodexOrganizerArgs(schemaPath, workdir, options)], {
          cwd: workdir,
          env: organizerEnvironment(),
          stdio: ["pipe", "pipe", "pipe"],
          shell: false,
        });
        let stdout = "";
        let stderr = "";
        let settled = false;

        const stop = () => {
          child.kill("SIGTERM");
          const forceTimer = setTimeout(() => child.kill("SIGKILL"), 2000);
          forceTimer.unref();
        };
        const finish = (error?: Error) => {
          if (settled) return;
          settled = true;
          clearTimeout(timeout);
          signal?.removeEventListener("abort", onAbort);
          if (error) reject(error);
          else resolve(stdout.trim());
        };
        const onAbort = () => {
          stop();
          finish(new CodexOrganizerError("整理任务已取消"));
        };
        const timeout = setTimeout(() => {
          stop();
          finish(new CodexOrganizerError(`Codex 整理超过 ${Math.round(timeoutMs / 1000)} 秒，已停止`));
        }, timeoutMs);
        timeout.unref();

        signal?.addEventListener("abort", onAbort, { once: true });
        child.stdout.on("data", (chunk: Buffer) => {
          stdout += chunk.toString("utf8");
          if (Buffer.byteLength(stdout) > maxOutputBytes) {
            stop();
            finish(new CodexOrganizerError("Codex 返回内容过大，已停止"));
          }
        });
        child.stderr.on("data", (chunk: Buffer) => {
          stderr = `${stderr}${chunk.toString("utf8")}`.slice(-16000);
        });
        child.once("error", (error) => finish(new CodexOrganizerError(error.message.includes("ENOENT") ? "找不到 Codex CLI，请检查安装路径" : `无法启动 Codex CLI：${error.message}`)));
        child.once("close", (code) => {
          if (settled) return;
          if (code !== 0) {
            const detail = stderr.trim().split("\n").slice(-3).join(" ");
            finish(new CodexOrganizerError(code === 127 && stderr.includes("CODEX_CLI_NOT_FOUND")
              ? "找不到 Codex CLI，请检查安装路径"
              : detail ? `Codex 整理失败：${detail}` : `Codex 整理失败（退出码 ${code}）`));
          } else if (!stdout.trim()) {
            finish(new CodexOrganizerError("Codex 没有返回整理结果"));
          } else {
            finish();
          }
        });
        child.stdin.end(prompt);
      });

      return parse(output);
    } catch (error) {
      if (error instanceof CodexOrganizerError) throw error;
      throw new CodexOrganizerError(error instanceof Error ? `无法解析 Codex 整理结果：${error.message}` : "无法解析 Codex 整理结果");
    } finally {
      await rm(workdir, { recursive: true, force: true });
    }
  });
}
