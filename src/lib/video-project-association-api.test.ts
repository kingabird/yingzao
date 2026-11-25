import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { POST as linkAsset, DELETE as unlinkAsset } from "../app/api/video-projects/[id]/digital-asset-links/route";
import { POST as linkPrompt, DELETE as unlinkPrompt } from "../app/api/video-projects/[id]/prompt-links/route";
import { createDigitalAsset, getDigitalAssetById } from "./digital-assets";
import { createPromptWithId, getPrompt } from "./prompts";
import { trustedJsonRequest } from "./test-request";
import { createVideoProject } from "./video-projects";

const promptInput = {
  isFavorite: false,
  title: "海岛开场",
  category: "视频",
  tags: [],
  status: "draft" as const,
  mediaType: "image" as const,
  parameters: {},
  generation: { kind: "image" as const, mode: "generate" as const, settings: { count: 1, referenceAssets: [] } },
  positive: "海岛清晨",
  negative: "",
  sourceText: "",
  source: "",
  note: "",
  example: { kind: "gradient" as const, theme: "ember", caption: "测试" },
  results: [],
  projectIds: [],
};

test("video association routes link and unlink prompts and digital assets without touching their source records", async () => {
  const root = await mkdtemp(join(tmpdir(), "yingzao-video-association-api-"));
  const previous = {
    prompts: process.env.YINGZAO_PROMPTS_PATH,
    videos: process.env.YINGZAO_VIDEO_PROJECTS_PATH,
    assets: process.env.YINGZAO_DIGITAL_ASSETS_PATH,
  };
  process.env.YINGZAO_PROMPTS_PATH = join(root, "prompts.json");
  process.env.YINGZAO_VIDEO_PROJECTS_PATH = join(root, "video-projects.json");
  process.env.YINGZAO_DIGITAL_ASSETS_PATH = join(root, "digital-assets.json");
  try {
    const project = await createVideoProject({ title: "离岛来信", brief: "海岛叙事", aspectRatio: "16:9", targetDurationSec: 15 }, { idFactory: () => "video-1" });
    const prompt = await createPromptWithId("prompt-1", promptInput);
    const asset = await createDigitalAsset({ name: "黎雾", kind: "character", summary: "主角" }, { idFactory: () => "asset-1" });
    const context = { params: Promise.resolve({ id: project.id }) };

    assert.equal((await linkPrompt(trustedJsonRequest("/api/video-projects/video-1/prompt-links", "POST", { promptId: prompt.id }), context)).status, 200);
    assert.deepEqual((await getPrompt(prompt.id))?.projectIds, [project.id]);

    assert.equal((await linkAsset(trustedJsonRequest("/api/video-projects/video-1/digital-asset-links", "POST", { assetId: asset.id, role: "主角", note: "保持身份", referenceIds: [] }), context)).status, 200);
    assert.equal((await getDigitalAssetById(asset.id))?.videoProjectLinks[0].targetId, project.id);
    assert.equal((await getDigitalAssetById(asset.id))?.summary, "主角");

    assert.equal((await unlinkPrompt(trustedJsonRequest("/api/video-projects/video-1/prompt-links", "DELETE", { promptId: prompt.id }), context)).status, 200);
    assert.deepEqual((await getPrompt(prompt.id))?.projectIds, []);
    assert.equal((await unlinkAsset(trustedJsonRequest("/api/video-projects/video-1/digital-asset-links", "DELETE", { assetId: asset.id }), context)).status, 200);
    assert.deepEqual((await getDigitalAssetById(asset.id))?.videoProjectLinks, []);
  } finally {
    if (previous.prompts === undefined) delete process.env.YINGZAO_PROMPTS_PATH; else process.env.YINGZAO_PROMPTS_PATH = previous.prompts;
    if (previous.videos === undefined) delete process.env.YINGZAO_VIDEO_PROJECTS_PATH; else process.env.YINGZAO_VIDEO_PROJECTS_PATH = previous.videos;
    if (previous.assets === undefined) delete process.env.YINGZAO_DIGITAL_ASSETS_PATH; else process.env.YINGZAO_DIGITAL_ASSETS_PATH = previous.assets;
    await rm(root, { recursive: true, force: true });
  }
});
