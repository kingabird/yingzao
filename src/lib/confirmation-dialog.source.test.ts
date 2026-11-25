import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

test("neutral confirmation styling changes its eyebrow away from the danger color", async () => {
  const styles = await readFile("src/app/components/confirmation-dialog.module.css", "utf8");

  assert.match(styles, /\.content\.neutral :global\(\.eyebrow\)\{[^}]*color:var\(--neutral-fg\)/);
});
