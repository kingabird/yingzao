import { stat } from "node:fs/promises";
import { apiError, localRequestErrorResponse } from "@/lib/api-response";
import { revealInFinder } from "@/lib/finder-reveal";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";
import { getPoseVariantFile } from "@/lib/pose-assets";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Context = { params: Promise<{ id: string; variantId: string }> };

export async function POST(request: Request, { params }: Context) {
  try {
    assertTrustedMutationRequest(request, { contentType: "none" });
    const { id, variantId } = await params;
    const resolved = await getPoseVariantFile(id, variantId);
    if (!resolved) return apiError(404, "pose_variant_not_found", "未找到动作版本");
    try {
      if (!(await stat(resolved.filePath)).isFile()) return apiError(404, "pose_variant_file_missing", "动作图片文件不存在");
    } catch {
      return apiError(404, "pose_variant_file_missing", "动作图片文件不存在");
    }
    await revealInFinder(resolved.filePath);
    return Response.json({ revealed: true });
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    return apiError(500, "pose_image_reveal_failed", error instanceof Error ? error.message : "无法打开图片所在文件夹");
  }
}
