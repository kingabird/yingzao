import { SERVICE_TARGET_KEY, normalizeServiceTarget, serviceBases, sessionForTarget } from "./service-target.mjs";
import { ASSISTANT_FEATURE_KEY, normalizeAssistantFeature } from "./assistant-mode.mjs";
import { actionBehaviorForDisplayMode, DISPLAY_MODE_KEY } from "./display-mode.mjs";
import { mediaItemKey, nextImageLimit, reducePopupDownloads, visibleMedia } from "./popup-state.mjs";
import { emptyVideoMessage, mergeInspectedVideoGroups, previewSource, qualityLabel } from "./popup-video-state.mjs";

let serviceTarget = "local";
let BASES = serviceBases(serviceTarget);
let session;
let downloads = {};
let browserDownloads = {};
let activePreview = null;
let savePromise = null;
let featureMode = "prompt";
const selections = new Map();
const firstFramePlayers = new Map();

const elements = Object.fromEntries(["service-target","prompt-text","capture-state","source-link","notice","image-count","images","show-more-images","video-count","videos","video-title","enable-video","show-more","open-yingzao","switch-surface","save-capture","prompt-section","image-section","action-bar"].map((id) => [id, document.getElementById(id)]));
const surface = document.body.dataset.surface === "sidepanel" ? "sidepanel" : "popup";

async function applyActionDisplayMode(mode) {
  const behavior = actionBehaviorForDisplayMode(mode);
  await chrome.action.setPopup({ popup: behavior.popup });
  await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: behavior.openPanelOnActionClick });
}

async function api(path, options = {}) {
  let lastError;
  for (const base of BASES) {
    try {
      const response = await fetch(`${base}${path}`, { ...options, credentials: "include" });
      const body = response.status === 204 ? {} : await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || `映造返回 ${response.status}`);
      return body;
    } catch (error) { lastError = error; }
  }
  throw lastError || new Error("无法连接映造");
}

function buttonState(button, state) {
  button.disabled = state?.status === "downloading";
  button.textContent = state?.status === "downloading" ? "处理中…" : state?.status === "ready" ? "已存入" : state?.status === "failed" ? "重试" : button.dataset.idleLabel || "存入映造";
}

function browserButtonState(button, state) {
  button.disabled = state?.status === "preparing" || state?.status === "downloading";
  button.textContent = state?.status === "preparing" ? "处理中…" : state?.status === "downloading" ? "下载中…" : state?.status === "ready" ? "已下载" : state?.status === "failed" ? "重试" : "下载";
}

function updateDownloadControls() {
  for (const button of document.querySelectorAll("[data-download-key]")) buttonState(button, downloads[button.dataset.downloadKey]);
  for (const error of document.querySelectorAll("[data-error-key]")) {
    const message = downloads[error.dataset.errorKey]?.error || "";
    error.textContent = message;
    error.hidden = !message;
  }
}

function updateBrowserDownloadControls() {
  for (const button of document.querySelectorAll("[data-browser-download-key]")) browserButtonState(button, browserDownloads[button.dataset.browserDownloadKey]);
  for (const error of document.querySelectorAll("[data-browser-error-key]")) {
    const message = browserDownloads[error.dataset.browserErrorKey]?.error || "";
    error.textContent = message;
    error.hidden = !message;
  }
}

function releaseFirstFramePlayer(video, { clearVideo = false } = {}) {
  const preview = firstFramePlayers.get(video);
  if (!preview) return;
  preview.hls?.destroy();
  firstFramePlayers.delete(video);
  if (clearVideo) {
    video.pause();
    video.removeAttribute("src");
    video.load();
    delete video.dataset.firstFrameUrl;
  }
}

function releaseAllFirstFramePlayers() {
  for (const video of firstFramePlayers.keys()) releaseFirstFramePlayer(video, { clearVideo: true });
}

function setPlayButtonState(button, playing) {
  button.hidden = playing;
  button.textContent = playing ? "❚❚" : "▶";
  button.setAttribute("aria-label", `${playing ? "暂停" : "播放"}视频 ${button.dataset.videoIndex || ""}`.trim());
}

function stopPreview({ retainFrame = false } = {}) {
  if (!activePreview) return;
  const preview = activePreview;
  preview.video.pause();
  if (retainFrame) {
    preview.hls?.stopLoad();
    if (preview.hls) firstFramePlayers.set(preview.video, { hls: preview.hls, key: preview.key, variant: preview.variant, state: preview.state });
  } else {
    preview.hls?.destroy();
    preview.video.removeAttribute("src");
    preview.video.load();
    delete preview.video.dataset.firstFrameUrl;
  }
  preview.video.controls = false;
  preview.video.muted = true;
  setPlayButtonState(preview.button, false);
  activePreview = null;
}

function attachPreview(key, variant, video, button, { autoplay = true, muted = false, hover = false } = {}) {
  if (activePreview?.key === key) {
    if (activePreview.hover && !hover) {
      activePreview.hover = false;
      activePreview.video.muted = false;
      activePreview.video.controls = true;
      activePreview.video.play().catch(() => { setPlayButtonState(button, false); });
      return;
    }
    if (!hover) stopPreview({ retainFrame: true });
    return;
  }
  stopPreview();
  const state = previewSource(variant, downloads[key]);
  const url = state.mode === "local" ? `${BASES[0]}${state.url}` : state.url;
  const primed = firstFramePlayers.get(video);
  if (primed?.key === key && primed.state.mode === state.mode) {
    firstFramePlayers.delete(video);
    video.muted = muted;
    video.controls = !muted;
    primed.hls?.startLoad();
    if (autoplay) video.play().catch(() => { setPlayButtonState(button, false); });
    setPlayButtonState(button, true);
    activePreview = { key, video, button, hls: primed.hls, variant, state, hover };
    return;
  }
  releaseFirstFramePlayer(video, { clearVideo: true });
  if (state.mode !== "hls" && video.currentSrc === url) {
    video.muted = muted;
    video.controls = !muted;
    if (autoplay) video.play().catch(() => { setPlayButtonState(button, false); });
    setPlayButtonState(button, true);
    activePreview = { key, video, button, hls: null, variant, state, hover };
    return;
  }
  video.muted = muted;
  video.controls = !muted;
  let hls = null;
  if (state.mode === "hls" && globalThis.Hls?.isSupported()) {
    hls = new globalThis.Hls({ xhrSetup(xhr) { xhr.withCredentials = false; } });
    hls.loadSource(url);
    hls.attachMedia(video);
    hls.on(globalThis.Hls.Events.MANIFEST_PARSED, () => { if (autoplay) video.play().catch(() => { setPlayButtonState(button, false); }); });
  } else {
    video.src = url;
    if (autoplay) video.play().catch(() => { setPlayButtonState(button, false); });
  }
  setPlayButtonState(button, true);
  activePreview = { key, video, button, hls, variant, state, hover };
}

async function pollAsset(key, assetId) {
  for (let attempt = 0; attempt < 360; attempt += 1) {
    const asset = await api(`/api/assets/${assetId}`);
    if (asset.status === "ready" || asset.status === "failed") {
      downloads = reducePopupDownloads(downloads, { key, status: asset.status, assetId, error: asset.error });
      updateDownloadControls();
      renderSaveControl();
      if (asset.status === "ready" && activePreview?.key === key) stopPreview();
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  downloads = reducePopupDownloads(downloads, { key, status: "failed", error: "等待下载结果超时" });
  updateDownloadControls();
  renderSaveControl();
}

async function download(key, descriptor) {
  downloads = reducePopupDownloads(downloads, { key, status: "downloading" });
  updateDownloadControls();
  renderSaveControl();
  try {
    const capture = await ensureCaptureSaved();
    const result = await api(`/api/captures/${capture.id}/assets`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(descriptor) });
    downloads = reducePopupDownloads(downloads, { key, status: "downloading", assetId: result.assetId });
    updateDownloadControls();
    renderSaveControl();
    await pollAsset(key, result.assetId);
  } catch (error) {
    downloads = reducePopupDownloads(downloads, { key, status: "failed", error: error instanceof Error ? error.message : "下载失败" });
    updateDownloadControls();
    renderSaveControl();
  }
}

async function downloadToComputer(key, descriptor) {
  browserDownloads = { ...browserDownloads, [key]: { status: "preparing", error: "" } };
  updateBrowserDownloadControls();
  renderSaveControl();
  try {
    const created = await api("/api/media/downloads", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(descriptor) });
    let job;
    for (let attempt = 0; attempt < 360; attempt += 1) {
      job = await api(`/api/media/downloads/${created.jobId}`);
      if (job.status === "ready" || job.status === "failed") break;
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    if (!job || (job.status !== "ready" && job.status !== "failed")) throw new Error("等待视频处理超时");
    if (job.status === "failed") throw new Error(job.error || "视频处理失败");
    const downloadId = await chrome.downloads.download({ url: `${BASES[0]}/api/media/downloads/${created.jobId}/file`, filename: job.fileName, saveAs: false });
    browserDownloads = { ...browserDownloads, [key]: { status: "downloading", downloadId, error: "" } };
  } catch (error) {
    browserDownloads = { ...browserDownloads, [key]: { status: "failed", error: error instanceof Error ? error.message : "视频下载失败" } };
  }
  updateBrowserDownloadControls();
  renderSaveControl();
}

function renderSaveControl() {
  elements["service-target"].disabled = Boolean(savePromise) || Object.values(downloads).some(state => state.status === "downloading") || Object.values(browserDownloads).some(state => state.status === "preparing" || state.status === "downloading");
  const saved = Boolean(session?.capture?.id);
  elements["save-capture"].disabled = saved || Boolean(savePromise) || !session?.rawText;
  elements["save-capture"].textContent = saved ? "已保存" : savePromise ? "保存中…" : "保存";
}

async function ensureCaptureSaved() {
  if (session?.capture?.id) return session.capture;
  if (savePromise) return savePromise;
  savePromise = (async () => {
    const result = await chrome.runtime.sendMessage({ type: "save-popup-capture" });
    if (!result?.capture) throw new Error(result?.error || "保存失败");
    session = { ...session, capture: result.capture, pendingCapture: undefined, error: "" };
    render();
    return result.capture;
  })();
  renderSaveControl();
  try {
    return await savePromise;
  } finally {
    savePromise = null;
    renderSaveControl();
  }
}

function imageCard(image) {
  const key = mediaItemKey("image", image.url);
  const card = document.createElement("article"); card.className = "media-card image-card";
  const preview = document.createElement("img"); preview.src = image.url; preview.alt = image.alt || "网页图片"; preview.loading = "lazy";
  const meta = document.createElement("div"); meta.className = "media-meta";
  const size = document.createElement("small"); size.textContent = `${image.width || "?"}×${image.height || "?"}`;
  const button = document.createElement("button"); button.dataset.downloadKey = key; button.dataset.idleLabel = "存入映造"; buttonState(button, downloads[key]);
  button.addEventListener("click", () => download(key, { kind: "image", sourceUrl: image.url, sourcePageUrl: session.sourceUrl, width: image.width, height: image.height }));
  meta.append(size, button); card.append(preview, meta); return card;
}

function videoCard(group, index) {
  const selectedUrl = selections.get(group.key);
  let selected = group.variants.find((variant) => variant.url === selectedUrl) || group.variants[0];
  selections.set(group.key, selected.url);
  const card = document.createElement("article"); card.className = "video-card";
  const frame = document.createElement("div"); frame.className = "video-frame";
  const video = document.createElement("video"); video.className = "video-preview"; video.controls = false; video.muted = true; video.defaultMuted = true; video.playsInline = true; video.preload = "auto"; video.poster = selected.posterUrl || group.posterUrl || "";
  const playButton = document.createElement("button"); playButton.className = "video-play"; playButton.type = "button"; playButton.dataset.videoIndex = String(index + 1); setPlayButtonState(playButton, false);
  const toolbar = document.createElement("div"); toolbar.className = "video-toolbar";
  const select = document.createElement("select"); select.setAttribute("aria-label", `视频 ${index + 1} 规格`);
  for (const variant of group.variants) { const option = document.createElement("option"); option.value = variant.url; option.textContent = qualityLabel(variant); option.selected = variant.url === selected.url; select.append(option); }
  const downloadButton = document.createElement("button");
  const error = document.createElement("p"); error.className = "card-error";
  const refreshSelection = () => {
    selected = group.variants.find((variant) => variant.url === select.value) || group.variants[0];
    selections.set(group.key, selected.url);
    const key = mediaItemKey("video", selected.url);
    video.poster = selected.posterUrl || group.posterUrl || "";
    if (featureMode === "video-download") {
      downloadButton.dataset.browserDownloadKey = key;
      error.dataset.browserErrorKey = key;
      browserButtonState(downloadButton, browserDownloads[key]);
      error.textContent = browserDownloads[key]?.error || "";
    } else {
      downloadButton.dataset.downloadKey = key;
      downloadButton.dataset.idleLabel = "存入映造";
      error.dataset.errorKey = key;
      buttonState(downloadButton, downloads[key]);
      error.textContent = downloads[key]?.error || "";
    }
    error.hidden = !error.textContent;
    return key;
  };
  const captureFirstFrame = () => {
    if (activePreview?.video === video) return;
    releaseFirstFramePlayer(video, { clearVideo: true });
    const source = previewSource(selected, downloads[mediaItemKey("video", selected.url)]);
    const url = source.mode === "local" ? `${BASES[0]}${source.url}` : source.url;
    video.dataset.firstFrameUrl = url;
    const pauseOnFirstFrame = () => {
      video.play().then(() => {
        window.setTimeout(() => {
          if (activePreview?.video !== video && video.dataset.firstFrameUrl === url) {
            video.pause();
            firstFramePlayers.get(video)?.hls.stopLoad();
          }
        }, 120);
      }).catch(() => {});
    };
    if (source.mode === "hls" && globalThis.Hls?.isSupported()) {
      const hls = new globalThis.Hls({ xhrSetup(xhr) { xhr.withCredentials = false; } });
      firstFramePlayers.set(video, { hls, key: mediaItemKey("video", selected.url), variant: selected, state: source });
      hls.loadSource(url);
      hls.attachMedia(video);
      hls.on(globalThis.Hls.Events.MANIFEST_PARSED, pauseOnFirstFrame);
    } else {
      video.addEventListener("loadeddata", pauseOnFirstFrame, { once: true });
      video.src = url;
      video.load();
    }
  };
  select.addEventListener("change", () => { if (activePreview?.video === video) stopPreview(); releaseFirstFramePlayer(video, { clearVideo: true }); refreshSelection(); captureFirstFrame(); });
  frame.addEventListener("pointerenter", () => {
    if (matchMedia?.("(hover: hover)").matches === false) return;
    attachPreview(refreshSelection(), selected, video, playButton, { muted: true, hover: true });
  });
  frame.addEventListener("pointerleave", () => { if (activePreview?.video === video && activePreview.hover) stopPreview({ retainFrame: true }); });
  playButton.addEventListener("click", () => {
    if (activePreview?.video === video && !activePreview.hover) stopPreview({ retainFrame: true });
    else attachPreview(refreshSelection(), selected, video, playButton);
  });
  video.addEventListener("ended", () => { if (activePreview?.video === video) stopPreview(); });
  downloadButton.addEventListener("click", () => {
    const key = refreshSelection();
    const descriptor = { kind: "video", transport: selected.kind, sourceUrl: selected.url, audioSourceUrl: selected.audioSourceUrl || "", sourcePageUrl: session.sourceUrl, width: selected.width, height: selected.height, bitrate: selected.bitrate, durationSec: selected.durationSec, posterUrl: selected.posterUrl || group.posterUrl || "" };
    if (featureMode === "video-download") void downloadToComputer(key, descriptor);
    else void download(key, descriptor);
  });
  refreshSelection(); captureFirstFrame();
  frame.append(video, playButton); toolbar.append(select, downloadButton); card.append(frame, toolbar, error); return card;
}

function renderVideos() {
  releaseAllFirstFramePlayers();
  stopPreview();
  const visible = visibleMedia(session || {});
  elements["video-count"].textContent = `${visible.videoGroups.length} / ${session?.videoGroups?.length || 0}`;
  elements.videos.replaceChildren(...(visible.videoGroups.length ? visible.videoGroups.map(videoCard) : [Object.assign(document.createElement("p"), { className: "empty", textContent: emptyVideoMessage(session?.sourceUrl) })]));
  elements["show-more"].hidden = !session?.videoGroups || session.videoGroups.length <= 3 || session.expandedVideos;
}

function render() {
  const downloadingVideo = featureMode === "video-download";
  document.body.dataset.feature = featureMode;
  elements["prompt-section"].hidden = downloadingVideo;
  elements["image-section"].hidden = downloadingVideo;
  elements["video-title"].textContent = downloadingVideo ? "可下载视频" : "视频";
  elements["save-capture"].hidden = downloadingVideo;
  elements["action-bar"].classList.toggle("download-mode", downloadingVideo);
  elements["prompt-text"].textContent = session?.rawText || "没有选中文字";
  elements["capture-state"].textContent = session?.capture?.id ? "已保存" : "未保存";
  elements["capture-state"].className = session?.capture?.id ? "ready" : "pending";
  elements["source-link"].hidden = !session?.sourceUrl; elements["source-link"].onclick = (event) => { event.preventDefault(); chrome.tabs.create({ url: session.sourceUrl }); };
  elements.notice.hidden = downloadingVideo || !session?.error; elements.notice.textContent = session?.error || "";
  const visible = visibleMedia(session || {});
  elements["image-count"].textContent = `${visible.images.length} / ${session?.images?.length || 0}`;
  elements.images.replaceChildren(...(visible.images.length ? visible.images.map(imageCard) : [Object.assign(document.createElement("p"), { className: "empty", textContent: "没有发现大于 600px 的图片" })]));
  elements["show-more-images"].hidden = visible.images.length >= (session?.images?.length || 0);
  renderSaveControl();
  renderVideos();
}

async function inspectVideos() {
  const variants = (session?.videoGroups || []).flatMap((group) => group.variants || []);
  const sourceUrls = [...new Set(variants.filter((variant) => variant.kind === "hls").map((variant) => variant.url))].slice(0, 20);
  if (!sourceUrls.length) return;
  try {
    const posterUrl = variants.find((variant) => variant.posterUrl)?.posterUrl || "";
    const result = await api("/api/media/inspect", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sourceUrls, posterUrl }) });
    session.videoGroups = mergeInspectedVideoGroups(session.videoGroups, result.videoGroups);
    renderVideos();
  } catch {}
}

elements["service-target"].addEventListener("change", async () => {
  serviceTarget = normalizeServiceTarget(elements["service-target"].value);
  BASES = serviceBases(serviceTarget);
  releaseAllFirstFramePlayers();
  stopPreview();
  downloads = {}; browserDownloads = {};
  session = sessionForTarget(session, serviceTarget);
  await chrome.storage.session.set({ activePopupSession: session });
  await chrome.storage.local.set({ [SERVICE_TARGET_KEY]: serviceTarget });
  render();
});
elements["open-yingzao"].addEventListener("click", () => chrome.tabs.create({ url: session?.capture?.promptId ? `${BASES[0]}/prompts/${session.capture.promptId}` : `${BASES[0]}/prompts/inbox` }));
elements["save-capture"].addEventListener("click", () => ensureCaptureSaved().catch((error) => { session.error = error instanceof Error ? error.message : "保存失败"; render(); }));
elements["switch-surface"].addEventListener("click", async () => {
  const target = surface === "popup" ? "sidepanel" : "popup";
  await chrome.storage.local.set({ [DISPLAY_MODE_KEY]: target });
  const currentWindow = await chrome.windows.getCurrent();
  if (target === "sidepanel") {
    await chrome.sidePanel.open({ windowId: currentWindow.id });
    await applyActionDisplayMode(target);
    window.close();
    return;
  }
  await applyActionDisplayMode(target);
  try {
    await chrome.action.openPopup({ windowId: currentWindow.id });
    await chrome.sidePanel.close({ windowId: currentWindow.id });
  } catch {
    session.error = "已切换为弹窗模式，请点击扩展图标打开";
    await chrome.storage.session.set({ activePopupSession: session });
    render();
  }
});
elements["show-more"].addEventListener("click", () => { session.expandedVideos = true; renderVideos(); });
elements["show-more-images"].addEventListener("click", async () => {
  session.imageLimit = nextImageLimit(session);
  await chrome.storage.session.set({ activePopupSession: session });
  render();
});
elements["enable-video"].addEventListener("click", async () => {
  const granted = await chrome.permissions.request({ permissions: ["webRequest"], origins: ["<all_urls>"] });
  if (granted) { await chrome.runtime.sendMessage({ type: "enable-media-observation" }); elements["enable-video"].hidden = true; }
});

const [stored, storedFeature] = await Promise.all([chrome.storage.session.get("activePopupSession"), chrome.storage.local.get([ASSISTANT_FEATURE_KEY, SERVICE_TARGET_KEY])]);
serviceTarget = normalizeServiceTarget(storedFeature[SERVICE_TARGET_KEY]);
BASES = serviceBases(serviceTarget);
elements["service-target"].value = serviceTarget;
session = stored.activePopupSession || { images: [], videoGroups: [], rawText: "", error: "还没有网页采集记录" };
session = sessionForTarget(session, serviceTarget);
await chrome.storage.session.set({ activePopupSession: session });
featureMode = normalizeAssistantFeature(storedFeature[ASSISTANT_FEATURE_KEY]);
chrome.downloads.onChanged.addListener((delta) => {
  const entry = Object.entries(browserDownloads).find(([, state]) => state.downloadId === delta.id);
  if (!entry || !delta.state?.current) return;
  const [key, state] = entry;
  if (delta.state.current === "complete") browserDownloads = { ...browserDownloads, [key]: { ...state, status: "ready", error: "" } };
  if (delta.state.current === "interrupted") browserDownloads = { ...browserDownloads, [key]: { ...state, status: "failed", error: delta.error?.current || "Chrome 下载中断" } };
  updateBrowserDownloadControls();
  renderSaveControl();
});
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "local" && changes[SERVICE_TARGET_KEY]) {
    const nextTarget = normalizeServiceTarget(changes[SERVICE_TARGET_KEY].newValue);
    if (nextTarget !== serviceTarget) {
      serviceTarget = nextTarget;
      BASES = serviceBases(serviceTarget);
      elements["service-target"].value = serviceTarget;
      session = sessionForTarget(session, serviceTarget);
      downloads = {}; browserDownloads = {};
      render();
      void chrome.storage.session.set({ activePopupSession: session });
    }
    return;
  }
  if (areaName === "local" && changes[ASSISTANT_FEATURE_KEY]) {
    featureMode = normalizeAssistantFeature(changes[ASSISTANT_FEATURE_KEY].newValue);
    render();
    return;
  }
  if (areaName !== "session" || !changes.activePopupSession?.newValue) return;
  const next = changes.activePopupSession.newValue;
  if (next.rawText !== session?.rawText || next.sourceUrl !== session?.sourceUrl) downloads = {};
  session = sessionForTarget(next, serviceTarget);
  render();
  void inspectVideos();
});
const permission = await chrome.permissions.contains({ permissions: ["webRequest"], origins: ["<all_urls>"] });
elements["enable-video"].hidden = permission;
render();
await inspectVideos();
