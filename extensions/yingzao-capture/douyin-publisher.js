(() => {
  if (globalThis.__yingzaoDouyinPublisherStarted) return;
  globalThis.__yingzaoDouyinPublisherStarted = true;

  const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));
  const visible = (element) => Boolean(element && element.getClientRects().length && getComputedStyle(element).visibility !== "hidden");

  function statusSurface() {
    let host = document.getElementById("yingzao-douyin-status");
    if (host) return host.shadowRoot;
    host = document.createElement("div");
    host.id = "yingzao-douyin-status";
    host.style.cssText = "position:fixed;z-index:2147483647;right:20px;bottom:20px";
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = `<style>.panel{box-sizing:border-box;width:min(360px,calc(100vw - 40px));padding:14px 16px;border:1px solid rgba(216,90,50,.55);border-radius:10px;color:#f2f0ea;background:#191c22;box-shadow:0 18px 48px rgba(0,0,0,.36);font:13px/1.6 Inter,"PingFang SC",system-ui,sans-serif}.panel[data-state="success"]{border-color:rgba(66,191,164,.7)}.panel[data-state="error"]{border-color:rgba(232,93,93,.75)}strong{display:block;margin-bottom:3px;font-size:14px}p{margin:0;color:#b5bcc2}</style><div class="panel"><strong>映造正在填充</strong><p>正在连接文章发布任务…</p></div>`;
    document.documentElement.append(host);
    return root;
  }

  function showStatus(state, title, message) {
    const panel = statusSurface().querySelector(".panel");
    panel.dataset.state = state;
    panel.querySelector("strong").textContent = title;
    panel.querySelector("p").textContent = message;
  }

  async function waitFor(find, timeout = 90000) {
    const startedAt = Date.now();
    while (Date.now() - startedAt < timeout) {
      const result = find();
      if (result) return result;
      await sleep(250);
    }
    return undefined;
  }

  function findVisible(selectors) {
    for (const selector of selectors) {
      const element = [...document.querySelectorAll(selector)].find(visible);
      if (element) return element;
    }
    return undefined;
  }

  function activateImageTab() {
    const tab = [...document.querySelectorAll("button,[role=button],div,span")]
      .find((element) => visible(element) && element.textContent?.trim() === "发布图文");
    if (!tab) return false;
    tab.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window }));
    return true;
  }

  function setFieldValue(element, value) {
    element.focus();
    if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
      const prototype = element instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
      if (setter) setter.call(element, value);
      else element.value = value;
    } else {
      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(element);
      selection.removeAllRanges();
      selection.addRange(range);
      if (!document.execCommand("insertText", false, value)) element.textContent = value;
      selection.removeAllRanges();
    }
    element.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true, inputType: "insertText", data: value }));
    element.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
    element.blur();
  }

  async function downloadPublicationImages(publication) {
    const files = [];
    for (const image of publication.payload.images) {
      const response = await chrome.runtime.sendMessage({ type: "douyin-publication-image", imageId: image.id });
      if (!response?.ok) throw new Error(response?.error || `无法读取第 ${image.sequence} 张发布图片`);
      const bytes = Uint8Array.from(atob(response.base64), (character) => character.charCodeAt(0));
      files.push(new File([bytes], image.fileName, { type: image.mimeType, lastModified: Date.now() }));
    }
    return files;
  }

  async function uploadImages(files) {
    activateImageTab();
    const input = await waitFor(() => [...document.querySelectorAll('input[type="file"][accept*="image"]')]
      .find((element) => element instanceof HTMLInputElement));
    if (!(input instanceof HTMLInputElement)) throw new Error("没有找到抖音图文上传入口，页面结构可能已更新");
    const transfer = new DataTransfer();
    files.forEach((file) => transfer.items.add(file));
    input.files = transfer.files;
    input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    input.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
  }

  async function fillPublication(publication) {
    if (location.pathname.includes("login")) throw new Error("抖音尚未登录，请登录后回到映造重新发起");
    showStatus("working", "映造正在上传图片", `共 ${publication.payload.images.length} 张，请保持页面打开。`);
    await uploadImages(await downloadPublicationImages(publication));

    showStatus("working", "映造正在填充文案", "正在等待图片处理并写入标题和正文…");
    const title = await waitFor(() => findVisible([
      'input[placeholder*="作品标题"]',
      'input[placeholder*="标题"]',
      'textarea[placeholder*="作品标题"]',
      'textarea[placeholder*="标题"]',
    ]), 120000);
    if (!title) throw new Error("没有找到抖音标题输入框，图片可能仍在处理或页面结构已更新");
    setFieldValue(title, publication.payload.title);

    const body = await waitFor(() => findVisible([
      'textarea[placeholder*="作品描述"]',
      'textarea[placeholder*="简介"]',
      '[contenteditable="true"][data-placeholder*="作品描述"]',
      '[contenteditable="true"][data-placeholder*="简介"]',
      '.public-DraftEditor-content[contenteditable="true"]',
      '.zone-container [contenteditable="true"]',
      '[contenteditable="true"]',
    ]));
    if (!body) throw new Error("没有找到抖音正文输入框，页面结构可能已更新");
    setFieldValue(body, publication.payload.text);
  }

  async function report(state, error = "") {
    const response = await chrome.runtime.sendMessage({ type: "douyin-publisher-status", state, error });
    if (response && response.ok === false) throw new Error(response.error || "无法更新映造发布状态");
  }

  void (async () => {
    const response = await chrome.runtime.sendMessage({ type: "douyin-publisher-ready" });
    if (!response?.ok) {
      if (response?.error) showStatus("error", "映造连接失败", response.error);
      return;
    }
    try {
      await report("filling");
      await fillPublication(response.publication);
      await report("awaiting-confirmation");
      showStatus("success", "已填充，等待检查", "请检查图片、标题和正文，然后在抖音页面手动发布。映造不会自动点击发布。");
    } catch (error) {
      const message = error instanceof Error ? error.message : "自动填充失败";
      await report("failed", message).catch(() => undefined);
      showStatus("error", "自动填充失败", message);
    }
  })();
})();
