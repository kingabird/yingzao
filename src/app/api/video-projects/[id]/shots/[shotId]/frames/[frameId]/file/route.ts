import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { getVideoProjectFrame, resolveVideoProjectFramePath } from "@/lib/video-projects";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Context = { params: Promise<{ id: string; shotId: string; frameId: string }> };

export async function GET(request: Request, { params }: Context) {
  const { id, shotId, frameId } = await params;
  const item = await getVideoProjectFrame(id, shotId, frameId, undefined, new URL(request.url).searchParams.get("version") || undefined);
  if (!item) return Response.json({ error: "未找到关键帧" }, { status: 404 });
  const filePath = await resolveVideoProjectFramePath(item.project.id, item.frame.file.fileName, undefined, item.frame.storageVersionId);
  try {
    const info = await stat(filePath);
    if (!info.isFile()) throw new Error("not a file");
    return new Response(Readable.toWeb(createReadStream(filePath)) as ReadableStream, { headers: { "cache-control": "private, no-store", "content-length": String(info.size), "content-type": item.frame.file.mimeType } });
  } catch {
    return Response.json({ error: "无法读取关键帧文件" }, { status: 404 });
  }
}
