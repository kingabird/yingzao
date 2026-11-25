import assert from "node:assert/strict";
import { test } from "node:test";
import { createBrowserId } from "./browser-id";

test("browser IDs use native UUIDs with their crypto receiver", t => {
  const crypto = { randomUUID() { assert.equal(this, crypto); return "native-uuid"; } };
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "crypto")!;
  t.after(() => Object.defineProperty(globalThis, "crypto", descriptor));
  Object.defineProperty(globalThis, "crypto", { configurable: true, value: crypto });
  assert.equal(createBrowserId(), "native-uuid");
});

test("HTTP fallback produces distinct UUID v4 IDs without randomUUID", t => {
  const originalCrypto = globalThis.crypto;
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "crypto")!;
  t.after(() => Object.defineProperty(globalThis, "crypto", descriptor));
  Object.defineProperty(globalThis, "crypto", { configurable: true, value: {
    getRandomValues: originalCrypto.getRandomValues.bind(originalCrypto),
  } });
  const ids = Array.from({ length: 100 }, () => createBrowserId());
  for (const id of ids) assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(new Set(ids).size, ids.length);
});
