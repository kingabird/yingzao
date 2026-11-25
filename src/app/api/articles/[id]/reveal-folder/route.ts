import { mkdir } from "node:fs/promises";
import { apiError, localRequestErrorResponse } from "@/lib/api-response";
import { articleFolderPath, getArticleById } from "@/lib/articles";
import { openFolderInFinder } from "@/lib/finder-reveal";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Context) {
  try {
    assertTrustedMutationRequest(request, { contentType: "none" });
    const article = await getArticleById((await params).id);
    if (!article) return apiError(404, "article_not_found", "未找到文章");

    const folderPath = articleFolderPath(article.id);
    await mkdir(folderPath, { recursive: true });
    await openFolderInFinder(folderPath);
    return Response.json({ opened: true });
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    return apiError(500, "article_folder_reveal_failed", error instanceof Error ? error.message : "无法打开文章文件夹");
  }
}
