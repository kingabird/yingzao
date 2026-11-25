import { apiError, localRequestErrorResponse } from "@/lib/api-response";
import { getArticleById } from "@/lib/articles";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";
import { PromptValidationError, setPromptArticleLink } from "@/lib/prompts";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };

async function updateLink(request: Request, context: Context, linked: boolean) {
  try {
    assertTrustedMutationRequest(request, { contentType: "json" });
    const body = await request.json() as { articleId?: unknown };
    const articleId = linked && typeof body.articleId === "string" ? body.articleId.trim() : "";
    if (linked && !articleId) throw new PromptValidationError("请选择文章");
    if (linked) {
      const article = await getArticleById(articleId);
      if (!article) return apiError(404, "article_not_found", "未找到文章");
      if (article.status !== "completed") return apiError(400, "article_not_completed", "只能关联已完成的文章");
    }
    const prompt = await setPromptArticleLink((await context.params).id, linked ? articleId : undefined);
    return prompt ? Response.json(prompt) : apiError(404, "prompt_not_found", "未找到提示词");
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    if (error instanceof SyntaxError) return apiError(400, "invalid_json", "请求数据不是有效 JSON");
    if (error instanceof PromptValidationError) return apiError(400, "prompt_article_link_validation", error.message);
    return apiError(500, linked ? "prompt_article_link_failed" : "prompt_article_unlink_failed", linked ? "无法关联文章" : "无法移除文章关联");
  }
}

export async function POST(request: Request, context: Context) {
  return updateLink(request, context, true);
}

export async function DELETE(request: Request, context: Context) {
  return updateLink(request, context, false);
}
