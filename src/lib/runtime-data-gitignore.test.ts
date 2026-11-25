import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";

test("versioned repository sidecars and operation journals stay outside Git", () => {
  const runtimePaths = [
    "data/prompt-combinations.json",
    "data/pose-publications.json",
    "data/prompts.json.backups/revision-1.json",
    "data/prompts.json.lock",
    "data/prompts.json.corrupt-example",
    "data/prompts.json.example.pending",
    "data/operations/prompt-deletions.json",
  ];

  for (const path of runtimePaths) {
    const result = spawnSync("git", ["check-ignore", "-q", path], { cwd: process.cwd() });
    assert.equal(result.status, 0, `${path} must be ignored`);
  }
});
