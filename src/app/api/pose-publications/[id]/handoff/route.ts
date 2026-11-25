import { PosePublicationAuthorizationError, PosePublicationValidationError, authorizePosePublication } from "@/lib/pose-publications";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };
const bearer = (request: Request) => { const value = request.headers.get("authorization") || ""; return value.startsWith("Bearer ") ? value.slice(7).trim() : ""; };
export async function GET(request: Request, { params }: Context) {
  try { return Response.json(await authorizePosePublication((await params).id, bearer(request))); }
  catch (error) { return Response.json({ error: error instanceof Error ? error.message : "无法读取发布任务" }, { status: error instanceof PosePublicationAuthorizationError ? 401 : error instanceof PosePublicationValidationError ? 400 : 500 }); }
}
