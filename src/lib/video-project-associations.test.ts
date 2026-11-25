import assert from "node:assert/strict";
import test from "node:test";
import type { DigitalAsset } from "./digital-assets";
import type { Prompt } from "./prompts";
import { collectVideoProjectAssociations, createVideoPromptAssociationOption } from "./video-project-associations";
import type { VideoProject } from "./video-projects";

const prompt = (id: string, projectIds: string[] = []) => ({
  id,
  title: id,
  category: "测试",
  status: "draft",
  results: [],
  projectIds,
} as unknown as Prompt);

const asset = (id: string, videoProjectIds: string[] = []) => ({
  id,
  href: `/digital-assets/${id}`,
  name: id,
  kind: "character",
  status: "active",
  references: [],
  projectLinks: [],
  videoProjectLinks: videoProjectIds.map((targetId) => ({ targetId, role: "主角", note: "", referenceIds: [], createdAt: "2026-08-19T00:00:00.000Z" })),
  promptLinks: [],
  revision: 1,
} as unknown as DigitalAsset);

test("distinguishes explicit video links from keyframe provenance without dropping either source", () => {
  const project = {
    id: "video-1",
    shots: [{
      frames: [
        { source: { type: "prompt-result", parentId: "prompt-frame", targetId: "result-1" } },
        { source: { type: "prompt-result", parentId: "prompt-both", targetId: "result-2" } },
        { source: { type: "digital-asset-reference", parentId: "asset-frame", targetId: "ref-1" } },
        { source: { type: "digital-asset-reference", parentId: "asset-both", targetId: "ref-2" } },
      ],
    }],
  } as unknown as VideoProject;

  const result = collectVideoProjectAssociations(
    project,
    [prompt("prompt-explicit", [project.id]), prompt("prompt-frame"), prompt("prompt-both", [project.id])],
    [asset("asset-explicit", [project.id]), asset("asset-frame"), asset("asset-both", [project.id])],
  );

  assert.deepEqual(result.prompts.map(({ id, associationSource, canRemove }) => ({ id, associationSource, canRemove })), [
    { id: "prompt-explicit", associationSource: "explicit", canRemove: true },
    { id: "prompt-frame", associationSource: "frame", canRemove: false },
    { id: "prompt-both", associationSource: "both", canRemove: true },
  ]);
  assert.deepEqual(result.assets.map(({ id, associationSource, canRemove }) => ({ id, associationSource, canRemove })), [
    { id: "asset-explicit", associationSource: "explicit", canRemove: true },
    { id: "asset-frame", associationSource: "frame", canRemove: false },
    { id: "asset-both", associationSource: "both", canRemove: true },
  ]);
});

test("video prompt choices expose the same latest image preview used by the prompt library", () => {
  const choice = createVideoPromptAssociationOption({
    ...prompt("prompt-image"),
    title: "海岛人物",
    category: "人物摄影",
    status: "published",
    results: [{
      id: "result-image",
      kind: "image",
      file: { fileName: "result.webp", mimeType: "image/webp", byteSize: 128 },
      createdAt: "2026-08-19T08:00:00.000Z",
    }],
  } as Prompt);

  assert.deepEqual(choice, {
    id: "prompt-image",
    href: "/prompts/prompt-image",
    title: "海岛人物",
    category: "人物摄影",
    status: "已发布",
    resultCount: 1,
    previewUrl: "/api/prompts/prompt-image/results/result-image/file",
    previewIsPortrait: false,
  });
});
