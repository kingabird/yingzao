import { apiError, localRequestErrorResponse } from "@/lib/api-response";
import { ArticleValidationError, addArticleImages, reorderArticleImages } from "@/lib/articles";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Context) {
  try {
    assertTrustedMutationRequest(request, { contentType: "multipart" });
    const form = await request.formData();
    const files = form.getAll("files").filter((value): value is File => value instanceof File);
    if (!files.length) return apiError(400, "article_image_required", "请选择文章图片");
    const images = await addArticleImages((await params).id, await Promise.all(files.map(async (file) => ({ name: file.name, type: file.type, bytes: new Uint8Array(await file.arrayBuffer()) }))));
    return Response.json({ images }, { status: 201 });
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    if (error instanceof ArticleValidationError) return apiError(400, "article_validation", error.message);
    return apiError(500, "article_image_save_failed", "无法保存文章图片");
  }
}

export async function PATCH(request: Request, { params }: Context) {
  try {
    assertTrustedMutationRequest(request, { contentType: "json" });
    const body = await request.json() as { imageIds?: unknown };
    const article = await reorderArticleImages((await params).id, body.imageIds);
    return article ? Response.json(article) : apiError(404, "article_not_found", "未找到文章");
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    if (error instanceof SyntaxError) return apiError(400, "invalid_json", "请求数据不是有效 JSON");
    if (error instanceof ArticleValidationError) return apiError(400, "article_validation", error.message);
    return apiError(500, "article_image_reorder_failed", "无法保存图片顺序");
  }
}
