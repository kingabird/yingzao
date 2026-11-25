import { AssetRevisionConflictError, AssetRevisionValidationError } from "@/lib/asset-revision";
import { apiError, localRequestErrorResponse } from "@/lib/api-response";
import { DigitalAssetValidationError, archiveDigitalAsset, getDigitalAssetById, updateDigitalAsset } from "@/lib/digital-assets";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };

export async function GET(_: Request, { params }: Context) {
  const asset = await getDigitalAssetById((await params).id);
  return asset ? Response.json(asset) : Response.json({ error: "未找到数字资产" }, { status: 404 });
}

export async function PUT(request: Request, { params }: Context) {
  try {
    assertTrustedMutationRequest(request, { contentType: "json" });
    const body = await request.json();
    const asset = await updateDigitalAsset((await params).id, body, { expectedRevision: body?.expectedRevision });
    return asset ? Response.json(asset) : apiError(404, "digital_asset_not_found", "未找到数字资产");
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    if (error instanceof AssetRevisionConflictError) return apiError(409, "asset_revision_conflict", error.message);
    if (error instanceof AssetRevisionValidationError) return apiError(400, "asset_revision_validation", error.message);
    if (error instanceof SyntaxError) return apiError(400, "invalid_json", "请求数据不是有效 JSON");
    if (error instanceof DigitalAssetValidationError) return apiError(400, "digital_asset_validation", error.message);
    return apiError(500, "digital_asset_save_failed", "无法保存数字资产");
  }
}

export async function PATCH(request: Request, { params }: Context) {
  try {
    assertTrustedMutationRequest(request, { contentType: "json" });
    const body = await request.json() as { archived?: unknown; expectedRevision?: unknown };
    if (typeof body.archived !== "boolean") return apiError(400, "digital_asset_validation", "归档状态必须是布尔值");
    const asset = await archiveDigitalAsset((await params).id, body.archived, { expectedRevision: body.expectedRevision });
    return asset ? Response.json(asset) : apiError(404, "digital_asset_not_found", "未找到数字资产");
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    if (error instanceof AssetRevisionConflictError) return apiError(409, "asset_revision_conflict", error.message);
    if (error instanceof AssetRevisionValidationError) return apiError(400, "asset_revision_validation", error.message);
    if (error instanceof SyntaxError) return apiError(400, "invalid_json", "请求数据不是有效 JSON");
    if (error instanceof DigitalAssetValidationError) return apiError(400, "digital_asset_validation", error.message);
    return apiError(500, "digital_asset_status_update_failed", "无法更新数字资产状态");
  }
}
