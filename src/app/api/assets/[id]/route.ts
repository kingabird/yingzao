import { apiError, localRequestErrorResponse } from "@/lib/api-response";
import { assetCorsHeaders, isAllowedCaptureOrigin } from "@/lib/capture-api";
import { deleteAsset, getAsset } from "@/lib/assets";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };

function json(request: Request, body: unknown, status = 200) {
  return Response.json(body, { status, headers: assetCorsHeaders(request.headers.get("origin")) });
}

export async function OPTIONS(request: Request) {
  const origin = request.headers.get("origin");
  if (!isAllowedCaptureOrigin(request.url, origin)) return new Response(null, { status: 403 });
  return new Response(null, { status: 204, headers: assetCorsHeaders(origin) });
}

export async function GET(request: Request, context: Context) {
  if (!isAllowedCaptureOrigin(request.url, request.headers.get("origin"))) return json(request, { error: "不允许从这个网页读取素材" }, 403);
  const asset = await getAsset((await context.params).id);
  return asset ? json(request, asset) : json(request, { error: "没有找到这个素材" }, 404);
}

export async function DELETE(request: Request, context: Context) {
  const headers = assetCorsHeaders(request.headers.get("origin"));
  try {
    assertTrustedMutationRequest(request, { source: "same-origin-or-extension", contentType: "none" });
    return await deleteAsset((await context.params).id)
      ? new Response(null, { status: 204, headers })
      : apiError(404, "asset_not_found", "没有找到这个素材", headers);
  } catch (error) {
    return localRequestErrorResponse(error, headers) ?? apiError(500, "asset_delete_failed", "无法删除素材", headers);
  }
}
