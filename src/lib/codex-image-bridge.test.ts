import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import test from "node:test";
import {
  buildCodexDraftPrompt,
  buildCodexDraftUrl,
  dispatchImagesToCodex,
  openCurrentCodexDraft,
  parseCodexBridgeDispatch,
} from "./codex-image-bridge";

test("bridge input accepts controlled Yingzao IDs and rejects local paths", () => {
  const parsed = parseCodexBridgeDispatch({
    target: "current",
    images: [{ type: "digital-asset-reference", assetId: "asset-1", referenceId: "ref-1", filePath: "/tmp/private.png" }],
  });
  assert.deepEqual(parsed.images, [{ type: "digital-asset-reference", assetId: "asset-1", referenceId: "ref-1" }]);
  assert.deepEqual(parseCodexBridgeDispatch({ target: "new", images: [{ type: "pose-variant", poseId: "pose-1", variantId: "neutral-1", filePath: "/tmp/private.png" }] }).images, [
    { type: "pose-variant", poseId: "pose-1", variantId: "neutral-1" },
  ]);
  assert.throws(() => parseCodexBridgeDispatch({ target: "new", images: [{ type: "digital-asset-reference", assetId: "../asset", referenceId: "ref-1" }] }), /编号无效/);
  assert.throws(() => parseCodexBridgeDispatch({ target: "new", images: [{ type: "local-file", filePath: "/tmp/private.png" }] }), /来源类型无效/);
});

test("Codex draft links prefill file mentions without starting a turn", () => {
  const prompt = buildCodexDraftPrompt("先检查再发送", ["/tmp/01.jpg", "/tmp/02.png"], ["人物[标准照]", "中性动作"]);
  assert.equal(prompt, "[人物 标准照](/tmp/01.jpg)\n[中性动作](/tmp/02.png)\n\n先检查再发送");

  const fresh = new URL(buildCodexDraftUrl({ cwd: "/workspace", prompt }));
  assert.equal(fresh.host, "new");
  assert.equal(fresh.searchParams.get("path"), "/workspace");
  assert.equal(fresh.searchParams.get("prompt"), prompt);
});

test("current Codex draft activates ChatGPT and pastes the prompt without sending", async () => {
  let command = "";
  let args: string[] = [];

  await openCurrentCodexDraft("查看这张图片", async (nextCommand, nextArgs) => {
    command = nextCommand;
    args = nextArgs;
  });

  assert.equal(command, "/usr/bin/osascript");
  assert.equal(args.at(-1), "查看这张图片");
  assert.ok(args.some((value) => value.includes('application "ChatGPT"')));
  assert.ok(args.some((value) => value.includes("keystroke \"v\" using command down")));
  assert.equal(args.some((value) => value.includes("key code 36")), false);
});

test("dispatch stages owned images and opens an editable Codex draft without sending", async () => {
  const root = await mkdtemp(join(tmpdir(), "yingzao-codex-dispatch-"));
  const mediaRoot = join(root, "media");
  const storagePath = join(root, "digital-assets.json");
  const taskRoot = join(root, "tasks");
  const poseStoragePath = join(root, "pose-assets.json");
  const assetId = "asset-1";
  const referenceId = "ref-1";
  const fileName = "ref.jpg";
  const imagePath = join(mediaRoot, "digital-assets", assetId, fileName);
  await mkdir(join(imagePath, ".."), { recursive: true });
  await writeFile(imagePath, Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
  const poseImagePath = join(mediaRoot, "pose-assets", "pose-1", "neutral-1.png");
  await mkdir(join(poseImagePath, ".."), { recursive: true });
  await writeFile(poseImagePath, Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  await writeFile(storagePath, `${JSON.stringify({ assets: [{
    id: assetId,
    name: "测试人物",
    kind: "character",
    status: "active",
    summary: "",
    aliases: [],
    tags: [],
    profile: {},
    references: [{ id: referenceId, label: "标准照", role: "identity", fileName, mimeType: "image/jpeg", byteSize: 4, createdAt: "2026-08-26T00:00:00.000Z" }],
    projectLinks: [], promptLinks: [], videoProjectLinks: [],
    revision: 1,
    createdAt: "2026-08-26T00:00:00.000Z",
    updatedAt: "2026-08-26T00:00:00.000Z",
  }] }, null, 2)}\n`);
  await writeFile(poseStoragePath, `${JSON.stringify({ poses: [{
    id: "pose-1", slug: "pose-1", href: "/poses/pose-1", name: "托腮并腿坐姿", summary: "", tags: [], status: "active", revision: 2,
    primaryVariantId: "neutral-1",
    variants: [{ id: "neutral-1", role: "neutral", label: "中性人体模型", fileName: "neutral-1.png", mimeType: "image/png", byteSize: 4, createdAt: "2026-08-26T00:00:00.000Z" }],
    createdAt: "2026-08-26T00:00:00.000Z", updatedAt: "2026-08-26T00:00:00.000Z",
  }] }, null, 2)}\n`);
  let currentDraft = "";
  const result = await dispatchImagesToCodex({
    target: "current",
    message: "查看这张图片",
    images: [{ type: "digital-asset-reference", assetId, referenceId }, { type: "pose-variant", poseId: "pose-1", variantId: "neutral-1" }],
  }, {
    taskRoot,
    digitalAssetStoragePath: storagePath,
    poseStoragePath,
    mediaRoot,
    now: () => new Date("2026-08-26T00:00:00.000Z"),
    openCurrentDraft: async (prompt) => { currentDraft = prompt; },
  });

  assert.deepEqual(result, {
    target: "current",
    imageCount: 2,
    prepared: true,
    expiresAt: "2026-08-27T00:00:00.000Z",
  });
  const prompt = currentDraft;
  assert.match(prompt, /\[测试人物 · 标准照\]\(([^)]+\/01\.jpg)\)/);
  assert.match(prompt, /\[托腮并腿坐姿 · 中性人体模型\]\(([^)]+\/02\.png)\)/);
  assert.match(prompt, /查看这张图片$/);
  const stagedPaths = [...prompt.matchAll(/\]\(([^)]+)\)/g)].map((match) => match[1]);
  assert.match(stagedPaths[0], /codex-dispatch-.*\/tasks\/handoff-/);
  assert.deepEqual(await Promise.all(stagedPaths.map((path) => readFile(path))), [Buffer.from([0xff, 0xd8, 0xff, 0xd9]), Buffer.from([0x89, 0x50, 0x4e, 0x47])]);
});
