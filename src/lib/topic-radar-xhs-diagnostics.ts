import { record } from "./topic-radar-schema";

const STEPS = ["open", "state", "eval", "parse-json", "validate-page", "close", "wait", "read-page"] as const;
// Only these codes may cross the persistence boundary; never save raw error text.
const CODES = ["UNKNOWN", "COMMAND_TIMEOUT", "PAGE_TIMEOUT", "INVALID_JSON", "INVALID_PAGE", "PAGE_FAILED", "LOGIN_REQUIRED", "AUTH_REQUIRED", "RATE_LIMIT", "CAPTCHA", "FORBIDDEN", "HTTP_403", "HTTP_429", "ENOENT", "EACCES", "EPERM", "ECONNREFUSED", "ECONNRESET", "EPIPE", "ENOTFOUND", "ETIMEDOUT", "ABORT_ERR", "ERR_CHILD_PROCESS_STDIO_MAXBUFFER", "attach_failed", "tab_gone", "target_navigated", "detached_mid_command", "cdp_timeout", "command_result_unknown", "max_attempts_exhausted"] as const;
const SIGNALS = ["SIGTERM", "SIGKILL", "SIGINT", "SIGABRT", "SIGSEGV", "SIGHUP"] as const;
export type XhsFailureStep = typeof STEPS[number];
export type XhsFailureDetail = {
  step: XhsFailureStep;
  code: typeof CODES[number];
  timedOut: boolean;
  exitCode: number | null;
  signal: typeof SIGNALS[number] | null;
};
export type XhsDiagnostic = { runId: string; query: string; occurredAt: string; failures: XhsFailureDetail[] };

export function parseXhsFailureDetails(value: unknown): XhsFailureDetail[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 2) throw new Error("采集诊断条数无效");
  return value.map((value) => {
    const item = record(value);
    const step = STEPS.find((entry) => entry === item.step), code = CODES.find((entry) => entry === item.code);
    const signal = item.signal === null ? null : SIGNALS.find((entry) => entry === item.signal);
    if (!step || !code || signal === undefined || typeof item.timedOut !== "boolean" || !(item.exitCode === null || (Number.isInteger(item.exitCode) && Number(item.exitCode) >= 0 && Number(item.exitCode) <= 255))) throw new Error("采集诊断字段无效");
    return { step, code, timedOut: item.timedOut, exitCode: item.exitCode as number | null, signal };
  });
}

export function xhsFailureDetail(step: XhsFailureStep, error?: unknown, fallback: XhsFailureDetail["code"] = "UNKNOWN"): XhsFailureDetail {
  const item = error && typeof error === "object" ? error as Record<string, unknown> : {};
  // Inspect in memory only. URLs, tokens, stdout, stderr, messages and stacks
  // are deliberately absent from the returned object.
  const details = [item.stderr, item.message].filter((part) => typeof part === "string").join(" ");
  const code = item.timedOut === true ? "COMMAND_TIMEOUT"
    : CODES.find((code) => code === item.code)
      ?? CODES.find((code) => new RegExp(`\\b${code}\\b`).test(details))
      ?? (/\b429\b/.test(details) ? "HTTP_429" : /\b403\b/.test(details) ? "HTTP_403" : fallback);
  return {
    step, code, timedOut: ["COMMAND_TIMEOUT", "PAGE_TIMEOUT", "ETIMEDOUT", "cdp_timeout"].includes(code),
    exitCode: Number.isInteger(item.code) && Number(item.code) >= 0 && Number(item.code) <= 255 ? Number(item.code) : null,
    signal: SIGNALS.find((signal) => signal === item.signal) ?? null,
  };
}
