import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("digital asset detail supplies the Codex picker with actions and responsive entry chrome", async () => {
  const [detail, page, styles] = await Promise.all([
    readFile("src/app/digital-assets/[slug]/digital-asset-detail-client.tsx", "utf8"),
    readFile("src/app/digital-assets/[slug]/page.tsx", "utf8"),
    readFile("src/app/digital-assets/digital-assets.css", "utf8"),
  ]);
  assert.match(detail, /asset-reference-codex-trigger/);
  assert.match(detail, /<DigitalAssetCodexDialog/);
  assert.match(page, /listPoseAssets\(\)/);
  assert.match(page, /listDigitalAssets\(\)/);
  assert.match(detail, /outfits=\{outfits\}/);
  assert.match(styles, /\.asset-codex-reference-options label\[data-selected="true"\]/);
  assert.match(styles, /\.asset-codex-mode/);
  assert.match(styles, /\.asset-codex-pickers\[data-mode="fixed-outfit"\]/);
  assert.match(styles, /@media \(max-width: 460px\)[\s\S]*\.asset-codex-reference-options/);
});
