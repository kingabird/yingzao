import { apiError, localRequestErrorResponse } from "@/lib/api-response";
import { PosePublicationAuthorizationError, PosePublicationValidationError, authorizePosePublication, type PosePublicationState, updatePosePublicationState } from "@/lib/pose-publications";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };
const accepted = new Set<PosePublicationState>(["opening", "filling", "awaiting-confirmation", "failed"]);
const bearer = (request: Request) => { const value = request.headers.get("authorization") || ""; return value.startsWith("Bearer ") ? value.slice(7).trim() : ""; };
export async function PATCH(request: Request, { params }: Context) {
  try {
    assertTrustedMutationRequest(request, { source: "bearer-capability", contentType: "json" }); const id = (await params).id; await authorizePosePublication(id, bearer(request));
    const input = await request.json() as { state?: PosePublicationState; error?: string }; if (!input.state || !accepted.has(input.state)) return apiError(400, "pose_publication_state_invalid", "发布任务状态无效");
    const publication = await updatePosePublicationState(id, input.state, input.error || ""); return publication ? Response.json(publication) : apiError(404, "pose_publication_not_found", "未找到发布任务");
  } catch (error) { const policy = localRequestErrorResponse(error); if (policy) return policy; if (error instanceof SyntaxError) return apiError(400, "invalid_json", "请求数据不是有效 JSON"); if (error instanceof PosePublicationAuthorizationError) return apiError(401, "pose_publication_unauthorized", error.message); if (error instanceof PosePublicationValidationError) return apiError(400, "pose_publication_validation", error.message); return apiError(500, "pose_publication_update_failed", "无法更新发布任务"); }
}
