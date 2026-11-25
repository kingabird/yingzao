import { apiError, localRequestErrorResponse } from "@/lib/api-response";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";
import { saveUploadedVideoFrameSnapshot, saveVideoFrameSnapshot } from "@/lib/video-frame-snapshots";
import { VideoProjectValidationError, type VideoFrameRole } from "@/lib/video-projects";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Context = { params: Promise<{ id: string; shotId: string }> };

export async function POST(request: Request, { params }: Context) {
  try {
    const isMultipart = request.headers.get("content-type")?.toLowerCase().startsWith("multipart/form-data") ?? false;
    assertTrustedMutationRequest(request, { contentType: isMultipart ? "multipart" : "json" });
    const { id, shotId } = await params;
    if (isMultipart) {
      const form = await request.formData();
      const file = form.get("file");
      if (!(file instanceof File)) throw new VideoProjectValidationError("请选择一张图片");
      const result = await saveUploadedVideoFrameSnapshot({
        projectId: id,
        versionId: typeof form.get("versionId") === "string" ? String(form.get("versionId")) : undefined,
        shotId,
        role: "reference",
        fileName: file.name,
        mimeType: file.type,
        bytes: new Uint8Array(await file.arrayBuffer()),
      });
      return result ? Response.json(result, { status: 201 }) : apiError(404, "video_shot_not_found", "未找到视频项目或镜头");
    }
    const body = await request.json() as { versionId?: string; role?: VideoFrameRole; source?: { type?: string; parentId?: string; targetId?: string }; label?: string };
    if (body.role !== "first-frame" && body.role !== "last-frame" && body.role !== "reference") throw new VideoProjectValidationError("关键帧角色无效");
    if (!body.source || (body.source.type !== "digital-asset-reference" && body.source.type !== "prompt-result") || !body.source.parentId || !body.source.targetId) {
      throw new VideoProjectValidationError("关键帧来源无效");
    }
    const result = await saveVideoFrameSnapshot({ projectId: id, versionId: body.versionId, shotId, role: body.role, source: body.source as { type: "digital-asset-reference" | "prompt-result"; parentId: string; targetId: string }, label: body.label });
    return result ? Response.json(result, { status: 201 }) : apiError(404, "video_shot_not_found", "未找到视频项目或镜头");
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    if (error instanceof SyntaxError) return apiError(400, "invalid_json", "请求数据不是有效 JSON");
    if (error instanceof VideoProjectValidationError) return apiError(400, "video_project_validation", error.message);
    return apiError(500, "video_frame_save_failed", "无法保存关键帧");
  }
}
