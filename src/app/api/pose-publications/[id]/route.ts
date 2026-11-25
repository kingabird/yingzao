import { PosePublicationValidationError, getPosePublication } from "@/lib/pose-publications";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };
export async function GET(_: Request, { params }: Context) {
  try { const publication = await getPosePublication((await params).id); return publication ? Response.json(publication) : Response.json({ error: "未找到发布任务" }, { status: 404 }); }
  catch (error) { return Response.json({ error: error instanceof PosePublicationValidationError ? error.message : "无法读取发布任务" }, { status: error instanceof PosePublicationValidationError ? 400 : 500 }); }
}
