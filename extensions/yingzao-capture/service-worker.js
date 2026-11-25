import { SERVICE_TARGET_KEY, normalizeServiceTarget, serviceBases } from "./service-target.mjs";
import { buildSelectionCapture, selectionTextWithLineBreaks } from "./capture-payload.mjs";
import { applySelectionToSession } from "./capture-session.mjs";
import { ASSISTANT_FEATURE_KEY } from "./assistant-mode.mjs";
import { actionBehaviorForDisplayMode, DISPLAY_MODE_KEY, normalizeDisplayMode } from "./display-mode.mjs";
import { classifyObservedMedia, groupVideoCandidates, scanPageMedia } from "./media-discovery.mjs";
import { buildXiaohongshuPublishUrl, normalizeXiaohongshuPublishCommand } from "./xiaohongshu-publish.mjs";
import { buildDouyinPublishUrl, normalizeDouyinPublishCommand } from "./douyin-publish.mjs";
import { readPublicationImage } from "./publication-image.mjs";

const QUEUE_KEY = "pendingCaptures";
const ACTIVE_SESSION_KEY = "activePopupSession";
const XIAOHONGSHU_SESSION_KEY = "activeXiaohongshuPublication";
const DOUYIN_SESSION_KEY = "activeDouyinPublication";
let flushInProgress;
let observationRegistered = false;
let activeDisplayMode = "popup";

async function publicationRequest(command, pathname, init = {}) {
  const response = await fetch(`${command.localBase}${pathname}`, {
    ...init,
    credentials: "include",
    headers: {
      ...(init.headers || {}),
      authorization: `Bearer ${command.handoffToken}`,
    },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || `映造返回 ${response.status}`);
  return body;
}

async function publicationHandoff(command) {
  return publicationRequest(command, `/api/${command.publicationSource === "pose" ? "pose-publications" : "article-publications"}/${encodeURIComponent(command.publicationId)}/handoff`);
}

async function updatePublicationState(command, state, error = "") {
  return publicationRequest(command, `/api/${command.publicationSource === "pose" ? "pose-publications" : "article-publications"}/${encodeURIComponent(command.publicationId)}/events`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ state, error }),
  });
}

async function openXiaohongshuPublication(rawCommand) {
  const command = normalizeXiaohongshuPublishCommand(rawCommand);
  if (!command) throw new Error("小红书发布任务无效");
  try {
    const publication = await publicationHandoff(command);
    await updatePublicationState(command, "opening");
    const tab = await chrome.tabs.create({ url: "about:blank", active: true });
    const session = { ...command, tabId: tab.id, mode: publication.mode };
    await chrome.storage.session.set({ [XIAOHONGSHU_SESSION_KEY]: session });
    await chrome.tabs.update(tab.id, { url: buildXiaohongshuPublishUrl(publication.mode) });
    return { publicationId: publication.id, tabId: tab.id };
  } catch (error) {
    const message = error instanceof Error ? error.message : "无法打开小红书";
    await updatePublicationState(command, "failed", message).catch(() => undefined);
    throw error;
  }
}

async function activeXiaohongshuSession(sender) {
  const stored = await chrome.storage.session.get(XIAOHONGSHU_SESSION_KEY);
  const session = stored[XIAOHONGSHU_SESSION_KEY];
  if (!session || !sender.tab?.id || session.tabId !== sender.tab.id) return undefined;
  if (!String(sender.url || sender.tab.url || "").startsWith("https://creator.xiaohongshu.com/")) return undefined;
  return session;
}

async function openDouyinPublication(rawCommand) {
  const command = normalizeDouyinPublishCommand(rawCommand);
  if (!command) throw new Error("抖音发布任务无效");
  try {
    const publication = await publicationHandoff(command);
    if (publication.platform !== "douyin" || publication.mode !== "image") throw new Error("抖音图文发布任务无效");
    await updatePublicationState(command, "opening");
    const tab = await chrome.tabs.create({ url: "about:blank", active: true });
    const session = { ...command, tabId: tab.id, mode: publication.mode };
    await chrome.storage.session.set({ [DOUYIN_SESSION_KEY]: session });
    await chrome.tabs.update(tab.id, { url: buildDouyinPublishUrl() });
    return { publicationId: publication.id, tabId: tab.id };
  } catch (error) {
    const message = error instanceof Error ? error.message : "无法打开抖音";
    await updatePublicationState(command, "failed", message).catch(() => undefined);
    throw error;
  }
}

async function activeDouyinSession(sender) {
  const stored = await chrome.storage.session.get(DOUYIN_SESSION_KEY);
  const session = stored[DOUYIN_SESSION_KEY];
  if (!session || !sender.tab?.id || session.tabId !== sender.tab.id) return undefined;
  if (!String(sender.url || sender.tab.url || "").startsWith("https://creator.douyin.com/")) return undefined;
  return session;
}

async function applyActionDisplayMode(mode) {
  const behavior = actionBehaviorForDisplayMode(mode);
  await chrome.action.setPopup({ popup: behavior.popup });
  await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: behavior.openPanelOnActionClick });
}

async function synchronizeActionDisplayMode() {
  const stored = await chrome.storage.local.get(DISPLAY_MODE_KEY);
  activeDisplayMode = normalizeDisplayMode(stored[DISPLAY_MODE_KEY]);
  await applyActionDisplayMode(activeDisplayMode);
}

void synchronizeActionDisplayMode();

function setBadge(text, color) {
  chrome.action.setBadgeBackgroundColor({ color });
  chrome.action.setBadgeText({ text });
  if (text === "✓") setTimeout(() => chrome.action.setBadgeText({ text: "" }), 1800);
}

async function postCapture(capture, target = "local") {
  let lastError;
  for (const base of serviceBases(target)) {
    const endpoint = `${base}/api/captures`;
    try {
      const response = await fetch(endpoint, { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify(capture) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || `映造返回 ${response.status}`);
      return body;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error("无法连接映造");
}

async function pendingCaptures() {
  const stored = await chrome.storage.local.get(QUEUE_KEY);
  return Array.isArray(stored[QUEUE_KEY]) ? stored[QUEUE_KEY] : [];
}

async function flushQueue() {
  if (flushInProgress) return flushInProgress;
  flushInProgress = (async () => {
    const queue = await pendingCaptures();
    if (!queue.length) return true;
    const remaining = [];
    for (const capture of queue) {
      try { await postCapture(capture); } catch { remaining.push(capture); }
    }
    await chrome.storage.local.set({ [QUEUE_KEY]: remaining });
    setBadge(remaining.length ? String(Math.min(remaining.length, 99)) : "✓", remaining.length ? "#b66a43" : "#2f9d80");
    return remaining.length === 0;
  })().finally(() => { flushInProgress = undefined; });
  return flushInProgress;
}

async function observedForTab(tabId) {
  const key = `observedMedia:${tabId}`;
  const stored = await chrome.storage.session.get(key);
  const cutoff = Date.now() - 60 * 60 * 1000;
  return (Array.isArray(stored[key]) ? stored[key] : []).filter((item) => item.observedAt >= cutoff);
}

async function recordObservedMedia(details) {
  let candidate = classifyObservedMedia(details);
  if (candidate?.groupKey?.startsWith("youtube:tab-") && candidate.tabId >= 0) {
    const currentTab = await chrome.tabs.get(candidate.tabId).catch(() => undefined);
    if (currentTab?.url) candidate = classifyObservedMedia({ ...details, documentUrl: currentTab.url });
  }
  if (!candidate || candidate.tabId < 0) return;
  const key = `observedMedia:${candidate.tabId}`;
  const current = await observedForTab(candidate.tabId);
  if (!current.some((item) => item.url === candidate.url)) current.push(candidate);
  await chrome.storage.session.set({ [key]: current.slice(-200) });
}

function registerMediaObservation() {
  if (observationRegistered || !chrome.webRequest?.onBeforeRequest) return false;
  chrome.webRequest.onBeforeRequest.addListener((details) => { void recordObservedMedia(details); }, { urls: ["<all_urls>"], types: ["media", "xmlhttprequest", "other"] });
  observationRegistered = true;
  return true;
}

registerMediaObservation();

async function openPopup(tab) {
  try {
    if (tab?.windowId === undefined) await chrome.action.openPopup();
    else await chrome.action.openPopup({ windowId: tab.windowId });
    return true;
  } catch {
    setBadge("打开", "#b66a43");
    return false;
  }
}

async function openCaptureSurfaceFromUserGesture(tab, requestedMode = activeDisplayMode) {
  if (requestedMode === "sidepanel" && tab?.windowId !== undefined) {
    try {
      await chrome.sidePanel.open({ windowId: tab.windowId });
      return true;
    } catch {
      setBadge("打开", "#b66a43");
      return false;
    }
  }
  return openPopup(tab);
}

async function selectedTextForTab(tab, fallback = "") {
  if (!tab?.id) return fallback;
  try {
    const [{ result } = {}] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: selectionTextWithLineBreaks });
    return typeof result === "string" && result.trim() ? result : fallback;
  } catch {
    return fallback;
  }
}

async function captureSelectionWithMedia(info, tab, requestedMode = activeDisplayMode) {
  const featureUpdate = chrome.storage.local.set({ [ASSISTANT_FEATURE_KEY]: "prompt" });
  const surfaceOpening = openCaptureSurfaceFromUserGesture(tab || {}, requestedMode);
  const selectedText = await selectedTextForTab(tab, info.selectionText);
  const payload = buildSelectionCapture(selectedText, info.pageUrl, tab?.url);
  let error = "";
  let discovered = { images: [], videos: [] };
  if (tab?.id) {
    try {
      const [{ result } = {}] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: scanPageMedia });
      if (result) discovered = result;
      await installSelectionWatcher(tab.id);
    } catch { error ||= "无法读取当前网页的媒体"; }
  }
  const observed = tab?.id ? await observedForTab(tab.id) : [];
  const session = {
    serviceTarget: normalizeServiceTarget((await chrome.storage.local.get(SERVICE_TARGET_KEY))[SERVICE_TARGET_KEY]),
    tabId: tab?.id,
    rawText: payload.rawText,
    sourceUrl: payload.sourceUrl,
    capture: undefined,
    pendingCapture: payload,
    images: discovered.images || [],
    imageLimit: 4,
    videoGroups: groupVideoCandidates([...(discovered.videos || []), ...observed], Number.MAX_SAFE_INTEGER),
    expandedVideos: false,
    error,
  };
  await featureUpdate;
  await chrome.storage.session.set({ [ACTIVE_SESSION_KEY]: session });
  await surfaceOpening;
}

async function openVideoDownloadWithMedia(info, tab, requestedMode = activeDisplayMode) {
  const featureUpdate = chrome.storage.local.set({ [ASSISTANT_FEATURE_KEY]: "video-download" });
  const surfaceOpening = openCaptureSurfaceFromUserGesture(tab || {}, requestedMode);
  let error = "";
  let discovered = { videos: [] };
  if (tab?.id) {
    try {
      const [{ result } = {}] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: scanPageMedia });
      if (result) discovered = result;
    } catch { error = "无法读取当前网页的视频"; }
  }
  const observed = tab?.id ? await observedForTab(tab.id) : [];
  const explicitUrl = typeof info?.srcUrl === "string" ? info.srcUrl : "";
  const explicit = /\.m3u8(?:$|\?)/i.test(explicitUrl)
    ? [{ url: explicitUrl, kind: "hls" }]
    : /\.(?:mp4|webm)(?:$|\?)/i.test(explicitUrl)
      ? [{ url: explicitUrl, kind: "direct" }]
      : [];
  const session = {
    serviceTarget: normalizeServiceTarget((await chrome.storage.local.get(SERVICE_TARGET_KEY))[SERVICE_TARGET_KEY]),
    tabId: tab?.id,
    rawText: "",
    sourceUrl: info?.pageUrl || tab?.url || "",
    capture: undefined,
    pendingCapture: undefined,
    images: [],
    videoGroups: groupVideoCandidates([...(discovered.videos || []), ...observed, ...explicit], Number.MAX_SAFE_INTEGER),
    expandedVideos: false,
    error,
  };
  await featureUpdate;
  await chrome.storage.session.set({ [ACTIVE_SESSION_KEY]: session });
  await surfaceOpening;
}

async function installSelectionWatcher(tabId) {
  await chrome.scripting.executeScript({
    target: { tabId },
    func: () => {
      const marker = "__yingzaoSelectionWatcher";
      const previous = globalThis[marker];
      if (previous?.handler) document.removeEventListener("selectionchange", previous.handler);
      if (previous?.timer) clearTimeout(previous.timer);

      let lastSelection = window.getSelection()?.toString().trim() || "";
      let timer;
      const handler = () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          const selectionText = window.getSelection()?.toString().trim() || "";
          if (!selectionText || selectionText === lastSelection) return;
          lastSelection = selectionText;
          chrome.runtime.sendMessage({ type: "selection-changed", selectionText }, () => void chrome.runtime.lastError);
        }, 180);
      };
      globalThis[marker] = { handler, timer };
      document.addEventListener("selectionchange", handler);
    },
  });
}

async function saveActiveSession() {
  const stored = await chrome.storage.session.get(ACTIVE_SESSION_KEY);
  const session = stored[ACTIVE_SESSION_KEY];
  if (session?.capture?.id) return session.capture;
  if (!session?.pendingCapture?.rawText) throw new Error("没有可保存的提示词");
  const capture = await postCapture(session.pendingCapture, session.serviceTarget);
  setBadge("✓", "#2f9d80");
  const updated = { ...session, capture, pendingCapture: undefined, error: "" };
  await chrome.storage.session.set({ [ACTIVE_SESSION_KEY]: updated });
  return capture;
}

function installContextMenus(mode = activeDisplayMode) {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: "yingzao-assistant", title: "映造助手", contexts: ["all"] });
    chrome.contextMenus.create({ id: `extract-prompt-${mode}`, parentId: "yingzao-assistant", title: "提取提示词", contexts: ["selection"] });
    chrome.contextMenus.create({ id: `download-video-${mode}`, parentId: "yingzao-assistant", title: "下载视频", contexts: ["all"] });
  });
}

chrome.runtime.onInstalled.addListener(() => {
  void chrome.storage.local.get(DISPLAY_MODE_KEY).then((stored) => {
    activeDisplayMode = normalizeDisplayMode(stored[DISPLAY_MODE_KEY]);
    installContextMenus(activeDisplayMode);
  });
  chrome.alarms.create("retry-captures", { periodInMinutes: 1 });
  void flushQueue();
});

chrome.runtime.onStartup.addListener(() => { void flushQueue(); });
chrome.alarms.onAlarm.addListener((alarm) => { if (alarm.name === "retry-captures") void flushQueue(); });
chrome.tabs.onRemoved.addListener((tabId) => { void chrome.storage.session.remove(`observedMedia:${tabId}`); });
chrome.tabs.onUpdated?.addListener((tabId, changes) => { if (changes.url) void chrome.storage.session.remove(`observedMedia:${tabId}`); });
chrome.permissions.onAdded.addListener(() => { registerMediaObservation(); });
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "local" && changes[DISPLAY_MODE_KEY]) {
    activeDisplayMode = normalizeDisplayMode(changes[DISPLAY_MODE_KEY].newValue);
    installContextMenus(activeDisplayMode);
  }
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  const menuId = String(info.menuItemId);
  const requestedMode = menuId.endsWith("-sidepanel") ? "sidepanel" : "popup";
  if (menuId.startsWith("extract-prompt-")) void captureSelectionWithMedia(info, tab, requestedMode);
  else if (menuId.startsWith("download-video-")) void openVideoDownloadWithMedia(info, tab, requestedMode);
});

chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command !== "capture-selection" || !tab?.id) return;
  try {
    const [{ result = "" } = {}] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => window.getSelection()?.toString().trim() || "" });
    if (!result) return setBadge("选字", "#b66a43");
    await captureSelectionWithMedia({ selectionText: result, pageUrl: tab.url }, tab);
  } catch { setBadge("!", "#b66a43"); }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "xiaohongshu-publication-image" || message?.type === "douyin-publication-image") {
    const getSession = message.type === "xiaohongshu-publication-image" ? activeXiaohongshuSession : activeDouyinSession;
    void getSession(_sender).then(async (session) => {
      if (!session || typeof message.imageId !== "string") throw new Error("发布图片请求无效");
      sendResponse({ ok: true, base64: await readPublicationImage(session, message.imageId) });
    }).catch((error) => sendResponse({ ok: false, error: error instanceof Error ? error.message : "无法读取发布图片" }));
    return true;
  }
  if (message?.type === "prepare-xiaohongshu-publication") {
    void openXiaohongshuPublication(message)
      .then((result) => sendResponse({ ok: true, ...result }))
      .catch((error) => sendResponse({ ok: false, error: error instanceof Error ? error.message : "无法打开小红书" }));
    return true;
  }
  if (message?.type === "prepare-douyin-publication") {
    void openDouyinPublication(message)
      .then((result) => sendResponse({ ok: true, ...result }))
      .catch((error) => sendResponse({ ok: false, error: error instanceof Error ? error.message : "无法打开抖音" }));
    return true;
  }
  if (message?.type === "xiaohongshu-publisher-ready") {
    void activeXiaohongshuSession(_sender)
      .then(async (session) => {
        if (!session) return sendResponse({ ignored: true });
        const publication = await publicationHandoff(session);
        sendResponse({ ok: true, publication, command: session });
      })
      .catch((error) => sendResponse({ ok: false, error: error instanceof Error ? error.message : "无法读取发布任务" }));
    return true;
  }
  if (message?.type === "xiaohongshu-publisher-status") {
    void activeXiaohongshuSession(_sender)
      .then(async (session) => {
        if (!session) return sendResponse({ ignored: true });
        const publication = await updatePublicationState(session, message.state, message.error || "");
        sendResponse({ ok: true, publication });
      })
      .catch((error) => sendResponse({ ok: false, error: error instanceof Error ? error.message : "无法更新发布状态" }));
    return true;
  }
  if (message?.type === "douyin-publisher-ready") {
    void activeDouyinSession(_sender)
      .then(async (session) => {
        if (!session) return sendResponse({ ignored: true });
        const publication = await publicationHandoff(session);
        sendResponse({ ok: true, publication, command: session });
      })
      .catch((error) => sendResponse({ ok: false, error: error instanceof Error ? error.message : "无法读取发布任务" }));
    return true;
  }
  if (message?.type === "douyin-publisher-status") {
    void activeDouyinSession(_sender)
      .then(async (session) => {
        if (!session) return sendResponse({ ignored: true });
        const publication = await updatePublicationState(session, message.state, message.error || "");
        sendResponse({ ok: true, publication });
      })
      .catch((error) => sendResponse({ ok: false, error: error instanceof Error ? error.message : "无法更新发布状态" }));
    return true;
  }
  if (message?.type === "enable-media-observation") {
    sendResponse({ ok: registerMediaObservation() || observationRegistered });
    return false;
  }
  if (message?.type === "save-popup-capture") {
    void saveActiveSession()
      .then((capture) => sendResponse({ capture }))
      .catch((error) => sendResponse({ error: error instanceof Error ? error.message : "保存失败" }));
    return true;
  }
  if (message?.type === "selection-changed") {
    void (async () => {
      const tab = _sender.tab;
      if (!tab?.id || !message.selectionText) return sendResponse({ ignored: true });
      const stored = await chrome.storage.session.get(ACTIVE_SESSION_KEY);
      const current = stored[ACTIVE_SESSION_KEY];
      if (current?.tabId !== tab.id) return sendResponse({ ignored: true });
      const selectedText = await selectedTextForTab(tab, message.selectionText);
      const payload = buildSelectionCapture(selectedText, tab.url, tab.url);
      const updated = applySelectionToSession(current, payload);
      if (updated !== current) await chrome.storage.session.set({ [ACTIVE_SESSION_KEY]: updated });
      sendResponse({ updated: updated !== current });
    })().catch(() => sendResponse({ error: "无法刷新选中文字" }));
    return true;
  }
  return false;
});
