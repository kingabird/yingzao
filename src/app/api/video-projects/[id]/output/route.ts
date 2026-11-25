import { apiError, localRequestErrorResponse } from "@/lib/api-response";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";
import { deleteVideoProjectOutput, saveUploadedVideoProjectOutput } from "@/lib/video-project-output";
import { VideoProjectValidationError } from "@/lib/video-projects";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Context) {
  try {
    assertTrustedMutationRequest(request, { contentType: "multipart" });
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw new VideoProjectValidationError("请选择一个视频文件");
    const versionId = form.get("versionId");
    const result = await saveUploadedVideoProjectOutput({ projectId: (await params).id, versionId: typeof versionId === "string" ? versionId : undefined, fileName: file.name, mimeType: file.type, bytes: new Uint8Array(await file.arrayBuffer()) });
    return result ? Response.json(result, { status: 201 }) : apiError(404, "video_project_not_found", "未找到视频项目");
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    if (error instanceof VideoProjectValidationError) return apiError(400, "video_project_validation", error.message);
    return apiError(500, "video_output_upload_failed", "无法上传项目成片");
  }
}

export async function DELETE(request: Request, { params }: Context) {
  try {
    assertTrustedMutationRequest(request, { contentType: "none" });
    const versionId = new URL(request.url).searchParams.get("version") || undefined;
    const result = await deleteVideoProjectOutput({ projectId: (await params).id, versionId });
    return result ? Response.json(result.project) : apiError(404, "video_output_not_found", "未找到项目成片");
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    return apiError(500, "video_output_delete_failed", "无法删除项目成片");
  }
}
