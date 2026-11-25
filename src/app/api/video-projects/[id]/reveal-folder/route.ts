import { mkdir } from "node:fs/promises";
import { apiError, localRequestErrorResponse } from "@/lib/api-response";
import { openFolderInFinder } from "@/lib/finder-reveal";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";
import { getVideoProjectById, videoProjectFolderPath } from "@/lib/video-projects";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Context) {
  try {
    assertTrustedMutationRequest(request, { contentType: "none" });
    const project = await getVideoProjectById((await params).id);
    if (!project) return apiError(404, "video_project_not_found", "未找到视频项目");
    const folderPath = videoProjectFolderPath(project.id);
    await mkdir(folderPath, { recursive: true });
    await openFolderInFinder(folderPath);
    return Response.json({ opened: true });
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    return apiError(500, "video_project_folder_reveal_failed", error instanceof Error ? error.message : "无法打开项目文件夹");
  }
}
