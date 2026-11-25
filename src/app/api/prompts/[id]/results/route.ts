import { apiError, localRequestErrorResponse } from "@/lib/api-response";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";
import { createUploadedPromptResult, PromptResultUploadError } from "@/lib/prompt-result-upload";
import { getPrompt } from "@/lib/prompts";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Context) {
  const { id } = await params;
  try {
    assertTrustedMutationRequest(request, { contentType: "multipart" });
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return apiError(400, "prompt_result_required", "请上传图片文件");

    const result = await createUploadedPromptResult(id, {
      name: file.name,
      type: file.type,
      bytes: new Uint8Array(await file.arrayBuffer()),
    });
    const prompt = await getPrompt(id);
    if (!prompt) return apiError(404, "prompt_not_found", "没有找到这个提示词");
    return Response.json({ prompt, result }, { status: 201 });
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    if (error instanceof PromptResultUploadError) {
      return apiError(error.code === "prompt-not-found" ? 404 : 400, error.code.replaceAll("-", "_"), error.message);
    }
    return apiError(500, "prompt_result_upload_failed", "无法上传正式结果");
  }
}
