import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("shared dialog owns the native snap track styles", async () => {
  const css = await readFile("src/app/components/image-preview-dialog.module.css", "utf8");

  assert.match(css, /:global\(\.native-image-carousel\) \{[^}]*display: flex/);
  assert.match(css, /:global\(\.native-image-carousel\) \{[^}]*scroll-snap-type: x mandatory/);
  assert.match(css, /:global\(\.native-image-carousel-slide\) \{[^}]*flex: 0 0 100%/);
});
