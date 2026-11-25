import { apiError, localRequestErrorResponse } from "@/lib/api-response";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";
import { createVideoProjectVersion, getVideoProjectById, VideoProjectValidationError } from "@/lib/video-projects";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };

export async function GET(_: Request, { params }: Context) {
  const project = await getVideoProjectById((await params).id);
  return project ? Response.json({ versions: project.versions, currentVersionId: project.currentVersionId }) : Response.json({ error: "未找到视频项目" }, { status: 404 });
}

export async function POST(request: Request, { params }: Context) {
  try {
    assertTrustedMutationRequest(request, { contentType: "json" });
    const { id } = await params;
    const body = await request.json() as { fromVersionId?: string; name?: string; note?: string };
    if (!body.fromVersionId) throw new VideoProjectValidationError("请选择来源版本");
    const project = await createVideoProjectVersion(id, { ...body, fromVersionId: body.fromVersionId });
    return project ? Response.json(project, { status: 201 }) : apiError(404, "video_project_version_not_found", "未找到视频项目或来源版本");
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    if (error instanceof SyntaxError) return apiError(400, "invalid_json", "请求数据不是有效 JSON");
    if (error instanceof VideoProjectValidationError) return apiError(400, "video_project_validation", error.message);
    return apiError(500, "video_project_version_create_failed", "无法创建项目版本");
  }
}
