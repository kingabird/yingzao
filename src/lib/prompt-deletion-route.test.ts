import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { DELETE } from "../app/api/prompts/[id]/route";
import { readPromptDeletionJournal } from "./prompt-deletion";
import { createPrompt, getPrompt } from "./prompts";

const validInput = {
  title: "待删除提示词",
  category: "测试",
  tags: [],
  status: "draft" as const,
  mediaType: "image" as const,
  parameters: {},
  generation: { kind: "image" as const, mode: "generate" as const, settings: { count: 1, referenceAssets: [] } },
  positive: "temporary prompt",
  negative: "",
  source: "测试",
  note: "",
  example: { kind: "gradient" as const, theme: "test", caption: "test" },
  results: [],
  projectIds: [],
};

test("prompt DELETE completes through the durable deletion journal", async () => {
  const root = await mkdtemp(join(tmpdir(), "yingzao-prompt-delete-route-"));
  const environment = {
    YINGZAO_PROMPTS_PATH: join(root, "prompts.json"),
    YINGZAO_SOURCE_ASSETS_PATH: join(root, "source-assets.json"),
    YINGZAO_CAPTURES_PATH: join(root, "captures.json"),
    YINGZAO_DIGITAL_ASSETS_PATH: join(root, "digital-assets.json"),
    YINGZAO_MEDIA_PATH: join(root, "media"),
    YINGZAO_PROMPT_DELETIONS_PATH: join(root, "operations", "prompt-deletions.json"),
  };
  const previous = Object.fromEntries(Object.keys(environment).map((key) => [key, process.env[key]]));
  Object.assign(process.env, environment);

  try {
    const prompt = await createPrompt(validInput);
    const response = await DELETE(new Request(`http://localhost/api/prompts/${prompt.id}`, {
      method: "DELETE",
      headers: { origin: "http://localhost" },
    }), { params: Promise.resolve({ id: prompt.id }) });

    assert.equal(response.status, 204);
    assert.equal(await getPrompt(prompt.id), undefined);
    const operation = (await readPromptDeletionJournal(environment.YINGZAO_PROMPT_DELETIONS_PATH)).operations[0];
    assert.equal(operation?.promptId, prompt.id);
    assert.equal(operation?.status, "completed");
    assert.deepEqual(operation?.completedSteps, ["digital-asset-links", "source-assets", "captures", "generated-media", "prompt-record"]);
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await rm(root, { recursive: true, force: true });
  }
});
