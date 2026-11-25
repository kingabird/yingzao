"use client";
/* eslint-disable @next/next/no-img-element -- reference images are served by protected dynamic file routes. */

import { type FormEvent, type RefObject } from "react";
import { DialogActions, DialogHeader } from "@/app/components/dialog-chrome";
import DialogSurface from "@/app/components/dialog-surface";
import SelectMenu from "@/app/components/select-menu";
import { referenceCategoryLabel } from "@/lib/digital-asset-schema";
import type { DigitalAsset, DigitalAssetTargetType } from "@/lib/digital-assets";

const linkTypeOptions = [
  { value: "video-project", label: "视频项目" },
  { value: "prompt", label: "提示词" },
];

type DigitalAssetLinkDialogProps = {
  asset: DigitalAsset;
  linkNote: string;
  linkReferenceIds: string[];
  linkRole: string;
  linkTargetId: string;
  linkType: DigitalAssetTargetType;
  onChangeNote: (value: string) => void;
  onChangeRole: (value: string) => void;
  onChangeTarget: (value: string) => void;
  onChangeType: (value: DigitalAssetTargetType) => void;
  onClearReferences: () => void;
  onClose: () => void;
  onSelectAllReferences: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onToggleReference: (referenceId: string) => void;
  open: boolean;
  returnFocusRef: RefObject<HTMLElement | null>;
  saving: boolean;
  targetOptions: Array<{ id: string; title: string }>;
};

export default function DigitalAssetLinkDialog({ asset, linkNote, linkReferenceIds, linkRole, linkTargetId, linkType, onChangeNote, onChangeRole, onChangeTarget, onChangeType, onClearReferences, onClose, onSelectAllReferences, onSubmit, onToggleReference, open, returnFocusRef, saving, targetOptions }: DigitalAssetLinkDialogProps) {
  function requestClose() {
    if (!saving) onClose();
  }

  return (
    <DialogSurface className="asset-link-dialog" describedBy="asset-link-dialog-description" labelledBy="asset-link-dialog-title" onRequestClose={requestClose} open={open} returnFocusRef={returnFocusRef} size="wide">
      <form className="asset-link-form" onSubmit={onSubmit}>
        <DialogHeader closeLabel="关闭添加关联窗口" description={<>将“{asset.name}”关联到项目或提示词，并选择本次传入的参考图。</>} descriptionId="asset-link-dialog-description" eyebrow="LINKED CONTEXT" onClose={requestClose} pending={saving} title="添加关联" titleId="asset-link-dialog-title" />

        <div className="asset-link-dialog-fields">
          <label><span>关联到</span><SelectMenu ariaLabel="关联到" disabled={saving} onChange={(type) => onChangeType(type as DigitalAssetTargetType)} options={linkTypeOptions} value={linkType} /></label>
          <label><span>选择目标</span><SelectMenu ariaLabel="选择目标" disabled={saving || !targetOptions.length} onChange={onChangeTarget} options={targetOptions.length ? targetOptions.map((target) => ({ value: target.id, label: target.title })) : [{ value: "", label: "暂无可关联内容" }]} value={linkTargetId} /></label>
          <label><span>本次用途</span><input data-dialog-initial-focus placeholder="例如：主角、核心产品、拍摄场景" value={linkRole} onChange={(event) => onChangeRole(event.target.value)} /></label>
          <label><span>使用说明</span><textarea rows={3} value={linkNote} onChange={(event) => onChangeNote(event.target.value)} /></label>
        </div>

        <fieldset className="asset-link-reference-picker">
          <legend>本次传入的参考图 <span>可选，默认不传图</span></legend>
          {asset.references.length ? <>
            <div className="asset-link-reference-actions"><span>已选择 {linkReferenceIds.length} / {asset.references.length} 张</span><div><button onClick={onSelectAllReferences} type="button">全选</button><button disabled={!linkReferenceIds.length} onClick={onClearReferences} type="button">清空</button></div></div>
            <div className="asset-link-reference-options">{asset.references.map((reference) => <label data-selected={linkReferenceIds.includes(reference.id)} key={reference.id}><input aria-label={reference.label} checked={linkReferenceIds.includes(reference.id)} onChange={() => onToggleReference(reference.id)} type="checkbox" /><img alt="" decoding="async" loading="lazy" src={`/api/digital-assets/${asset.id}/references/${reference.id}/file`} /><span><strong>{reference.label}</strong><small>{referenceCategoryLabel(asset.kind, reference.role)}</small></span></label>)}</div>
          </> : <p>这个资产暂无参考图，将只传入文字档案。</p>}
        </fieldset>

        <DialogActions><button disabled={saving} onClick={requestClose} type="button">取消</button><button disabled={saving || asset.status === "archived" || !linkTargetId} type="submit">{asset.status === "archived" ? "归档资产不能新增关联" : saving ? "保存中…" : linkReferenceIds.length ? `保存关联并传入 ${linkReferenceIds.length} 张图` : "保存关联（仅文字）"}</button></DialogActions>
      </form>
    </DialogSurface>
  );
}
