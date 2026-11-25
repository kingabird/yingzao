import { archiveActionGroup } from "@/lib/action-group-archive";
import { apiError, localRequestErrorResponse } from "@/lib/api-response";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    assertTrustedMutationRequest(request, { contentType: "multipart" });
    const form = await request.formData();
    const reference = form.get("reference");
    if (!(reference instanceof File)) throw new Error("人物参考图不能为空");
    const labels = form.getAll("actionLabel");
    const prompts = form.getAll("actionPrompt");
    const files = form.getAll("actionFile");
    if (labels.length !== files.length || labels.length === 0) throw new Error("每条动作都需要对应一张图片");
    if (prompts.length && prompts.length !== labels.length) throw new Error("每条动作都需要对应的动作提示词");

    const actions = await Promise.all(labels.map(async (label, index) => {
      const file = files[index];
      const prompt = prompts[index];
      if (typeof label !== "string" || (prompt !== undefined && typeof prompt !== "string") || !(file instanceof File)) throw new Error("动作或图片格式无效");
      return { label, prompt: typeof prompt === "string" ? prompt : label, image: { name: file.name, type: file.type, bytes: new Uint8Array(await file.arrayBuffer()) } };
    }));
    const prompt = await archiveActionGroup({
      title: String(form.get("title") ?? ""),
      category: String(form.get("category") ?? ""),
      tags: String(form.get("tags") ?? "").replaceAll("，", ",").split(","),
      basePositiveZh: String(form.get("basePositiveZh") ?? ""),
      sourceText: String(form.get("sourceText") ?? ""),
      note: String(form.get("note") ?? ""),
      referenceImage: { name: reference.name, type: reference.type, bytes: new Uint8Array(await reference.arrayBuffer()) },
      actions,
    });
    return Response.json(prompt, { status: 201 });
  } catch (error) {
    const policyError = localRequestErrorResponse(error);
    if (policyError) return policyError;
    return apiError(400, "action_group_validation", error instanceof Error ? error.message : "无法归档动作组");
  }
}
