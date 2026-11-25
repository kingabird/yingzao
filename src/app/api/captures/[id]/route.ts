import { apiError, localRequestErrorResponse } from "@/lib/api-response";
import { linkCaptureAssetsToPrompt } from "@/lib/assets";
import { deleteCapture, getCapture } from "@/lib/captures";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  const capture = await getCapture((await context.params).id);
  return capture ? Response.json(capture) : Response.json({ error: "没有找到这条采集内容" }, { status: 404 });
}

export async function PATCH(request: Request, context: Context) {
  try {
    assertTrustedMutationRequest(request, { contentType: "json" });
    const body = await request.json() as { promptId?: unknown };
    if (typeof body.promptId !== "string" || !body.promptId.trim()) {
      return apiError(400, "capture_validation", "提示词编号不能为空");
    }
    const id = (await context.params).id;
    if (!await getCapture(id)) return apiError(404, "capture_not_found", "没有找到这条采集内容");
    await linkCaptureAssetsToPrompt(id, body.promptId.trim());
    return await deleteCapture(id)
      ? new Response(null, { status: 204 })
      : apiError(404, "capture_not_found", "没有找到这条采集内容");
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    return error instanceof SyntaxError
      ? apiError(400, "invalid_json", "请求数据不是有效 JSON")
      : apiError(500, "capture_update_failed", "无法更新采集内容");
  }
}

export async function DELETE(request: Request, context: Context) {
  try {
    assertTrustedMutationRequest(request, { contentType: "none" });
    return await deleteCapture((await context.params).id)
      ? new Response(null, { status: 204 })
      : apiError(404, "capture_not_found", "没有找到这条采集内容");
  } catch (error) {
    return localRequestErrorResponse(error) ?? apiError(500, "capture_delete_failed", "无法删除采集内容");
  }
}
