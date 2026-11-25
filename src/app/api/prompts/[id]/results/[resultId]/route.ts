import { apiError, localRequestErrorResponse } from "@/lib/api-response";
import { deleteGeneratedPromptResultFile } from "@/lib/generated-prompt-results";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";
import { getPrompt, removePromptResult } from "@/lib/prompts";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string; resultId: string }> };

export async function DELETE(request: Request, { params }: Context) {
  const { id, resultId } = await params;
  try {
    assertTrustedMutationRequest(request, { contentType: "none" });
    const prompt = await getPrompt(id);
    const result = prompt?.results.find((item) => item.id === resultId && item.kind === "image");
    if (!result) return apiError(404, "prompt_result_not_found", "未找到生成图片");

    if (result.file) await deleteGeneratedPromptResultFile(id, result.file.fileName);
    const updated = await removePromptResult(id, resultId);
    if (!updated) return apiError(404, "prompt_result_not_found", "未找到生成图片");
    return Response.json(updated);
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    return apiError(500, "prompt_result_delete_failed", "无法删除生成图片");
  }
}
