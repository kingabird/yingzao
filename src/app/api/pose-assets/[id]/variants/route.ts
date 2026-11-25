import { apiError, localRequestErrorResponse } from "@/lib/api-response";
import { addPoseVariant, PoseAssetValidationError, POSE_VARIANT_ROLES, type PoseVariantRole } from "@/lib/pose-assets";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Context) {
  try {
    assertTrustedMutationRequest(request, { contentType: "multipart" });
    const form = await request.formData();
    const file = form.get("file");
    const role = String(form.get("role") || "original");
    if (!(file instanceof File)) return apiError(400, "pose_variant_required", "请选择动作图片");
    if (!POSE_VARIANT_ROLES.includes(role as PoseVariantRole)) return apiError(400, "pose_asset_validation", "动作版本类型无效");
    const variant = await addPoseVariant((await params).id, {
      name: file.name,
      type: file.type,
      bytes: new Uint8Array(await file.arrayBuffer()),
      label: String(form.get("label") || file.name),
      role: role as PoseVariantRole,
    });
    return Response.json(variant, { status: 201 });
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    if (error instanceof PoseAssetValidationError) return apiError(400, "pose_asset_validation", error.message);
    return apiError(500, "pose_variant_save_failed", "无法保存动作版本");
  }
}
