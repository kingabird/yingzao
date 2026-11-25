import { apiError, localRequestErrorResponse } from "@/lib/api-response";
import { DigitalAssetValidationError, getDigitalAssetById, removeDigitalAssetLink, upsertDigitalAssetLink } from "@/lib/digital-assets";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";
import { getVideoProjectById, VideoProjectValidationError } from "@/lib/video-projects";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Context) {
  try {
    assertTrustedMutationRequest(request, { contentType: "json" });
    const { id } = await params;
    const body = await request.json() as { assetId?: unknown; role?: unknown; note?: unknown; referenceIds?: unknown };
    const assetId = typeof body.assetId === "string" ? body.assetId.trim() : "";
    if (!assetId) throw new DigitalAssetValidationError("请选择数字资产");
    if (!await getVideoProjectById(id)) return apiError(404, "video_project_not_found", "未找到视频项目");
    if (!await getDigitalAssetById(assetId)) return apiError(404, "digital_asset_not_found", "未找到数字资产");
    const asset = await upsertDigitalAssetLink(assetId, {
      targetType: "video-project",
      targetId: id,
      role: typeof body.role === "string" ? body.role : "",
      note: typeof body.note === "string" ? body.note : "",
      referenceIds: body.referenceIds as string[] | undefined,
    });
    return Response.json(asset);
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    if (error instanceof SyntaxError) return apiError(400, "invalid_json", "请求数据不是有效 JSON");
    if (error instanceof DigitalAssetValidationError || error instanceof VideoProjectValidationError) return apiError(400, "video_digital_asset_link_validation", error.message);
    return apiError(500, "video_digital_asset_link_failed", "无法关联数字资产");
  }
}

export async function DELETE(request: Request, { params }: Context) {
  try {
    assertTrustedMutationRequest(request, { contentType: "json" });
    const { id } = await params;
    const body = await request.json() as { assetId?: unknown };
    const assetId = typeof body.assetId === "string" ? body.assetId.trim() : "";
    if (!assetId) throw new DigitalAssetValidationError("请选择数字资产");
    const asset = await removeDigitalAssetLink(assetId, { targetType: "video-project", targetId: id });
    return asset ? Response.json(asset) : apiError(404, "digital_asset_not_found", "未找到数字资产");
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    if (error instanceof SyntaxError) return apiError(400, "invalid_json", "请求数据不是有效 JSON");
    if (error instanceof DigitalAssetValidationError || error instanceof VideoProjectValidationError) return apiError(400, "video_digital_asset_link_validation", error.message);
    return apiError(500, "video_digital_asset_unlink_failed", "无法移除数字资产关联");
  }
}
