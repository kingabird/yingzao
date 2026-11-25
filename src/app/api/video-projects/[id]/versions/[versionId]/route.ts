import { apiError, localRequestErrorResponse } from "@/lib/api-response";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";
import { setCurrentVideoProjectVersion } from "@/lib/video-projects";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string; versionId: string }> };

export async function PATCH(request: Request, { params }: Context) {
  try {
    assertTrustedMutationRequest(request, { contentType: "none" });
    const { id, versionId } = await params;
    const project = await setCurrentVideoProjectVersion(id, versionId);
    return project ? Response.json(project) : apiError(404, "video_project_version_not_found", "未找到视频项目或版本");
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    return apiError(500, "video_project_version_select_failed", "无法切换项目版本");
  }
}
