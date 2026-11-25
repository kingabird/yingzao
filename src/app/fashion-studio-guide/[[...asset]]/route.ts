import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { fashionStudioGuideContentType, resolveFashionStudioGuideAsset } from "@/lib/fashion-studio-guide";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ asset?: string[] }> };

export async function GET(_: Request, { params }: Context) {
  try {
    const filePath = resolveFashionStudioGuideAsset((await params).asset);
    const info = await stat(filePath);
    if (!info.isFile()) return new Response("未找到时尚棚拍手册文件", { status: 404 });

    const body = Readable.toWeb(createReadStream(filePath)) as ReadableStream;
    return new Response(body, {
      headers: {
        "cache-control": "private, no-cache",
        "content-length": String(info.size),
        "content-type": fashionStudioGuideContentType(filePath),
        "x-content-type-options": "nosniff",
      },
    });
  } catch {
    return new Response("未找到时尚棚拍手册文件", { status: 404 });
  }
}
