import { apiError, localRequestErrorResponse } from "@/lib/api-response";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";
import { listPromptFragments, savePromptFragment, createPromptFragment, PromptFragmentError } from "@/lib/prompt-fragments";

export const dynamic = "force-dynamic";
export async function GET() {
  try { return Response.json({ fragments: await listPromptFragments() }); }
  catch { return apiError(500, "fragment_read_failed", "无法读取常用片段，请重试"); }
}
export async function POST(request: Request) {
  return writeFragment(request, true);
}
export async function PUT(request: Request) {
  return writeFragment(request, false);
}
async function writeFragment(request: Request, create: boolean) {
  try {
    assertTrustedMutationRequest(request, { contentType: "json" });
    const input = await request.json();
    return Response.json(await (create ? createPromptFragment(input) : savePromptFragment(input)), { status: create ? 201 : 200 });
  } catch (error) {
    return localRequestErrorResponse(error)
      ?? (error instanceof PromptFragmentError ? apiError(error.status, "fragment_error", error.message)
        : error instanceof SyntaxError ? apiError(400, "invalid_json", "请求数据不是有效 JSON")
          : apiError(500, "fragment_write_failed", "无法保存常用片段，请重试"));
  }
}
