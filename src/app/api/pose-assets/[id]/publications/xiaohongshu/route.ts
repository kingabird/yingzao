import { apiError, localRequestErrorResponse } from "@/lib/api-response";
import { PosePublicationValidationError, prepareXiaohongshuPosePublication } from "@/lib/pose-publications";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Context) {
  try {
    assertTrustedMutationRequest(request, { contentType: "json" });
    const input = await request.json() as { variantIds?: string[] };
    return Response.json(await prepareXiaohongshuPosePublication((await params).id, input.variantIds || []), { status: 201 });
  } catch (error) {
    const policy = localRequestErrorResponse(error); if (policy) return policy;
    if (error instanceof SyntaxError) return apiError(400, "invalid_json", "请求数据不是有效 JSON");
    if (error instanceof PosePublicationValidationError) return apiError(400, "pose_publication_validation", error.message);
    return apiError(500, "pose_publication_prepare_failed", "无法准备小红书发布任务");
  }
}
