import { apiError, localRequestErrorResponse } from "@/lib/api-response";
import { codexBridgeErrorResponse, dispatchImagesToCodex } from "@/lib/codex-image-bridge";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    assertTrustedMutationRequest(request, { contentType: "json" });
    const result = await dispatchImagesToCodex(await request.json());
    return Response.json(result);
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    if (error instanceof SyntaxError) return apiError(400, "invalid_json", "请求数据不是有效 JSON");
    return codexBridgeErrorResponse(error) ?? apiError(500, "codex_bridge_failed", "无法将图片放入 Codex 输入框");
  }
}
