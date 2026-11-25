import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { parseSingleRange } from "@/lib/asset-file";
import { getVideoProjectOutput, resolveVideoProjectOutputPath } from "@/lib/video-projects";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Context) {
  const item = await getVideoProjectOutput((await params).id, undefined, new URL(request.url).searchParams.get("version") || undefined);
  if (!item) return Response.json({ error: "尚未上传项目成片" }, { status: 404 });
  try {
    const filePath = await resolveVideoProjectOutputPath(item.project.id, item.output.file.fileName, undefined, item.output.storageVersionId);
    const info = await stat(filePath);
    if (!info.isFile()) throw new Error("not a file");
    const rangeHeader = request.headers.get("range");
    const range = parseSingleRange(rangeHeader, info.size);
    if (rangeHeader && !range) return new Response(null, { status: 416, headers: { "content-range": `bytes */${info.size}` } });
    const start = range?.start ?? 0;
    const end = range?.end ?? info.size - 1;
    return new Response(Readable.toWeb(createReadStream(filePath, { start, end })) as ReadableStream, {
      status: range ? 206 : 200,
      headers: {
        "accept-ranges": "bytes",
        "cache-control": "private, no-store",
        "content-length": String(end - start + 1),
        "content-type": item.output.file.mimeType,
        ...(range ? { "content-range": `bytes ${start}-${end}/${info.size}` } : {}),
      },
    });
  } catch {
    return Response.json({ error: "无法读取项目成片" }, { status: 404 });
  }
}
