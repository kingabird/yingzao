import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { articleImagePath, getArticleImage } from "@/lib/articles";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Context = { params: Promise<{ id: string; imageId: string }> };

export async function GET(_: Request, { params }: Context) {
  const { id, imageId } = await params;
  const resolved = await getArticleImage(id, imageId);
  if (!resolved) return Response.json({ error: "未找到文章图片" }, { status: 404 });
  const filePath = articleImagePath(resolved.article.id, resolved.image.fileName);
  try {
    const info = await stat(filePath);
    if (!info.isFile()) throw new Error("not file");
    return new Response(Readable.toWeb(createReadStream(filePath)) as ReadableStream, { headers: { "cache-control": "private, no-store", "content-length": String(info.size), "content-type": resolved.image.mimeType } });
  } catch {
    return Response.json({ error: "无法读取文章图片" }, { status: 404 });
  }
}
