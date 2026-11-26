import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { cp, mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import test from "node:test";
import { readPromptLibrary, updatePrompt, validatePromptInput } from "./prompts";
import { listArticles, articleImagePath } from "./articles";
import { listPoseAssets, getPoseVariantFile } from "./pose-assets";
import { listDigitalAssets, digitalAssetReferencePath } from "./digital-assets";
import { readVideoProjects, videoProjectFramePath, videoProjectOutputPath } from "./video-projects";

const bundle = join(process.cwd(), "examples/default-data");

test("approved examples are readable, editable and have exactly their owned media", async t => {
  const root = await mkdtemp(join(tmpdir(), "yingzao-sample-library-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await cp(join(bundle, "data"), root, { recursive: true });
  const mediaRoot = join(root, "media");
  const [prompts, articles, poses, assets, videos] = await Promise.all([
    readPromptLibrary(join(root, "prompts.json")).then(library => library.prompts),
    listArticles(join(root, "articles.json")),
    listPoseAssets(join(root, "pose-assets.json")),
    listDigitalAssets(join(root, "digital-assets.json")),
    readVideoProjects(join(root, "video-projects.json")),
  ]);
  for (const records of [prompts, articles, poses, assets, videos]) assert.equal(records.length, 1);
  const [prompt] = prompts; const [article] = articles; const [pose] = poses; const [asset] = assets; const [video] = videos;
  assert.equal(prompt.title, "东方自然写实水彩｜六景系列");
  assert.equal(article.title, "Fleurs, Livres, Café");
  assert.equal(pose.name, "台阶倚墙交叠坐姿");
  assert.equal(asset.name, "黎雾");
  assert.equal(video.title, "巴黎 TVC");
  assert.equal(prompt.results.length, 8); assert.equal(article.images.length, 15);
  assert.equal(pose.variants.length, 6); assert.equal(asset.references.length, 3);
  assert.deepEqual(asset.references.map(ref => ref.label), ["棚拍全身站姿", "冷淡侧望", "近景微笑"]);
  assert.equal(asset.outfitGroups?.length, 1);
  assert.equal(asset.outfitGroups?.[0].name, "黑色方领上衣·亮片短裤");
  assert.ok(asset.references.some(ref => ref.id === asset.outfitGroups?.[0].coverReferenceId && ref.outfitGroupId === asset.outfitGroups?.[0].id));
  assert.ok(pose.variants.some(variant => variant.id === pose.primaryVariantId));
  assert.deepEqual(asset.projectLinks, []); assert.deepEqual(asset.promptLinks, []); assert.deepEqual(asset.videoProjectLinks, []);
  assert.deepEqual(prompt.projectIds, []);
  assert.doesNotMatch(JSON.stringify([prompts, articles, poses, assets, videos]), /\/Users\/|\/private\/|\/tmp\//);
  const expected = new Map<string, number>();
  const add = (path: string, size: number) => expected.set(relative(root, path), size);
  for (const result of prompt.results) {
    assert.ok(result.file);
    add(join(mediaRoot, "generated/prompts", prompt.id, result.file.fileName), result.file.byteSize);
  }
  for (const image of article.images) add(articleImagePath(article.id, image.fileName, mediaRoot), image.byteSize);
  for (const variant of pose.variants) {
    const file = await getPoseVariantFile(pose.id, variant.id, { storagePath: join(root, "pose-assets.json"), mediaRoot });
    assert.ok(file); add(file.filePath, variant.byteSize);
  }
  for (const reference of asset.references) add(digitalAssetReferencePath(asset.id, reference, mediaRoot), reference.byteSize);
  assert.ok(video.versions);
  for (const version of video.versions) {
    for (const shot of version.shots) for (const frame of shot.frames) add(videoProjectFramePath(video.id, frame.file.fileName, mediaRoot, version.id), frame.file.byteSize);
    assert.ok(version.outputVideo);
    add(videoProjectOutputPath(video.id, version.outputVideo.file.fileName, mediaRoot, version.id), version.outputVideo.file.byteSize);
  }
  const manifest = JSON.parse(await readFile(join(bundle, "manifest.json"), "utf8")) as { files: { path: string; byteSize: number; sha256: string }[] };
  assert.equal(expected.size, 42);
  assert.ok(manifest.files.reduce((sum, file) => sum + file.byteSize, 0) < 20 * 1024 * 1024, "default examples should remain a compact download");
  assert.equal(manifest.files.filter(file => file.path.endsWith(".webp")).length, 41);
  assert.deepEqual(manifest.files.filter(file => file.path.startsWith("media/")).map(file => file.path).sort(), [...expected.keys()].sort());
  const actualFiles = await readdir(join(bundle, "data"), { recursive: true, withFileTypes: true });
  assert.deepEqual(actualFiles.filter(file => file.isFile() && file.name !== ".DS_Store").map(file => relative(join(bundle, "data"), join(file.parentPath, file.name))).sort(), manifest.files.map(file => file.path).sort());
  for (const entry of manifest.files) {
    const bytes = await readFile(join(root, entry.path));
    assert.equal(bytes.length, entry.byteSize, entry.path);
    if (entry.path.endsWith(".webp")) {
      assert.equal(bytes.subarray(0, 4).toString(), "RIFF");
      assert.equal(bytes.subarray(8, 12).toString(), "WEBP");
    }
    if (expected.has(entry.path)) assert.equal(bytes.length, expected.get(entry.path), entry.path);
    assert.equal(createHash("sha256").update(bytes).digest("hex"), entry.sha256, entry.path);
  }
  const updated = await updatePrompt(prompt.id, { ...validatePromptInput(prompt), title: "修改后的示例" }, join(root, "prompts.json"));
  assert.equal(updated?.title, "修改后的示例");
  assert.equal(updated?.results.length, 8);
});
