import assert from "node:assert/strict";
import test from "node:test";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, symlinkSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const exporter = fileURLToPath(new URL("./export-open-source.mjs", import.meta.url));
for (const mode of ["plain", "symlink", "private-build"]) test(`code export preserves source history and excludes private material${mode === "symlink" ? "; symlinks rejected" : mode === "private-build" ? "; private builds rejected" : ""}`, () => {
  const directory = mkdtempSync(join(tmpdir(), "yingzao-export-test-"));
  const source = join(directory, "private"), destination = join(directory, "public");
  mkdirSync(source); mkdirSync(join(source, "src")); mkdirSync(join(source, "data"));
  writeFileSync(join(source, "README.md"), "Example code\n");
  writeFileSync(join(source, ".env.local"), "PRIVATE_FIXTURE=not-for-export\n");
  writeFileSync(join(source, "data", "consultations.json"), '{"private":true}');
  writeFileSync(join(source, "public-files.json"), JSON.stringify({format:1,files:["README.md", "src/example.ts", "src/linked.ts"]}));
  try {
    execFileSync("git", ["init", "-q"], { cwd: source });
    execFileSync("git", ["add", "."], { cwd: source });
    execFileSync("git", ["-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "private history"], { cwd: source });
    if (mode === "private-build") writeFileSync(join(source, ".private-build.json"), '{"private":true}');
    if (mode === "symlink") symlinkSync(join(source, ".env.local"), join(source, "src", "linked.ts"));
    else writeFileSync(join(source, "src", "example.ts"), "export const example = true;\n");
    const result = spawnSync(process.execPath, [exporter, destination], { cwd: source, encoding: "utf8" });
    if (mode !== "plain") { assert.notEqual(result.status, 0); assert.equal(existsSync(destination), false); }
    else {
      assert.equal(result.status, 0, result.stderr);
      for (const name of [".git", ".env.local", "data"]) assert.equal(existsSync(join(destination, name)), false);
      assert.ok(existsSync(join(destination, "src", "example.ts")));
      assert.ok(existsSync(join(destination, "SNAPSHOT.json")));
    }
    assert.equal(execFileSync("git", ["rev-list", "--count", "HEAD"], { cwd: source, encoding: "utf8" }).trim(), "1");
    assert.ok(existsSync(join(source, "data", "consultations.json")));
  } finally { rmSync(directory, { recursive: true, force: true }); }
});
