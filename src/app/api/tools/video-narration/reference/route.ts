import { listCloneReferences, saveCloneReference, selectCloneReference, readNarrationRequest, NarrationError } from "@/lib/video-narration";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";
import { localRequestErrorResponse } from "@/lib/api-response";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try { return Response.json(await listCloneReferences(), { headers: { "Cache-Control": "no-store" } }); }
  catch { return Response.json({ error: "已保存音色读取失败，请重试" }, { status: 500 }); }
}
export async function POST(request: Request) {
  try {
    assertTrustedMutationRequest(request, { contentType: "multipart" });
    const bytes = await readNarrationRequest(request, 13 * 1024 * 1024);
    let form: FormData;
    try { form = await new Response(bytes, { headers: { "content-type": request.headers.get("content-type")! } }).formData(); }
    catch { throw new NarrationError("上传格式无效"); }
    const file = form.get("reference"), text = form.get("referenceText");
    if (!(file instanceof File) || typeof text !== "string") throw new NarrationError("请上传参考音频并填写原文");
    const saved = await saveCloneReference(file, text);
    return Response.json({ id: saved.id, name: saved.name, duration: saved.duration });
  } catch (error) {
    return localRequestErrorResponse(error) || Response.json({ error: error instanceof NarrationError ? error.message : "默认参考保存失败，请重试" }, { status: error instanceof NarrationError ? error.status : 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    assertTrustedMutationRequest(request, { contentType: "json" });
    const bytes = await readNarrationRequest(request, 1024);
    let input: unknown;
    try { input = JSON.parse(bytes.toString("utf8")); }
    catch { throw new NarrationError("请求数据不是有效 JSON"); }
    if (!input || typeof input !== "object" || !("id" in input) || typeof input.id !== "string") throw new NarrationError("请选择已保存的音色");
    return Response.json({ reference: await selectCloneReference(input.id) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return localRequestErrorResponse(error) || Response.json({ error: error instanceof NarrationError ? error.message : "音色切换失败，请重试" }, { status: error instanceof NarrationError ? error.status : 500 });
  }
}
