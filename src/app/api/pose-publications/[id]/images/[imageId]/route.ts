import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { PosePublicationAuthorizationError, PosePublicationValidationError, getAuthorizedPosePublicationImage } from "@/lib/pose-publications";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Context = { params: Promise<{ id: string; imageId: string }> };
const origins = new Set(["https://creator.xiaohongshu.com", "https://creator.douyin.com"]);
const headers = (request: Request) => { const origin = request.headers.get("origin") || ""; return { "access-control-allow-headers": "authorization", "access-control-allow-methods": "GET, OPTIONS", ...(origins.has(origin) ? { "access-control-allow-origin": origin, vary: "origin" } : {}), "cache-control": "private, no-store" }; };
const bearer = (request: Request) => { const value = request.headers.get("authorization") || ""; return value.startsWith("Bearer ") ? value.slice(7).trim() : ""; };
export function OPTIONS(request: Request) { return new Response(null, { status: 204, headers: headers(request) }); }
export async function GET(request: Request, { params }: Context) { const responseHeaders = headers(request); try { const { id, imageId } = await params; const resolved = await getAuthorizedPosePublicationImage(id, imageId, bearer(request)); if (!resolved) return Response.json({ error: "未找到发布图片" }, { status: 404, headers: responseHeaders }); const info = await stat(resolved.filePath); if (!info.isFile()) throw new Error("not file"); return new Response(Readable.toWeb(createReadStream(resolved.filePath)) as ReadableStream, { headers: { ...responseHeaders, "content-length": String(info.size), "content-type": resolved.image.mimeType } }); } catch (error) { return Response.json({ error: error instanceof PosePublicationAuthorizationError || error instanceof PosePublicationValidationError ? error.message : "无法读取发布图片" }, { status: error instanceof PosePublicationAuthorizationError ? 401 : error instanceof PosePublicationValidationError ? 400 : 404, headers: responseHeaders }); } }
