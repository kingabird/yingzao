export async function runReferenceDeleteMutation<Result, Target>({ request, returnFocusRef, successFocusTarget }: {
  request: () => Promise<Result>;
  returnFocusRef: { current: Target | null };
  successFocusTarget: Target | null;
}) {
  const originalFocusTarget = returnFocusRef.current;
  try {
    const result = await request();
    returnFocusRef.current = successFocusTarget;
    return result;
  } catch (cause) {
    returnFocusRef.current = originalFocusTarget;
    throw cause;
  }
}

export async function runArchiveStatusMutation<Result>(request: () => Promise<Result>, closeConfirmation: () => void) {
  try {
    return await request();
  } finally {
    closeConfirmation();
  }
}
