import { AssetRevisionConflictError, AssetRevisionValidationError } from "@/lib/asset-revision";
import { apiError, localRequestErrorResponse } from "@/lib/api-response";
import { DigitalAssetValidationError, archiveDigitalAsset, deleteDigitalAsset, getDigitalAssetById, getDigitalAssetUsages, updateDigitalAsset } from "@/lib/digital-assets";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Context) {
  const { id } = await params;
  if (new URL(request.url).searchParams.get("usage") === "1") {
    const usages = await getDigitalAssetUsages(id);
    return usages ? Response.json({ usages }) : apiError(404, "digital_asset_not_found", "未找到数字资产");
  }
  const asset = await getDigitalAssetById(id);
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

export async function DELETE(request: Request, { params }: Context) {
  try {
    assertTrustedMutationRequest(request, { contentType: "json" });
    const body = await request.json() as { confirmed?: unknown; expectedRevision?: unknown } | null;
    if (body?.confirmed !== true) return apiError(400, "digital_asset_delete_confirmation_required", "请先确认删除资产");
    const result = await deleteDigitalAsset((await params).id, { expectedRevision: body?.expectedRevision });
    if (!result) return apiError(404, "digital_asset_not_found", "未找到数字资产");
    if (!result.deleted) return Response.json({ error: "数字资产正在被引用，无法删除", code: "digital_asset_in_use", usages: result.usages }, { status: 409 });
    return Response.json(result);
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    if (error instanceof AssetRevisionConflictError) return apiError(409, "asset_revision_conflict", "资产已被更新，请重新打开详情后再删除");
    if (error instanceof AssetRevisionValidationError) return apiError(400, "asset_revision_validation", error.message);
    if (error instanceof SyntaxError) return apiError(400, "invalid_json", "请求数据不是有效 JSON");
    if (error instanceof DigitalAssetValidationError) return apiError(400, "digital_asset_validation", error.message);
    return apiError(500, "digital_asset_delete_failed", "无法删除数字资产");
  }
}
