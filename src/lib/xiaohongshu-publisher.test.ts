import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import {
  buildXiaohongshuPublishUrl,
  normalizeXiaohongshuPublishCommand,
} from "../../extensions/yingzao-capture/xiaohongshu-publish.mjs";
import {
  buildDouyinPublishUrl,
  normalizeDouyinPublishCommand,
} from "../../extensions/yingzao-capture/douyin-publish.mjs";

test("builds official creator routes for image notes and long-form articles", () => {
  assert.equal(
    buildXiaohongshuPublishUrl("image"),
    "https://creator.xiaohongshu.com/publish/publish?source=official&from=tab_switch&target=image",
  );
  assert.equal(
    buildXiaohongshuPublishUrl("long-form"),
    "https://creator.xiaohongshu.com/publish/publish?source=official&from=tab_switch&target=article",
  );
});

test("accepts only configured publication origins", () => {
  assert.deepEqual(normalizeXiaohongshuPublishCommand({
    publicationId: "publication-a",
    handoffToken: "secret-token",
    localBase: "http://127.0.0.1:3000",
  }), {
    publicationId: "publication-a",
    handoffToken: "secret-token",
    localBase: "http://127.0.0.1:3000",
  });
  assert.equal(normalizeXiaohongshuPublishCommand({
    publicationId: "publication-a",
    handoffToken: "secret-token",
    localBase: "https://attacker.test",
  }), undefined);
  assert.equal(normalizeXiaohongshuPublishCommand({ publicationId: "publication-a", handoffToken: "fixture", localBase: "https://studio.example.org" }), undefined);
  assert.equal(normalizeDouyinPublishCommand({ publicationId: "publication-a", handoffToken: "fixture", localBase: "https://studio.example.org" }), undefined);
  assert.equal(normalizeDouyinPublishCommand({ publicationId: "publication-a", handoffToken: "fixture", localBase: "https://studio.example.org.attacker.test" }), undefined);
  assert.equal(normalizeXiaohongshuPublishCommand({
    publicationId: "../publication-a",
    handoffToken: "secret-token",
    localBase: "http://localhost:3000",
  }), undefined);
});

test("builds and validates Douyin image publication handoffs", () => {
  assert.equal(buildDouyinPublishUrl(), "https://creator.douyin.com/creator-micro/content/upload");
  assert.deepEqual(normalizeDouyinPublishCommand({
    publicationId: "publication-douyin",
    handoffToken: "secret-token",
    localBase: "http://127.0.0.1:3000",
  }), {
    publicationId: "publication-douyin",
    handoffToken: "secret-token",
    localBase: "http://127.0.0.1:3000",
  });
  assert.equal(normalizeDouyinPublishCommand({
    publicationId: "../publication-douyin",
    handoffToken: "secret-token",
    localBase: "http://localhost:3000",
  }), undefined);
});

test("extension declares only Xiaohongshu and Douyin publishers without publishing automatically", async () => {
  const [manifestText, worker, bridge, publisher, douyinPublisher] = await Promise.all([
    readFile("extensions/yingzao-capture/manifest.json", "utf8"),
    readFile("extensions/yingzao-capture/service-worker.js", "utf8"),
    readFile("extensions/yingzao-capture/yingzao-publish-bridge.js", "utf8"),
    readFile("extensions/yingzao-capture/xiaohongshu-publisher.js", "utf8"),
    readFile("extensions/yingzao-capture/douyin-publisher.js", "utf8"),
  ]);
  const manifest = JSON.parse(manifestText);
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
  assert.ok(!manifest.host_permissions.includes("https://studio.example.org/*"));
  assert.ok(manifest.host_permissions.includes("https://creator.xiaohongshu.com/*"));
  assert.ok(manifest.host_permissions.includes("https://creator.douyin.com/*"));
  assert.deepEqual(manifest.content_scripts.map((item: { js: string[] }) => item.js), [
    ["yingzao-publish-bridge.js"],
    ["xiaohongshu-editor-format.js", "xiaohongshu-publisher.js"],
    ["douyin-publisher.js"],
  ]);
  assert.match(worker, /prepare-xiaohongshu-publication/);
  assert.match(worker, /xiaohongshu-publisher-ready/);
  assert.match(worker, /xiaohongshu-publisher-status/);
  assert.ok(worker.indexOf("chrome.storage.session.set({ [XIAOHONGSHU_SESSION_KEY]") < worker.indexOf("chrome.tabs.update(tab.id"));
  assert.match(bridge, /YINGZAO_XHS_PREPARE/);
  assert.match(bridge, /YINGZAO_XHS_BRIDGE_ACK/);
  assert.match(bridge, /YINGZAO_DOUYIN_PREPARE/);
  assert.match(bridge, /YINGZAO_DOUYIN_BRIDGE_ACK/);
  assert.match(publisher, /new DataTransfer\(\)/);
  assert.match(publisher, /awaiting-confirmation/);
  assert.doesNotMatch(publisher, /发布[^\n]{0,80}\.click\(/);
  assert.match(douyinPublisher, /new DataTransfer\(\)/);
  assert.match(douyinPublisher, /awaiting-confirmation/);
  assert.doesNotMatch(douyinPublisher, /发布[^\n]{0,80}\.click\(/);
});

test("formats contenteditable copy as paragraphs instead of collapsible plain text", async () => {
  const source = await readFile("extensions/yingzao-capture/xiaohongshu-editor-format.js", "utf8");
  const createdElements: Array<{ tagName: string; textContent: string; children: unknown[]; append(...children: unknown[]): void }> = [];
  const document = {
    createElement(tagName: string) {
      const element = {
        tagName,
        textContent: "",
        children: [] as unknown[],
        append(...children: unknown[]) {
          this.children.push(...children);
        },
      };
      createdElements.push(element);
      return element;
    },
  };
  const target = {
    children: [] as unknown[],
    replaceChildren(...children: unknown[]) {
      this.children = children;
    },
  };
  const context = vm.createContext({ document });
  vm.runInContext(source, context);
  Object.assign(context, {
    target,
    text: "第一段\n\n第二段",
  });
  vm.runInContext("YingzaoXiaohongshuEditorFormat.replaceContent(target, text)", context);

  assert.deepEqual(
    target.children.map((child) => {
      const element = child as { tagName: string; textContent: string; children: Array<{ tagName: string }> };
      return {
        tagName: element.tagName,
        textContent: element.textContent,
        childTags: element.children.map((item) => item.tagName),
      };
    }),
    [
      { tagName: "p", textContent: "第一段", childTags: [] },
      { tagName: "p", textContent: "", childTags: ["br"] },
      { tagName: "p", textContent: "第二段", childTags: [] },
    ],
  );
  assert.equal(createdElements.length, 4);
});
