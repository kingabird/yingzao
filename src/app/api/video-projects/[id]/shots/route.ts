import { apiError, localRequestErrorResponse } from "@/lib/api-response";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";
import { addVideoShot, VideoProjectValidationError } from "@/lib/video-projects";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Context) {
  try {
    assertTrustedMutationRequest(request, { contentType: "json" });
    const { id } = await params;
    const body = await request.json() as Parameters<typeof addVideoShot>[1] & { versionId?: string };
    const { versionId, ...shot } = body;
    const project = await addVideoShot(id, shot, { versionId });
    return project ? Response.json(project, { status: 201 }) : apiError(404, "video_project_not_found", "未找到视频项目");
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    if (error instanceof SyntaxError) return apiError(400, "invalid_json", "请求数据不是有效 JSON");
    if (error instanceof VideoProjectValidationError) return apiError(400, "video_project_validation", error.message);
    return apiError(500, "video_shot_create_failed", "无法添加镜头");
  }
}
