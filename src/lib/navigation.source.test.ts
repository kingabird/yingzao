import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { isFocusRoute, isNavigationActive, NAV_ITEMS } from "./navigation";

test("a category stays active on its detail routes", () => {
  assert.equal(isNavigationActive("/prompts", "/prompts/sky-scattering-01"), true);
  assert.equal(isNavigationActive("/digital-assets", "/digital-assets/luo-yi"), true);
  assert.equal(isNavigationActive("/", "/videos"), false);
});

test("the app frame exposes a skip link and an explicit mobile navigation menu", async () => {
  const frame = await readFile("src/app/components/app-frame.tsx", "utf8");
  assert.match(frame, /href="#global-main-content">跳到主要内容/);
  assert.match(frame, /className="global-mobile-navigation"/);
  assert.match(frame, /aria-label="移动端全局导航"/);
  assert.match(frame, /tabIndex=\{-1\}/);
});
