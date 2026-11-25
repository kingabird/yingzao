import { apiError, localRequestErrorResponse } from "@/lib/api-response";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";
import { deletePromptCompletely } from "@/lib/prompt-deletion";
import { PromptValidationError, getPrompt, setPromptFavorite, updatePrompt } from "@/lib/prompts";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function GET(_: Request, { params }: Context) {
  const prompt = await getPrompt((await params).id);
  if (!prompt) return Response.json({ error: "未找到提示词" }, { status: 404 });
  return Response.json(prompt);
}

export async function PUT(request: Request, { params }: Context) {
  try {
    assertTrustedMutationRequest(request, { contentType: "json" });
    const prompt = await updatePrompt((await params).id, await request.json());
    if (!prompt) return apiError(404, "prompt_not_found", "未找到提示词");
    return Response.json(prompt);
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    if (error instanceof SyntaxError) return apiError(400, "invalid_json", "请求数据不是有效 JSON");
    if (error instanceof PromptValidationError) return apiError(400, "prompt_validation", error.message);
    return apiError(500, "prompt_save_failed", "无法保存提示词");
  }
}

export async function PATCH(request: Request, { params }: Context) {
  try {
    assertTrustedMutationRequest(request, { contentType: "json" });
    const body = await request.json() as { isFavorite?: unknown };
    if (typeof body.isFavorite !== "boolean") return apiError(400, "prompt_validation", "收藏状态必须是布尔值");
    const prompt = await setPromptFavorite((await params).id, body.isFavorite);
    if (!prompt) return apiError(404, "prompt_not_found", "未找到提示词");
    return Response.json(prompt);
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    if (error instanceof SyntaxError) return apiError(400, "invalid_json", "请求数据不是有效 JSON");
    return apiError(500, "prompt_favorite_update_failed", "无法更新收藏状态");
  }
}

export async function DELETE(request: Request, { params }: Context) {
  const id = (await params).id;
  try {
    assertTrustedMutationRequest(request, { contentType: "none" });
    if (!await deletePromptCompletely(id)) return apiError(404, "prompt_not_found", "未找到提示词");
    return new Response(null, { status: 204 });
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    return apiError(500, "prompt_delete_failed", "无法删除提示词");
  }
}
