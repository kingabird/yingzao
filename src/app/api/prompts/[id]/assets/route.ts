import { apiError, localRequestErrorResponse } from "@/lib/api-response";
import { AssetValidationError, createPromptImageAsset, listAssetsForPrompt } from "@/lib/assets";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";
import { getPrompt } from "@/lib/prompts";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  const id = (await context.params).id;
  if (!await getPrompt(id)) return Response.json({ error: "没有找到这个提示词" }, { status: 404 });
  return Response.json({ assets: await listAssetsForPrompt(id) });
}

export async function POST(request: Request, context: Context) {
  try {
    assertTrustedMutationRequest(request, { contentType: "multipart" });
    const id = (await context.params).id;
    if (!await getPrompt(id)) return apiError(404, "prompt_not_found", "没有找到这个提示词");
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return apiError(400, "prompt_image_required", "请上传图片文件");
    const asset = await createPromptImageAsset(id, { name: file.name, type: file.type, bytes: new Uint8Array(await file.arrayBuffer()) });
    return Response.json({ asset }, { status: 201 });
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    if (error instanceof AssetValidationError) return apiError(400, "prompt_asset_validation", error.message);
    return apiError(500, "prompt_asset_upload_failed", "无法上传图片");
  }
}
