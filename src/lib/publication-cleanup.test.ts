import assert from "node:assert/strict";
import test from "node:test";

test("publication cleanup runs immediately and schedules another run every 24 hours", async () => {
  const cleanupModule = await import("./publication-cleanup").catch(() => ({}));
  const start = Reflect.get(cleanupModule, "startPublicationCleanupScheduler");
  assert.equal(typeof start, "function");

  let runs = 0;
  let scheduled: (() => void) | undefined;
  let interval = 0;
  let unrefCount = 0;
  const timer = start({
    cleanup: async () => { runs += 1; },
    schedule: (callback: () => void, milliseconds: number) => {
      scheduled = callback;
      interval = milliseconds;
      return { unref: () => { unrefCount += 1; } };
    },
  });

  await timer.initialRun;
  assert.equal(runs, 1);
  assert.equal(interval, 24 * 60 * 60 * 1000);
  assert.equal(unrefCount, 1);
  assert.ok(scheduled);
  scheduled();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(runs, 2);
});
