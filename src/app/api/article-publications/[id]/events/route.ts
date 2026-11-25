import {
  ArticlePublicationAuthorizationError,
  ArticlePublicationValidationError,
  authorizeArticlePublication,
  updateArticlePublicationState,
  type ArticlePublicationState,
} from "@/lib/article-publications";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };
const acceptedStates = new Set<ArticlePublicationState>(["opening", "filling", "awaiting-confirmation", "failed"]);

function bearerToken(request: Request) {
  const authorization = request.headers.get("authorization") || "";
  return authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
}

export async function PATCH(request: Request, { params }: Context) {
  try {
    assertTrustedMutationRequest(request, { source: "bearer-capability", contentType: "json" });
    const id = (await params).id;
    await authorizeArticlePublication(id, bearerToken(request));
    const input = await request.json() as { state?: ArticlePublicationState; error?: string };
    if (!input.state || !acceptedStates.has(input.state)) {
      return apiError(400, "article_publication_state_invalid", "发布任务状态无效");
    }
    const publication = await updateArticlePublicationState(id, input.state, input.error || "");
    return publication ? Response.json(publication) : apiError(404, "article_publication_not_found", "未找到发布任务");
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    if (error instanceof SyntaxError) return apiError(400, "invalid_json", "请求数据不是有效 JSON");
    if (error instanceof ArticlePublicationAuthorizationError) {
      return apiError(401, "article_publication_unauthorized", error.message);
    }
    if (error instanceof ArticlePublicationValidationError) {
      return apiError(400, "article_publication_validation", error.message);
    }
    return apiError(500, "article_publication_update_failed", "无法更新发布任务");
  }
}
import { apiError, localRequestErrorResponse } from "@/lib/api-response";
