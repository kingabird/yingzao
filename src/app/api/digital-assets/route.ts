import { readFile } from "node:fs/promises";
import { apiError, localRequestErrorResponse } from "@/lib/api-response";
import { parseDigitalAssetSource, resolveDigitalAssetSource } from "@/lib/digital-asset-api";
import { DigitalAssetValidationError, createDigitalAsset, createDigitalAssetWithReference, listDigitalAssets, type DigitalAssetInput } from "@/lib/digital-assets";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";

export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json({ assets: await listDigitalAssets() });
}

export async function POST(request: Request) {
  try {
    assertTrustedMutationRequest(request, { contentType: "json" });
    const body = await request.json() as DigitalAssetInput & { sourceRequest?: unknown; referenceLabel?: unknown; referenceRole?: unknown };
    if (!body.sourceRequest) return Response.json(await createDigitalAsset(body), { status: 201 });
    const resolved = await resolveDigitalAssetSource(parseDigitalAssetSource(body.sourceRequest));
    const referenceLabel = typeof body.referenceLabel === "string" ? body.referenceLabel.trim() : "";
    const asset = await createDigitalAssetWithReference({ ...body, source: resolved.source }, {
      name: resolved.fileName,
      type: resolved.mimeType,
      bytes: await readFile(resolved.filePath),
      label: referenceLabel || resolved.label,
      role: typeof body.referenceRole === "string" ? body.referenceRole : "other",
    });
    return Response.json(asset, { status: 201 });
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    if (error instanceof SyntaxError) return apiError(400, "invalid_json", "请求数据不是有效 JSON");
    if (error instanceof DigitalAssetValidationError) return apiError(400, "digital_asset_validation", error.message);
    return apiError(500, "digital_asset_create_failed", "无法创建数字资产");
  }
}
