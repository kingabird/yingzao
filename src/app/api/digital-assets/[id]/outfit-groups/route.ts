import { apiError, localRequestErrorResponse } from "@/lib/api-response";
import { assignDigitalAssetOutfitGroup, DigitalAssetValidationError, saveDigitalAssetOutfitGroup, type DigitalAssetOutfitGroupInput } from "@/lib/digital-assets";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

async function mutate(request: Request, { params }: Context, assign: boolean) {
  try {
    assertTrustedMutationRequest(request, { contentType: "json" });
    const body: unknown = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new DigitalAssetValidationError("穿搭套组格式无效");
    if (assign && !("groupId" in body)) throw new DigitalAssetValidationError("请选择目标穿搭或待分组");
    const input = body as DigitalAssetOutfitGroupInput;
    const { id } = await params;
    const asset = assign
      ? await assignDigitalAssetOutfitGroup(id, input.referenceIds || [], input.groupId ?? null)
      : await saveDigitalAssetOutfitGroup(id, input);
    return Response.json(asset, { status: assign || input.groupId ? 200 : 201 });
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    if (error instanceof SyntaxError) return apiError(400, "invalid_json", "请求数据不是有效 JSON");
    if (error instanceof DigitalAssetValidationError) return apiError(400, "digital_asset_validation", error.message);
    return apiError(500, "digital_asset_outfit_group_save_failed", "无法保存穿搭套组");
  }
}

export function POST(request: Request, context: Context) { return mutate(request, context, false); }
export function PATCH(request: Request, context: Context) { return mutate(request, context, true); }
