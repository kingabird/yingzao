// Read only the currently rendered search cards. No scroll, request replay or ID-derived dates.
// Selectors follow OpenCLI 1.8.7's visible-page adapter, with explicit pause detection.
export const XHS_READ_SCRIPT = String.raw`(async () => {
  const visible = element => Boolean(element && element.getBoundingClientRect().width > 0 && element.getBoundingClientRect().height > 0 && getComputedStyle(element).visibility !== "hidden" && getComputedStyle(element).display !== "none");
  const clean = element => (element?.textContent || "").replace(/\s+/g, " ").trim();
  const inspect = () => {
    const body = document.body?.innerText || "";
    if (/安全验证|访问过于频繁|访问频繁|操作频繁|请求频繁|安全限制|访问链接异常|完成验证|滑动验证/.test(body) || /website-login\/error|error_code=300017|error_code=300031/.test(location.href)) return { status: "restricted", message: "页面出现访问限制或验证要求，已暂停" };
    if (/登录后查看搜索结果/.test(body) || [...document.querySelectorAll('input[name="xhs-pc-web-phone"]')].some(visible)) return { status: "login-required", message: "请先在连接的浏览器中登录小红书" };
    const cards = new Set(document.querySelectorAll("section.note-item"));
    if (!cards.size) for (const anchor of document.querySelectorAll('a[href*="/search_result/"], a[href*="/explore/"]')) { const section = anchor.closest("section"); if (section) cards.add(section); }
    const rows = [];
    const seen = new Set();
    for (const card of cards) {
      if (!visible(card) || card.classList.contains("query-note-item")) continue;
      const candidates = [];
      for (const anchor of card.querySelectorAll('a[href*="/search_result/"], a[href*="/explore/"]')) {
        let url;
        try { url = new URL(anchor.getAttribute("href"), location.href); } catch { continue; }
        const match = url.pathname.match(/^\/(?:explore|search_result)\/([a-f0-9]{24})\/?$/i);
        if (url.protocol === "https:" && url.hostname === "www.xiaohongshu.com" && !url.username && !url.password && match) candidates.push({ anchor, url, id: match[1] });
      }
      const first = candidates[0];
      if (!first || seen.has(first.id)) continue;
      // A hidden unsigned /explore anchor can precede the actual signed cover link.
      // CSS selector order does not express preference: querySelector picks DOM order.
      const { anchor, url, id } = candidates.find(item => item.id === first.id && item.url.searchParams.get("xsec_token")?.trim()) || first;
      const title = clean(card.querySelector(".title, .note-title, .footer .title span")) || clean(anchor.querySelector("span"));
      if (!title) continue;
      const likes = clean(card.querySelector(".like-wrapper .count, .like-count, .count"));
      const date = clean(card.querySelector(".author-wrapper .time, .author .time, .date"));
      rows.push({ id, title, author: clean(card.querySelector("a.author .name, .author-name, .nick-name, .name")), likes: /^\d/.test(likes) ? likes : null, publishedText: date || null, url: url.href });
      seen.add(id);
      if (rows.length === 5) break;
    }
    return rows.length ? { status: "completed", rows, searchUrl: location.href } : null;
  };
  let result = inspect();
  if (!result) result = await new Promise(resolve => {
    const observer = new MutationObserver(() => { const next = inspect(); if (next) { clearTimeout(timer); observer.disconnect(); resolve(next); } });
    const timer = setTimeout(() => { observer.disconnect(); resolve({ status: "failed", message: "页面未出现可读取结果；本轮未滚动或重试" }); }, 12000);
    observer.observe(document.body, { childList: true, subtree: true });
  });
  return JSON.stringify(result);
})()`;
