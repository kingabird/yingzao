import { stat } from "node:fs/promises";
import { dirname } from "node:path";
import { apiError, localRequestErrorResponse } from "@/lib/api-response";
import { digitalAssetReferencePath, getDigitalAssetById } from "@/lib/digital-assets";
import { openFolderInFinder } from "@/lib/finder-reveal";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Context) {
  try {
    assertTrustedMutationRequest(request, { contentType: "none" });
    const asset = await getDigitalAssetById((await params).id);
    if (!asset) return apiError(404, "digital_asset_not_found", "未找到数字资产");

    const folderPath = dirname(digitalAssetReferencePath(asset.id, { fileName: ".folder" }));
    try {
      if (!(await stat(folderPath)).isDirectory()) {
        return apiError(404, "digital_asset_folder_not_found", "这个资产还没有本地图片文件夹");
      }
    } catch {
      return apiError(404, "digital_asset_folder_not_found", "这个资产还没有本地图片文件夹");
    }

    await openFolderInFinder(folderPath);
    return Response.json({ opened: true });
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    return apiError(500, "digital_asset_folder_reveal_failed", error instanceof Error ? error.message : "无法打开数字资产文件夹");
  }
}
