import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { parseSingleRange } from "@/lib/asset-file";
import { narrationFile, NarrationError } from "@/lib/video-narration";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const url = new URL(request.url);
    const file = url.searchParams.get("name") || "";
    const path = await narrationFile((await params).id, file);
    const info = await stat(path);
    const rangeHeader = request.headers.get("range");
    const range = parseSingleRange(rangeHeader, info.size);
    if (rangeHeader && !range) return new Response(null, { status: 416, headers: { "content-range": `bytes */${info.size}` } });
    const start = range?.start ?? 0;
    const end = range?.end ?? info.size - 1;
    return new Response(Readable.toWeb(createReadStream(path, { start, end })) as ReadableStream, {
      status: range ? 206 : 200,
      headers: {
        "content-type": file.endsWith(".wav") ? "audio/wav" : "application/json",
        "content-length": String(end - start + 1), "accept-ranges": "bytes", "cache-control": "private, no-store",
        "content-disposition": `${url.searchParams.has("download") ? "attachment" : "inline"}; filename="${file.split("/").at(-1)}"`,
        ...(range ? { "content-range": `bytes ${start}-${end}/${info.size}` } : {}),
      },
    });
  } catch (error) { return Response.json({ error: "无法读取配音文件" }, { status: error instanceof NarrationError ? error.status : 500 }); }
}
