import assert from "node:assert/strict";
import test from "node:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { archiveActionGroup, archivedActionGroupFiles } from "./action-group-archive";

test("archives an action group once with one Chinese base prompt and labeled image results", async () => {
  const root = await mkdtemp(join(tmpdir(), "yingzao-action-group-"));
  const storagePath = join(root, "data", "prompts.json");
  const assetRoot = join(root, "data", "assets");
  const mediaRoot = join(root, "media");
  await mkdir(join(root, "data"), { recursive: true });
  await writeFile(storagePath, JSON.stringify({ prompts: [] }), "utf8");

  try {
    const prompt = await archiveActionGroup({
      title: "晨间居家动作组",
      category: "生活方式人像",
      tags: ["晨间", "居家"],
      basePositiveZh: "用途：\n身份保持",
      sourceText: "用户提供的人物与晨间动作要求",
      referenceImage: { name: "reference.png", type: "image/png", bytes: new Uint8Array([1, 2, 3]) },
      actions: [
        { label: "窗边阅读", prompt: "坐在窗边阅读，双手自然扶住书页。", image: { name: "read.png", type: "image/png", bytes: new Uint8Array([4, 5]) } },
        { label: "整理花束", prompt: "低头整理花束，指尖轻扶花茎。", image: { name: "flowers.png", type: "image/png", bytes: new Uint8Array([6, 7]) } },
      ],
    }, { storagePath, assetRoot, mediaRoot, promptId: "action-group", now: new Date("2026-08-06T00:00:00.000Z") });

    assert.equal(prompt.positive, undefined);
    assert.equal(prompt.positiveZh, "用途：\n身份保持");
    assert.equal(prompt.versions.length, 1);
    assert.deepEqual(prompt.results.map((result) => result.action), ["窗边阅读", "整理花束"]);
    assert.deepEqual(prompt.results.map((result) => result.actionPrompt), ["坐在窗边阅读，双手自然扶住书页。", "低头整理花束，指尖轻扶花茎。"]);
    assert.equal(prompt.generation.kind, "image");
    assert.equal(prompt.generation.settings.referenceAssets.length, 1);
    await archivedActionGroupFiles(prompt, mediaRoot);
    assert.deepEqual(await readFile(join(mediaRoot, "generated", "prompts", "action-group", "2026-08-06-action-01.png")), Buffer.from([4, 5]));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
