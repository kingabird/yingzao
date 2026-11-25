"use client";
/* eslint-disable @next/next/no-img-element -- selected images are served by protected dynamic file routes. */

import Link from "next/link";
import { useMemo, useState, type RefObject } from "react";
import { DialogActions, DialogHeader } from "@/app/components/dialog-chrome";
import DialogSurface from "@/app/components/dialog-surface";
import SelectMenu from "@/app/components/select-menu";
import { buildCodexHandoffMessage, neutralPoseOptions, type CodexGenerationMode } from "@/lib/codex-action-options";
import { outfitGroupCover, outfitGroupReferences, UNGROUPED_OUTFIT_ID } from "@/lib/digital-asset-outfit-groups";
import { canonicalReferenceCategory, referenceCategoryLabel } from "@/lib/digital-asset-schema";
import type { DigitalAsset, DigitalAssetReference } from "@/lib/digital-assets";
import type { PoseAsset } from "@/lib/pose-assets";

type CodexTarget = "current" | "new";
type RequirementKey = "scene" | "outfit" | "composition" | "style";

const IDENTITY_LIMIT = 3;
const OUTFIT_LIMIT = 2;
const ASPECT_RATIO_OPTIONS = ["1:1", "3:4", "4:5", "9:16", "16:9"].map((value) => ({ label: value, value }));
const COUNT_OPTIONS = [1, 2, 3, 4].map((value) => ({ label: `${value} 张`, value: String(value) }));
const EMPTY_REQUIREMENTS: Record<RequirementKey, string> = { scene: "", outfit: "", composition: "", style: "" };
const NEW_OUTFIT_REQUIREMENTS: Record<RequirementKey, string> = {
  scene: "浅灰无缝摄影棚",
  outfit: "严格保持所选服饰的版型、配色、材质与穿着关系",
  composition: "全身，平视机位，服装无遮挡",
  style: "写实棚拍，柔和主光与轻微轮廓光",
};

function ReferenceOptions({ asset, disabled, emptyCopy, emptyTitle, ids, labelPrefix, limit, references, setError, setIds }: {
  asset: DigitalAsset;
  disabled: boolean;
  emptyCopy: string;
  emptyTitle?: string;
  ids: string[];
  labelPrefix: string;
  limit: number;
  references: DigitalAssetReference[];
  setError: (message: string) => void;
  setIds: (ids: string[]) => void;
}) {
  function toggle(referenceId: string) {
    setError("");
    if (ids.includes(referenceId)) {
      setIds(ids.filter((id) => id !== referenceId));
      return;
    }
    if (ids.length >= limit) {
      setError(`${labelPrefix}最多选择 ${limit} 张。`);
      return;
    }
    setIds([...ids, referenceId]);
  }

  if (!references.length) return <div className="asset-codex-empty"><strong>{emptyTitle || `暂无${labelPrefix}`}</strong><p>{emptyCopy}</p></div>;

  return <div className="asset-codex-reference-options">{references.map((reference, index) => <label data-selected={ids.includes(reference.id)} key={reference.id}>
    <input aria-label={`选择${labelPrefix}${reference.label}`} checked={ids.includes(reference.id)} data-dialog-initial-focus={index === 0 ? "" : undefined} disabled={disabled} onChange={() => toggle(reference.id)} type="checkbox" />
    <img alt={`${asset.name}的${reference.label}`} decoding="async" loading="lazy" src={`/api/digital-assets/${asset.id}/references/${reference.id}/file`} />
    <span><strong>{reference.label}</strong><small>{referenceCategoryLabel(asset.kind, reference.role)}</small></span>
  </label>)}</div>;
}

export default function DigitalAssetCodexDialog({ asset, onClose, onSent, open, outfits, poses, returnFocusRef }: {
  asset: DigitalAsset;
  onClose: () => void;
  onSent: (message: string) => void;
  open: boolean;
  outfits: DigitalAsset[];
  poses: PoseAsset[];
  returnFocusRef: RefObject<HTMLElement | null>;
}) {
  const actions = useMemo(() => neutralPoseOptions(poses), [poses]);
  const identityReferences = useMemo(() => asset.references.filter((reference) => canonicalReferenceCategory(asset.kind, reference.role) === "identity"), [asset]);
  const fixedOutfitReferences = useMemo(() => asset.references.filter((reference) => canonicalReferenceCategory(asset.kind, reference.role) === "outfit"), [asset]);
  const initialMode: CodexGenerationMode = fixedOutfitReferences.length ? "fixed-outfit" : "new-outfit";
  const [mode, setMode] = useState<CodexGenerationMode>(initialMode);
  const [selectedOutfitGroupId, setSelectedOutfitGroupId] = useState(asset.outfitGroups?.length ? "" : UNGROUPED_OUTFIT_ID);
  const [selectedIdentityIds, setSelectedIdentityIds] = useState<string[]>([]);
  const [selectedFixedOutfitIds, setSelectedFixedOutfitIds] = useState<string[]>([]);
  const [selectedOutfitAssetId, setSelectedOutfitAssetId] = useState("");
  const [selectedOutfitReferenceIds, setSelectedOutfitReferenceIds] = useState<string[]>([]);
  const [selectedPoseId, setSelectedPoseId] = useState("");
  const [requirements, setRequirements] = useState<Record<RequirementKey, string>>(initialMode === "new-outfit" ? NEW_OUTFIT_REQUIREMENTS : EMPTY_REQUIREMENTS);
  const [aspectRatio, setAspectRatio] = useState("3:4");
  const [count, setCount] = useState(1);
  const [target, setTarget] = useState<CodexTarget>("current");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  const fixedGroups = asset.outfitGroups || [];
  const selectedFixedGroup = fixedGroups.find((group) => group.id === selectedOutfitGroupId);
  const groupReferences = outfitGroupReferences(asset, selectedOutfitGroupId);
  const fixedReferenceLimit = selectedOutfitGroupId === UNGROUPED_OUTFIT_ID ? 1 : OUTFIT_LIMIT;
  const ungroupedCount = outfitGroupReferences(asset, UNGROUPED_OUTFIT_ID).length;
  const fixedGroupOptions = [{ value: "", label: "请选择一套穿搭" }, ...fixedGroups.map((group) => ({ value: group.id, label: `${group.name} · ${outfitGroupReferences(asset, group.id).length} 张` })), ...(ungroupedCount ? [{ value: UNGROUPED_OUTFIT_ID, label: `待分组 · ${ungroupedCount} 张（仅限单图）` }] : [])];
  const selectedAction = mode === "fixed-outfit" ? actions.find((option) => option.pose.id === selectedPoseId) : undefined;
  const selectedOutfitAsset = outfits.find((outfit) => outfit.id === selectedOutfitAssetId);
  const outfitOptions = [{ value: "", label: "请选择服饰资产" }, ...outfits.map((outfit) => ({ value: outfit.id, label: outfit.name }))];
  const selectedImageCount = mode === "fixed-outfit"
    ? selectedFixedOutfitIds.length + (selectedAction ? 1 : 0)
    : selectedIdentityIds.length + selectedOutfitReferenceIds.length;
  const requirementsComplete = Boolean(requirements.scene.trim() && requirements.composition.trim() && requirements.style.trim());
  const referencesComplete = mode === "fixed-outfit"
    ? Boolean(selectedFixedGroup || selectedOutfitGroupId === UNGROUPED_OUTFIT_ID) && selectedFixedOutfitIds.length > 0 && selectedFixedOutfitIds.length <= fixedReferenceLimit && selectedFixedOutfitIds.every((id) => groupReferences.some((reference) => reference.id === id))
    : selectedIdentityIds.length > 0 && Boolean(selectedOutfitAsset) && selectedOutfitReferenceIds.length > 0;
  const canPrepare = referencesComplete && requirementsComplete && !pending;
  const preflightReferences = mode === "fixed-outfit"
    ? `固定穿搭${selectedFixedGroup ? `「${selectedFixedGroup.name}」` : ""} ${selectedFixedOutfitIds.length} · 动作 ${selectedAction ? 1 : 0} · 共 ${selectedImageCount} 张参考图`
    : `身份 ${selectedIdentityIds.length} · 服饰素材 ${selectedOutfitReferenceIds.length} · 共 ${selectedImageCount} 张参考图`;
  const preflightRequirements = requirementsComplete
    ? `${requirements.scene.trim()} · ${requirements.composition.trim()} · ${requirements.style.trim()} · ${aspectRatio} · ${count} 张`
    : "请补全场景、构图与景别、视觉风格";

  function requestClose() {
    if (!pending) onClose();
  }

  function changeMode(nextMode: CodexGenerationMode) {
    setMode(nextMode);
    setSelectedIdentityIds([]);
    setSelectedFixedOutfitIds([]);
    setSelectedOutfitGroupId(asset.outfitGroups?.length ? "" : UNGROUPED_OUTFIT_ID);
    setSelectedOutfitAssetId("");
    setSelectedOutfitReferenceIds([]);
    setSelectedPoseId("");
    setRequirements(nextMode === "new-outfit" ? NEW_OUTFIT_REQUIREMENTS : EMPTY_REQUIREMENTS);
    setError("");
  }

  function updateRequirement(key: RequirementKey, value: string) {
    setError("");
    setRequirements((current) => ({ ...current, [key]: value }));
  }

  async function prepareDraft() {
    if (!canPrepare) return;
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/codex-bridge/dispatch", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          target,
          message: buildCodexHandoffMessage({
            mode,
            assetName: asset.name,
            outfitAssetName: selectedOutfitAsset?.name,
            fixedOutfitName: selectedFixedGroup?.name,
            identityCount: mode === "new-outfit" ? selectedIdentityIds.length : 0,
            outfitCount: mode === "fixed-outfit" ? selectedFixedOutfitIds.length : selectedOutfitReferenceIds.length,
            poseName: selectedAction?.pose.name,
            requirements: { ...requirements, aspectRatio, count },
          }),
          images: mode === "fixed-outfit" ? [
            ...selectedFixedOutfitIds.map((referenceId) => ({ type: "digital-asset-reference", assetId: asset.id, referenceId })),
            ...(selectedAction ? [{ type: "pose-variant" as const, poseId: selectedAction.pose.id, variantId: selectedAction.variant.id }] : []),
          ] : [
            ...selectedIdentityIds.map((referenceId) => ({ type: "digital-asset-reference", assetId: asset.id, referenceId })),
            ...selectedOutfitReferenceIds.map((referenceId) => ({ type: "digital-asset-reference", assetId: selectedOutfitAsset!.id, referenceId })),
          ],
        }),
      });
      const result = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(result.error || "无法放入 Codex 输入框");
      onSent(target === "current" ? "已放入当前打开的 Codex 对话输入框，尚未发送" : "已放入 Codex 新任务输入框，尚未创建或发送任务");
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "无法放入 Codex 输入框");
    } finally {
      setPending(false);
    }
  }

  const missingNote = mode === "fixed-outfit"
    ? !selectedOutfitGroupId ? "请先选择一套固定穿搭" : !selectedFixedOutfitIds.length ? "请先选择至少一张固定穿搭" : !requirementsComplete ? "请补全场景、构图与景别、视觉风格" : "将预填固定穿搭与生成要求；不会自动发送"
    : !selectedIdentityIds.length ? "请先选择至少一张身份参考" : !selectedOutfitAsset ? "请选择服饰资产" : !selectedOutfitReferenceIds.length ? "请选择至少一张服饰素材" : "将预填身份与服饰素材；生成结果不会自动入库";

  return <DialogSurface className="asset-codex-dialog" describedBy="asset-codex-dialog-description" labelledBy="asset-codex-dialog-title" onRequestClose={requestClose} open={open} returnFocusRef={returnFocusRef} size="wide">
    <section className="asset-codex-dialog-content">
      <DialogHeader closeLabel="关闭传入 Codex 窗口" description={mode === "fixed-outfit" ? `使用“${asset.name}”已经确认的固定穿搭生成新场景。` : `为“${asset.name}”制作一套新的棚拍固定穿搭；结果确认后再上传归档。`} descriptionId="asset-codex-dialog-description" eyebrow="CHARACTER GENERATION · P0" onClose={requestClose} pending={pending} title="准备人物生成任务" titleId="asset-codex-dialog-title" />

      <fieldset className="asset-codex-mode">
        <legend>生成方式</legend>
        <div>
          <label data-selected={mode === "fixed-outfit"}><input checked={mode === "fixed-outfit"} disabled={pending || !fixedOutfitReferences.length} name="generation-mode" onChange={() => changeMode("fixed-outfit")} type="radio" /><span><strong>使用固定穿搭</strong><small>直接生成新场景，不再确认身份</small></span></label>
          <label data-selected={mode === "new-outfit"}><input aria-label="制作新穿搭" checked={mode === "new-outfit"} disabled={pending} name="generation-mode" onChange={() => changeMode("new-outfit")} type="radio" /><span><strong>制作新穿搭</strong><small>身份标准照 + 服饰库素材</small></span></label>
        </div>
      </fieldset>

      <div className="asset-codex-pickers" data-mode={mode}>
        {mode === "fixed-outfit" ? <>
          <fieldset className="asset-codex-picker">
            <legend><span>1</span><strong>固定穿搭（必选）</strong></legend>
            <label className="asset-codex-outfit-select"><span>穿搭套组</span><SelectMenu ariaLabel="生成穿搭套组" disabled={pending} onChange={(value) => { setSelectedOutfitGroupId(value); const group = fixedGroups.find((item) => item.id === value); const cover = group ? outfitGroupCover(group, outfitGroupReferences(asset, value)) : undefined; setSelectedFixedOutfitIds(cover ? [cover.id] : []); setError(""); }} options={fixedGroupOptions} value={selectedOutfitGroupId} /></label>
            {selectedOutfitGroupId === UNGROUPED_OUTFIT_ID ? <p className="asset-outfit-note">待分组图片每次选 1 张；需要多个角度时，请先将同套图片归组。</p> : selectedFixedGroup ? <p className="asset-outfit-note">已默认选择穿搭主图，可补充同套的其他角度。</p> : null}
            <div className="asset-codex-picker-summary"><span aria-live="polite">已选择 {selectedFixedOutfitIds.length} / {Math.min(groupReferences.length, fixedReferenceLimit)} 张</span><button disabled={!selectedFixedOutfitIds.length || pending} onClick={() => setSelectedFixedOutfitIds([])} type="button">清空</button></div>
            <ReferenceOptions asset={asset} disabled={pending} emptyTitle={selectedOutfitGroupId ? "这套穿搭还没有图片" : "请选择一套穿搭"} emptyCopy={selectedOutfitGroupId ? "这套穿搭还没有图片，请先上传参考图。" : "先选择一套穿搭，再选择组内参考图。"} ids={selectedFixedOutfitIds} labelPrefix="固定穿搭" limit={fixedReferenceLimit} references={groupReferences} setError={setError} setIds={setSelectedFixedOutfitIds} />
          </fieldset>
          <fieldset className="asset-codex-picker">
            <legend><span>2</span><strong>动作参考（可选）</strong></legend>
            <div className="asset-codex-picker-summary"><span>只使用中性人体模型</span><button disabled={!selectedAction || pending} onClick={() => { setSelectedPoseId(""); setError(""); }} type="button">清空</button></div>
            {actions.length ? <div className="asset-codex-pose-options">{actions.map(({ pose, variant }) => <label data-selected={selectedPoseId === pose.id} key={pose.id}>
              <input aria-label={`选择动作${pose.name}`} checked={selectedPoseId === pose.id} disabled={pending} name="codex-pose" onChange={() => { setSelectedPoseId(pose.id); setError(""); }} type="radio" />
              <img alt={`${pose.name}的中性人体模型`} decoding="async" loading="lazy" src={`/api/pose-assets/${pose.id}/variants/${variant.id}/file`} />
              <span><strong>{pose.name}</strong><small>{variant.label} · 中性人体模型</small></span>
            </label>)}</div> : <div className="asset-codex-empty"><strong>没有可用的中性动作</strong><p>动作必须处于使用中，并包含 neutral 版本。</p><Link href="/poses">前往动作库</Link></div>}
          </fieldset>
        </> : <>
          <fieldset className="asset-codex-picker">
            <legend><span>1</span><strong>身份参考（必选）</strong></legend>
            <div className="asset-codex-picker-summary"><span>已选择 {selectedIdentityIds.length} / {Math.min(identityReferences.length, IDENTITY_LIMIT)} 张</span><button disabled={!selectedIdentityIds.length || pending} onClick={() => setSelectedIdentityIds([])} type="button">清空</button></div>
            <ReferenceOptions asset={asset} disabled={pending} emptyCopy="请先为人物上传并标记至少一张身份标准照。" ids={selectedIdentityIds} labelPrefix="身份参考" limit={IDENTITY_LIMIT} references={identityReferences} setError={setError} setIds={setSelectedIdentityIds} />
          </fieldset>
          <fieldset className="asset-codex-picker">
            <legend><span>2</span><strong>服饰库素材（必选）</strong></legend>
            <label className="asset-codex-outfit-select"><span>服饰资产</span><SelectMenu ariaLabel="服饰资产" disabled={pending || !outfits.length} onChange={(value) => { setSelectedOutfitAssetId(value); setSelectedOutfitReferenceIds([]); setError(""); }} options={outfitOptions} value={selectedOutfitAssetId} /></label>
            {selectedOutfitAsset ? <ReferenceOptions asset={selectedOutfitAsset} disabled={pending} emptyCopy="请先为这套服饰上传参考图片。" ids={selectedOutfitReferenceIds} labelPrefix="服饰素材" limit={OUTFIT_LIMIT} references={selectedOutfitAsset.references} setError={setError} setIds={setSelectedOutfitReferenceIds} /> : <div className="asset-codex-empty"><strong>{outfits.length ? "请选择一套服饰" : "服饰库为空"}</strong><p>{outfits.length ? "选择后再挑选主图或细节图。" : "先在数字资产中新建服饰并上传参考图。"}</p></div>}
          </fieldset>
        </>}
      </div>

      <fieldset className="asset-codex-requirements">
        <legend><span>3</span><strong>生成要求</strong></legend>
        <div className="asset-codex-requirement-grid">
          <label><span>场景 <b>必填</b></span><input aria-label="场景" disabled={pending} onChange={(event) => updateRequirement("scene", event.target.value)} value={requirements.scene} /></label>
          <label><span>服饰要求 <small>可选</small></span><input aria-label="服饰要求" disabled={pending} onChange={(event) => updateRequirement("outfit", event.target.value)} value={requirements.outfit} /></label>
          <label><span>构图与景别 <b>必填</b></span><input aria-label="构图与景别" disabled={pending} onChange={(event) => updateRequirement("composition", event.target.value)} value={requirements.composition} /></label>
          <label><span>视觉风格 <b>必填</b></span><input aria-label="视觉风格" disabled={pending} onChange={(event) => updateRequirement("style", event.target.value)} value={requirements.style} /></label>
          <label><span>画幅</span><SelectMenu ariaLabel="画幅" disabled={pending} onChange={setAspectRatio} options={ASPECT_RATIO_OPTIONS} value={aspectRatio} /></label>
          <label><span>生成数量</span><SelectMenu ariaLabel="生成数量" disabled={pending} onChange={(value) => setCount(Number(value))} options={COUNT_OPTIONS} value={String(count)} /></label>
        </div>
      </fieldset>

      <div className="asset-codex-final-row">
        <fieldset className="asset-codex-target"><legend><span>4</span><strong>放入位置</strong></legend><div>
          <label data-selected={target === "current"}><input checked={target === "current"} disabled={pending} name="codex-target" onChange={() => setTarget("current")} type="radio" /><span><strong>当前打开的对话</strong><small>放入当前正在打开的 Codex 对话，不发送</small></span></label>
          <label data-selected={target === "new"}><input checked={target === "new"} disabled={pending} name="codex-target" onChange={() => setTarget("new")} type="radio" /><span><strong>新任务</strong><small>打开新任务输入框，不创建任务</small></span></label>
        </div></fieldset>
        <section aria-label="提交前检查" className="asset-codex-preflight"><span>提交前检查</span><strong>{preflightReferences}</strong><p>{preflightRequirements}</p></section>
      </div>

      {error ? <p className="asset-codex-error" role="alert">{error}</p> : null}
      <DialogActions note={missingNote}><button disabled={pending} onClick={requestClose} type="button">取消</button><button disabled={!canPrepare} onClick={() => void prepareDraft()} type="button">{pending ? "正在打开…" : target === "current" ? "放入当前对话输入框" : "放入新任务输入框"}</button></DialogActions>
    </section>
  </DialogSurface>;
}
