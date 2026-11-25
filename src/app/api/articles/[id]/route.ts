import { ArticleValidationError, deleteArticle, getArticleById, updateArticle, type ArticleInput } from "@/lib/articles";
import { apiError, localRequestErrorResponse } from "@/lib/api-response";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

export async function GET(_: Request, { params }: Context) {
  const article = await getArticleById((await params).id);
  return article ? Response.json(article) : Response.json({ error: "未找到文章" }, { status: 404 });
}

export async function PATCH(request: Request, { params }: Context) {
  try {
    assertTrustedMutationRequest(request, { contentType: "json" });
    const article = await updateArticle((await params).id, await request.json() as ArticleInput);
    return article ? Response.json(article) : apiError(404, "article_not_found", "未找到文章");
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    if (error instanceof SyntaxError) return apiError(400, "invalid_json", "请求数据不是有效 JSON");
    if (error instanceof ArticleValidationError) return apiError(400, "article_validation", error.message);
    return apiError(500, "article_save_failed", "无法保存文章");
  }
}

export async function DELETE(request: Request, { params }: Context) {
  try {
    assertTrustedMutationRequest(request, { contentType: "none" });
    return await deleteArticle((await params).id) ? new Response(null, { status: 204 }) : apiError(404, "article_not_found", "未找到文章");
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    if (error instanceof ArticleValidationError) return apiError(400, "article_validation", error.message);
    return apiError(500, "article_delete_failed", "无法删除文章");
  }
}
