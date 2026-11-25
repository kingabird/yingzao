import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { getDigitalAssetReferenceFile } from "@/lib/digital-assets";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Context = { params: Promise<{ id: string; referenceId: string }> };

export async function GET(_: Request, { params }: Context) {
  const { id, referenceId } = await params;
  const resolved = await getDigitalAssetReferenceFile(id, referenceId);
  if (!resolved) return Response.json({ error: "未找到参考图" }, { status: 404 });
  try {
    const info = await stat(resolved.filePath);
    if (!info.isFile()) throw new Error("not a file");
    return new Response(Readable.toWeb(createReadStream(resolved.filePath)) as ReadableStream, {
      headers: {
        "cache-control": "private, no-store",
        "content-length": String(info.size),
        "content-type": resolved.reference.mimeType,
      },
    });
  } catch {
    return Response.json({ error: "无法读取参考图" }, { status: 404 });
  }
}
