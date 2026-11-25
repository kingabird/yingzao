import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import * as promptStore from "./prompts";
import { appendPromptResult, createPrompt, deletePrompt, findPromptByCaptureId, readPromptLibrary, removePoseVariantReferences, removePromptResult, setPromptArticleLink, setPromptFavorite, updatePrompt, validatePromptInput } from "./prompts";

const validInput = {
  title: "雨夜霓虹街道",
  category: "城市氛围",
  tags: ["夜景", "霓虹"],
  status: "draft" as const,
  mediaType: "image" as const,
  parameters: { aspectRatio: "16:9", styleHint: "电影感" },
  generation: { kind: "image" as const, mode: "generate" as const, settings: { count: 2, quality: "high" as const, referenceAssets: [] } },
  positive: "rainy neon street at night, cinematic reflections",
  negative: "text, watermark",
  source: "本地整理",
  note: "适合开场建立城市氛围",
  example: { kind: "gradient" as const, theme: "neon", caption: "视觉占位，不是生成图片" },
  results: [],
  projectIds: [],
};

async function makeFixture() {
  const directory = await mkdtemp(join(tmpdir(), "yingzao-prompts-"));
  const filePath = join(directory, "prompts.json");
  await writeFile(filePath, JSON.stringify({ prompts: [] }), "utf8");
  return { directory, filePath };
}

test("validatePromptInput rejects missing title, both positive texts, and invalid status", () => {
  assert.throws(() => validatePromptInput({ ...validInput, title: "" }), /标题/);
  assert.throws(() => validatePromptInput({ ...validInput, positive: "", positiveZh: "" }), /正向提示词或中文正向提示词/);
  assert.throws(() => validatePromptInput({ ...validInput, status: "queued" }), /状态/);
});

test("updates one video project association without rewriting prompt content or versions", async () => {
  const { directory, filePath } = await makeFixture();
  try {
    const prompt = await createPrompt(validInput, filePath);
    const setPromptVideoProjectLink = (promptStore as unknown as {
      setPromptVideoProjectLink: (promptId: string, projectId: string, linked: boolean, options: { storagePath: string; now: () => string }) => Promise<unknown>;
    }).setPromptVideoProjectLink;

    await setPromptVideoProjectLink(prompt.id, "video-project-1", true, { storagePath: filePath, now: () => "2026-08-19T10:00:00.000Z" });
    await setPromptVideoProjectLink(prompt.id, "video-project-1", true, { storagePath: filePath, now: () => "2026-08-19T10:01:00.000Z" });
    const linked = await readPromptLibrary(filePath);
    assert.deepEqual(linked.prompts[0].projectIds, ["video-project-1"]);
    assert.equal(linked.prompts[0].positive, validInput.positive);
    assert.equal(linked.prompts[0].versions.length, prompt.versions.length);
    assert.equal(linked.prompts[0].updatedAt, "2026-08-19T10:00:00.000Z");

    await setPromptVideoProjectLink(prompt.id, "video-project-1", false, { storagePath: filePath, now: () => "2026-08-19T10:02:00.000Z" });
    assert.deepEqual((await readPromptLibrary(filePath)).prompts[0].projectIds, []);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("links one article without rewriting prompt content or versions", async () => {
  const { directory, filePath } = await makeFixture();
  try {
    const prompt = await createPrompt(validInput, filePath);
    const linked = await setPromptArticleLink(prompt.id, "article-1", { storagePath: filePath, now: () => "2026-08-22T10:00:00.000Z" });

    assert.equal(linked?.articleId, "article-1");
    assert.equal(linked?.positive, validInput.positive);
    assert.equal(linked?.versions.length, prompt.versions.length);
    assert.equal(linked?.updatedAt, "2026-08-22T10:00:00.000Z");

    const unlinked = await setPromptArticleLink(prompt.id, undefined, { storagePath: filePath, now: () => "2026-08-22T10:01:00.000Z" });
    assert.equal(unlinked?.articleId, undefined);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("validatePromptInput supports action groups with only a Chinese base prompt", () => {
  const parsed = validatePromptInput({
    ...validInput,
    positive: "",
    positiveZh: "用途：\n身份保持",
    results: [{ id: "action-1", kind: "image", file: { fileName: "01.png", mimeType: "image/png", byteSize: 12 }, action: "窗边阅读", actionPrompt: "坐在窗边阅读，双手自然扶住书页。", createdAt: "2026-08-06T00:00:00.000Z" }],
  });

  assert.equal(parsed.positive, undefined);
  assert.equal(parsed.positiveZh, "用途：\n身份保持");
  assert.equal(parsed.results[0]?.action, "窗边阅读");
  assert.equal(parsed.results[0]?.actionPrompt, "坐在窗边阅读，双手自然扶住书页。");
});

test("validatePromptInput keeps provider-neutral image intent and drops legacy sampler controls", () => {
  const parsed = validatePromptInput({
    ...validInput,
    model: "Flux 1.1",
    parameters: { aspectRatio: "3:5", style: "电影感", seed: "42" },
    generation: { kind: "image", mode: "image-to-image", settings: { steps: 28, guidance: 4.5, strength: 0.7, referenceAssetIds: ["character-1"] } },
  });

  assert.equal(parsed.model, "Flux 1.1");
  assert.deepEqual(parsed.parameters, { aspectRatio: "3:5", styleHint: "电影感" });
  assert.deepEqual(parsed.generation, {
    kind: "image",
    mode: "edit",
    settings: { count: 1, referenceAssets: [{ assetId: "character-1", role: "other" }] },
  });
});

test("validatePromptInput preserves one pose reference for image prompts", () => {
  const parsed = validatePromptInput({
    ...validInput,
    generation: {
      ...validInput.generation,
      settings: {
        ...validInput.generation.settings,
        poseReference: { poseId: "pose-seated-crossed-legs", variantId: "variant-fused" },
      },
    },
  });

  assert.deepEqual(parsed.generation.kind === "image" ? parsed.generation.settings.poseReference : undefined, {
    poseId: "pose-seated-crossed-legs",
    variantId: "variant-fused",
  });
});

test("validatePromptInput rejects pose references for video prompts", () => {
  assert.throws(() => validatePromptInput({
    ...validInput,
    mediaType: "video",
    generation: {
      kind: "video",
      mode: "text-to-video",
      settings: { durationSec: 5, poseReference: { poseId: "pose-1", variantId: "variant-1" } },
    },
  }), /视频提示词不支持动作控制/);
});

test("removePoseVariantReferences clears only matching current references", async () => {
  const fixture = await makeFixture();
  try {
    const matching = await createPrompt({
      ...validInput,
      title: "matching",
      generation: { ...validInput.generation, settings: { ...validInput.generation.settings, poseReference: { poseId: "pose-1", variantId: "variant-1" } } },
    }, fixture.filePath);
    const preserved = await createPrompt({
      ...validInput,
      title: "preserved",
      generation: { ...validInput.generation, settings: { ...validInput.generation.settings, poseReference: { poseId: "pose-2", variantId: "variant-2" } } },
    }, fixture.filePath);

    assert.equal(await removePoseVariantReferences("pose-1", "variant-1", fixture.filePath), 1);
    const library = await readPromptLibrary(fixture.filePath);
    const updatedMatching = library.prompts.find((prompt) => prompt.id === matching.id);
    const updatedPreserved = library.prompts.find((prompt) => prompt.id === preserved.id);
    assert.equal(updatedMatching?.generation.kind === "image" ? updatedMatching.generation.settings.poseReference : undefined, undefined);
    assert.deepEqual(updatedPreserved?.generation.kind === "image" ? updatedPreserved.generation.settings.poseReference : undefined, { poseId: "pose-2", variantId: "variant-2" });
    assert.equal(updatedMatching?.versions.length, matching.versions.length);
  } finally {
    await rm(fixture.directory, { recursive: true, force: true });
  }
});

test("validatePromptInput preserves video-only generation settings and media results", () => {
  const parsed = validatePromptInput({
    ...validInput,
    mediaType: "video",
    model: "Seedance",
    generation: {
      kind: "video",
      mode: "image-to-video",
      settings: { durationSec: 5, fps: 24, resolution: "1080p", motion: "slow push-in", referenceAssetIds: ["image-sky-01"] },
    },
    results: [{ id: "clip-01", kind: "video", url: "/assets/clip-01.mp4", posterUrl: "/assets/clip-01.jpg", durationSec: 5, createdAt: "2026-07-30T09:00:00.000Z" }],
  }) as Record<string, unknown>;

  assert.equal(parsed.mediaType, "video");
  assert.deepEqual(parsed.generation, {
    kind: "video",
    mode: "image-to-video",
    settings: { durationSec: 5, fps: 24, resolution: "1080p", motion: "slow push-in", referenceAssetIds: ["image-sky-01"] },
  });
  assert.deepEqual(parsed.results, [{ id: "clip-01", kind: "video", url: "/assets/clip-01.mp4", posterUrl: "/assets/clip-01.jpg", durationSec: 5, createdAt: "2026-07-30T09:00:00.000Z" }]);
});

test("validatePromptInput preserves per-result provider execution metadata", () => {
  const parsed = validatePromptInput({
    ...validInput,
    results: [{
      id: "image-01",
      kind: "image",
      file: { fileName: "image-01.png", mimeType: "image/png", byteSize: 12 },
      createdAt: "2026-08-05T00:00:00.000Z",
      execution: { provider: "openai", model: "gpt-image-2", resolvedSize: "1536x1024", quality: "high" },
    }],
  });

  assert.deepEqual(parsed.results[0]?.execution, { provider: "openai", model: "gpt-image-2", resolvedSize: "1536x1024", quality: "high" });
});

test("validatePromptInput preserves only explicit prompt result provenance", () => {
  const uploaded = {
    id: "upload-1",
    kind: "image" as const,
    file: { fileName: "upload-1.png", mimeType: "image/png", byteSize: 8 },
    provenance: { type: "user-upload" as const, originalFileName: "  portrait.png  " },
    createdAt: "2026-08-12T10:00:00.000Z",
  };

  assert.deepEqual(validatePromptInput({ ...validInput, results: [uploaded] }).results[0]?.provenance, {
    type: "user-upload",
    originalFileName: "portrait.png",
  });
  assert.throws(
    () => validatePromptInput({ ...validInput, results: [{ ...uploaded, provenance: { type: "guessed" } }] }),
    /结果来源/,
  );
  assert.throws(
    () => validatePromptInput({ ...validInput, results: [{ ...uploaded, provenance: { type: "user-upload", originalFileName: 42 } }] }),
    /原始文件名/,
  );
});

test("validatePromptInput requires exactly one owned file or external URL per result", () => {
  const base = { id: "image-01", kind: "image", createdAt: "2026-08-05T00:00:00.000Z" };
  assert.throws(() => validatePromptInput({ ...validInput, results: [base] }), /文件或外部地址/);
  assert.throws(() => validatePromptInput({ ...validInput, results: [{ ...base, file: { fileName: "one.png", mimeType: "image/png", byteSize: 1 }, url: "https://example.com/one.png" }] }), /只能选择一种/);
  assert.throws(() => validatePromptInput({ ...validInput, results: [{ ...base, url: "/generated/prompts/prompt-1/legacy.png" }] }), /旧生成目录/);
});

test("validatePromptInput preserves source line breaks and discards legacy structured data", () => {
  const parsed = validatePromptInput({
    ...validInput,
    sourceText: "主体原文第一行\n主体原文第二行",
    structure: { subject: "一位年长的陶艺家" },
  });

  assert.equal(parsed.sourceText, "主体原文第一行\n主体原文第二行");
  assert.equal("structure" in parsed, false);
});

test("prompt input and versions preserve an optional Chinese prompt pair", async () => {
  const fixture = await makeFixture();
  try {
    const input = {
      ...validInput,
      positiveZh: "雨夜霓虹街道，电影感倒影",
      negativeZh: "文字，水印",
    };
    const created = await createPrompt(input, fixture.filePath);
    const updated = await updatePrompt(created.id, { ...input, positive: "updated English prompt" }, fixture.filePath);

    assert.equal(created.positiveZh, input.positiveZh);
    assert.equal(created.versions[0]?.negativeZh, input.negativeZh);
    assert.equal(updated?.versions.at(-1)?.positiveZh, input.positiveZh);
  } finally {
    await rm(fixture.directory, { recursive: true, force: true });
  }
});

test("createPrompt writes an initial version to local storage", async () => {
  const fixture = await makeFixture();
  try {
    const created = await createPrompt(validInput, fixture.filePath);
    const persisted = JSON.parse(await readFile(fixture.filePath, "utf8"));

    assert.equal(created.versions.length, 1);
    assert.equal(created.versions[0].positive, validInput.positive);
    assert.equal(persisted.prompts[0].id, created.id);
  } finally {
    await rm(fixture.directory, { recursive: true, force: true });
  }
});

test("parallel prompt writes retain every draft", async () => {
  const fixture = await makeFixture();
  try {
    await Promise.all([
      createPrompt({ ...validInput, title: "first prompt" }, fixture.filePath),
      createPrompt({ ...validInput, title: "second prompt" }, fixture.filePath),
      createPrompt({ ...validInput, title: "third prompt" }, fixture.filePath),
    ]);

    assert.equal((await readPromptLibrary(fixture.filePath)).prompts.length, 3);
  } finally {
    await rm(fixture.directory, { recursive: true, force: true });
  }
});

test("prompt writes migrate the library to schema 1 and retain a restorable previous revision", async () => {
  const fixture = await makeFixture();
  try {
    const created = await createPrompt({ ...validInput, title: "schema prompt" }, fixture.filePath);
    await setPromptFavorite(created.id, true, fixture.filePath);

    const persisted = JSON.parse(await readFile(fixture.filePath, "utf8"));
    assert.equal(persisted.schemaVersion, 1);
    assert.equal(persisted.revision, 2);
    assert.equal(persisted.prompts[0].isFavorite, true);

    const backupNames = await readdir(`${fixture.filePath}.backups`);
    assert.equal(backupNames.length, 2);
    const latestBackup = backupNames.sort().at(-1);
    assert.ok(latestBackup);
    const backup = JSON.parse(await readFile(join(`${fixture.filePath}.backups`, latestBackup), "utf8"));
    assert.equal(backup.revision, 1);
    assert.equal(backup.prompts[0].isFavorite, false);
  } finally {
    await rm(fixture.directory, { recursive: true, force: true });
  }
});

test("prompt input preserves optional capture provenance", async () => {
  const fixture = await makeFixture();
  try {
    const created = await createPrompt({ ...validInput, captureId: "capture-1" }, fixture.filePath);

    assert.equal(created.captureId, "capture-1");
    assert.equal((await findPromptByCaptureId("capture-1", fixture.filePath))?.id, created.id);
    assert.throws(() => validatePromptInput({ ...validInput, captureId: 42 }), /采集来源编号/);
  } finally {
    await rm(fixture.directory, { recursive: true, force: true });
  }
});

test("updatePrompt preserves the previous text as a new version", async () => {
  const fixture = await makeFixture();
  try {
    const created = await createPrompt(validInput, fixture.filePath);
    const updated = await updatePrompt(created.id, { ...validInput, positive: "rainy neon avenue, slow cinematic dolly", note: "调整镜头运动" }, fixture.filePath);

    assert.ok(updated);
    assert.equal(updated.versions.length, 2);
    assert.equal(updated.versions.at(-1)?.positive, validInput.positive);
    assert.equal(updated.positive, "rainy neon avenue, slow cinematic dolly");
  } finally {
    await rm(fixture.directory, { recursive: true, force: true });
  }
});

test("setPromptFavorite persists the choice without creating a text version", async () => {
  const fixture = await makeFixture();
  try {
    const created = await createPrompt(validInput, fixture.filePath);
    const updated = await setPromptFavorite(created.id, true, fixture.filePath);

    assert.equal(created.isFavorite, false);
    assert.equal(updated?.isFavorite, true);
    assert.equal(updated?.versions.length, created.versions.length);
    assert.equal((await readPromptLibrary(fixture.filePath)).prompts[0]?.isFavorite, true);
    assert.equal(await setPromptFavorite("missing", true, fixture.filePath), undefined);
  } finally {
    await rm(fixture.directory, { recursive: true, force: true });
  }
});

test("appendPromptResult adds one validated result without creating a text version", async () => {
  const fixture = await makeFixture();
  try {
    const created = await createPrompt(validInput, fixture.filePath);
    const uploaded = {
      id: "upload-1",
      kind: "image",
      file: { fileName: "upload-1.png", mimeType: "image/png", byteSize: 8 },
      provenance: { type: "user-upload", originalFileName: "portrait.png" },
      createdAt: "2026-08-12T10:00:00.000Z",
    };

    const updated = await appendPromptResult(created.id, uploaded, fixture.filePath);

    assert.equal(updated?.results.length, 1);
    assert.equal(updated?.results[0]?.id, "upload-1");
    assert.equal(updated?.versions.length, created.versions.length);
    assert.equal((await readPromptLibrary(fixture.filePath)).prompts[0]?.results[0]?.provenance?.type, "user-upload");
    assert.equal(await appendPromptResult("missing", uploaded, fixture.filePath), undefined);
    await assert.rejects(appendPromptResult(created.id, uploaded, fixture.filePath), /结果编号已存在/);
  } finally {
    await rm(fixture.directory, { recursive: true, force: true });
  }
});

test("removePromptResult removes only the chosen generated result", async () => {
  const fixture = await makeFixture();
  try {
    const created = await createPrompt({
      ...validInput,
      results: [
        { id: "first-image", kind: "image", file: { fileName: "first.png", mimeType: "image/png", byteSize: 12 }, createdAt: "2026-08-01T00:00:00.000Z" },
        { id: "second-image", kind: "image", file: { fileName: "second.png", mimeType: "image/png", byteSize: 12 }, createdAt: "2026-08-02T00:00:00.000Z" },
      ],
    }, fixture.filePath);

    const updated = await removePromptResult(created.id, "first-image", fixture.filePath);

    assert.deepEqual(updated?.results.map((result) => result.id), ["second-image"]);
    assert.equal(await removePromptResult(created.id, "missing", fixture.filePath), undefined);
  } finally {
    await rm(fixture.directory, { recursive: true, force: true });
  }
});

test("deletePrompt removes only the chosen prompt and its versions", async () => {
  const fixture = await makeFixture();
  try {
    const first = await createPrompt({ ...validInput, title: "first" }, fixture.filePath);
    const second = await createPrompt({ ...validInput, title: "second" }, fixture.filePath);

    assert.equal(await deletePrompt(first.id, fixture.filePath), true);
    assert.equal(await deletePrompt(first.id, fixture.filePath), false);
    assert.deepEqual((await readPromptLibrary(fixture.filePath)).prompts.map((prompt) => prompt.id), [second.id]);
  } finally {
    await rm(fixture.directory, { recursive: true, force: true });
  }
});

test("default prompt storage can be isolated with YINGZAO_PROMPTS_PATH", async () => {
  const fixture = await makeFixture();
  const previousPath = process.env.YINGZAO_PROMPTS_PATH;
  const isolatedLibrary = { prompts: [{ title: "isolated prompt fixture" }] };

  try {
    await writeFile(fixture.filePath, JSON.stringify(isolatedLibrary), "utf8");
    process.env.YINGZAO_PROMPTS_PATH = fixture.filePath;

    const loaded = await readPromptLibrary();

    assert.equal(loaded.prompts[0]?.title, "isolated prompt fixture");
    assert.equal(loaded.prompts[0]?.sourceText, "");
    assert.equal(loaded.prompts[0]?.captureId, undefined);
    assert.equal("structure" in (loaded.prompts[0] ?? {}), false);
  } finally {
    if (previousPath === undefined) delete process.env.YINGZAO_PROMPTS_PATH;
    else process.env.YINGZAO_PROMPTS_PATH = previousPath;
    await rm(fixture.directory, { recursive: true, force: true });
  }
});

test("readPromptLibrary removes legacy structured data from prompts and versions", async () => {
  const fixture = await makeFixture();
  try {
    await writeFile(fixture.filePath, JSON.stringify({ prompts: [{ ...validInput, structure: { subject: "legacy" }, versions: [{ id: "v1", savedAt: "2026-08-01T00:00:00.000Z", positive: "old", negative: "", note: "", structure: { subject: "legacy" } }] }] }), "utf8");
    const library = await readPromptLibrary(fixture.filePath);
    const persisted = JSON.parse(await readFile(fixture.filePath, "utf8"));

    assert.equal("structure" in (library.prompts[0] ?? {}), false);
    assert.equal("structure" in (library.prompts[0]?.versions[0] ?? {}), false);
    assert.equal("structure" in persisted.prompts[0], false);
    assert.equal("structure" in persisted.prompts[0].versions[0], false);
  } finally {
    await rm(fixture.directory, { recursive: true, force: true });
  }
});

test("readPromptLibrary initializes a missing nested storage file", async () => {
  const directory = await mkdtemp(join(tmpdir(), "yingzao-prompts-missing-"));
  const filePath = join(directory, "nested", "prompts.json");

  try {
    const library = await readPromptLibrary(filePath);

    assert.deepEqual(library, { prompts: [] });
    assert.deepEqual(JSON.parse(await readFile(filePath, "utf8")), { schemaVersion: 1, revision: 1, prompts: [] });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
