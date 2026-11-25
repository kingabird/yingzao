import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { getVideoProjectDocumentImage, resolveVideoProjectDocumentImagePath } from "@/lib/video-projects";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ id: string; documentId: string; imageId: string }> };

export async function GET(_: Request, { params }: Context) {
  const { documentId, id, imageId } = await params;
  const item = await getVideoProjectDocumentImage(id, documentId, imageId);
  if (!item) return Response.json({ error: "未找到项目文档图片" }, { status: 404 });
  const filePath = await resolveVideoProjectDocumentImagePath(item.project.id, item.document.id, item.image.file.fileName);
  try {
    const info = await stat(filePath);
    if (!info.isFile()) throw new Error("not a file");
    return new Response(Readable.toWeb(createReadStream(filePath)) as ReadableStream, {
      headers: {
        "cache-control": "private, no-store",
        "content-length": String(info.size),
        "content-type": item.image.file.mimeType,
      },
    });
  } catch {
    return Response.json({ error: "无法读取项目文档图片" }, { status: 404 });
  }
}
