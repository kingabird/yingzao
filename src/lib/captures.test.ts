import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { CaptureValidationError, createCapture, deleteCapturesForPrompt, markCaptureConverted, readCaptureLibrary, unlinkCapturesFromPrompt, updateCaptureRawText } from "./captures";

async function makeFixture() {
  const directory = await mkdtemp(join(tmpdir(), "yingzao-captures-"));
  return { directory, filePath: join(directory, "nested", "captures.json") };
}

test("readCaptureLibrary initializes a missing local capture library with repository metadata", async () => {
  const fixture = await makeFixture();
  try {
    const library = await readCaptureLibrary(fixture.filePath);

    assert.deepEqual(library, { captures: [] });
    assert.deepEqual(JSON.parse(await readFile(fixture.filePath, "utf8")), {
      schemaVersion: 1,
      revision: 1,
      captures: [],
    });
  } finally {
    await rm(fixture.directory, { recursive: true, force: true });
  }
});

test("a legacy capture library stays unchanged on read and upgrades with a backup on first write", async () => {
  const fixture = await makeFixture();
  try {
    const capture = await createCapture({ kind: "text", rawText: "legacy capture" }, fixture.filePath);
    const created = JSON.parse(await readFile(fixture.filePath, "utf8"));
    delete created.schemaVersion;
    delete created.revision;
    const legacyText = `${JSON.stringify(created, null, 2)}\n`;
    await writeFile(fixture.filePath, legacyText, "utf8");

    assert.equal((await readCaptureLibrary(fixture.filePath)).captures[0].id, capture.id);
    assert.equal(await readFile(fixture.filePath, "utf8"), legacyText);

    await updateCaptureRawText(capture.id, "upgraded capture", fixture.filePath);

    const upgraded = JSON.parse(await readFile(fixture.filePath, "utf8"));
    assert.equal(upgraded.schemaVersion, 1);
    assert.equal(upgraded.revision, 1);
    assert.equal(upgraded.captures[0].rawText, "upgraded capture");
    const backups = await readdir(`${fixture.filePath}.backups`);
    assert.equal(backups.length, 1);
    assert.equal(await readFile(join(`${fixture.filePath}.backups`, backups[0]), "utf8"), legacyText);
  } finally {
    await rm(fixture.directory, { recursive: true, force: true });
  }
});

test("createCapture stores selected text and source metadata as an inbox item", async () => {
  const fixture = await makeFixture();
  try {
    const capture = await createCapture({
      kind: "text",
      rawText: "cinematic rainy street",
      sourceTitle: "Prompt collection",
      sourceUrl: "https://example.com/prompts",
    }, fixture.filePath);

    assert.equal(capture.status, "inbox");
    assert.equal(capture.rawText, "cinematic rainy street");
    assert.equal((await readCaptureLibrary(fixture.filePath)).captures[0].id, capture.id);
  } finally {
    await rm(fixture.directory, { recursive: true, force: true });
  }
});

test("createCapture rejects empty payloads and unsafe URLs", async () => {
  const fixture = await makeFixture();
  try {
    await assert.rejects(() => createCapture({ kind: "text" }, fixture.filePath), CaptureValidationError);
    await assert.rejects(() => createCapture({ kind: "page", sourceUrl: "javascript:alert(1)" }, fixture.filePath), /来源网址/);
  } finally {
    await rm(fixture.directory, { recursive: true, force: true });
  }
});

test("parallel capture writes retain every inbox item", async () => {
  const fixture = await makeFixture();
  try {
    await Promise.all([
      createCapture({ kind: "text", rawText: "first capture" }, fixture.filePath),
      createCapture({ kind: "text", rawText: "second capture" }, fixture.filePath),
      createCapture({ kind: "text", rawText: "third capture" }, fixture.filePath),
    ]);

    assert.equal((await readCaptureLibrary(fixture.filePath)).captures.length, 3);
  } finally {
    await rm(fixture.directory, { recursive: true, force: true });
  }
});

test("updateCaptureRawText stores a formatted inbox source without changing its metadata", async () => {
  const fixture = await makeFixture();
  try {
    const capture = await createCapture({ kind: "text", rawText: "first line second line", sourceUrl: "https://example.com" }, fixture.filePath);
    const updated = await updateCaptureRawText(capture.id, "first line\n\nsecond line", fixture.filePath);

    assert.equal(updated?.rawText, "first line\n\nsecond line");
    assert.equal(updated?.sourceUrl, "https://example.com/");
    assert.equal(updated?.status, "inbox");
  } finally {
    await rm(fixture.directory, { recursive: true, force: true });
  }
});

test("markCaptureConverted keeps provenance and links the created prompt", async () => {
  const fixture = await makeFixture();
  try {
    const capture = await createCapture({ kind: "image", imageUrl: "https://example.com/example.jpg", sourceUrl: "https://example.com" }, fixture.filePath);
    const converted = await markCaptureConverted(capture.id, "prompt-123", fixture.filePath);

    assert.equal(converted?.status, "converted");
    assert.equal(converted?.promptId, "prompt-123");
  } finally {
    await rm(fixture.directory, { recursive: true, force: true });
  }
});

test("unlinkCapturesFromPrompt keeps the capture and returns it to the inbox", async () => {
  const fixture = await makeFixture();
  try {
    const capture = await createCapture({ kind: "text", rawText: "captured prompt", sourceUrl: "" }, fixture.filePath);
    await markCaptureConverted(capture.id, "prompt-1", fixture.filePath);

    assert.equal(await unlinkCapturesFromPrompt("prompt-1", fixture.filePath), 1);
    assert.deepEqual((await readCaptureLibrary(fixture.filePath)).captures[0] && { status: (await readCaptureLibrary(fixture.filePath)).captures[0].status, promptId: (await readCaptureLibrary(fixture.filePath)).captures[0].promptId }, { status: "inbox", promptId: undefined });
  } finally {
    await rm(fixture.directory, { recursive: true, force: true });
  }
});

test("deleteCapturesForPrompt removes only captures linked to the deleted prompt", async () => {
  const fixture = await makeFixture();
  try {
    const first = await createCapture({ kind: "text", rawText: "first", sourceUrl: "" }, fixture.filePath);
    const second = await createCapture({ kind: "text", rawText: "second", sourceUrl: "" }, fixture.filePath);
    await markCaptureConverted(first.id, "prompt-1", fixture.filePath);
    await markCaptureConverted(second.id, "prompt-2", fixture.filePath);

    assert.equal(await deleteCapturesForPrompt("prompt-1", fixture.filePath), 1);
    assert.deepEqual((await readCaptureLibrary(fixture.filePath)).captures.map((capture) => capture.id), [second.id]);
  } finally {
    await rm(fixture.directory, { recursive: true, force: true });
  }
});
