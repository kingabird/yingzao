import { apiError, localRequestErrorResponse } from "@/lib/api-response";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";
import { deleteVideoFrameSnapshot } from "@/lib/video-frame-snapshots";
import { VideoProjectValidationError } from "@/lib/video-projects";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Context = { params: Promise<{ id: string; shotId: string; frameId: string }> };

export async function DELETE(request: Request, { params }: Context) {
  try {
    assertTrustedMutationRequest(request, { contentType: "none" });
    const { id, shotId, frameId } = await params;
    const result = await deleteVideoFrameSnapshot({ projectId: id, versionId: new URL(request.url).searchParams.get("version") || undefined, shotId, frameId });
    return result ? Response.json(result) : apiError(404, "video_frame_not_found", "未找到关键帧");
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    if (error instanceof VideoProjectValidationError) return apiError(400, "video_project_validation", error.message);
    return apiError(500, "video_frame_delete_failed", "无法删除关键帧");
  }
}
