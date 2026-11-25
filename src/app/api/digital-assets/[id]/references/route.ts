import { apiError, localRequestErrorResponse } from "@/lib/api-response";
import { validateDigitalAssetImage } from "@/lib/digital-asset-api";
import { DigitalAssetValidationError, addDigitalAssetReference } from "@/lib/digital-assets";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Context) {
  try {
    assertTrustedMutationRequest(request, { contentType: "multipart" });
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return apiError(400, "digital_asset_reference_required", "请选择参考图片");
    validateDigitalAssetImage(file);
    const reference = await addDigitalAssetReference((await params).id, {
      name: file.name,
      type: file.type,
      bytes: new Uint8Array(await file.arrayBuffer()),
      label: String(form.get("label") || file.name),
      role: String(form.get("role") || "other"),
      sourceAssetId: String(form.get("sourceAssetId") || ""),
      outfitGroupId: String(form.get("outfitGroupId") || ""),
    });
    return Response.json(reference, { status: 201 });
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    if (error instanceof DigitalAssetValidationError) return apiError(400, "digital_asset_validation", error.message);
    return apiError(500, "digital_asset_reference_save_failed", "无法保存参考图");
  }
}
