import { stat } from "node:fs/promises";
import { apiError, localRequestErrorResponse } from "@/lib/api-response";
import { getAsset } from "@/lib/assets";
import { revealInFinder } from "@/lib/finder-reveal";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";
import { resolvePromptImageFile } from "@/lib/prompt-image-reveal";
import { getPrompt } from "@/lib/prompts";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };
type RevealRequest = { resultId?: unknown; assetId?: unknown };

export async function POST(request: Request, context: Context) {
  try {
    assertTrustedMutationRequest(request, { contentType: "json" });
    const id = (await context.params).id;
    const prompt = await getPrompt(id);
    if (!prompt) return apiError(404, "prompt_not_found", "未找到提示词");
    const body = await request.json() as RevealRequest;
    const resultId = typeof body.resultId === "string" && body.resultId ? body.resultId : undefined;
    const assetId = typeof body.assetId === "string" && body.assetId ? body.assetId : undefined;
    if (!resultId && !assetId) {
      return apiError(400, "prompt_image_selection_required", "请选择当前图片");
    }

    const asset = assetId ? await getAsset(assetId) : undefined;
    const filePath = resolvePromptImageFile(prompt, { resultId, assetId }, asset);
    if (!filePath) return apiError(404, "prompt_image_file_not_found", "当前图片没有可打开的本地文件");

    try {
      if (!(await stat(filePath)).isFile()) return apiError(404, "prompt_image_file_not_found", "当前图片没有可打开的本地文件");
    } catch {
      return apiError(404, "prompt_image_file_not_found", "当前图片没有可打开的本地文件");
    }

    await revealInFinder(filePath);
    return Response.json({ revealed: true });
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    if (error instanceof SyntaxError) return apiError(400, "invalid_json", "请求数据不是有效 JSON");
    return apiError(500, "prompt_image_reveal_failed", error instanceof Error ? error.message : "无法打开图片所在文件夹");
  }
}
