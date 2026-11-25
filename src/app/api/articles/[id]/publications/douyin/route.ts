import { apiError, localRequestErrorResponse } from "@/lib/api-response";
import {
  ArticlePublicationValidationError,
  prepareDouyinPublication,
} from "@/lib/article-publications";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Context) {
  try {
    assertTrustedMutationRequest(request, { contentType: "none" });
    return Response.json(await prepareDouyinPublication((await params).id), { status: 201 });
  } catch (error) {
    if (error instanceof ArticlePublicationValidationError) {
      return apiError(400, "article_publication_validation", error.message);
    }
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return apiError(400, "article_publication_image_missing", "文章图片不存在，请回到编辑器检查图片");
    }
    return apiError(500, "article_publication_prepare_failed", "无法准备抖音发布任务");
  }
}
