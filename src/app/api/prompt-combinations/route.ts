import { combinationErrorResponse } from "@/lib/prompt-combination-api";
import { apiError } from "@/lib/api-response";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";
import { listPromptCombinations, savePromptCombination } from "@/lib/prompt-combinations";
export const dynamic = "force-dynamic";
export async function GET() {
  try { return Response.json({ combinations: await listPromptCombinations() }); }
  catch { return apiError(500, "combination_read_failed", "无法读取提示词组合，请重试"); }
}
export async function POST(request: Request) {
  try {
    assertTrustedMutationRequest(request, { contentType: "json" });
    return Response.json(await savePromptCombination(await request.json()), { status: 201 });
  } catch (error) { return combinationErrorResponse(error); }
}
