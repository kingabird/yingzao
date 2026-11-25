import { ArticleValidationError, createArticle, listArticles, type ArticleInput } from "@/lib/articles";
import { apiError, localRequestErrorResponse } from "@/lib/api-response";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  return Response.json({ articles: await listArticles() });
}

export async function POST(request: Request) {
  try {
    assertTrustedMutationRequest(request, { contentType: "json" });
    const article = await createArticle(await request.json() as ArticleInput);
    return Response.json(article, { status: 201 });
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    if (error instanceof SyntaxError) return apiError(400, "invalid_json", "请求数据不是有效 JSON");
    if (error instanceof ArticleValidationError) return apiError(400, "article_validation", error.message);
    return apiError(500, "article_create_failed", "无法创建文章");
  }
}
