(() => {
  if (globalThis.__yingzaoXiaohongshuPublisherStarted) return;
  globalThis.__yingzaoXiaohongshuPublisherStarted = true;

  const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));
  const visible = (element) => Boolean(element && element.getClientRects().length && getComputedStyle(element).visibility !== "hidden");

  function statusSurface() {
    let host = document.getElementById("yingzao-xiaohongshu-status");
    if (host) return host.shadowRoot;
    host = document.createElement("div");
    host.id = "yingzao-xiaohongshu-status";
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

  async function waitFor(find, timeout = 60000) {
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

  function textControl(label) {
    return [...document.querySelectorAll("button,[role=button]")].find((element) => visible(element) && element.textContent?.trim().includes(label));
  }

  function setFieldValue(element, value) {
    element.focus();
    if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
      const prototype = element instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
      if (setter) setter.call(element, value);
      else element.value = value;
    } else {
      const formatter = globalThis.YingzaoXiaohongshuEditorFormat;
      if (!formatter) throw new Error("小红书正文格式化组件未加载");
      formatter.replaceContent(element, value);
    }
    element.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true, inputType: "insertText", data: value }));
    element.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
    element.blur();
  }

  async function downloadPublicationImages(publication) {
    const files = [];
    for (const image of publication.payload.images) {
      const response = await chrome.runtime.sendMessage({ type: "xiaohongshu-publication-image", imageId: image.id });
      if (!response?.ok) throw new Error(response?.error || `无法读取第 ${image.sequence} 张发布图片`);
      const bytes = Uint8Array.from(atob(response.base64), (character) => character.charCodeAt(0));
      files.push(new File([bytes], image.fileName, { type: image.mimeType, lastModified: Date.now() }));
    }
    return files;
  }

  async function uploadImages(files) {
    if (!files.length) return;
    const input = await waitFor(() => document.querySelector(
      'input[type="file"][accept*="image"],input[type="file"].upload-input,input[type="file"]',
    ));
    if (!(input instanceof HTMLInputElement)) throw new Error("没有找到小红书图片上传入口");
    const transfer = new DataTransfer();
    files.forEach((file) => transfer.items.add(file));
    input.files = transfer.files;
    input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    input.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
  }

  async function prepareLongFormEditor() {
    const createButton = await waitFor(() => textControl("新的创作"), 12000);
    if (createButton) {
      createButton.click();
      await sleep(500);
    }
  }

  async function fillPublication(publication) {
    if (location.pathname.includes("login")) throw new Error("小红书尚未登录，请登录后回到映造重新发起");
    if (publication.mode === "long-form") await prepareLongFormEditor();
    if (publication.mode === "image") {
      showStatus("working", "映造正在上传图片", `共 ${publication.payload.images.length} 张，请保持页面打开。`);
      await uploadImages(await downloadPublicationImages(publication));
    }

    showStatus("working", "映造正在填充文案", "正在写入标题和正文…");
    const title = await waitFor(() => findVisible([
      'input[placeholder*="标题"]',
      'textarea[placeholder*="标题"]',
      'input[data-testid*="title"]',
      '.d-input input',
    ]));
    if (!title) throw new Error("没有找到小红书标题输入框，页面结构可能已更新");
    setFieldValue(title, publication.payload.title);

    const body = await waitFor(() => findVisible([
      'textarea[placeholder*="正文"]',
      'textarea[placeholder*="描述"]',
      '[contenteditable="true"][data-placeholder*="正文"]',
      '[contenteditable="true"][data-placeholder*="描述"]',
      '.ql-editor[contenteditable="true"]',
      '.ProseMirror[contenteditable="true"]',
    ]));
    if (!body) throw new Error("没有找到小红书正文输入框，页面结构可能已更新");
    setFieldValue(body, publication.payload.text);
  }

  async function report(state, error = "") {
    const response = await chrome.runtime.sendMessage({ type: "xiaohongshu-publisher-status", state, error });
    if (response && response.ok === false) throw new Error(response.error || "无法更新映造发布状态");
  }

  void (async () => {
    const response = await chrome.runtime.sendMessage({ type: "xiaohongshu-publisher-ready" });
    if (!response?.ok) {
      if (response?.error) showStatus("error", "映造连接失败", response.error);
      return;
    }
    try {
      await report("filling");
      await fillPublication(response.publication);
      await report("awaiting-confirmation");
      showStatus("success", "已填充，等待检查", "请检查图片、标题和正文，然后在小红书页面手动发布。映造不会自动点击发布。 ");
    } catch (error) {
      const message = error instanceof Error ? error.message : "自动填充失败";
      await report("failed", message).catch(() => undefined);
      showStatus("error", "自动填充失败", message);
    }
  })();
})();
