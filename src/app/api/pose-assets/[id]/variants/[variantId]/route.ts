import { apiError, localRequestErrorResponse } from "@/lib/api-response";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";
import { PoseAssetValidationError, removePoseVariant, updatePoseVariantReview } from "@/lib/pose-assets";
import { AssetRevisionConflictError, AssetRevisionValidationError } from "@/lib/asset-revision";
import type { PoseReviewInput } from "@/lib/pose-review";
import { removePoseVariantReferences } from "@/lib/prompts";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string; variantId: string }> };

export async function PATCH(request: Request, { params }: Context) {
  try {
    assertTrustedMutationRequest(request, { contentType: "json" });
    const body = await request.json() as PoseReviewInput & { expectedRevision?: unknown };
    if (!body || typeof body !== "object" || Array.isArray(body)) return apiError(400, "pose_review_validation", "审片记录必须是对象");
    const { id, variantId } = await params;
    const pose = await updatePoseVariantReview(id, variantId, body, { expectedRevision: body.expectedRevision });
    return pose ? Response.json(pose) : apiError(404, "pose_variant_not_found", "未找到动作版本");
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    if (error instanceof AssetRevisionConflictError) return apiError(409, "asset_revision_conflict", error.message);
    if (error instanceof AssetRevisionValidationError || error instanceof PoseAssetValidationError) return apiError(400, "pose_review_validation", error.message);
    if (error instanceof SyntaxError) return apiError(400, "invalid_json", "请求数据不是有效 JSON");
    return apiError(500, "pose_review_save_failed", "无法保存审片记录");
  }
}

export async function DELETE(request: Request, { params }: Context) {
  try {
    assertTrustedMutationRequest(request, { contentType: "none" });
    const { id, variantId } = await params;
    const pose = await removePoseVariant(id, variantId);
    if (!pose) return apiError(404, "pose_variant_not_found", "未找到动作版本");
    const clearedPromptReferences = await removePoseVariantReferences(id, variantId);
    return Response.json({ pose, clearedPromptReferences });
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    return apiError(500, "pose_variant_delete_failed", "无法删除动作版本");
  }
}
