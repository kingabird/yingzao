"use client";

import { type FormEvent, type RefObject, useState } from "react";
import { DialogActions, DialogHeader } from "@/app/components/dialog-chrome";
import DialogSurface from "@/app/components/dialog-surface";
import SelectMenu from "@/app/components/select-menu";
import type { DigitalAsset, DigitalAssetOutfitGroup, DigitalAssetOutfitGroupInput } from "@/lib/digital-assets";
import { UNGROUPED_OUTFIT_ID } from "@/lib/digital-asset-outfit-groups";

export type OutfitGroupMutation = { method: "POST"; body: DigitalAssetOutfitGroupInput } | { method: "PATCH"; body: { groupId: string | null; referenceIds: string[] } };

export default function DigitalAssetOutfitGroupDialog({ asset, group, referenceIds, outfits, onClose, onSave, returnFocusRef }: {
  asset: DigitalAsset;
  group?: DigitalAssetOutfitGroup;
  referenceIds: string[];
  outfits: Array<{ id: string; name: string }>;
  onClose: () => void;
  onSave: (mutation: OutfitGroupMutation) => Promise<void>;
  returnFocusRef: RefObject<HTMLElement | null>;
}) {
  const [target, setTarget] = useState("");
  const [name, setName] = useState(group?.name || "");
  const [sourceAssetId, setSourceAssetId] = useState(group?.sourceAssetId || "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const assigning = !group && referenceIds.length > 0;
  const creating = !group && !target;
  const title = group ? "编辑穿搭" : assigning ? "加入穿搭" : "新建穿搭";
  const sourceOptions = [{ value: "", label: "未关联来源服饰" }, ...outfits.map((outfit) => ({ value: outfit.id, label: outfit.name }))];
  if (group?.sourceAssetId && !outfits.some((outfit) => outfit.id === group.sourceAssetId)) sourceOptions.push({ value: group.sourceAssetId, label: "原来源服饰（已不可用，保留关联）" });

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setPending(true); setError("");
    try {
      await onSave(assigning && target ? { method: "PATCH", body: { groupId: target === UNGROUPED_OUTFIT_ID ? null : target, referenceIds } } : {
        method: "POST", body: { ...(group ? { groupId: group.id } : {}), name: name.trim(), sourceAssetId, ...(creating ? { referenceIds } : {}) },
      });
      onClose();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "无法保存穿搭"); }
    finally { setPending(false); }
  }

  return <DialogSurface className="asset-outfit-dialog" labelledBy="asset-outfit-title" onRequestClose={() => { if (!pending) onClose(); }} open returnFocusRef={returnFocusRef}>
    <form onSubmit={submit}>
      <DialogHeader closeLabel="关闭穿搭窗口" eyebrow="FIXED OUTFIT" onClose={onClose} pending={pending} title={title} titleId="asset-outfit-title" />
      <div className="asset-upload-fields">
        {assigning ? <label className="asset-outfit-wide"><span>所属穿搭 · 已选 {referenceIds.length} 张</span><SelectMenu ariaLabel="所属穿搭" disabled={pending} onChange={setTarget} options={[{ value: "", label: "新建穿搭" }, ...(asset.outfitGroups || []).map((item) => ({ value: item.id, label: item.name })), { value: UNGROUPED_OUTFIT_ID, label: "移至待分组" }]} value={target} /></label> : null}
        {creating || group ? <><label><span>穿搭名称</span><input aria-label="穿搭名称" autoComplete="off" data-dialog-initial-focus disabled={pending} maxLength={80} onChange={(event) => setName(event.target.value)} placeholder="例如：棕白夏日" required value={name} /></label><label><span>来源服饰 · 可选</span><SelectMenu ariaLabel="穿搭来源服饰" disabled={pending} onChange={setSourceAssetId} options={sourceOptions} value={sourceAssetId} /></label></> : null}
      </div>
      <p className="asset-outfit-note">{group ? "修改名称和来源不会改变已保存的图片与历史引用。" : "同一套服装的不同角度和姿态放在一起，首张图片会作为主图。"}</p>
      {error ? <p className="asset-upload-error" role="alert">{error}</p> : null}
      <DialogActions><button disabled={pending} onClick={onClose} type="button">取消</button><button disabled={pending || ((creating || Boolean(group)) && !name.trim())} type="submit">{pending ? "保存中…" : assigning ? "确认归组" : "保存穿搭"}</button></DialogActions>
    </form>
  </DialogSurface>;
}
