"use client";

import { useState } from "react";

type ActionDraft = { id: number; label: string; prompt: string; file: File | null };

function newAction(id: number): ActionDraft {
  return { id, label: "", prompt: "", file: null };
}

export default function ArchiveActionGroupClient() {
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("生活方式人像");
  const [tags, setTags] = useState("");
  const [basePositiveZh, setBasePositiveZh] = useState("");
  const [sourceText, setSourceText] = useState("");
  const [note, setNote] = useState("");
  const [reference, setReference] = useState<File | null>(null);
  const [actions, setActions] = useState<ActionDraft[]>([newAction(1)]);
  const [nextActionId, setNextActionId] = useState(2);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  function updateAction(id: number, changes: Partial<ActionDraft>) {
    setActions((current) => current.map((action) => action.id === id ? { ...action, ...changes } : action));
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reference || actions.some((action) => !action.label.trim() || !action.prompt.trim() || !action.file)) {
      setError("请上传人物参考图，并为每条动作填写名称、动作提示词和选择图片。");
      return;
    }

    setSaving(true);
    setError("");
    const form = new FormData();
    form.set("title", title);
    form.set("category", category);
    form.set("tags", tags);
    form.set("basePositiveZh", basePositiveZh);
    form.set("sourceText", sourceText);
    form.set("note", note);
    form.set("reference", reference);
    actions.forEach((action) => {
      form.append("actionLabel", action.label.trim());
      form.append("actionPrompt", action.prompt.trim());
      form.append("actionFile", action.file!);
    });

    try {
      const response = await fetch("/api/prompts/action-groups", { method: "POST", body: form });
      const body = await response.json() as { id?: string; error?: string };
      if (!response.ok || !body.id) throw new Error(body.error ?? "归档失败");
      window.location.assign(`/prompts/${body.id}`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "归档失败");
      setSaving(false);
    }
  }

  return (
    <main className="prompts-page">
      <header className="prompts-top detail-top">
        <div><p className="eyebrow">ACTION GROUP ARCHIVE</p><h1>一次性归档动作组</h1></div>
      </header>
      <form className="action-group-form form" onSubmit={submit}>
        <section>
          <p className="eyebrow">BASE PROMPT</p><h2>基础提示词与人物参考</h2>
          <label>标题<input maxLength={80} onChange={(event) => setTitle(event.target.value)} required value={title} /></label>
          <div className="action-group-columns"><label>分类<input onChange={(event) => setCategory(event.target.value)} value={category} /></label><label>标签 <small>以逗号分隔</small><input onChange={(event) => setTags(event.target.value)} value={tags} /></label></div>
          <label>基础提示词（positiveZh）<small>只写人物、服装、场景、构图、光线与风格；具体动作、视线和表情写入每条动作提示词。</small><textarea onChange={(event) => setBasePositiveZh(event.target.value)} required rows={12} value={basePositiveZh} /></label>
          <label>来源原文<textarea onChange={(event) => setSourceText(event.target.value)} required rows={5} value={sourceText} /></label>
          <label>人物参考图<input accept="image/png,image/jpeg,image/webp,image/gif,image/avif" onChange={(event) => setReference(event.target.files?.[0] ?? null)} required type="file" /></label>
          <label>备注 <small>可选</small><textarea onChange={(event) => setNote(event.target.value)} rows={3} value={note} /></label>
        </section>
        <section>
          <div className="action-group-section-head"><div><p className="eyebrow">ACTIONS</p><h2>动作清单</h2></div><button onClick={() => { setActions((current) => [...current, newAction(nextActionId)]); setNextActionId((current) => current + 1); }} type="button">添加动作</button></div>
          <p className="action-group-hint">动作名称用于浏览，动作提示词会在复制时与基础提示词组合。</p>
          <div className="action-group-list">
            {actions.map((action, index) => <div className="action-group-row" key={action.id}>
              <strong>{String(index + 1).padStart(2, "0")}</strong>
              <label>动作名称<input onChange={(event) => updateAction(action.id, { label: event.target.value })} required value={action.label} /></label>
              <label>动作提示词<textarea onChange={(event) => updateAction(action.id, { prompt: event.target.value })} required rows={3} value={action.prompt} /></label>
              <label>图片<input accept="image/png,image/jpeg,image/webp,image/gif,image/avif" onChange={(event) => updateAction(action.id, { file: event.target.files?.[0] ?? null })} required type="file" /></label>
              <button aria-label={`删除动作 ${index + 1}`} disabled={actions.length === 1} onClick={() => setActions((current) => current.filter((item) => item.id !== action.id))} type="button">移除</button>
            </div>)}
          </div>
        </section>
        {error ? <p className="bad">{error}</p> : null}
        <button className="primary" disabled={saving} type="submit">{saving ? "归档中…" : `归档 ${actions.length} 个动作`}</button>
      </form>
    </main>
  );
}
