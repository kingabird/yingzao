import { DigitalAssetValidationError, buildDigitalAssetContext, type DigitalAssetTargetType } from "@/lib/digital-assets";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const targetType = url.searchParams.get("targetType");
  const targetId = url.searchParams.get("targetId") || "";
  if ((targetType !== "project" && targetType !== "video-project" && targetType !== "prompt") || !targetId) return Response.json({ error: "请提供有效的关联类型和编号" }, { status: 400 });
  try {
    return Response.json(await buildDigitalAssetContext({ targetType: targetType as DigitalAssetTargetType, targetId }));
  } catch (error) {
    if (error instanceof DigitalAssetValidationError) return Response.json({ error: error.message }, { status: 409 });
    return Response.json({ error: "无法构建数字资产上下文" }, { status: 500 });
  }
}
