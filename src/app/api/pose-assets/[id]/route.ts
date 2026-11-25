import { AssetRevisionConflictError, AssetRevisionValidationError } from "@/lib/asset-revision";
import { apiError, localRequestErrorResponse } from "@/lib/api-response";
import { getPoseAssetById, PoseAssetValidationError, updatePoseAsset, type PoseAssetUpdate } from "@/lib/pose-assets";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };

export async function GET(_: Request, { params }: Context) {
  const pose = await getPoseAssetById((await params).id);
  return pose ? Response.json(pose) : apiError(404, "pose_asset_not_found", "未找到动作");
}

export async function PATCH(request: Request, { params }: Context) {
  try {
    assertTrustedMutationRequest(request, { contentType: "json" });
    const body = await request.json() as PoseAssetUpdate & { expectedRevision?: unknown };
    if (!body || typeof body !== "object" || Array.isArray(body)) return apiError(400, "pose_asset_validation", "动作修改必须是对象");
    const pose = await updatePoseAsset((await params).id, body, { expectedRevision: body.expectedRevision });
    return pose ? Response.json(pose) : apiError(404, "pose_asset_not_found", "未找到动作");
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    if (error instanceof AssetRevisionConflictError) return apiError(409, "asset_revision_conflict", error.message);
    if (error instanceof AssetRevisionValidationError) return apiError(400, "asset_revision_validation", error.message);
    if (error instanceof SyntaxError) return apiError(400, "invalid_json", "请求数据不是有效 JSON");
    if (error instanceof PoseAssetValidationError) return apiError(400, "pose_asset_validation", error.message);
    return apiError(500, "pose_asset_save_failed", "无法保存动作");
  }
}
