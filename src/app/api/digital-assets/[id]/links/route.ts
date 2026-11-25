import { apiError, localRequestErrorResponse } from "@/lib/api-response";
import { DigitalAssetValidationError, removeDigitalAssetLink, upsertDigitalAssetLink } from "@/lib/digital-assets";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Context) {
  try {
    assertTrustedMutationRequest(request, { contentType: "json" });
    const asset = await upsertDigitalAssetLink((await params).id, await request.json());
    return Response.json(asset);
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    if (error instanceof SyntaxError) return apiError(400, "invalid_json", "请求数据不是有效 JSON");
    if (error instanceof DigitalAssetValidationError) return apiError(400, "digital_asset_validation", error.message);
    return apiError(500, "digital_asset_link_save_failed", "无法保存资产关联");
  }
}

export async function DELETE(request: Request, { params }: Context) {
  try {
    assertTrustedMutationRequest(request, { contentType: "json" });
    const body = await request.json();
    const asset = await removeDigitalAssetLink((await params).id, body);
    return asset ? Response.json(asset) : apiError(404, "digital_asset_not_found", "未找到数字资产");
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    if (error instanceof SyntaxError) return apiError(400, "invalid_json", "请求数据不是有效 JSON");
    if (error instanceof DigitalAssetValidationError) return apiError(400, "digital_asset_validation", error.message);
    return apiError(500, "digital_asset_link_remove_failed", "无法移除资产关联");
  }
}
