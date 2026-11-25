import assert from "node:assert/strict";
import test from "node:test";

type DialogActionsModule = {
  runArchiveStatusMutation?: <Result>(request: () => Promise<Result>, closeConfirmation: () => void) => Promise<Result>;
  runReferenceDeleteMutation?: <Result, Target>(options: {
    request: () => Promise<Result>;
    returnFocusRef: { current: Target | null };
    successFocusTarget: Target | null;
  }) => Promise<Result>;
};

async function loadDialogActions(): Promise<DialogActionsModule> {
  try {
    return await import("./digital-asset-dialog-actions") as DialogActionsModule;
  } catch {
    return {};
  }
}

test("reference deletion retargets focus only after success and preserves the delete trigger after failure", async () => {
  const { runReferenceDeleteMutation } = await loadDialogActions();
  assert.equal(typeof runReferenceDeleteMutation, "function");
  const deleteButton = { name: "delete" };
  const uploadButton = { name: "upload" };
  const successRef = { current: deleteButton };

  const result = await runReferenceDeleteMutation?.({
    request: async () => "deleted",
    returnFocusRef: successRef,
    successFocusTarget: uploadButton,
  });
  assert.equal(result, "deleted");
  assert.equal(successRef.current, uploadButton);

  const failureRef = { current: deleteButton };
  await assert.rejects(runReferenceDeleteMutation?.({
    request: async () => { throw new Error("delete failed"); },
    returnFocusRef: failureRef,
    successFocusTarget: uploadButton,
  }) as Promise<unknown>, /delete failed/);
  assert.equal(failureRef.current, deleteButton);
});

test("archive confirmation closes after a failed request so the page error and retry button are exposed", async () => {
  const { runArchiveStatusMutation } = await loadDialogActions();
  assert.equal(typeof runArchiveStatusMutation, "function");
  let confirmationOpen = true;

  await assert.rejects(runArchiveStatusMutation?.(
    async () => { throw new Error("archive failed"); },
    () => { confirmationOpen = false; },
  ) as Promise<unknown>, /archive failed/);

  assert.equal(confirmationOpen, false);
});
