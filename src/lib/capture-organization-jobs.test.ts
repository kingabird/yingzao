import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createCaptureOrganizationScheduler } from "./capture-organization-jobs";
import { defaultCodexOrganizerOptions } from "./codex-organizer-options";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => { resolve = resolvePromise; });
  return { promise, resolve };
}

async function fixture() {
  const directory = await mkdtemp(join(tmpdir(), "yingzao-capture-jobs-"));
  return { directory, filePath: join(directory, "jobs.json") };
}

async function waitFor(condition: () => boolean | Promise<boolean>) {
  const deadline = Date.now() + 1000;
  while (Date.now() < deadline) {
    if (await condition()) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error("等待整理任务状态超时");
}

test("schedules at most three capture organizations concurrently and keeps queued progress", async () => {
  const storage = await fixture();
  const gates = [deferred<void>(), deferred<void>(), deferred<void>(), deferred<void>()];
  let active = 0;
  let peak = 0;
  const scheduler = createCaptureOrganizationScheduler({
    storagePath: storage.filePath,
    run: async (captureId) => {
      active += 1;
      peak = Math.max(peak, active);
      await gates[Number(captureId)].promise;
      active -= 1;
      return { promptId: `prompt-${captureId}` };
    },
  });

  try {
    await Promise.all(["0", "1", "2", "3"].map((captureId) => scheduler.enqueue(captureId)));
    await waitFor(async () => peak === 3 && (await scheduler.list()).some((job) => job.status === "queued"));

    assert.equal(peak, 3);
    assert.equal((await scheduler.list()).filter((job) => job.status === "queued").length, 1);

    gates[0].resolve();
    gates[1].resolve();
    gates[2].resolve();
    gates[3].resolve();
    await waitFor(async () => (await scheduler.list()).every((job) => job.status === "succeeded"));

    assert.deepEqual((await scheduler.list()).map((job) => job.status), ["succeeded", "succeeded", "succeeded", "succeeded"]);
  } finally {
    await rm(storage.directory, { recursive: true, force: true });
  }
});

test("returns the existing active job and records cancellation", async () => {
  const storage = await fixture();
  const gate = deferred<void>();
  const finished = deferred<void>();
  const scheduler = createCaptureOrganizationScheduler({
    storagePath: storage.filePath,
    run: async (_captureId, signal) => {
      try {
        await Promise.race([
          gate.promise,
          new Promise<void>((_resolve, reject) => signal.addEventListener("abort", () => reject(new DOMException("cancelled", "AbortError")), { once: true })),
        ]);
        return { promptId: "prompt-1" };
      } finally {
        finished.resolve();
      }
    },
  });

  try {
    const first = await scheduler.enqueue("capture-1");
    const second = await scheduler.enqueue("capture-1");
    assert.equal(second.id, first.id);

    await scheduler.cancel("capture-1");
    await waitFor(async () => (await scheduler.list())[0]?.status === "cancelled");
    await finished.promise;

    assert.equal((await scheduler.list())[0]?.status, "cancelled");
  } finally {
    gate.resolve();
    await rm(storage.directory, { recursive: true, force: true });
  }
});

test("capture job keeps the selected model and reasoning effort for its worker", async () => {
  const storage = await fixture();
  let received: unknown;
  const scheduler = createCaptureOrganizationScheduler({
    storagePath: storage.filePath,
    run: async (...args) => {
      received = args[2];
      return { promptId: "prompt-1" };
    },
  });

  try {
    const job = await scheduler.enqueue("capture-1", { model: "gpt-5.6-sol", reasoningEffort: "high" });
    await waitFor(async () => (await scheduler.list()).find((item) => item.id === job.id)?.status === "succeeded");

    assert.deepEqual(received, { model: "gpt-5.6-sol", reasoningEffort: "high" });
    assert.deepEqual((await scheduler.list()).find((item) => item.id === job.id && item.model === "gpt-5.6-sol") && { model: job.model, reasoningEffort: job.reasoningEffort }, { model: "gpt-5.6-sol", reasoningEffort: "high" });
    assert.deepEqual(defaultCodexOrganizerOptions, { model: "gpt-5.6-terra", reasoningEffort: "medium" });
  } finally {
    await rm(storage.directory, { recursive: true, force: true });
  }
});

test("format import jobs remain distinct from Codex organize jobs", async () => {
  const storage = await fixture();
  const scheduler = createCaptureOrganizationScheduler({
    storagePath: storage.filePath,
    run: async () => ({ promptId: "prompt-1" }),
  });

  try {
    const enqueueFormatImport = scheduler.enqueue as unknown as (captureId: string, options: typeof defaultCodexOrganizerOptions, workflow: "format-import") => ReturnType<typeof scheduler.enqueue>;
    const job = await enqueueFormatImport("capture-1", defaultCodexOrganizerOptions, "format-import");
    await waitFor(async () => (await scheduler.list()).find((item) => item.id === job.id)?.status === "succeeded");
    assert.equal((job as typeof job & { workflow?: string }).workflow, "format-import");
  } finally {
    await rm(storage.directory, { recursive: true, force: true });
  }
});
