import { buildVideoPromptPackage, getVideoProjectById } from "@/lib/video-projects";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Context) {
  const { id } = await params;
  const project = await getVideoProjectById(id, undefined, new URL(request.url).searchParams.get("version") || undefined);
  return project ? Response.json(buildVideoPromptPackage(project)) : Response.json({ error: "未找到视频项目" }, { status: 404 });
}
