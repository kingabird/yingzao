import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { getWeeklyReview, readWeeklyReviews } from "./weekly-reviews";

const validReview = (week: string, title = `${week} 回顾`) => `---
week: ${week}
title: ${title}
generated_at: 2026-07-31T10:00:00+08:00
coverage: Codex 本地任务记录
status: verified
summary: 完成一项经过核验的工作
highlights: 归档模块 | 生产验证
next_action: 补充下一项验证
---

## 已完成

- 完成一项工作
`;

async function makeFixture() {
  const directory = await mkdtemp(join(tmpdir(), "yingzao-weekly-reviews-"));
  const reviewsPath = join(directory, "weekly-reviews");
  await mkdir(reviewsPath);
  return { directory, reviewsPath };
}

test("readWeeklyReviews sorts valid weekly Markdown and isolates invalid files", async () => {
  const fixture = await makeFixture();
  try {
    await writeFile(join(fixture.reviewsPath, "2026-W30.md"), validReview("2026-W30"), "utf8");
    await writeFile(join(fixture.reviewsPath, "2026-W31.md"), validReview("2026-W31"), "utf8");
    await writeFile(join(fixture.reviewsPath, "2026-W29.md"), validReview("2026-W28"), "utf8");
    await writeFile(join(fixture.reviewsPath, "notes.txt"), "ignored", "utf8");

    const result = await readWeeklyReviews(fixture.reviewsPath);

    assert.deepEqual(result.reviews.map((review) => review.week), ["2026-W31", "2026-W30"]);
    assert.deepEqual(result.invalidFiles, ["2026-W29.md"]);
  } finally {
    await rm(fixture.directory, { recursive: true, force: true });
  }
});

test("readWeeklyReviews treats a missing directory as an empty archive", async () => {
  const fixture = await makeFixture();
  try {
    const result = await readWeeklyReviews(join(fixture.directory, "missing"));
    assert.deepEqual(result, { reviews: [], invalidFiles: [] });
  } finally {
    await rm(fixture.directory, { recursive: true, force: true });
  }
});

test("getWeeklyReview reads one valid review and rejects invalid week values", async () => {
  const fixture = await makeFixture();
  try {
    await writeFile(join(fixture.reviewsPath, "2026-W31.md"), validReview("2026-W31", "本周回顾"), "utf8");

    const review = await getWeeklyReview("2026-W31", fixture.reviewsPath);

    assert.equal(review?.title, "本周回顾");
    assert.equal(review?.summary, "完成一项经过核验的工作");
    assert.deepEqual(review?.highlights, ["归档模块", "生产验证"]);
    assert.equal(review?.nextAction, "补充下一项验证");
    assert.match(review?.body ?? "", /完成一项工作/);
    await assert.rejects(() => getWeeklyReview("2026-W99", fixture.reviewsPath), /周次格式无效/);
  } finally {
    await rm(fixture.directory, { recursive: true, force: true });
  }
});

test("readWeeklyReviews isolates a review without its display summary fields", async () => {
  const fixture = await makeFixture();
  try {
    await writeFile(join(fixture.reviewsPath, "2026-W31.md"), validReview("2026-W31").replace("summary: 完成一项经过核验的工作\nhighlights: 归档模块 | 生产验证\nnext_action: 补充下一项验证\n", ""), "utf8");

    const result = await readWeeklyReviews(fixture.reviewsPath);

    assert.deepEqual(result, { reviews: [], invalidFiles: ["2026-W31.md"] });
  } finally {
    await rm(fixture.directory, { recursive: true, force: true });
  }
});
