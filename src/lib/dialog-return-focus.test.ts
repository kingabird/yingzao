import assert from "node:assert/strict";
import test from "node:test";
import { createDialogReturnTargetResolver } from "./dialog-return-focus";

test("dialog return target resolves the latest explicit ref when the dialog closes", () => {
  const openingActiveElement = { id: "opening-active-element" };
  const removedDeleteButton = { id: "removed-delete-button" };
  const stableUploadButton = { id: "stable-upload-button" };
  const returnFocusRef: { current: typeof openingActiveElement | null } = { current: removedDeleteButton };

  const resolveReturnTarget = createDialogReturnTargetResolver(returnFocusRef, openingActiveElement);
  returnFocusRef.current = stableUploadButton;

  assert.equal(resolveReturnTarget(), stableUploadButton);
});

test("dialog return target falls back to the opening active element when no explicit target remains", () => {
  const openingActiveElement = { id: "opening-active-element" };
  const returnFocusRef: { current: typeof openingActiveElement | null } = { current: { id: "initial-explicit-target" } };

  const resolveReturnTarget = createDialogReturnTargetResolver(returnFocusRef, openingActiveElement);
  returnFocusRef.current = null;

  assert.equal(resolveReturnTarget(), openingActiveElement);
  assert.equal(createDialogReturnTargetResolver(undefined, openingActiveElement)(), openingActiveElement);
});
