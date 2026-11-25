import {
  applySourceAssetFolderMigration,
  planSourceAssetFolderMigration,
  verifySourceAssetFolderMigration,
} from "../src/lib/source-asset-folder-migration";

async function main() {
  const args = new Set(process.argv.slice(2));
  if (args.has("--verify")) {
    const result = await verifySourceAssetFolderMigration();
    process.stdout.write(`${JSON.stringify({ ok: result.ok, runId: result.manifest.runId, errors: result.errors, summary: result.manifest.summary }, null, 2)}\n`);
    if (!result.ok) process.exitCode = 1;
    return;
  }
  if (args.has("--dry-run")) {
    const plan = await planSourceAssetFolderMigration();
    process.stdout.write(`${JSON.stringify({
      copied: plan.entries.filter((entry) => entry.disposition === "copy").length,
      existing: plan.entries.filter((entry) => entry.disposition === "existing").length,
      missing: plan.missing.length,
      missingAssets: plan.missing,
    }, null, 2)}\n`);
    return;
  }
  const manifest = await applySourceAssetFolderMigration();
  process.stdout.write(`${JSON.stringify({ runId: manifest.runId, summary: manifest.summary }, null, 2)}\n`);
}

void main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.stack || error.message : String(error)}\n`);
  process.exitCode = 1;
});
