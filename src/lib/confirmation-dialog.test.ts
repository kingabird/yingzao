import assert from "node:assert/strict";
import test from "node:test";
import { canDismissConfirmationDialog, getConfirmationDialogPresentation } from "./confirmation-dialog";

test("confirmation dialog allows escape routes until its destructive action is pending", () => {
  assert.equal(canDismissConfirmationDialog(false), true);
  assert.equal(canDismissConfirmationDialog(true), false);
});

test("confirmation dialog distinguishes neutral confirmations from destructive confirmations", () => {
  assert.deepEqual(getConfirmationDialogPresentation("neutral"), {
    confirmClassName: "neutral",
    eyebrow: "CONFIRM ACTION",
    icon: "neutral",
  });
});
