import { apiError, localRequestErrorResponse } from "@/lib/api-response";
import { DigitalAssetValidationError, removeDigitalAssetReference, updateDigitalAssetReference } from "@/lib/digital-assets";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ id: string; referenceId: string }> };

export async function PATCH(request: Request, { params }: Context) {
  try {
    assertTrustedMutationRequest(request, { contentType: "json" });
    const { id, referenceId } = await params;
    const body = await request.json() as { label?: unknown; role?: unknown };
    const asset = await updateDigitalAssetReference(id, referenceId, {
      ...(body.label === undefined ? {} : { label: String(body.label) }),
      role: String(body.role || ""),
    });
    return asset ? Response.json(asset) : apiError(404, "digital_asset_reference_not_found", "未找到参考图");
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    if (error instanceof SyntaxError) return apiError(400, "invalid_json", "请求数据不是有效 JSON");
    if (error instanceof DigitalAssetValidationError) return apiError(400, "digital_asset_validation", error.message);
    return apiError(500, "digital_asset_reference_update_failed", "无法更新参考图分类");
  }
}

export async function DELETE(request: Request, { params }: Context) {
  try {
    assertTrustedMutationRequest(request, { contentType: "none" });
    const { id, referenceId } = await params;
    const asset = await removeDigitalAssetReference(id, referenceId);
    return asset ? Response.json(asset) : apiError(404, "digital_asset_reference_not_found", "未找到参考图");
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    if (error instanceof DigitalAssetValidationError) return apiError(400, "digital_asset_validation", error.message);
    return apiError(500, "digital_asset_reference_delete_failed", "无法删除参考图");
  }
}
