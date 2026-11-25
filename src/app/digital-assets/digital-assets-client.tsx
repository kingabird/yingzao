"use client";

import { createDigitalAssetRecord, uploadDigitalAssetReference } from "@/lib/digital-asset-client-api";
/* eslint-disable @next/next/no-img-element -- reference images are served by protected dynamic file routes. */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import ConfirmationDialog from "@/app/components/confirmation-dialog";
import DialogSurface from "@/app/components/dialog-surface";
import SelectMenu from "@/app/components/select-menu";
import { filterDigitalAssets, filtersToSearchParams, type DigitalAssetFilters } from "@/lib/digital-asset-view";
import { DIGITAL_ASSET_KIND_LABELS, type DigitalAssetKind } from "@/lib/digital-asset-schema";
import type { DigitalAsset, DigitalAssetInput, DigitalAssetStatus } from "@/lib/digital-assets";

type AssetDraft = {
  name: string;
  kind: DigitalAssetKind;
  summary: string;
  aliases: string;
  tags: string;
  profile: Record<string, string>;
};

const initialDraft = (): AssetDraft => ({ name: "", kind: "character", summary: "", aliases: "", tags: "", profile: {} });
const splitList = (value: string) => value.split(/[，,]/).map((item) => item.trim()).filter(Boolean);
const assetKindOptions = (Object.keys(DIGITAL_ASSET_KIND_LABELS) as DigitalAssetKind[]).map((value) => ({ value, label: DIGITAL_ASSET_KIND_LABELS[value] }));
const assetKindFilters = ["all", ...Object.keys(DIGITAL_ASSET_KIND_LABELS)] as Array<DigitalAssetKind | "all">;
const assetStatusOptions = [
  { value: "active", label: "使用中" },
  { value: "archived", label: "已归档" },
  { value: "all", label: "全部状态" },
];

export default function DigitalAssetsClient({ initialAssets, initialFilters }: { initialAssets: DigitalAsset[]; initialFilters: DigitalAssetFilters }) {
  const router = useRouter();
  const [assets] = useState(initialAssets);
  const [query, setQuery] = useState(initialFilters.query);
  const [kind, setKind] = useState<DigitalAssetKind | "all">(initialFilters.kind);
  const [status, setStatus] = useState<DigitalAssetStatus | "all">(initialFilters.status);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [discardConfirmationOpen, setDiscardConfirmationOpen] = useState(false);
  const [draft, setDraft] = useState<AssetDraft>(initialDraft);
  const [files, setFiles] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [nameError, setNameError] = useState("");
  const [partialHref, setPartialHref] = useState("");
  const nameInputRef = useRef<HTMLInputElement>(null);
  const returnFocusRef = useRef<HTMLElement>(null);
  const discardReturnFocusRef = useRef<HTMLElement>(null);
  const filtered = useMemo(() => filterDigitalAssets(assets, { query, kind, status }), [assets, query, kind, status]);
  const hasDraftChanges = draft.name.trim() !== "" || draft.kind !== "character" || draft.summary.trim() !== "" || draft.aliases.trim() !== "" || draft.tags.trim() !== "" || files.length > 0;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const params = filtersToSearchParams({ query, kind, status });
      window.history.replaceState(window.history.state, "", `/digital-assets${params.size ? `?${params}` : ""}`);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [kind, query, status]);

  function openDialog(trigger: HTMLElement) {
    returnFocusRef.current = trigger;
    setDialogOpen(true);
  }

  function closeDialog(force = false) {
    if (saving) return;
    if (!force && hasDraftChanges) {
      discardReturnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setDiscardConfirmationOpen(true);
      return;
    }
    setDiscardConfirmationOpen(false);
    setDialogOpen(false);
    setDraft(initialDraft());
    setFiles([]);
    setError("");
    setNameError("");
    setPartialHref("");
  }

  async function createAsset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft.name.trim()) {
      setNameError("请输入资产名称。创建后仍可在详情页修改。");
      nameInputRef.current?.focus();
      return;
    }
    setSaving(true);
    setError("");
    setNameError("");
    setPartialHref("");
    try {
      const input: DigitalAssetInput = { name: draft.name, kind: draft.kind, summary: draft.summary, aliases: splitList(draft.aliases), tags: splitList(draft.tags), profile: draft.profile };
      const created = await createDigitalAssetRecord(input);

      const failed: string[] = [];
      for (const file of files) {
        const form = new FormData();
        form.set("file", file);
        form.set("label", file.name);
        form.set("role", "other");
        try { await uploadDigitalAssetReference(created.id, form); }
        catch (cause) { failed.push(`${file.name}：${cause instanceof Error ? cause.message : "上传失败"}`); }
      }
      if (failed.length) {
        setPartialHref(created.href);
        setError(`资产已创建，但有 ${failed.length} 张参考图未保存。${failed.join("；")}`);
        return;
      }
      router.push(created.href);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "无法创建数字资产");
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="asset-library-page">
      <header className="asset-library-hero">
        <div className="asset-library-heading"><p className="eyebrow">IDENTITY ARCHIVE / REUSABLE CONTEXT</p><div className="asset-library-title-row"><h1>数字资产</h1><p>保存人物、服饰、产品和建筑的稳定档案，让同一套设定在项目与提示词之间持续复用。</p></div></div>
        <button className="asset-primary-action" onClick={(event) => openDialog(event.currentTarget)} type="button">新建数字资产</button>
      </header>

      <section aria-label="数字资产筛选" className="asset-filter-bar">
        <label className="asset-search"><input aria-label="搜索数字资产" onChange={(event) => setQuery(event.target.value)} placeholder="名称、别名或标签" type="search" value={query} /></label>
        <div className="asset-segment" role="group" aria-label="资产类型">
          {assetKindFilters.map((value) => <button aria-pressed={kind === value} key={value} onClick={() => setKind(value)} type="button">{value === "all" ? "全部类型" : DIGITAL_ASSET_KIND_LABELS[value]}</button>)}
        </div>
        <div className="asset-status-filter"><SelectMenu ariaLabel="状态" onChange={(value) => setStatus(value as DigitalAssetStatus | "all")} options={assetStatusOptions} value={status} /></div>
      </section>

      <section aria-labelledby="asset-list-heading" className="asset-list-section">
        <div className="asset-section-heading"><div><p className="eyebrow">ASSET INDEX</p><h2 id="asset-list-heading">资产档案</h2></div><p>{filtered.length} / {assets.length} 项</p></div>
        {filtered.length ? <div className="asset-card-grid">{filtered.map((asset) => (
          <Link className="asset-card" data-kind={asset.kind} href={asset.href} key={asset.id}>
            <div className="asset-identity-rail"><span>{DIGITAL_ASSET_KIND_LABELS[asset.kind]}</span><strong>R{String(asset.revision).padStart(2, "0")}</strong></div>
            <div className="asset-card-visual">
              {asset.references[0] ? <img alt={`${asset.name} 的${asset.references[0].label}`} decoding="async" loading="lazy" src={`/api/digital-assets/${asset.id}/references/${asset.references[0].id}/file`} /> : <div aria-hidden="true" className="asset-card-placeholder"><i /><i /><i /></div>}
              <span className="asset-card-status">{asset.status === "active" ? "使用中" : "已归档"}</span>
            </div>
            <div className="asset-card-copy"><h3>{asset.name}</h3><p>{asset.summary || "尚未填写资产简介"}</p><div className="asset-tag-row">{asset.tags.slice(0, 3).map((tag) => <span key={tag}>{tag}</span>)}</div><footer><span>{asset.references.length} 张参考图</span><span>{asset.projectLinks.length + asset.promptLinks.length} 项关联</span></footer></div>
          </Link>
        ))}</div> : <div className="asset-empty-state"><strong>{assets.length ? "没有符合条件的资产" : "还没有数字资产"}</strong><p>{assets.length ? "调整搜索、类型或状态筛选后再试。" : "从人物、服饰、产品或建筑开始，建立第一份可复用档案。"}</p>{assets.length ? null : <button onClick={(event) => openDialog(event.currentTarget)} type="button">新建数字资产</button>}</div>}
      </section>

      <DialogSurface className="asset-dialog-surface" labelledBy="asset-create-title" onRequestClose={() => closeDialog()} open={dialogOpen} returnFocusRef={returnFocusRef} size="wide">
        <form className="asset-dialog" onSubmit={createAsset}>
          <header><div><p className="eyebrow">NEW IDENTITY RECORD</p><h2 id="asset-create-title">新建数字资产</h2></div><button aria-label="关闭新建数字资产" disabled={saving} onClick={() => closeDialog()} type="button">关闭</button></header>
          <p className="asset-dialog-intro">先建立可识别的基础档案。外貌、结构、材质和一致性要求等详细信息，可在创建后的资产页继续补充。</p>
          <div className="asset-form-grid">
            <label><span>资产类型</span><SelectMenu ariaLabel="资产类型" disabled={saving} onChange={(value) => setDraft({ ...draft, kind: value as DigitalAssetKind, profile: {} })} options={assetKindOptions} value={draft.kind} /></label>
            <label><span>名称 <strong aria-hidden="true">*</strong></span><input aria-describedby={nameError ? "asset-name-error" : undefined} aria-invalid={Boolean(nameError)} data-dialog-initial-focus ref={nameInputRef} required value={draft.name} onBlur={() => setNameError(draft.name.trim() ? "" : "请输入资产名称。创建后仍可在详情页修改。")} onChange={(event) => { setDraft({ ...draft, name: event.target.value }); if (nameError) setNameError(""); }} />{nameError ? <small className="asset-field-error" id="asset-name-error" role="alert">{nameError}</small> : null}</label>
            <label className="asset-form-wide"><span>简介</span><textarea rows={3} value={draft.summary} onChange={(event) => setDraft({ ...draft, summary: event.target.value })} /></label>
          </div>
          <details className="asset-optional-fields"><summary>补充别名与标签（可选）</summary><div className="asset-form-grid"><label><span>别名</span><input placeholder="用逗号分隔" value={draft.aliases} onChange={(event) => setDraft({ ...draft, aliases: event.target.value })} /></label><label><span>标签</span><input placeholder="用逗号分隔" value={draft.tags} onChange={(event) => setDraft({ ...draft, tags: event.target.value })} /></label></div></details>
          <label className="asset-file-field"><span>参考图片</span><small>可多选，单张不超过 20 MB；创建后可继续标注用途。</small><input accept="image/jpeg,image/png,image/webp,image/gif,image/avif" multiple onChange={(event) => setFiles(Array.from(event.target.files || []))} type="file" /></label>
          {files.length ? <p className="asset-file-summary">已选择 {files.length} 张：{files.map((file) => file.name).join("、")}</p> : null}
          {error ? <p className="asset-form-error" role="alert">{error}{partialHref ? <> <Link href={partialHref}>前往资产详情补充</Link></> : null}</p> : null}
          <footer><button disabled={saving} onClick={() => closeDialog()} type="button">取消</button><button className="asset-primary-action" disabled={saving} type="submit">{saving ? "保存中…" : "创建资产"}</button></footer>
        </form>
      </DialogSurface>
      <ConfirmationDialog confirmLabel="放弃创建" description="尚未创建数字资产，关闭后会放弃当前填写内容。已选择的本地图片不会被复制或写入资料库。" mode="neutral" onCancel={() => setDiscardConfirmationOpen(false)} onConfirm={() => closeDialog(true)} open={discardConfirmationOpen} returnFocusRef={discardReturnFocusRef} title="放弃未保存的资产草稿？" />
    </main>
  );
}
