import { apiError, localRequestErrorResponse } from "@/lib/api-response";
import { cancelCaptureOrganization, enqueueCaptureOrganization } from "@/lib/capture-organization-jobs";
import { defaultCodexOrganizerOptions, isCodexOrganizerModel, isCodexOrganizerReasoningEffort } from "@/lib/codex-organizer-options";
import { getCapture } from "@/lib/captures";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  try {
    assertTrustedMutationRequest(request, { contentType: "json" });
    const captureId = (await context.params).id;
    const body = await request.json() as { model?: unknown; reasoningEffort?: unknown };
    const model = body.model === undefined ? defaultCodexOrganizerOptions.model : body.model;
    const reasoningEffort = body.reasoningEffort === undefined ? defaultCodexOrganizerOptions.reasoningEffort : body.reasoningEffort;
    if (!isCodexOrganizerModel(model)) return apiError(400, "capture_organization_validation", "整理模型无效");
    if (!isCodexOrganizerReasoningEffort(reasoningEffort)) return apiError(400, "capture_organization_validation", "整理推理强度无效");
    const capture = await getCapture(captureId);
    if (!capture) return apiError(404, "capture_not_found", "没有找到这条采集内容");
    if (!capture.rawText.trim()) return apiError(400, "capture_organization_validation", "这条采集内容没有可整理的文字");
    return Response.json({ job: await enqueueCaptureOrganization(captureId, { model, reasoningEffort }) }, { status: 202 });
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    if (error instanceof SyntaxError) return apiError(400, "invalid_json", "请求数据不是有效 JSON");
    return apiError(500, "capture_organization_failed", "无法加入整理队列");
  }
}

export async function DELETE(request: Request, context: Context) {
  try {
    assertTrustedMutationRequest(request, { contentType: "none" });
    const job = await cancelCaptureOrganization((await context.params).id);
    return job ? Response.json({ job }) : apiError(404, "capture_organization_job_not_found", "没有正在整理的任务");
  } catch (error) {
    return localRequestErrorResponse(error) ?? apiError(500, "capture_organization_cancel_failed", "无法取消整理");
  }
}
