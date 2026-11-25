import { apiError, localRequestErrorResponse } from "@/lib/api-response";
import { ArticleValidationError, removeArticleImage } from "@/lib/articles";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Context = { params: Promise<{ id: string; imageId: string }> };

export async function DELETE(request: Request, { params }: Context) {
  try {
    assertTrustedMutationRequest(request, { contentType: "none" });
    const { id, imageId } = await params;
    const article = await removeArticleImage(id, imageId);
    return article ? Response.json(article) : apiError(404, "article_image_not_found", "未找到文章图片");
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    if (error instanceof ArticleValidationError) return apiError(400, "article_validation", error.message);
    return apiError(500, "article_image_delete_failed", "无法删除文章图片");
  }
}
