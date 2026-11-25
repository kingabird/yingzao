import assert from "node:assert/strict";
import test from "node:test";
import { commandMatchesService, parseServiceRecord } from "./service-state.mjs";

test("parseServiceRecord accepts a valid local service record", () => {
  assert.deepEqual(parseServiceRecord(JSON.stringify({
    service: "yingzao-local-service-v1",
    pid: 321,
    port: 3000,
    startedAt: "2026-08-02T00:00:00.000Z",
  })), {
    service: "yingzao-local-service-v1",
    pid: 321,
    port: 3000,
    startedAt: "2026-08-02T00:00:00.000Z",
  });
});

test("parseServiceRecord rejects stale or foreign records", () => {
  assert.equal(parseServiceRecord("not json"), null);
  assert.equal(parseServiceRecord(JSON.stringify({ service: "other", pid: 321, port: 3000 })), null);
  assert.equal(parseServiceRecord(JSON.stringify({ service: "yingzao-local-service-v1", pid: -1, port: 3000 })), null);
});

test("commandMatchesService only accepts the Yingzao host command", () => {
  const manager = "/project/scripts/service-manager.mjs";

  assert.equal(commandMatchesService(`/usr/bin/node ${manager} __host`, manager), true);
  assert.equal(commandMatchesService("next-server (v16.2.12)", manager), false);
  assert.equal(commandMatchesService(`/usr/bin/node ${manager} status`, manager), false);
});
