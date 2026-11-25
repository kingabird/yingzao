import { combinationErrorResponse } from "@/lib/prompt-combination-api";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";
import { deletePromptCombination, getPromptCombination, savePromptCombination } from "@/lib/prompt-combinations";
type Context = { params: Promise<{ id: string }> };
export async function GET(_request: Request, { params }: Context) {
  try { return Response.json(await getPromptCombination((await params).id)); }
  catch (error) { return combinationErrorResponse(error); }
}
export async function PUT(request: Request, { params }: Context) {
  try {
    assertTrustedMutationRequest(request, { contentType: "json" });
    const data = await request.json();
    return Response.json(await savePromptCombination(data, { id: (await params).id, revision: data?.revision }));
  } catch (error) { return combinationErrorResponse(error); }
}
export async function DELETE(request: Request, { params }: Context) {
  try {
    assertTrustedMutationRequest(request, { contentType: "json" });
    const data = await request.json();
    await deletePromptCombination((await params).id, data?.revision);
    return new Response(null, { status: 204 });
  } catch (error) { return combinationErrorResponse(error); }
}
