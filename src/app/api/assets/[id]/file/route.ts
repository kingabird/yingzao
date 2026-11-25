import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { assetFilePath, getAsset } from "@/lib/assets";
import { parseSingleRange } from "@/lib/asset-file";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: Context) {
  const asset = await getAsset((await context.params).id);
  if (!asset || asset.status !== "ready" || !asset.localFileName) return Response.json({ error: "素材文件尚未就绪" }, { status: 404 });
  try {
    const filePath = assetFilePath(asset);
    const info = await stat(filePath);
    const rangeHeader = request.headers.get("range");
    const range = parseSingleRange(rangeHeader, info.size);
    if (rangeHeader && !range) return new Response(null, { status: 416, headers: { "content-range": `bytes */${info.size}` } });
    const start = range?.start ?? 0;
    const end = range?.end ?? info.size - 1;
    const body = Readable.toWeb(createReadStream(filePath, { start, end })) as ReadableStream;
    return new Response(body, {
      status: range ? 206 : 200,
      headers: {
        "accept-ranges": "bytes",
        "cache-control": "private, no-store",
        "content-length": String(end - start + 1),
        "content-type": asset.mimeType || "application/octet-stream",
        ...(range ? { "content-range": `bytes ${start}-${end}/${info.size}` } : {}),
      },
    });
  } catch {
    return Response.json({ error: "无法读取素材文件" }, { status: 500 });
  }
}
