"use client";
/* eslint-disable @next/next/no-img-element -- digital asset references are served by controlled API routes. */

import { useMemo, useState, type FormEvent, type RefObject } from "react";
import { AssociationOptionCard, AssociationOptionGrid } from "@/app/components/association-option-card";
import SelectMenu from "@/app/components/select-menu";
import type { VideoDigitalAssetAssociationOption, VideoPromptAssociationOption } from "@/lib/video-project-associations";
import DialogSurface from "../components/dialog-surface";

type DialogBaseProps = {
  projectId: string;
  onClose: () => void;
  returnFocusRef: RefObject<HTMLElement | null>;
};

function DialogHeading({ eyebrow, title, description, pending, onClose }: { eyebrow: string; title: string; description: string; pending: boolean; onClose: () => void }) {
  return <header className="video-association-dialog-heading"><div><p className="eyebrow">{eyebrow}</p><h2 id="video-association-dialog-title">{title}</h2><p id="video-association-dialog-description">{description}</p></div><button aria-label="关闭" disabled={pending} onClick={onClose} type="button"><svg aria-hidden="true" fill="none" viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" /></svg></button></header>;
}

function DialogButtons({ disabled = false, pending, onClose, label }: { disabled?: boolean; pending: boolean; onClose: () => void; label: string }) {
  return <footer className="video-association-dialog-actions"><button disabled={pending} onClick={onClose} type="button">取消</button><button disabled={pending || disabled} type="submit">{pending ? "保存中…" : label}</button></footer>;
}

export function PromptAssociationDialog({ projectId, options, explicitIds, onClose, onSaved, returnFocusRef }: DialogBaseProps & {
  options: VideoPromptAssociationOption[];
  explicitIds: Set<string>;
  onSaved: (option: VideoPromptAssociationOption) => void;
}) {
  const candidates = useMemo(() => options.filter((option) => !explicitIds.has(option.id)), [explicitIds, options]);
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState(candidates[0]?.id || "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const visible = candidates.filter((option) => `${option.title} ${option.category}`.toLocaleLowerCase("zh-CN").includes(query.trim().toLocaleLowerCase("zh-CN")));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const selected = options.find((option) => option.id === selectedId);
    if (!selected) { setError("请选择一条提示词"); return; }
    setPending(true); setError("");
    try {
      const response = await fetch(`/api/video-projects/${projectId}/prompt-links`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ promptId: selected.id }) });
      const result = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(result.error || "无法关联提示词");
      onSaved(selected);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "无法关联提示词");
    } finally { setPending(false); }
  }

  return <DialogSurface className="video-association-dialog video-prompt-association-dialog" describedBy="video-association-dialog-description" labelledBy="video-association-dialog-title" onRequestClose={() => { if (!pending) onClose(); }} open returnFocusRef={returnFocusRef} size="wide">
    <form onSubmit={submit}>
      <DialogHeading description="从提示词资料库选择一条内容；关联不会修改提示词正文或生成结果。" eyebrow="LINK PROMPT" onClose={onClose} pending={pending} title="关联提示词" />
      {candidates.length ? <><label className="video-association-search"><span>搜索提示词</span><input autoFocus onChange={(event) => setQuery(event.target.value)} placeholder="输入标题或分类" value={query} /></label><AssociationOptionGrid ariaLabel="提示词选择">{visible.length ? visible.map((option) => {
        const selected = selectedId === option.id;
        return <AssociationOptionCard category={option.category} imageAlt={`${option.title}的预览图`} imageUrl={option.previewUrl} key={option.id} meta={`${option.status} · ${option.resultCount} 个结果`} onSelect={() => setSelectedId(option.id)} portrait={option.previewIsPortrait} selected={selected} title={option.title} />;
      }) : <p>没有匹配的提示词。</p>}</AssociationOptionGrid></> : <p className="video-association-empty">所有提示词都已建立手动关联。</p>}
      {error ? <p className="video-form-error" role="alert">{error}</p> : null}
      <DialogButtons disabled={!candidates.length} label="保存关联" onClose={onClose} pending={pending} />
    </form>
  </DialogSurface>;
}

export function DigitalAssetAssociationDialog({ projectId, options, onClose, onSaved, returnFocusRef }: DialogBaseProps & {
  options: VideoDigitalAssetAssociationOption[];
  onSaved: (option: VideoDigitalAssetAssociationOption, link: { role: string; note: string; referenceIds: string[] }) => void;
}) {
  const [selectedId, setSelectedId] = useState(options[0]?.id || "");
  const selected = options.find((option) => option.id === selectedId);
  const [role, setRole] = useState(selected?.link?.role || "");
  const [note, setNote] = useState(selected?.link?.note || "");
  const [referenceIds, setReferenceIds] = useState<string[]>(selected?.link?.referenceIds || []);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  function selectAsset(assetId: string) {
    const option = options.find((item) => item.id === assetId);
    setSelectedId(assetId);
    setRole(option?.link?.role || "");
    setNote(option?.link?.note || "");
    setReferenceIds(option?.link?.referenceIds || []);
  }

  function toggleReference(referenceId: string) {
    setReferenceIds((current) => current.includes(referenceId) ? current.filter((id) => id !== referenceId) : [...current, referenceId]);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) { setError("请选择一个数字资产"); return; }
    setPending(true); setError("");
    try {
      const response = await fetch(`/api/video-projects/${projectId}/digital-asset-links`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ assetId: selected.id, role, note, referenceIds }) });
      const result = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(result.error || "无法关联数字资产");
      onSaved(selected, { role: role.trim(), note: note.trim(), referenceIds });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "无法关联数字资产");
    } finally { setPending(false); }
  }

  return <DialogSurface className="video-association-dialog video-asset-association-dialog" describedBy="video-association-dialog-description" labelledBy="video-association-dialog-title" onRequestClose={() => { if (!pending) onClose(); }} open returnFocusRef={returnFocusRef} size="wide">
    <form onSubmit={submit}>
      <DialogHeading description="选择资产档案、本次用途和需要传入的参考图；不选图片时仅关联文字档案。" eyebrow="LINK DIGITAL ASSET" onClose={onClose} pending={pending} title="关联数字资产" />
      {options.length ? <div className="video-association-fields"><label><span>数字资产</span><SelectMenu ariaLabel="选择数字资产" disabled={pending} onChange={selectAsset} options={options.map((option) => ({ value: option.id, label: `${option.name} · ${option.kind}` }))} value={selectedId} /></label><label><span>本次用途</span><input onChange={(event) => setRole(event.target.value)} placeholder="例如：主角、核心产品、拍摄场景" value={role} /></label><label className="is-wide"><span>使用说明</span><textarea onChange={(event) => setNote(event.target.value)} placeholder="记录本项目中的身份、造型或一致性要求" rows={3} value={note} /></label></div> : <p className="video-association-empty">暂无可关联的在用数字资产。</p>}
      {selected ? <fieldset className="video-association-reference-picker"><legend>本次传入的参考图 <span>已选择 {referenceIds.length} / {selected.references.length} 张</span></legend>{selected.references.length ? <><div className="video-association-reference-actions"><button onClick={() => setReferenceIds(selected.references.map((reference) => reference.id))} type="button">全选</button><button disabled={!referenceIds.length} onClick={() => setReferenceIds([])} type="button">清空</button></div><div className="video-association-reference-grid">{selected.references.map((reference) => <label data-selected={referenceIds.includes(reference.id)} key={reference.id}><input aria-label={reference.label} checked={referenceIds.includes(reference.id)} onChange={() => toggleReference(reference.id)} type="checkbox" /><img alt="" src={reference.url} /><span><strong>{reference.label}</strong><small>{reference.category}</small></span></label>)}</div></> : <p>这个资产暂无参考图，将只关联文字档案。</p>}</fieldset> : null}
      {error ? <p className="video-form-error" role="alert">{error}</p> : null}
      <DialogButtons disabled={!options.length} label={selected?.link ? "更新关联" : "保存关联"} onClose={onClose} pending={pending} />
    </form>
  </DialogSurface>;
}
