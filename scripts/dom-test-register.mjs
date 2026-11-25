import Module from "node:module";
import { JSDOM } from "jsdom";

Module._extensions[".css"] = (module) => {
  module.exports = new Proxy({}, {
    get: (_target, property) => property === "__esModule" ? false : typeof property === "string" ? property : undefined,
  });
};

const dom = new JSDOM("<!doctype html><html><body></body></html>", {
  pretendToBeVisual: true,
  url: "http://localhost/",
});

for (const key of [
  "DocumentFragment",
  "Element",
  "Event",
  "HTMLElement",
  "KeyboardEvent",
  "MouseEvent",
  "Node",
  "PointerEvent",
]) {
  if (key in dom.window) Object.defineProperty(globalThis, key, { configurable: true, value: dom.window[key] });
}

Object.defineProperties(globalThis, {
  document: { configurable: true, value: dom.window.document },
  getComputedStyle: { configurable: true, value: dom.window.getComputedStyle.bind(dom.window) },
  IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true, writable: true },
  navigator: { configurable: true, value: dom.window.navigator },
  self: { configurable: true, value: dom.window },
  window: { configurable: true, value: dom.window },
});

if (!("scrollIntoView" in dom.window.HTMLElement.prototype)) {
  dom.window.HTMLElement.prototype.scrollIntoView = () => {};
}
