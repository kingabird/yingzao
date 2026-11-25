import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { POST } from "../app/api/prompts/[id]/results/route";
import { createPrompt, type Prompt, type PromptResult } from "./prompts";
import { trustedRequest } from "./test-request";

const validInput = {
  title: "路由上传测试",
  category: "测试",
  tags: [],
  status: "draft" as const,
  mediaType: "image" as const,
  parameters: {},
  generation: { kind: "image" as const, mode: "generate" as const, settings: { count: 1, referenceAssets: [] } },
  positive: "portrait",
  negative: "",
  source: "",
  note: "",
  example: { kind: "gradient" as const, theme: "ember", caption: "测试" },
  results: [],
  projectIds: [],
};

function uploadRequest(file: File) {
  const form = new FormData();
  form.append("file", file);
  return trustedRequest("/api/prompts/prompt-1/results", { method: "POST", body: form });
}

test("prompt result upload route persists formal results and maps client errors", async () => {
  const root = await mkdtemp(join(tmpdir(), "yingzao-prompt-result-route-"));
  const promptStoragePath = join(root, "prompts.json");
  const mediaRoot = join(root, "media");
  const previousPromptsPath = process.env.YINGZAO_PROMPTS_PATH;
  const previousMediaPath = process.env.YINGZAO_MEDIA_PATH;

  try {
    process.env.YINGZAO_PROMPTS_PATH = promptStoragePath;
    process.env.YINGZAO_MEDIA_PATH = mediaRoot;
    const prompt = await createPrompt(validInput, promptStoragePath);
    const bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

    const response = await POST(
      uploadRequest(new File([bytes], "portrait.png", { type: "image/png" })),
      { params: Promise.resolve({ id: prompt.id }) },
    );
    const body = await response.json() as { prompt: Prompt; result: PromptResult };

    assert.equal(response.status, 201);
    assert.equal(body.result.provenance?.type, "user-upload");
    assert.equal(body.result.provenance?.originalFileName, "portrait.png");
    assert.equal(body.prompt.results.length, 1);
    assert.deepEqual(
      await readFile(join(mediaRoot, "generated", "prompts", prompt.id, body.result.file?.fileName || "missing")),
      Buffer.from(bytes),
    );

    const invalid = await POST(
      uploadRequest(new File(["svg"], "vector.svg", { type: "image/svg+xml" })),
      { params: Promise.resolve({ id: prompt.id }) },
    );
    assert.equal(invalid.status, 400);
    assert.match(((await invalid.json()) as { error: string }).error, /仅支持/);

    const missing = await POST(
      uploadRequest(new File([bytes], "portrait.png", { type: "image/png" })),
      { params: Promise.resolve({ id: "missing" }) },
    );
    assert.equal(missing.status, 404);
  } finally {
    if (previousPromptsPath === undefined) delete process.env.YINGZAO_PROMPTS_PATH;
    else process.env.YINGZAO_PROMPTS_PATH = previousPromptsPath;
    if (previousMediaPath === undefined) delete process.env.YINGZAO_MEDIA_PATH;
    else process.env.YINGZAO_MEDIA_PATH = previousMediaPath;
    await rm(root, { recursive: true, force: true });
  }
});
