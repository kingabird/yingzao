import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { runInNewContext } from "node:vm";
import { XHS_READ_SCRIPT } from "./topic-radar-xhs-dom";

const originalBounds = window.HTMLElement.prototype.getBoundingClientRect;
afterEach(() => { document.body.innerHTML = ""; Object.defineProperty(document.body, "innerText", { configurable: true, value: "" }); window.HTMLElement.prototype.getBoundingClientRect = originalBounds; });
async function extract(bodyText = "") {
  Object.defineProperty(document.body, "innerText", { configurable: true, value: bodyText });
  window.HTMLElement.prototype.getBoundingClientRect = () => ({ width: 100, height: 100 }) as DOMRect;
  return JSON.parse(await runInNewContext(XHS_READ_SCRIPT, { document, getComputedStyle, location: new URL("https://www.xiaohongshu.com/search_result/?keyword=AI写真"), URL, MutationObserver: window.MutationObserver, setTimeout, clearTimeout }));
}
function card(index: number) {
  const id = index.toString(16).padStart(24, "0");
  return `<section class="note-item"><a class="cover mask" href="/explore/${id}"></a><div class="title">黑白穿搭 ${index}</div><div class="author-wrapper"><a class="author"><span class="name">作者</span></a><span class="time">08-18</span></div><div class="like-wrapper"><span class="count">赞</span></div></section>`;
}
test("visible card extraction caps at five, deduplicates and preserves unknown dates and likes", async () => {
  document.body.innerHTML = card(1) + card(1) + [2, 3, 4, 5, 6].map(card).join("");
  const result = await extract();
  assert.equal(result.status, "completed");
  assert.equal(result.rows.length, 5);
  assert.equal(result.rows[0].likes, null);
  assert.equal(result.rows[0].publishedText, "08-18");
});
test("visible login and restriction take priority over stale search cards; hidden login does not", async () => {
  document.body.innerHTML = card(1) + '<input name="xhs-pc-web-phone" style="display:none">';
  assert.equal((await extract()).status, "completed");
  document.querySelector("input")!.style.display = "block";
  assert.equal((await extract()).status, "login-required");
  assert.equal((await extract("访问过于频繁")).status, "restricted");
});

test("signed note link wins over an earlier unsigned anchor and retains all query parameters", async () => {
  const id = "000000000000000000000001";
  const signed = `/search_result/${id}?xsec_token=test%2Bvalue%3D&xsec_source=pc_search`;
  document.body.innerHTML = card(1).replace("</section>", `<a class="cover mask" href="${signed}">封面</a></section>`);
  const result = await extract();
  assert.equal(result.rows[0].url, `https://www.xiaohongshu.com${signed}`);
  assert.equal(result.rows[0].id, id);
});

test("a signed link to a different note or foreign host cannot replace the card source", async () => {
  document.body.innerHTML = card(1).replace("</section>", '<a href="/explore/000000000000000000000002?xsec_token=other">其他笔记</a><a href="https://evil.test/explore/000000000000000000000001?xsec_token=bad">外站</a></section>');
  const result = await extract();
  assert.equal(result.rows[0].url, "https://www.xiaohongshu.com/explore/000000000000000000000001");
});
