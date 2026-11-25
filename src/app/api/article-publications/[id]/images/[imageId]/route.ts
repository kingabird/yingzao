import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import {
  ArticlePublicationAuthorizationError,
  ArticlePublicationValidationError,
  getAuthorizedArticlePublicationImage,
} from "@/lib/article-publications";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Context = { params: Promise<{ id: string; imageId: string }> };
const allowedOrigins = new Set([
  "https://creator.xiaohongshu.com",
  "https://creator.douyin.com",
]);

function corsHeaders(request: Request) {
  const origin = request.headers.get("origin") || "";
  return {
    "access-control-allow-headers": "authorization",
    "access-control-allow-methods": "GET, OPTIONS",
    ...(allowedOrigins.has(origin) ? { "access-control-allow-origin": origin, vary: "origin" } : {}),
    "cache-control": "private, no-store",
  };
}

function bearerToken(request: Request) {
  const authorization = request.headers.get("authorization") || "";
  return authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
}

export function OPTIONS(request: Request) {
  return new Response(null, { status: 204, headers: corsHeaders(request) });
}

export async function GET(request: Request, { params }: Context) {
  const headers = corsHeaders(request);
  try {
    const { id, imageId } = await params;
    const resolved = await getAuthorizedArticlePublicationImage(id, imageId, bearerToken(request));
    if (!resolved) return Response.json({ error: "未找到发布图片" }, { status: 404, headers });
    const info = await stat(resolved.filePath);
    if (!info.isFile()) throw new Error("not file");
    return new Response(Readable.toWeb(createReadStream(resolved.filePath)) as ReadableStream, {
      headers: {
        ...headers,
        "content-length": String(info.size),
        "content-type": resolved.image.mimeType,
      },
    });
  } catch (error) {
    if (error instanceof ArticlePublicationAuthorizationError) {
      return Response.json({ error: error.message }, { status: 401, headers });
    }
    if (error instanceof ArticlePublicationValidationError) {
      return Response.json({ error: error.message }, { status: 400, headers });
    }
    return Response.json({ error: "无法读取发布图片" }, { status: 404, headers });
  }
}
