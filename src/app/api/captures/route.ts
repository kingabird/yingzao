import { apiError, localRequestErrorResponse } from "@/lib/api-response";
import { captureCorsHeaders, isAllowedCaptureOrigin } from "@/lib/capture-api";
import { listCaptureOrganizationJobs } from "@/lib/capture-organization-jobs";
import { CaptureValidationError, createCapture, readCaptureLibrary } from "@/lib/captures";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";

export const dynamic = "force-dynamic";

function json(request: Request, body: unknown, status = 200) {
  return Response.json(body, { status, headers: captureCorsHeaders(request.headers.get("origin")) });
}

export async function OPTIONS(request: Request) {
  const origin = request.headers.get("origin");
  if (!isAllowedCaptureOrigin(request.url, origin)) return new Response(null, { status: 403 });
  return new Response(null, { status: 204, headers: captureCorsHeaders(origin) });
}

export async function GET() {
  const [library, organizationJobs] = await Promise.all([readCaptureLibrary(), listCaptureOrganizationJobs()]);
  return Response.json({
    ...library,
    organizationJobs: organizationJobs.filter((job) => job.workflow !== "format-import"),
    formatImportJobs: organizationJobs.filter((job) => job.workflow === "format-import"),
  });
}

export async function POST(request: Request) {
  try {
    assertTrustedMutationRequest(request, { source: "same-origin-or-extension", contentType: "json" });
    return json(request, await createCapture(await request.json()), 201);
  } catch (error) {
    const headers = captureCorsHeaders(request.headers.get("origin"));
    const policyError = localRequestErrorResponse(error, headers);
    if (policyError) return policyError;
    if (error instanceof SyntaxError) return apiError(400, "invalid_json", "请求数据不是有效 JSON", headers);
    if (error instanceof CaptureValidationError) return apiError(400, "capture_validation", error.message, headers);
    return apiError(500, "capture_create_failed", "无法写入提示词采集箱", headers);
  }
}
