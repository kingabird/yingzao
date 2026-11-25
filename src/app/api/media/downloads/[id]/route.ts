import { assetCorsHeaders, isAllowedCaptureOrigin } from "@/lib/capture-api";
import { getBrowserDownloadJob } from "@/lib/browser-downloads";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: Context) {
  const origin = request.headers.get("origin");
  if (!isAllowedCaptureOrigin(request.url, origin)) return Response.json({ error: "不允许读取这个下载任务" }, { status: 403 });
  try {
    const job = await getBrowserDownloadJob((await context.params).id);
    return job
      ? Response.json(job, { headers: assetCorsHeaders(origin) })
      : Response.json({ error: "没有找到这个下载任务" }, { status: 404, headers: assetCorsHeaders(origin) });
  } catch {
    return Response.json({ error: "下载任务编号无效" }, { status: 400, headers: assetCorsHeaders(origin) });
  }
}
