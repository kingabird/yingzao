import {
  ArticlePublicationAuthorizationError,
  ArticlePublicationValidationError,
  authorizeArticlePublication,
} from "@/lib/article-publications";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

function bearerToken(request: Request) {
  const authorization = request.headers.get("authorization") || "";
  return authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
}

export async function GET(request: Request, { params }: Context) {
  try {
    return Response.json(await authorizeArticlePublication((await params).id, bearerToken(request)));
  } catch (error) {
    if (error instanceof ArticlePublicationAuthorizationError) {
      return Response.json({ error: error.message }, { status: 401 });
    }
    if (error instanceof ArticlePublicationValidationError) {
      return Response.json({ error: error.message }, { status: 400 });
    }
    return Response.json({ error: "无法读取发布任务" }, { status: 500 });
  }
}
