"use client";

import { saveDigitalAssetOutfit, assignDigitalAssetOutfit } from "@/lib/digital-asset-client-api";
/* eslint-disable @next/next/no-img-element -- covers use controlled asset file endpoints. */

import { useRef, useState } from "react";
import { fixedOutfitReferences, outfitGroupCover, outfitGroupReferences, UNGROUPED_OUTFIT_ID } from "@/lib/digital-asset-outfit-groups";
import type { DigitalAsset, DigitalAssetOutfitGroup } from "@/lib/digital-assets";
import DigitalAssetReferenceGrid, { type ReferenceGridActions } from "./digital-asset-reference-grid";
import DigitalAssetOutfitGroupDialog, { type OutfitGroupMutation } from "./digital-asset-outfit-group-dialog";

export default function DigitalAssetOutfitsPanel({ asset, outfits, actions, onSaved, onUpload }: {
  asset: DigitalAsset;
  outfits: Array<{ id: string; name: string }>;
  actions: ReferenceGridActions;
  onSaved: (asset: DigitalAsset) => void;
  onUpload: (groupId: string, trigger: HTMLElement) => void;
}) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [dialog, setDialog] = useState<{ group?: DigitalAssetOutfitGroup; referenceIds: string[] } | null>(null);
  const triggerRef = useRef<HTMLElement>(null);
  const newGroupTriggerRef = useRef<HTMLButtonElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const groups = asset.outfitGroups || [];
  const ungrouped = outfitGroupReferences(asset, UNGROUPED_OUTFIT_ID);
  const group = groups.find((item) => item.id === activeId);
  const references = activeId === "all" ? fixedOutfitReferences(asset) : activeId ? outfitGroupReferences(asset, activeId) : [];
  const selected = selectedIds.filter((id) => references.some((reference) => reference.id === id));
  const disabled = asset.status !== "active" || pending || actions.deleting || Boolean(actions.savingId);

  function navigate(id: string | null) { setActiveId(id); setSelecting(false); setSelectedIds([]); setError(""); }
  function openDialog(trigger: HTMLElement, value: NonNullable<typeof dialog>) { triggerRef.current = trigger; setDialog(value); }
  async function save(mutation: OutfitGroupMutation) {
    const result = mutation.method === "POST" ? await saveDigitalAssetOutfit(asset.id, mutation.body) : await assignDigitalAssetOutfit(asset.id, mutation.body);
    if (selecting) triggerRef.current = newGroupTriggerRef.current;
    onSaved(result); setSelecting(false); setSelectedIds([]);
    if (mutation.method === "PATCH") setActiveId(mutation.body.groupId || UNGROUPED_OUTFIT_ID);
    else if (!mutation.body.groupId) setActiveId(result.outfitGroups?.at(-1)?.id || null);
  }
  async function setCover(referenceId: string) {
    if (!group || disabled) return;
    setPending(true); setError("");
    try { await save({ method: "POST", body: { groupId: group.id, name: group.name, coverReferenceId: referenceId } }); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "无法设置主图"); }
    finally { setPending(false); }
  }

  return <div className="asset-outfits-panel">
    <div className="asset-outfit-toolbar">
      <div>{activeId ? <button onClick={() => navigate(null)} type="button">返回全部穿搭</button> : null}<strong>{group?.name || (activeId === UNGROUPED_OUTFIT_ID ? "待分组" : activeId === "all" ? "全部固定穿搭" : `${groups.length} 套穿搭`)}</strong><span>{activeId ? `${references.length} 张` : `${ungrouped.length} 张待分组`}</span></div>
      <div>{group ? <><button disabled={disabled || selecting} onClick={(event) => openDialog(event.currentTarget, { group, referenceIds: [] })} type="button">编辑穿搭</button><button disabled={disabled || selecting} onClick={(event) => onUpload(group.id, event.currentTarget)} type="button">追加图片</button></> : null}
        <button disabled={disabled || selecting} onClick={(event) => openDialog(event.currentTarget, { referenceIds: [] })} ref={newGroupTriggerRef} type="button">新建穿搭</button>
        {fixedOutfitReferences(asset).length ? <button disabled={disabled} onClick={() => { if (!activeId) setActiveId("all"); setSelecting(!selecting); setSelectedIds([]); }} type="button">{selecting ? "完成整理" : "批量归组"}</button> : null}
      </div>
    </div>
    {error ? <p className="asset-upload-error" role="alert">{error}</p> : null}
    {!activeId ? <div className="asset-outfit-group-grid">
      {groups.map((item) => { const refs = outfitGroupReferences(asset, item.id); const cover = outfitGroupCover(item, refs); return <button aria-label={`查看穿搭${item.name}`} className="asset-outfit-group-card" key={item.id} onClick={() => navigate(item.id)} type="button">
        {cover ? <img alt={`${item.name}主图`} decoding="async" loading="lazy" src={`/api/digital-assets/${asset.id}/references/${cover.id}/file`} /> : <span className="asset-outfit-no-cover">暂无图片</span>}
        <span><strong>{item.name}</strong><small>{refs.length} 张参考图</small>{item.sourceAssetId ? <small>来源：{outfits.find((outfit) => outfit.id === item.sourceAssetId)?.name || "已关联服饰"}</small> : null}</span>
      </button>; })}
      {ungrouped.length ? <button aria-label={`查看待分组${ungrouped.length}张`} className="asset-outfit-group-card" onClick={() => navigate(UNGROUPED_OUTFIT_ID)} type="button"><img alt="待分组图片" decoding="async" loading="lazy" src={`/api/digital-assets/${asset.id}/references/${ungrouped[0].id}/file`} /><span><strong>待分组</strong><small>{ungrouped.length} 张 · 选择同套图片后加入穿搭</small></span></button> : null}
      {!groups.length && !ungrouped.length ? <div className="asset-reference-empty"><strong>还没有固定穿搭</strong><p>新建一套穿搭，再添加确认过的参考图片。</p></div> : null}
    </div> : <>
      {selecting ? <div className="asset-outfit-selection-bar"><span aria-live="polite">已选择 {selected.length} / {references.length} 张</span><button disabled={disabled} onClick={() => setSelectedIds(references.map((reference) => reference.id))} type="button">全选</button><button disabled={disabled || !selected.length} onClick={() => setSelectedIds([])} type="button">清空选择</button><button className="asset-primary-action" disabled={disabled || !selected.length} onClick={(event) => openDialog(event.currentTarget, { referenceIds: selected })} type="button">加入穿搭</button></div> : activeId === UNGROUPED_OUTFIT_ID ? <p className="asset-outfit-note">选中同一套服装的图片，使用“批量归组”整理；图片文件和历史引用保持不变。</p> : null}
      {references.length ? <DigitalAssetReferenceGrid actions={actions} asset={asset} coverId={group?.coverReferenceId} onSetCover={group && !selecting && asset.status === "active" ? (id) => void setCover(id) : undefined} outfits={outfits} pending={pending} references={references} selection={selecting ? { ids: selected, onToggle: (id) => setSelectedIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]) } : undefined} /> : <div className="asset-reference-empty"><strong>这套穿搭还没有图片</strong><p>使用“追加图片”上传，或从全部穿搭中批量归入已有图片。</p></div>}
    </>}
    {dialog ? <DigitalAssetOutfitGroupDialog asset={asset} group={dialog.group} onClose={() => setDialog(null)} onSave={save} outfits={outfits} referenceIds={dialog.referenceIds} returnFocusRef={triggerRef} /> : null}
  </div>;
}
