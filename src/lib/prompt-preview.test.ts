import assert from "node:assert/strict";
import test from "node:test";
import { selectPromptPreview } from "./prompt-preview";
import * as promptPreview from "./prompt-preview";
import type { Prompt } from "./prompts";

const prompt = { id: "prompt-1", results: [] } as unknown as Prompt;

test("generated results take priority over downloaded images", () => {
  const preview = selectPromptPreview({ ...prompt, results: [{ id: "result-1", kind: "image", url: "/generated/result.png", createdAt: "2026-08-05T00:00:00.000Z" }] }, {
    id: "asset-1", kind: "image", status: "ready", width: 1080, height: 1920, createdAt: "2026-08-04T00:00:00.000Z",
  });
  assert.deepEqual(preview, { url: "/generated/result.png", origin: "generated", isPortrait: false });
});

test("local generated results use the result file endpoint in the library", () => {
  const preview = selectPromptPreview({ ...prompt, results: [{ id: "result-1", kind: "image", file: { fileName: "result.png", mimeType: "image/png", byteSize: 12 }, createdAt: "2026-08-05T00:00:00.000Z" }] });
  assert.deepEqual(preview, { url: "/api/prompts/prompt-1/results/result-1/file", origin: "generated", isPortrait: false });
});

test("a ready downloaded image is used when no generated preview exists", () => {
  const preview = selectPromptPreview(prompt, {
    id: "asset-1", kind: "image", status: "ready", width: 1080, height: 1920, createdAt: "2026-08-04T00:00:00.000Z",
  });
  assert.deepEqual(preview, { url: "/api/assets/asset-1/file", origin: "downloaded", isPortrait: true });
});

test("an unavailable download does not become a preview", () => {
  assert.equal(selectPromptPreview(prompt, {
    id: "asset-1", kind: "image", status: "failed", width: 1080, height: 1920, createdAt: "2026-08-04T00:00:00.000Z",
  }), undefined);
});

test("only image previews can open the enlarged viewer", () => {
  const canExpand = (promptPreview as Record<string, unknown>).canExpandPromptPreview;
  assert.equal(typeof canExpand, "function");
  assert.equal((canExpand as (kind?: string) => boolean)("image"), true);
  assert.equal((canExpand as (kind?: string) => boolean)("video"), false);
  assert.equal((canExpand as (kind?: string) => boolean)(), false);
});

test("enlarged image navigation wraps within its image group", () => {
  const adjacentIndex = (promptPreview as Record<string, unknown>).resolveAdjacentImageIndex;
  assert.equal(typeof adjacentIndex, "function");
  const resolve = adjacentIndex as (count: number, current: number, direction: -1 | 1) => number;
  assert.equal(resolve(3, 1, 1), 2);
  assert.equal(resolve(3, 2, 1), 0);
  assert.equal(resolve(3, 0, -1), 2);
  assert.equal(resolve(1, 0, 1), 0);
});

test("enlarged image navigation assigns a slide direction", () => {
  const slideClass = (promptPreview as Record<string, unknown>).promptPreviewSlideClass;
  assert.equal(typeof slideClass, "function");
  const resolve = slideClass as (direction: -1 | 1) => string;
  assert.equal(resolve(1), "image-preview-slide-next");
  assert.equal(resolve(-1), "image-preview-slide-previous");
});

test("enlarged image zoom stays within the supported range", () => {
  const nextZoom = (promptPreview as Record<string, unknown>).nextPromptPreviewZoom;
  assert.equal(typeof nextZoom, "function");
  const resolve = nextZoom as (current: number, direction: -1 | 1) => number;
  assert.equal(resolve(100, 1), 125);
  assert.equal(resolve(50, -1), 50);
  assert.equal(resolve(200, 1), 200);
});

test("enlarged image navigation retains the selected zoom level", () => {
  const retainZoom = (promptPreview as Record<string, unknown>).retainPromptPreviewZoom;
  assert.equal(typeof retainZoom, "function");
  assert.equal((retainZoom as (zoom: number) => number)(150), 150);
});

test("a reopened image preview starts from the newly clicked image", () => {
  const createSession = (promptPreview as Record<string, unknown>).createImagePreviewSession;
  assert.equal(typeof createSession, "function");
  const items = [{ id: "one" }, { id: "two" }, { id: "three" }];

  assert.deepEqual((createSession as (items: { id: string }[], activeId: string) => unknown)(items, "three"), {
    activeIndex: 2,
    slideDirection: null,
    zoom: 100,
  });
});

test("preview keyboard shortcuts remain active when focus is outside the dialog", () => {
  const bindShortcuts = (promptPreview as Record<string, unknown>).bindPromptPreviewKeyboardShortcuts;
  assert.equal(typeof bindShortcuts, "function");
  const target = new EventTarget();
  const actions: string[] = [];
  const cleanup = (bindShortcuts as (target: EventTarget, onAction: (action: string) => void) => () => void)(target, (action) => actions.push(action));
  const right = new Event("keydown", { cancelable: true });
  Object.defineProperty(right, "key", { value: "ArrowRight" });

  target.dispatchEvent(right);

  assert.deepEqual(actions, ["next"]);
  assert.equal(right.defaultPrevented, true);
  cleanup();
  const left = new Event("keydown", { cancelable: true });
  Object.defineProperty(left, "key", { value: "ArrowLeft" });
  target.dispatchEvent(left);
  assert.deepEqual(actions, ["next"]);
});
