import { ArticlePublicationValidationError, getArticlePublication } from "@/lib/article-publications";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

export async function GET(_: Request, { params }: Context) {
  try {
    const publication = await getArticlePublication((await params).id);
    return publication ? Response.json(publication) : Response.json({ error: "未找到发布任务" }, { status: 404 });
  } catch (error) {
    if (error instanceof ArticlePublicationValidationError) {
      return Response.json({ error: error.message }, { status: 400 });
    }
    return Response.json({ error: "无法读取发布任务" }, { status: 500 });
  }
}
