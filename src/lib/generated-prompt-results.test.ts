import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { deleteGeneratedPromptFiles, deleteGeneratedPromptResultFile, generatedPromptResultFilePath } from "./generated-prompt-results";

test("generated prompt result deletion removes only files inside its prompt directory", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "yingzao-generated-results-"));
  const promptId = "prompt-1";
  const directory = path.join(root, "generated", "prompts", promptId);
  const filePath = path.join(directory, "example.png");
  try {
    await mkdir(directory, { recursive: true });
    await writeFile(filePath, "image");

    assert.equal(generatedPromptResultFilePath(promptId, "example.png", root), filePath);
    assert.throws(() => generatedPromptResultFilePath(promptId, "../other/example.png", root), /文件名无效/);
    assert.equal(await deleteGeneratedPromptResultFile(promptId, "example.png", root), true);
    await writeFile(filePath, "image");
    const otherFile = path.join(root, "generated", "prompts", "other", "example.png");
    await mkdir(path.dirname(otherFile), { recursive: true });
    await writeFile(otherFile, "other image");
    await deleteGeneratedPromptFiles(promptId, root);
    await assert.rejects(() => stat(filePath));
    assert.equal((await stat(otherFile)).isFile(), true);
    assert.equal(await deleteGeneratedPromptFiles("../other", root), false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
