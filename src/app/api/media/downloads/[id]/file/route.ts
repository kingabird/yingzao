import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { parseSingleRange } from "@/lib/asset-file";
import { browserDownloadFilePath, getBrowserDownloadJob, scheduleBrowserDownloadCleanup } from "@/lib/browser-downloads";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: Context) {
  try {
    const job = await getBrowserDownloadJob((await context.params).id);
    if (!job || job.status !== "ready") return Response.json({ error: "视频文件尚未就绪" }, { status: 404 });
    const filePath = browserDownloadFilePath(job);
    const info = await stat(filePath);
    scheduleBrowserDownloadCleanup(job.id);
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
        "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(job.fileName)}`,
        "content-length": String(end - start + 1),
        "content-type": job.mimeType || "video/mp4",
        ...(range ? { "content-range": `bytes ${start}-${end}/${info.size}` } : {}),
      },
    });
  } catch {
    return Response.json({ error: "无法读取视频文件" }, { status: 500 });
  }
}
