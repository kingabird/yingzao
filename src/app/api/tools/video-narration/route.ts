import { createNarrationJob, listNarrationJobs, narrationProfiles, readNarrationRequest, NarrationError } from "@/lib/video-narration";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";
import { localRequestErrorResponse } from "@/lib/api-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const jobs = await listNarrationJobs();
  try { return Response.json({ available: true, profiles: await narrationProfiles(), jobs }); }
  catch (error) { return Response.json({ available: false, profiles: [], jobs, error: (error as Error).message }); }
}

export async function POST(request: Request) {
  try {
    const multipart = request.headers.get("content-type")?.startsWith("multipart/form-data");
    assertTrustedMutationRequest(request, { contentType: multipart ? "multipart" : "json" });
    const bytes = await readNarrationRequest(request, multipart ? 13 * 1024 * 1024 : 80000);
    if (multipart) {
      let form: FormData;
      try { form = await new Response(bytes, { headers: { "content-type": request.headers.get("content-type")! } }).formData(); }
      catch { throw new NarrationError("上传格式无效"); }
      const file = form.get("reference");
      const referenceText = form.get("referenceText");
      if (!(file instanceof File) || typeof referenceText !== "string") throw new NarrationError("请上传参考音频并填写原文");
      const input = { text: form.get("text"), mode: form.get("mode"), profile: form.get("profile") };
      return Response.json({ job: await createNarrationJob(input, { file, text: referenceText }) }, { status: 202 });
    }
    const body = bytes.toString("utf8");
    if (body.length > 80000) return Response.json({ error: "文稿过长" }, { status: 413 });
    return Response.json({ job: await createNarrationJob(JSON.parse(body)) }, { status: 202 });
  } catch (error) {
    return localRequestErrorResponse(error) || Response.json({ error: error instanceof NarrationError ? error.message : error instanceof SyntaxError ? "请求数据不是有效 JSON" : "无法提交配音任务" }, { status: error instanceof NarrationError ? error.status : error instanceof SyntaxError ? 400 : 500 });
  }
}
