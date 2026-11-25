type CurrentRef<T> = {
  readonly current: T | null;
};

export function createDialogReturnTargetResolver<T>(
  returnFocusRef: CurrentRef<T> | undefined,
  fallbackTarget: T | null,
) {
  return () => returnFocusRef?.current ?? fallbackTarget;
}
