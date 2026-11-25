import assert from "node:assert/strict";
import test from "node:test";
import { getVideoProject, VIDEO_PROJECTS } from "./videos";

test("video list exposes stable ids and progress", () => {
  assert.deepEqual(VIDEO_PROJECTS.map((video) => video.id), [
    "why-sky-is-blue", "song-landscape-day", "city-migratory-birds",
  ]);
  assert.equal(VIDEO_PROJECTS.every((video) => video.progress >= 0 && video.progress <= 100), true);
  assert.equal(VIDEO_PROJECTS.every((video) => !Number.isNaN(Date.parse(video.updatedAt))), true);
  assert.equal(VIDEO_PROJECTS.every((video) => video.updatedLabel.length > 0), true);
});

test("video detail lookup returns undefined for an unknown id", () => {
  assert.equal(getVideoProject("missing"), undefined);
  assert.equal(getVideoProject("why-sky-is-blue")?.title, "为什么天空是蓝色");
});
