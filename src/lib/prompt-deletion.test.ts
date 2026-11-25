import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  PROMPT_DELETION_STEPS,
  deletePromptCompletely,
  readPromptDeletionJournal,
  type PromptDeletionDependencies,
} from "./prompt-deletion";

async function fixture() {
  const directory = await mkdtemp(join(tmpdir(), "yingzao-prompt-deletion-"));
  return { directory, journalPath: join(directory, "operations", "prompt-deletions.json") };
}

test("a failed prompt deletion records completed steps and resumes without repeating them", async () => {
  const { directory, journalPath } = await fixture();
  const calls: string[] = [];
  let failCaptures = true;
  const dependencies: PromptDeletionDependencies = {
    loadPrompt: async () => ({ id: "prompt-1", captureId: "capture-1" }),
    removeDigitalAssetLinks: async () => { calls.push("digital-asset-links"); },
    deleteSourceAssets: async () => { calls.push("source-assets"); },
    deleteCaptures: async () => {
      calls.push("captures");
      if (failCaptures) throw new Error("injected capture cleanup failure");
    },
    deleteGeneratedMedia: async () => { calls.push("generated-media"); },
    deletePromptRecord: async () => { calls.push("prompt-record"); return true; },
  };

  try {
    await assert.rejects(
      deletePromptCompletely("prompt-1", { journalPath, dependencies, now: () => "2026-08-19T10:00:00.000Z" }),
      /injected capture cleanup failure/,
    );
    assert.deepEqual(calls, ["digital-asset-links", "source-assets", "captures"]);

    let journal = await readPromptDeletionJournal(journalPath);
    assert.equal(journal.operations[0]?.status, "failed");
    assert.equal(journal.operations[0]?.attempts, 1);
    assert.equal(journal.operations[0]?.currentStep, "captures");
    assert.deepEqual(journal.operations[0]?.completedSteps, ["digital-asset-links", "source-assets"]);
    assert.equal(journal.operations[0]?.captureId, "capture-1");

    failCaptures = false;
    calls.length = 0;
    assert.equal(await deletePromptCompletely("prompt-1", { journalPath, dependencies, now: () => "2026-08-19T10:01:00.000Z" }), true);
    assert.deepEqual(calls, ["captures", "generated-media", "prompt-record"]);

    journal = await readPromptDeletionJournal(journalPath);
    assert.equal(journal.operations[0]?.status, "completed");
    assert.equal(journal.operations[0]?.attempts, 2);
    assert.deepEqual(journal.operations[0]?.completedSteps, PROMPT_DELETION_STEPS);
    assert.equal(journal.operations[0]?.error, undefined);

    calls.length = 0;
    assert.equal(await deletePromptCompletely("prompt-1", { journalPath, dependencies }), true);
    assert.deepEqual(calls, []);
    const persisted = JSON.parse(await readFile(journalPath, "utf8"));
    assert.equal(persisted.schemaVersion, 1);
    assert.ok(persisted.revision >= 1);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("deleting an unknown prompt does not create an operation record", async () => {
  const { directory, journalPath } = await fixture();
  const dependencies: PromptDeletionDependencies = {
    loadPrompt: async () => undefined,
    removeDigitalAssetLinks: async () => undefined,
    deleteSourceAssets: async () => undefined,
    deleteCaptures: async () => undefined,
    deleteGeneratedMedia: async () => undefined,
    deletePromptRecord: async () => false,
  };
  try {
    assert.equal(await deletePromptCompletely("missing", { journalPath, dependencies }), false);
    assert.deepEqual((await readPromptDeletionJournal(journalPath)).operations, []);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
