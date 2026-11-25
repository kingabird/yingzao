export class AssetRevisionConflictError extends Error {
  constructor() {
    super("这条资料已被其他操作更新，当前编辑内容已保留。请复制需要保留的修改，重新打开最新资料后再保存。");
  }
}

export class AssetRevisionValidationError extends Error {}

export function assertAssetRevision(current: number, expected: unknown) {
  // Older automation clients can omit the revision; interactive editors always send it.
  if (expected === undefined) return;
  if (!Number.isSafeInteger(expected) || Number(expected) < 1) throw new AssetRevisionValidationError("资料修订号必须是正整数");
  if (current !== expected) throw new AssetRevisionConflictError();
}
