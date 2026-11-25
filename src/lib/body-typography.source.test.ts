import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

const root = process.cwd();
const styleFiles = [
  "src/app/globals.css",
  "src/app/home.css",
  "src/app/section-list.css",
  "src/app/digital-assets/digital-assets.css",
  "src/app/digital-assets/save-as-digital-asset-dialog.module.css",
  "src/app/prompts/prompts.css",
  "src/app/videos/videos.css",
  "src/app/weekly-reviews/weekly-reviews.css",
  "src/app/components/confirmation-dialog.module.css",
];

test("reading copy uses the shared 14px body type scale", async () => {
  const globalStyles = await readFile(path.join(root, "src/app/globals.css"), "utf8");
  assert.match(globalStyles, /--body-font-size:14px/);

  for (const file of styleFiles) {
    const styles = await readFile(path.join(root, file), "utf8");
    assert.match(styles, /font-size:\s*var\(--body-font-size\)/, file);
  }
});
