import { listPromptPreviewAssets } from "@/lib/assets";
import { apiError, localRequestErrorResponse } from "@/lib/api-response";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";
import { PromptValidationError, createPrompt, readPromptLibrary } from "@/lib/prompts";
import { toPromptSummary } from "@/lib/prompt-summary";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const library = await readPromptLibrary();
  const previewAssets = await listPromptPreviewAssets(library.prompts.map((prompt) => prompt.id));
  if (new URL(request.url).searchParams.get("view") === "summary") {
    return Response.json({ prompts: library.prompts.map((prompt) => toPromptSummary(prompt, previewAssets[prompt.id])) });
  }
  return Response.json({
    ...library,
    previewAssets,
  });
}

export async function POST(request: Request) {
  try {
    assertTrustedMutationRequest(request, { contentType: "json" });
    const prompt = await createPrompt(await request.json());
    return Response.json(prompt, { status: 201 });
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    if (error instanceof SyntaxError) return apiError(400, "invalid_json", "请求数据不是有效 JSON");
    if (error instanceof PromptValidationError) return apiError(400, "prompt_validation", error.message);
    return apiError(500, "prompt_create_failed", "无法保存提示词");
  }
}
