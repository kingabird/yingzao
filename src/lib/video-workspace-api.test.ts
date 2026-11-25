import assert from "node:assert/strict";
import test from "node:test";
import type { VideoProject } from "./video-projects";
import { deleteVideoFrame, getVideoPromptPackage, saveVideoProject, uploadVideoFrame } from "./video-workspace-api";

type FetchCall = { input: RequestInfo | URL; init?: RequestInit };
function recordingFetcher(response: Response, calls: FetchCall[]) {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ input, init });
    return response.clone();
  }) as typeof fetch;
}

test("video workspace saves project JSON through an encoded path", async () => {
  const calls: FetchCall[] = [];
  const payload = { title: "项目", versionId: "version-1" };
  await saveVideoProject("project / 1", payload, recordingFetcher(Response.json({ id: "project / 1" }), calls));

  assert.equal(calls[0]?.input, "/api/video-projects/project%20%2F%201");
  assert.equal(calls[0]?.init?.method, "PUT");
  assert.deepEqual(calls[0]?.init?.headers, { "content-type": "application/json" });
  assert.equal(calls[0]?.init?.body, JSON.stringify(payload));
});

test("frame upload leaves multipart boundaries to the browser and carries version identity", async () => {
  const calls: FetchCall[] = [];
  const file = new File(["image"], "frame.png", { type: "image/png" });
  await uploadVideoFrame("project / 1", "shot / 1", file, "version / 1", recordingFetcher(Response.json({ project: {} }), calls));

  assert.equal(calls[0]?.input, "/api/video-projects/project%20%2F%201/shots/shot%20%2F%201/frames");
  assert.equal(calls[0]?.init?.headers, undefined);
  assert.ok(calls[0]?.init?.body instanceof FormData);
  assert.equal((calls[0]?.init?.body as FormData).get("file"), file);
  assert.equal((calls[0]?.init?.body as FormData).get("versionId"), "version / 1");
});

test("frame deletion and prompt-package reads encode every identifier and version query", async () => {
  const calls: FetchCall[] = [];
  const fetcher = recordingFetcher(Response.json({ project: {} as VideoProject }), calls);

  await deleteVideoFrame("project / 1", "shot / 1", "frame / 1", "version / 1", fetcher);
  await getVideoPromptPackage("project / 1", "version / 1", fetcher);

  assert.equal(calls[0]?.input, "/api/video-projects/project%20%2F%201/shots/shot%20%2F%201/frames/frame%20%2F%201?version=version%20%2F%201");
  assert.equal(calls[0]?.init?.method, "DELETE");
  assert.equal(calls[1]?.input, "/api/video-projects/project%20%2F%201/prompt-package?version=version%20%2F%201");
  assert.deepEqual(calls[1]?.init, { cache: "no-store" });
});
