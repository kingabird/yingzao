import { apiError, localRequestErrorResponse } from "./api-response";
import { PromptCombinationError } from "./prompt-combinations";
export function combinationErrorResponse(error: unknown) {
  return localRequestErrorResponse(error)
    ?? (error instanceof PromptCombinationError ? apiError(error.status, "combination_error", error.message)
      : error instanceof SyntaxError ? apiError(400, "invalid_json", "请求数据不是有效 JSON") : apiError(500, "combination_write_failed", "无法保存提示词组合，请重试"));
}
