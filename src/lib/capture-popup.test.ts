import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import sharp from "sharp";
import {
  mediaItemKey,
  nextImageLimit,
  reducePopupDownloads,
  visibleMedia,
} from "../../extensions/yingzao-capture/popup-state.mjs";
import {
  emptyVideoMessage,
  mergeInspectedVideoGroups,
  nextActivePreview,
  previewSource,
  qualityLabel,
} from "../../extensions/yingzao-capture/popup-video-state.mjs";
import { actionBehaviorForDisplayMode, normalizeDisplayMode } from "../../extensions/yingzao-capture/display-mode.mjs";
import { applySelectionToSession } from "../../extensions/yingzao-capture/capture-session.mjs";
import { normalizeAssistantFeature } from "../../extensions/yingzao-capture/assistant-mode.mjs";

const images = Array.from({ length: 10 }, (_, index) => ({ url: `https://cdn.test/${index}.jpg`, width: 1000, height: 800 }));
const videoGroups = Array.from({ length: 5 }, (_, index) => ({ key: `video-${index}`, variants: [{ url: `https://cdn.test/${index}.mp4`, kind: "direct" }] }));

test("popup reveals images four at a time and defaults to three videos", () => {
  assert.deepEqual(visibleMedia({ images, videoGroups, expandedVideos: false }), { images: images.slice(0, 4), videoGroups: videoGroups.slice(0, 3) });
  assert.equal(nextImageLimit({ images, imageLimit: 4 }), 8);
  assert.equal(nextImageLimit({ images, imageLimit: 8 }), 10);
  assert.deepEqual(visibleMedia({ images, imageLimit: 8, videoGroups }).images, images.slice(0, 8));
  assert.equal(visibleMedia({ images, videoGroups, expandedVideos: true }).videoGroups.length, 5);
});

test("only the clicked media item changes download state", () => {
  const first = mediaItemKey("image", images[0].url);
  const second = mediaItemKey("image", images[1].url);
  const state = reducePopupDownloads({ [first]: { status: "idle" }, [second]: { status: "idle" } }, { key: first, status: "downloading" });
  assert.equal(state[first]?.status, "downloading");
  assert.equal(state[second]?.status, "idle");
  assert.equal(reducePopupDownloads(state, { key: first, status: "failed", error: "失败" })[first]?.error, "失败");
});

test("popup labels qualities and merges inspected HLS video while filtering audio", () => {
  assert.equal(qualityLabel({ width: 720, height: 1280, bitrate: 2_000_000 }), "720 × 1280 · 2.0 Mbps");
  const merged = mergeInspectedVideoGroups(videoGroups, [{
    key: "x-amplify-42", posterUrl: "https://cdn.test/poster.jpg", variants: [
      { url: "https://cdn.test/720.m3u8", width: 720, height: 1280, bitrate: 2_000_000 },
      { url: "https://cdn.test/mp4a/audio.m3u8", width: 0, height: 0, bitrate: 32_000 },
      { url: "https://cdn.test/480.m3u8", width: 480, height: 852, bitrate: 700_000 },
    ],
  }]);
  const inspected = merged.at(-1);
  assert.ok(inspected);
  assert.deepEqual(inspected.variants.map((item) => item.height), [1280, 852]);
  assert.equal(inspected.variants[0]?.kind, "hls");
});

test("popup merges direct and HLS variants of the same video into one card", () => {
  const posterUrl = "https://pbs.test/video-poster.jpg";
  const merged = mergeInspectedVideoGroups([{
    key: "direct-video",
    variants: [{
      kind: "direct",
      url: "https://video.twimg.com/amplify_video/42/vid/720x1280/clip.mp4",
      width: 720,
      height: 1280,
      posterUrl,
    }],
  }], [{
    key: "x-amplify-42",
    posterUrl,
    variants: [
      { url: "https://video.twimg.com/amplify_video/42/pl/720x1280/index.m3u8", width: 720, height: 1280, bitrate: 2_000_000 },
      { url: "https://video.twimg.com/amplify_video/42/pl/480x852/index.m3u8", width: 480, height: 852, bitrate: 700_000 },
    ],
  }]);

  assert.equal(merged.length, 1);
  assert.deepEqual(merged[0].variants.map((variant) => [variant.kind, variant.height]), [
    ["direct", 1280],
    ["hls", 852],
  ]);
});

test("popup removes stale X HLS initialization files from direct video cards", () => {
  const stale = [{ key: "audio-init", variants: [{
    kind: "direct",
    url: "https://video.twimg.com/amplify_video/42/aud/mp4a/0/0/32000/audio-init.mp4",
  }] }];
  assert.deepEqual(mergeInspectedVideoGroups(stale, []), []);
});

test("popup chooses direct HLS or ready local preview and keeps one active key", () => {
  assert.deepEqual(previewSource({ kind: "direct", url: "https://cdn.test/a.mp4" }), { mode: "direct", url: "https://cdn.test/a.mp4" });
  assert.deepEqual(previewSource({ kind: "hls", url: "https://cdn.test/a.m3u8" }), { mode: "hls", url: "https://cdn.test/a.m3u8" });
  assert.deepEqual(previewSource({ kind: "hls", url: "https://cdn.test/a.m3u8" }, { status: "ready", assetId: "asset-1" }), { mode: "local", url: "/api/assets/asset-1/file" });
  assert.equal(nextActivePreview("", "video:a"), "video:a");
  assert.equal(nextActivePreview("video:a", "video:a"), "");
  assert.equal(nextActivePreview("video:a", "video:b"), "video:b");
});

test("YouTube empty state tells the user how to produce downloadable streams", () => {
  assert.equal(emptyVideoMessage("https://www.youtube.com/watch?v=video-42"), "请先播放视频几秒，再重新打开“下载视频”");
  assert.equal(emptyVideoMessage("https://www.xiaohongshu.com/explore/note"), "暂未发现视频");
});

test("playing video hides the custom center control even when its base style uses grid", async () => {
  const [popupScript, popupStyles] = await Promise.all([
    readFile("extensions/yingzao-capture/popup.js", "utf8"),
    readFile("extensions/yingzao-capture/popup.css", "utf8"),
  ]);

  assert.match(popupScript, /button\.hidden = playing/);
  assert.match(popupStyles, /\.video-play\[hidden\]\{display:none\}/);
});

test("extension icon PNGs preserve transparent canvas corners at every declared size", async () => {
  for (const size of [16, 32, 48, 128]) {
    const icon = sharp(`extensions/yingzao-capture/icons/icon-${size}.png`).ensureAlpha();
    const { data, info } = await icon.raw().toBuffer({ resolveWithObject: true });
    const alphaAt = (x: number, y: number) => data[(y * info.width + x) * info.channels + 3];

    assert.deepEqual([info.width, info.height], [size, size]);
    assert.deepEqual([
      alphaAt(0, 0),
      alphaAt(size - 1, 0),
      alphaAt(0, size - 1),
      alphaAt(size - 1, size - 1),
    ], [0, 0, 0, 0]);
  }
});

test("capture display mode defaults to popup and preserves side panel preference", () => {
  assert.equal(normalizeDisplayMode(undefined), "popup");
  assert.equal(normalizeDisplayMode("popup"), "popup");
  assert.equal(normalizeDisplayMode("sidepanel"), "sidepanel");
  assert.equal(normalizeDisplayMode("unknown"), "popup");
});

test("side panel mode disables the action popup so both surfaces cannot open together", () => {
  assert.deepEqual(actionBehaviorForDisplayMode("popup"), {
    popup: "popup.html",
    openPanelOnActionClick: false,
  });
  assert.deepEqual(actionBehaviorForDisplayMode("sidepanel"), {
    popup: "",
    openPanelOnActionClick: true,
  });
});

test("assistant action routing defaults to prompts and supports video downloads", () => {
  assert.equal(normalizeAssistantFeature(undefined), "prompt");
  assert.equal(normalizeAssistantFeature("prompt"), "prompt");
  assert.equal(normalizeAssistantFeature("video-download"), "video-download");
});

test("a new non-empty selection refreshes the session and requires an explicit save", () => {
  const current = {
    rawText: "old selection",
    sourceUrl: "https://source.test/post",
    capture: { id: "capture-old" },
    images,
  };
  const payload = { kind: "text", rawText: "new selection", sourceUrl: "https://source.test/post" };
  const updated = applySelectionToSession(current, payload);

  assert.equal(updated.rawText, "new selection");
  assert.equal(updated.capture, undefined);
  assert.deepEqual(updated.pendingCapture, payload);
  assert.equal(updated.images, images);
  assert.equal(applySelectionToSession(updated, payload), updated);
  assert.equal(applySelectionToSession(updated, { ...payload, rawText: "" }), updated);
});

test("media request observation registers when a fresh service worker starts", async () => {
  const webRequestRegistrations: Array<{ filter: unknown }> = [];
  const event = { addListener() {} };
  const chromeStub = {
    action: { setBadgeBackgroundColor() {}, setBadgeText() {}, openPopup() {}, setPopup: async () => {} },
    alarms: { create() {}, onAlarm: event },
    commands: { onCommand: event },
    contextMenus: { create() {}, onClicked: event, removeAll() {} },
    permissions: { contains: async () => false, onAdded: event },
    runtime: { getURL: (value: string) => value, onInstalled: event, onMessage: event, onStartup: event },
    scripting: { executeScript: async () => [] },
    sidePanel: { setPanelBehavior: async () => {} },
    storage: { local: { get: async () => ({}), set: async () => {} }, onChanged: event, session: { get: async () => ({}), remove: async () => {}, set: async () => {} } },
    tabs: { onRemoved: event },
    webRequest: {
      onBeforeRequest: {
        addListener(_listener: unknown, filter: unknown) {
          webRequestRegistrations.push({ filter });
        },
      },
    },
    windows: { create: async () => {} },
  };
  const runtimeGlobal = globalThis as typeof globalThis & { chrome?: unknown };
  runtimeGlobal.chrome = chromeStub;

  try {
    await import(`../../extensions/yingzao-capture/service-worker.js?test=${Date.now()}`);
  } finally {
    delete runtimeGlobal.chrome;
  }

  assert.deepEqual(webRequestRegistrations, [{
    filter: { urls: ["<all_urls>"], types: ["media", "xmlhttprequest", "other"] },
  }]);
});

test("extension declares switchable popup and side panel behavior without reading page titles", async () => {
  const [manifestText, worker, sidePanel, popupScript] = await Promise.all([
    readFile("extensions/yingzao-capture/manifest.json", "utf8"),
    readFile("extensions/yingzao-capture/service-worker.js", "utf8"),
    readFile("extensions/yingzao-capture/sidepanel.html", "utf8"),
    readFile("extensions/yingzao-capture/popup.js", "utf8"),
  ]);
  const manifest = JSON.parse(manifestText);
  assert.equal(manifest.minimum_chrome_version, "141");
  assert.equal(manifest.action.default_popup, "popup.html");
  assert.deepEqual(manifest.icons, {
    "16": "icons/icon-16.png",
    "32": "icons/icon-32.png",
    "48": "icons/icon-48.png",
    "128": "icons/icon-128.png",
  });
  assert.deepEqual(manifest.action.default_icon, manifest.icons);
  assert.equal(manifest.side_panel.default_path, "sidepanel.html");
  assert.equal(manifest.name, "映造助手");
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
  assert.ok(manifest.permissions.includes("sidePanel"));
  assert.ok(manifest.permissions.includes("downloads"));
  assert.ok(manifest.optional_permissions.includes("webRequest"));
  assert.ok(manifest.optional_host_permissions.includes("<all_urls>"));
  assert.match(worker, /chrome\.action\.openPopup/);
  assert.doesNotMatch(worker, /chrome\.windows\.create/);
  assert.match(worker, /chrome\.sidePanel\.open/);
  assert.match(worker, /chrome\.storage\.session/);
  assert.match(worker, /selection-changed/);
  assert.match(worker, /save-popup-capture/);
  assert.match(worker, /parentId: "yingzao-assistant"/);
  assert.match(worker, /title: "提取提示词"/);
  assert.match(worker, /title: "下载视频"/);
  assert.match(worker, /openCaptureSurfaceFromUserGesture/);
  assert.match(worker, /selectionTextWithLineBreaks/);
  assert.match(worker, /selectedTextForTab/);
  assert.ok(worker.indexOf("const surfaceOpening = openCaptureSurfaceFromUserGesture") < worker.indexOf("func: scanPageMedia"));
  assert.match(worker, /menuId\.endsWith\("-sidepanel"\)/);
  assert.doesNotMatch(worker, /tab\??\.title|tab\.title/);
  assert.match(sidePanel, /data-surface="sidepanel"/);
  assert.match(sidePanel, /id="switch-surface"/);
  assert.match(sidePanel, /class="action-bar"/);
  assert.match(sidePanel, /id="save-capture"/);
  assert.match(sidePanel, /id="show-more-images"/);
  assert.doesNotMatch(sidePanel, /feature-tabs|feature-prompt|feature-download/);
  assert.doesNotMatch(sidePanel, /<header>/);
  assert.match(popupScript, /chrome\.downloads\.download/);
  assert.match(popupScript, /api\/media\/downloads/);
  assert.match(popupScript, /frame\.addEventListener\("pointerenter"/);
  assert.match(popupScript, /frame\.addEventListener\("pointerleave"/);
  assert.match(popupScript, /\{ muted: true, hover: true \}/);
  assert.match(popupScript, /stopPreview\(\{ retainFrame: true \}\)/);
  assert.match(popupScript, /const firstFramePlayers = new Map/);
  assert.match(popupScript, /setPlayButtonState\(button, true\)/);
  assert.match(popupScript, /setPlayButtonState\(preview\.button, false\)/);
  assert.match(popupScript, /button\.hidden = playing/);
  assert.match(popupScript, /video\.addEventListener\("loadeddata"/);
  assert.match(popupScript, /video\.play\(\)\.then/);
  assert.match(popupScript, /source\.mode === "hls"/);
  assert.match(popupScript, /firstFramePlayers\.get\(video\)\?\.hls\.stopLoad\(\)/);
  assert.match(popupScript, /video\.dataset\.firstFrameUrl === url/);
  assert.match(popupScript, /video\.controls = false/);
});
