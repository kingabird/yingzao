import assert from "node:assert/strict";
import test from "node:test";
import { parseCaptureInboxResponse } from "./capture-inbox";

test("capture inbox accepts a pre-job API response during a rolling local service update", () => {
  assert.deepEqual(parseCaptureInboxResponse({ captures: [] }), { captures: [], organizationJobs: [], formatImportJobs: [] });
});

test("capture inbox restores format imports separately from Codex organize jobs", () => {
  const formatImport = {
    id: "format-job-1",
    captureId: "capture-1",
    workflow: "format-import" as const,
    stage: "extracting" as const,
    status: "running" as const,
    promptId: "",
    partial: false,
    error: "",
    createdAt: "2026-08-05T00:00:00.000Z",
    updatedAt: "2026-08-05T00:00:00.000Z",
    workerId: "worker-1",
    model: "gpt-5.6-terra" as const,
    reasoningEffort: "medium" as const,
  };

  assert.deepEqual(parseCaptureInboxResponse({ captures: [], organizationJobs: [formatImport] }), {
    captures: [],
    organizationJobs: [],
    formatImportJobs: [formatImport],
  });
});
