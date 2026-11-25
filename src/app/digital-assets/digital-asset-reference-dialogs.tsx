"use client";

import { type RefObject } from "react";
import ConfirmationDialog from "@/app/components/confirmation-dialog";

type DeleteDialogProps = {
  label: string | null;
  onCancel: () => void;
  onConfirm: () => void;
  pending: boolean;
  returnFocusRef: RefObject<HTMLElement | null>;
};

export function DigitalAssetReferenceDeleteDialog({ label, onCancel, onConfirm, pending, returnFocusRef }: DeleteDialogProps) {
  return <ConfirmationDialog confirmLabel="删除图片" description="只会删除数字资产自己的参考图文件，并从该资产现有项目与提示词关联中移除这张图；不会删除来源图片、提示词结果、创意项目物料或用户原始文件。" mode="danger" onCancel={onCancel} onConfirm={onConfirm} open={Boolean(label)} pending={pending} pendingLabel="删除中…" returnFocusRef={returnFocusRef} title={`删除“${label || "参考图"}”？`} />;
}
