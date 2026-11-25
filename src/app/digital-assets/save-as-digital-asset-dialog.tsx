"use client";

import { createDigitalAssetRecord } from "@/lib/digital-asset-client-api";

import Link from "next/link";
import { FormEvent, useRef, useState } from "react";
import ConfirmationDialog from "@/app/components/confirmation-dialog";
import DialogSurface from "@/app/components/dialog-surface";
import SelectMenu from "@/app/components/select-menu";
import type { DigitalAssetSourceRequest } from "@/lib/digital-asset-api";
import { DIGITAL_ASSET_KIND_LABELS, referenceCategoriesFor, type DigitalAssetKind } from "@/lib/digital-asset-schema";
import type { DigitalAsset } from "@/lib/digital-assets";
import styles from "./save-as-digital-asset-dialog.module.css";

export default function SaveAsDigitalAssetDialog({ source, defaultName, defaultSummary = "", referenceLabel, triggerLabel = "存为数字资产", menuItem = false }: { source: DigitalAssetSourceRequest; defaultName: string; defaultSummary?: string; referenceLabel: string; triggerLabel?: string; menuItem?: boolean }) {
  const [open, setOpen] = useState(false);
  const [discardConfirmationOpen, setDiscardConfirmationOpen] = useState(false);
  const [name, setName] = useState(defaultName);
  const [kind, setKind] = useState<DigitalAssetKind>("character");
  const [summary, setSummary] = useState(defaultSummary);
  const [tags, setTags] = useState("");
  const [role, setRole] = useState("other");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [nameError, setNameError] = useState("");
  const [created, setCreated] = useState<DigitalAsset | null>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const returnFocusRef = useRef<HTMLElement>(null);
  const discardReturnFocusRef = useRef<HTMLElement>(null);
  const hasDraftChanges = name !== defaultName || kind !== "character" || summary !== defaultSummary || tags.trim() !== "" || role !== "other";

  function reset() {
    setName(defaultName);
    setKind("character");
    setSummary(defaultSummary);
    setTags("");
    setRole("other");
    setError("");
    setNameError("");
    setCreated(null);
  }

  function openDialog(trigger: HTMLElement) {
    returnFocusRef.current = trigger;
    setOpen(true);
  }

  function close(force = false) {
    if (saving) return;
    if (!force && !created && hasDraftChanges) {
      discardReturnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setDiscardConfirmationOpen(true);
      return;
    }
    setDiscardConfirmationOpen(false);
    setOpen(false);
    reset();
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) {
      setNameError("请输入资产名称。");
      nameInputRef.current?.focus();
      return;
    }
    setSaving(true); setError("");
    setNameError("");
    try {
      const result = await createDigitalAssetRecord({ name, kind, summary, aliases: [], tags: tags.split(/[，,]/).map((item) => item.trim()).filter(Boolean), profile: {}, sourceRequest: source, referenceLabel, referenceRole: role });
      setCreated(result);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "无法保存数字资产");
    } finally {
      setSaving(false);
    }
  }

  return <>
    <button className={styles.trigger} data-variant={menuItem ? "menu" : undefined} onClick={(event) => openDialog(event.currentTarget)} role={menuItem ? "menuitem" : undefined} type="button">{triggerLabel}</button>
    <DialogSurface className={styles.content} labelledBy="save-asset-dialog-title" onRequestClose={() => close()} open={open} returnFocusRef={returnFocusRef}>
      <header><div><p>IDENTITY ARCHIVE</p><h2 id="save-asset-dialog-title">存为数字资产</h2></div><button aria-label="关闭存为数字资产" disabled={saving} onClick={() => close()} type="button">关闭</button></header>
      {created ? <div className={styles.success} aria-live="polite"><strong>数字资产已保存</strong><p>图片已经复制到独立资产目录，原始提示词或创意项目没有被修改。</p><Link href={created.href}>查看“{created.name}”</Link><button onClick={() => close(true)} type="button">完成</button></div> : <form onSubmit={save}>
          <label><span>资产类型</span><SelectMenu ariaLabel="资产类型" disabled={saving} onChange={(value) => { setKind(value as DigitalAssetKind); setRole("other"); }} options={(Object.keys(DIGITAL_ASSET_KIND_LABELS) as DigitalAssetKind[]).map((value) => ({ value, label: DIGITAL_ASSET_KIND_LABELS[value] }))} value={kind} /></label>
          <label><span>名称 <strong aria-hidden="true">*</strong></span><input aria-describedby={nameError ? "save-asset-name-error" : undefined} aria-invalid={Boolean(nameError)} data-dialog-initial-focus ref={nameInputRef} required value={name} onBlur={() => setNameError(name.trim() ? "" : "请输入资产名称。")} onChange={(event) => { setName(event.target.value); if (nameError) setNameError(""); }} />{nameError ? <small className={styles.fieldError} id="save-asset-name-error" role="alert">{nameError}</small> : null}</label>
          <label><span>简介</span><textarea rows={3} value={summary} onChange={(event) => setSummary(event.target.value)} /></label>
          <label><span>标签</span><input placeholder="用逗号分隔" value={tags} onChange={(event) => setTags(event.target.value)} /></label>
          <label><span>这张图的分类</span><SelectMenu ariaLabel="这张图的分类" disabled={saving} onChange={setRole} options={referenceCategoriesFor(kind).map((category) => ({ value: category.key, label: category.label }))} value={role} /></label>
          <p className={styles.boundary}>只有点击“确认入库”后才会复制图片并创建正式资产档案。</p>
          {error ? <p className={styles.error} role="alert">{error}</p> : null}
          <footer><button disabled={saving} onClick={() => close()} type="button">取消</button><button disabled={saving} type="submit">{saving ? "入库中…" : "确认入库"}</button></footer>
      </form>}
    </DialogSurface>
    <ConfirmationDialog confirmLabel="放弃入库" description="尚未完成入库，关闭后会放弃当前填写内容。来源图片、提示词结果或创意项目物料不会被复制，也不会创建正式资产档案。" mode="neutral" onCancel={() => setDiscardConfirmationOpen(false)} onConfirm={() => close(true)} open={discardConfirmationOpen} returnFocusRef={discardReturnFocusRef} title="放弃未完成的入库草稿？" />
  </>;
}
