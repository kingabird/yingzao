import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { apiError } from "@/lib/api-response";
import { getPoseVariantFile } from "@/lib/pose-assets";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Context = { params: Promise<{ id: string; variantId: string }> };

export async function GET(_: Request, { params }: Context) {
  try {
    const { id, variantId } = await params;
    const resolved = await getPoseVariantFile(id, variantId);
    if (!resolved) return apiError(404, "pose_variant_not_found", "未找到动作版本");
    const info = await stat(resolved.filePath);
    const body = Readable.toWeb(createReadStream(resolved.filePath)) as ReadableStream;
    return new Response(body, { headers: { "cache-control": "private, no-store", "content-length": String(info.size), "content-type": resolved.variant.mimeType } });
  } catch {
    return apiError(404, "pose_variant_file_missing", "动作图片文件不存在");
  }
}
