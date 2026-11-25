"use client";

import { updateDigitalAssetRecord } from "@/lib/digital-asset-client-api";

import { type FormEvent, type RefObject, useRef, useState } from "react";
import ConfirmationDialog from "@/app/components/confirmation-dialog";
import { DialogActions, DialogHeader } from "@/app/components/dialog-chrome";
import DialogSurface from "@/app/components/dialog-surface";
import SelectMenu from "@/app/components/select-menu";
import { DIGITAL_ASSET_KIND_LABELS, type DigitalAssetKind } from "@/lib/digital-asset-schema";
import type { DigitalAsset, DigitalAssetInput } from "@/lib/digital-assets";
import { profileFieldsFor } from "@/lib/digital-asset-view";

type AssetDraft = {
  name: string;
  kind: DigitalAssetKind;
  summary: string;
  aliases: string;
  tags: string;
  profile: Record<string, string>;
};

const assetKindOptions = (Object.keys(DIGITAL_ASSET_KIND_LABELS) as DigitalAssetKind[]).map((value) => ({ value, label: DIGITAL_ASSET_KIND_LABELS[value] }));

const splitList = (value: string) => value.split(/[，,]/).map((item) => item.trim()).filter(Boolean);
const toDraft = (asset: DigitalAsset): AssetDraft => ({
  name: asset.name,
  kind: asset.kind,
  summary: asset.summary,
  aliases: asset.aliases.join("，"),
  tags: asset.tags.join("，"),
  profile: { ...asset.profile },
});

type DigitalAssetProfileDialogProps = {
  asset: DigitalAsset;
  onClose: () => void;
  onSaved: (asset: DigitalAsset) => void;
  returnFocusRef: RefObject<HTMLElement | null>;
};

export default function DigitalAssetProfileDialog({ asset, onClose, onSaved, returnFocusRef }: DigitalAssetProfileDialogProps) {
  const [baseRevision] = useState(asset.revision);
  const [draft, setDraft] = useState(() => toDraft(asset));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [discardConfirmationOpen, setDiscardConfirmationOpen] = useState(false);
  const discardReturnFocusRef = useRef<HTMLElement>(null);
  const dirty = JSON.stringify(draft) !== JSON.stringify(toDraft(asset));

  function closeImmediately() {
    setDiscardConfirmationOpen(false);
    setDraft(toDraft(asset));
    setError("");
    onClose();
  }

  function requestClose() {
    if (saving) return;
    if (dirty) {
      discardReturnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setDiscardConfirmationOpen(true);
      return;
    }
    closeImmediately();
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const input: DigitalAssetInput = {
        name: draft.name,
        kind: draft.kind,
        summary: draft.summary,
        aliases: splitList(draft.aliases),
        tags: splitList(draft.tags),
        profile: draft.profile,
      };
      const result = await updateDigitalAssetRecord(asset.id, input, baseRevision);
      setDraft(toDraft(result));
      onSaved(result);
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "无法保存资产档案");
    } finally {
      setSaving(false);
    }
  }

  return <>
    <DialogSurface className="asset-profile-dialog" labelledBy="asset-profile-dialog-title" onRequestClose={requestClose} open returnFocusRef={returnFocusRef} size="wide">
        <form onSubmit={saveProfile}>
          <DialogHeader closeLabel="关闭档案编辑" description="这些信息会作为资产的文字身份，在之后的项目和提示词关联中使用。" eyebrow={<>PROFILE / R{String(asset.revision).padStart(2, "0")}</>} onClose={requestClose} pending={saving} title="编辑资产档案" titleId="asset-profile-dialog-title" />

          <fieldset className="asset-profile-dialog-fields" disabled={saving}>
            <legend className="asset-profile-dialog-section-title">基础信息</legend>
            <div className="asset-form-grid">
              <label><span>资产类型</span><SelectMenu ariaLabel="资产类型" disabled={saving} onChange={(kind) => setDraft({ ...draft, kind: kind as DigitalAssetKind, profile: {} })} options={assetKindOptions} value={draft.kind} /></label>
              <label><span>名称</span><input data-dialog-initial-focus required value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></label>
              <label className="asset-form-wide"><span>简介</span><textarea rows={3} value={draft.summary} onChange={(event) => setDraft({ ...draft, summary: event.target.value })} /></label>
            </div>
          </fieldset>

          <fieldset className="asset-profile-dialog-fields">
            <legend className="asset-profile-dialog-section-title">识别与检索</legend>
            <div className="asset-form-grid">
              <label><span>别名</span><input disabled={saving} value={draft.aliases} onChange={(event) => setDraft({ ...draft, aliases: event.target.value })} /></label>
              <label><span>标签</span><input disabled={saving} value={draft.tags} onChange={(event) => setDraft({ ...draft, tags: event.target.value })} /></label>
            </div>
          </fieldset>

          <fieldset className="asset-profile-dialog-fields" disabled={saving}>
            <legend className="asset-profile-dialog-section-title">{DIGITAL_ASSET_KIND_LABELS[draft.kind]}档案</legend>
            <div className="asset-form-grid">
              {profileFieldsFor(draft.kind).map((field) => <label key={field.key}><span>{field.label}</span><textarea rows={3} value={draft.profile[field.key] || ""} onChange={(event) => setDraft({ ...draft, profile: { ...draft.profile, [field.key]: event.target.value } })} /></label>)}
            </div>
          </fieldset>

          {error ? <p className="asset-profile-dialog-error" role="alert">{error}</p> : null}
          <DialogActions note="保存后修订号递增，新的生成任务会读取新版本。"><button disabled={saving} onClick={requestClose} type="button">取消</button><button disabled={saving} type="submit">{saving ? "保存中…" : "保存档案"}</button></DialogActions>
        </form>
    </DialogSurface>
    <ConfirmationDialog confirmLabel="放弃修改" description="档案中有尚未保存的修改。放弃后不会更新资产修订号，也不会改写既有参考图、来源记录、项目关联或历史生成快照。" mode="neutral" onCancel={() => setDiscardConfirmationOpen(false)} onConfirm={closeImmediately} open={discardConfirmationOpen} returnFocusRef={discardReturnFocusRef} title="放弃未保存的档案修改？" />
  </>;
}
