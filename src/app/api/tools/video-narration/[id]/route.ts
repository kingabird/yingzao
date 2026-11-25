import { deleteNarrationJob, getNarrationJob, NarrationError } from "@/lib/video-narration";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";
import { localRequestErrorResponse } from "@/lib/api-response";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try { return Response.json({ job: await getNarrationJob((await params).id) }); }
  catch (error) { return Response.json({ error: "没有找到配音任务" }, { status: error instanceof NarrationError ? error.status : 500 }); }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    assertTrustedMutationRequest(request, { contentType: "none" });
    await deleteNarrationJob((await params).id);
    return Response.json({ deleted: true });
  } catch (error) {
    return localRequestErrorResponse(error) || Response.json({ error: error instanceof NarrationError ? error.message : "无法删除配音记录，请稍后重试" }, { status: error instanceof NarrationError ? error.status : 500 });
  }
}
