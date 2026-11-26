"use client";

import Link from "next/link";
import { useState, type RefObject } from "react";
import { ApiClientError } from "@/lib/api-client";
import { deleteDigitalAssetRecord, getDigitalAssetDeletionUsages } from "@/lib/digital-asset-client-api";
import type { DigitalAsset, DigitalAssetTargetType, DigitalAssetUsage } from "@/lib/digital-assets";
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

export function useDigitalAssetDeletion(asset: DigitalAsset, setError: (message: string) => void) {
  const [checking, setChecking] = useState(false);
  const [confirmationOpen, setConfirmationOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [usages, setUsages] = useState<DigitalAssetUsage[]>([]);
  const [cleanupPending, setCleanupPending] = useState(false);

  async function check() {
    if (checking || pending) return;
    setChecking(true);
    setError("");
    setUsages([]);
    try {
      const result = await getDigitalAssetDeletionUsages(asset.id);
      setUsages(result.usages);
      setConfirmationOpen(result.usages.length === 0);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "无法检查资产引用");
    } finally {
      setChecking(false);
    }
  }

  async function confirm() {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      const result = await deleteDigitalAssetRecord(asset.id, asset.revision);
      if (result.mediaCleanupPending) setCleanupPending(true);
      else window.location.replace("/digital-assets");
    } catch (cause) {
      if (cause instanceof ApiClientError && cause.code === "digital_asset_in_use") {
        const current = await getDigitalAssetDeletionUsages(asset.id).catch(() => undefined);
        if (current?.usages.length) setUsages(current.usages);
        else setError(cause.message);
      } else {
        setError(cause instanceof Error ? cause.message : "无法删除数字资产");
      }
    } finally {
      setPending(false);
      setConfirmationOpen(false);
    }
  }

  return { check, checking, confirmationOpen, cancel: () => setConfirmationOpen(false), confirm, pending, usages, cleanupPending };
}

type LinkTarget = { id: string; title: string; href: string };

const usageLabels: Record<DigitalAssetTargetType, string> = {
  project: "项目",
  "video-project": "视频项目",
  prompt: "提示词",
};

export function DigitalAssetDeletionUsages({ usages, targets }: {
  usages: DigitalAssetUsage[];
  targets: Record<DigitalAssetTargetType, LinkTarget[]>;
}) {
  if (!usages.length) return null;
  return (
    <div className="asset-deletion-usages" role="alert">
      <p>此资产在以下位置被引用，无法永久删除。</p>
      <ul>
        {usages.map((usage) => {
          if (usage.type === "video-frame") {
            const href = "/videos/" + encodeURIComponent(usage.slug) + "?version=" + encodeURIComponent(usage.versionId);
            return <li key={[usage.type, usage.targetId, usage.versionId, usage.shotId, usage.frameId].join(":")}>视频关键帧 · {usage.projectDeleting ? usage.name : <Link href={href}>{usage.name}</Link>} / {usage.versionName} / 镜头 {usage.shotOrder} / {usage.label}</li>;
          }
          if ("usageId" in usage) {
            const label = usage.type === "outfit-group" ? "固定穿搭" : "参考图";
            return <li key={usage.type + ":" + usage.targetId + ":" + usage.usageId}>{label} · <Link href={"/digital-assets/" + encodeURIComponent(usage.slug)}>{usage.name}</Link> / {usage.label}</li>;
          }
          const target = targets[usage.type].find((item) => item.id === usage.targetId);
          return <li key={usage.type + ":" + usage.targetId}>{usageLabels[usage.type]} · {target ? <Link href={target.href}>{target.title}</Link> : usage.targetId}</li>;
        })}
      </ul>
    </div>
  );
}
