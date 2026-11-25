import { readFile } from "node:fs/promises";
import { collectXhs, importXhsSnapshot, migrateXhsSchedule, readXhsState, resumeXhsAfterReview } from "../src/lib/topic-radar-xhs";
import { xhsBatchIds, xhsRadarBatch } from "../src/lib/topic-radar-batch";
import { isOwnRadarSource } from "../src/lib/topic-radar-exclusions";

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === "--batches") {
    const state = await readXhsState();
    console.log(JSON.stringify(xhsBatchIds(state).map((id) => {
      const batch = xhsRadarBatch(state, id);
      return { id, queries: batch.queries.map((query) => {
        const excludedCount = query.samples.filter(isOwnRadarSource).length;
        return { keyword: query.keyword, observedAt: query.observedAt, count: query.samples.length, excludedCount, eligibleCount: query.samples.length - excludedCount };
      }) };
    }), null, 2));
    return;
  }
  let result;
  if (!args.length) result = await collectXhs();
  else if (args.length === 1 && args[0] === "--scheduled") result = await collectXhs({ scheduled: true });
  else if (args.length === 2 && args[0] === "--interval-seconds") result = await collectXhs({ intervalSeconds: Number(args[1]) });
  else if (args.length === 1 && args[0] === "--status") result = await readXhsState();
  else if (args.length === 1 && args[0] === "--migrate-schedule") result = await migrateXhsSchedule();
  else if (args.length === 1 && args[0] === "--resume-after-review") result = await resumeXhsAfterReview();
  else if (args.length === 2 && args[0] === "--import-initial-snapshot") result = await importXhsSnapshot(JSON.parse(await readFile(args[1], "utf8")));
  else throw new Error("用法：node --import tsx scripts/collect-topic-radar-xhs.ts [--scheduled | --status | --batches | --migrate-schedule | --interval-seconds <30–300> | --resume-after-review | --import-initial-snapshot <文件>]");
  console.log(JSON.stringify(result, null, 2));
  const state = "state" in result ? result.state : result;
  if (["login-required", "restricted", "failed", "running"].includes(state.status)) process.exitCode = 1;
}
main().catch((error) => { console.error(error instanceof Error ? error.message : "采集失败"); process.exitCode = 1; });
