import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("ESLint ignores nested Git worktrees and their generated build output", async () => {
  const config = await readFile(new URL("../../eslint.config.mjs", import.meta.url), "utf8");

  assert.match(config, /["']\.worktrees\/\*\*["']/);
});
