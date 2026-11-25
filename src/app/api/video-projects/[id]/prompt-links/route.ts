import { apiError, localRequestErrorResponse } from "@/lib/api-response";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";
import { getPrompt, PromptValidationError, setPromptVideoProjectLink } from "@/lib/prompts";
import { VideoProjectValidationError, withVideoProjectLinkTarget } from "@/lib/video-projects";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };

async function updateLink(request: Request, context: Context, linked: boolean) {
  try {
    assertTrustedMutationRequest(request, { contentType: "json" });
    const { id } = await context.params;
    const body = await request.json() as { promptId?: unknown };
    const promptId = typeof body.promptId === "string" ? body.promptId.trim() : "";
    if (!promptId) throw new PromptValidationError("请选择提示词");
    const response = await withVideoProjectLinkTarget(id, async () => {
      if (!await getPrompt(promptId)) return apiError(404, "prompt_not_found", "未找到提示词");
      const prompt = await setPromptVideoProjectLink(promptId, id, linked);
      return prompt ? Response.json(prompt) : apiError(404, "prompt_not_found", "未找到提示词");
    });
    return response ?? apiError(404, "video_project_not_found", "未找到视频项目");
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    if (error instanceof SyntaxError) return apiError(400, "invalid_json", "请求数据不是有效 JSON");
    if (error instanceof PromptValidationError || error instanceof VideoProjectValidationError) return apiError(400, "video_prompt_link_validation", error.message);
    return apiError(500, linked ? "video_prompt_link_failed" : "video_prompt_unlink_failed", linked ? "无法关联提示词" : "无法移除提示词关联");
  }
}

export async function POST(request: Request, context: Context) {
  return updateLink(request, context, true);
}

export async function DELETE(request: Request, context: Context) {
  return updateLink(request, context, false);
}
