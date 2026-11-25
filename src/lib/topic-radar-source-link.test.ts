import assert from "node:assert/strict";
import { test } from "node:test";
import { radarSourceLink } from "./topic-radar-source-link";

test("unsigned historical notes open a clearly identified title search", () => {
  for (const suffix of ["", "?xsec_token=", "?xsec_token=%20&xsec_source=pc_search"]) {
    const link = radarSourceLink(`https://www.xiaohongshu.com/explore/6a83e8c3000000002402fa0d${suffix}`, "建筑 × 黑白 & 穿搭");
    assert.equal(link.searchFallback, true);
    assert.equal(new URL(link.href).pathname, "/search_result/");
    assert.equal(new URL(link.href).searchParams.get("keyword"), "建筑 × 黑白 & 穿搭");
  }
});
test("complete signed links and other sources are retained byte-for-byte", () => {
  for (const url of ["https://www.xiaohongshu.com/search_result/6a83e8c3000000002402fa0d?xsec_token=a%2Bb%3D&xsec_source=pc_search", "https://example.com/article", "https://www.xiaohongshu.com/search_result/?keyword=AI写真"]) {
    assert.deepEqual(radarSourceLink(url, "来源"), { href: url, searchFallback: false });
  }
});
