import { apiError, localRequestErrorResponse } from "@/lib/api-response";
import { createPoseAsset, listPoseAssets, PoseAssetValidationError, type PoseAssetInput } from "@/lib/pose-assets";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";

export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json({ poses: await listPoseAssets() });
}

export async function POST(request: Request) {
  try {
    assertTrustedMutationRequest(request, { contentType: "json" });
    return Response.json(await createPoseAsset(await request.json() as PoseAssetInput), { status: 201 });
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    if (error instanceof SyntaxError) return apiError(400, "invalid_json", "请求数据不是有效 JSON");
    if (error instanceof PoseAssetValidationError) return apiError(400, "pose_asset_validation", error.message);
    return apiError(500, "pose_asset_create_failed", "无法创建动作");
  }
}
