import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { generatedPromptResultFilePath } from "@/lib/generated-prompt-results";
import { getPrompt } from "@/lib/prompts";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ id: string; resultId: string }> };

export async function GET(_: Request, { params }: Context) {
  const { id, resultId } = await params;
  const prompt = await getPrompt(id);
  const result = prompt?.results.find((item) => item.id === resultId && item.kind === "image");
  if (!result?.file) return Response.json({ error: "未找到生成图片" }, { status: 404 });
  const file = result.file;
  const filePath = generatedPromptResultFilePath(id, file.fileName);

  try {
    const info = await stat(filePath);
    if (!info.isFile()) return Response.json({ error: "未找到生成图片" }, { status: 404 });
    return new Response(Readable.toWeb(createReadStream(filePath)) as ReadableStream, {
      headers: {
        "cache-control": "private, no-store",
        "content-length": String(info.size),
        "content-type": file.mimeType,
      },
    });
  } catch {
    return Response.json({ error: "无法读取生成图片" }, { status: 404 });
  }
}
