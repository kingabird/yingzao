import { apiError, localRequestErrorResponse } from "@/lib/api-response";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";
import { deleteVideoProject, VideoProjectCleanupError } from "@/lib/video-project-deletion";
import { getVideoProjectById, setVideoProjectArchived, updateVideoProject, VideoProjectValidationError } from "@/lib/video-projects";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };

export async function GET(_: Request, { params }: Context) {
  const { id } = await params;
  const project = await getVideoProjectById(id);
  return project ? Response.json(project) : Response.json({ error: "未找到视频项目" }, { status: 404 });
}

export async function PUT(request: Request, { params }: Context) {
  try {
    assertTrustedMutationRequest(request, { contentType: "json" });
    const { id } = await params;
    const body = await request.json() as Parameters<typeof updateVideoProject>[1] & { versionId?: string };
    const project = await updateVideoProject(id, body, { versionId: body.versionId });
    return project ? Response.json(project) : apiError(404, "video_project_not_found", "未找到视频项目");
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    if (error instanceof SyntaxError) return apiError(400, "invalid_json", "请求数据不是有效 JSON");
    if (error instanceof VideoProjectValidationError) return apiError(400, "video_project_validation", error.message);
    return apiError(500, "video_project_save_failed", "无法保存视频项目");
  }
}

export async function PATCH(request: Request, { params }: Context) {
  try {
    assertTrustedMutationRequest(request, { contentType: "json" });
    const body = await request.json() as { archived?: unknown } | null;
    if (typeof body?.archived !== "boolean") return apiError(400, "video_project_archive_validation", "请指定归档或恢复");
    const project = await setVideoProjectArchived((await params).id, body.archived);
    return project ? Response.json(project) : apiError(404, "video_project_not_found", "未找到视频项目");
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    if (error instanceof SyntaxError) return apiError(400, "invalid_json", "请求数据不是有效 JSON");
    return apiError(500, "video_project_archive_failed", "无法更新项目归档状态");
  }
}

export async function DELETE(request: Request, { params }: Context) {
  try {
    assertTrustedMutationRequest(request, { contentType: "json" });
    const body = await request.json() as { confirmed?: unknown } | null;
    if (body?.confirmed !== true) return apiError(400, "video_project_delete_confirmation_required", "请先确认删除项目");
    await deleteVideoProject((await params).id);
    return new Response(null, { status: 204 });
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    if (error instanceof SyntaxError) return apiError(400, "invalid_json", "请求数据不是有效 JSON");
    if (error instanceof VideoProjectCleanupError) return apiError(500, "video_project_cleanup_pending", error.message);
    return apiError(500, "video_project_delete_failed", "无法删除视频项目");
  }
}
