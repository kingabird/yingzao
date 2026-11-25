import assert from "node:assert/strict";
import test from "node:test";
import { openFolderInFinder, revealInFinder } from "./finder-reveal";

test("reveals the file with a single Finder command", async () => {
  const calls: Array<{ executable: string; args: string[] }> = [];

  await revealInFinder("/tmp/example.png", {
    platform: "darwin",
    runCommand: async (executable, args) => { calls.push({ executable, args }); },
  });

  assert.deepEqual(calls, [
    { executable: "/usr/bin/open", args: ["-R", "/tmp/example.png"] },
  ]);
});

test("does not report success when revealing fails", async () => {
  const calls: string[][] = [];

  await assert.rejects(revealInFinder("/tmp/example.png", {
    platform: "darwin",
    runCommand: async (_executable, args) => {
      calls.push(args);
      throw new Error("open failed");
    },
  }), /open failed/);

  assert.deepEqual(calls, [["-R", "/tmp/example.png"]]);
});

test("opens a folder directly in Finder", async () => {
  const calls: Array<{ executable: string; args: string[] }> = [];

  await openFolderInFinder("/tmp/digital-assets/asset-1", {
    platform: "darwin",
    runCommand: async (executable, args) => { calls.push({ executable, args }); },
  });

  assert.deepEqual(calls, [
    { executable: "/usr/bin/open", args: ["/tmp/digital-assets/asset-1"] },
  ]);
});
