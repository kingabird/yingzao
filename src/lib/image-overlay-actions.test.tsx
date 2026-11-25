import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import ImageOverlayActions, { ImageOverlayAction } from "../app/components/image-overlay-actions";

test("image overlay actions render an accessible group with safe button defaults", () => {
  const markup = renderToStaticMarkup(
    <ImageOverlayActions label="动作图片操作">
      <ImageOverlayAction aria-label="设为主要参考"><span>主</span></ImageOverlayAction>
      <ImageOverlayAction aria-label="删除图片" disabled tone="danger"><span>删</span></ImageOverlayAction>
    </ImageOverlayActions>,
  );

  assert.match(markup, /role="group"/);
  assert.match(markup, /aria-label="动作图片操作"/);
  assert.equal((markup.match(/type="button"/g) || []).length, 2);
  assert.match(markup, /disabled=""/);
});

test("image overlay actions preserve download-link semantics", () => {
  const markup = renderToStaticMarkup(
    <ImageOverlayActions>
      <ImageOverlayAction aria-label="下载图片" as="a" download href="/image/file"><span>下</span></ImageOverlayAction>
    </ImageOverlayActions>,
  );

  assert.match(markup, /role="group"/);
  assert.match(markup, /href="\/image\/file"/);
  assert.match(markup, /download=""/);
});
