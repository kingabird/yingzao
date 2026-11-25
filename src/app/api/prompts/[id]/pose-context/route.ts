import { apiError } from "@/lib/api-response";
import { buildPromptPoseContext, PromptPoseContextError } from "@/lib/prompt-pose-context";
import { getPrompt } from "@/lib/prompts";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };

export async function GET(_: Request, { params }: Context) {
  const { id } = await params;
  if (!await getPrompt(id)) return apiError(404, "prompt_not_found", "未找到提示词");
  try {
    return Response.json({ poseContext: await buildPromptPoseContext(id) });
  } catch (error) {
    if (error instanceof PromptPoseContextError) return apiError(409, "pose_context_invalid", error.message);
    return apiError(500, "pose_context_failed", "无法解析动作上下文");
  }
}
