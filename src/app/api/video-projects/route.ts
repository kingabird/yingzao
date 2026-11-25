import { apiError, localRequestErrorResponse } from "@/lib/api-response";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";
import { createVideoProject, readVideoProjects, VideoProjectValidationError } from "@/lib/video-projects";

export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json({ projects: await readVideoProjects() });
}

export async function POST(request: Request) {
  try {
    assertTrustedMutationRequest(request, { contentType: "json" });
    return Response.json(await createVideoProject(await request.json()), { status: 201 });
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    if (error instanceof SyntaxError) return apiError(400, "invalid_json", "请求数据不是有效 JSON");
    if (error instanceof VideoProjectValidationError) return apiError(400, "video_project_validation", error.message);
    return apiError(500, "video_project_create_failed", "无法创建视频项目");
  }
}
