import { readFile } from "node:fs/promises";
import { publishRadarReport } from "../src/lib/topic-radar";
import { readXhsState } from "../src/lib/topic-radar-xhs";
import { xhsRadarBatch } from "../src/lib/topic-radar-batch";
import { record } from "../src/lib/topic-radar-schema";

async function main() {
  const [path, flag, batchId, ...extra] = process.argv.slice(2);
  if (!path || (flag !== undefined && (flag !== "--xhs-batch" || !batchId)) || extra.length) throw new Error("用法：npx tsx scripts/import-topic-radar.ts <简报.json> [--xhs-batch <批次编号>]");
  const input = record(JSON.parse(await readFile(path, "utf8")));
  if (batchId) {
    if (input.batch !== undefined) throw new Error("简报已包含采集批次，不能覆盖");
    input.batch = xhsRadarBatch(await readXhsState(), batchId);
  }
  const report = await publishRadarReport(input);
  console.log(`已校验并写入选题简报：${report.id}（${report.topics.length} 个选题）`);
}
main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });
