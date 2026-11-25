"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import SaveSelectionDialog from "./save-selection-dialog";
import EditFragmentDialog from "./edit-fragment-dialog";
import EditBlockDialog from "./edit-block-dialog";
import ConfirmationDialog from "@/app/components/confirmation-dialog";
import { requestJson, requestEmpty, ApiClientError } from "@/lib/api-client";
import { createBrowserId } from "@/lib/browser-id";
import { promptGroups, promptSections, togglePromptOption, type PromptCombination, type PromptCombinationInput, type PromptBlock } from "@/lib/prompt-vocabulary";
import { vocabularyViews } from "@/lib/prompt-vocabulary-display";
import { referenceImageReminder, requiresReferenceImages, type PromptFragment } from "@/lib/prompt-reference-guidance";
import { composerDraftKey, handoffPrefix, emptyCombination, loadCombination, updateCombination, selectionWarnings } from "@/lib/prompt-composer";
import styles from "./combinations.module.css";
type Workspace = { draft: PromptCombinationInput; selected: PromptCombination | null };
type ConfirmAction = { title: string; description: string; label: string; run: () => void };
const errorMessage = (reason: unknown) => reason instanceof Error ? reason.message : "操作失败，请重试";
async function fetchFragments() {
  const result = await requestJson<{ fragments: PromptFragment[] }>("/api/prompt-fragments", { cache: "no-store" }, { fallbackMessage: "无法读取常用片段，请重试" });
  if (!Array.isArray(result.fragments)) throw new Error("无法读取常用片段，请重试");
  return result.fragments;
}
export default function CombinationsClient() {
  const [workspace, setWorkspace] = useState<Workspace>({ draft: emptyCombination(), selected: null });
  const { draft, selected } = workspace;
  const [items, setItems] = useState<PromptCombination[]>([]);
  const [fragments, setFragments] = useState<PromptFragment[]>([]);
  const [fragmentsLoading, setFragmentsLoading] = useState(true);
  const [fragmentsError, setFragmentsError] = useState("");
  const [creatingFragment, setCreatingFragment] = useState(false);
  const [editingFragment, setEditingFragment] = useState<PromptFragment | null>(null);
  const fragmentEditRef = useRef<HTMLButtonElement>(null);
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [section, setSection] = useState("主体");
  const [query, setQuery] = useState("");
  const [wordQuery, setWordQuery] = useState("");
  const [view, setView] = useState("words");
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [closed, setClosed] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [nameError, setNameError] = useState("");
  const [textError, setTextError] = useState("");
  const [message, setMessage] = useState("");
  const [storageError, setStorageError] = useState("");
  const [pending, setPending] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmAction | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [saveSelectionOpen, setSaveSelectionOpen] = useState(false);
  const [activeBlockId, setActiveBlockId] = useState<string | null>(null);
  const [blockEditor, setBlockEditor] = useState<{ block: PromptBlock; index: number; isNew: boolean } | null>(null);
  const blockEditRef = useRef<HTMLElement | null>(null);
  const [blockToRemove, setBlockToRemove] = useState<PromptBlock | null>(null);
  const blockRemoveRef = useRef<HTMLElement | null>(null);
  const addBlockRef = useRef<HTMLButtonElement>(null);
  const [customOpen, setCustomOpen] = useState(false);
  const saveSelectionRef = useRef<HTMLButtonElement>(null);
  const intentionalLeave = useRef(false);
  const undo = useRef<PromptCombinationInput[]>([]);
  const [canUndo, setCanUndo] = useState(false);
  const viewToolsRef = useRef<HTMLDivElement>(null);
  const resultRef = useRef<HTMLElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const previewRef = useRef<HTMLTextAreaElement>(null);
  const deleteRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const baseline = selected ? loadCombination(selected) : emptyCombination();
  const dirty = JSON.stringify(draft) !== JSON.stringify(baseline);
  const choices = promptGroups.flatMap(group => group.options.filter(option => draft.selections[group.id]?.includes(option.id)).map(option => ({ ...option, groupId: group.id, groupLabel: group.label })));
  const warnings = selectionWarnings(draft.selections);
  const needsReferences = requiresReferenceImages(draft.selections, draft.blocks);
  const search = wordQuery.trim().toLocaleLowerCase();
  const groups = vocabularyViews.filter(group => search ? `${group.section} ${group.category} ${group.label}`.toLocaleLowerCase().includes(search) || group.options.some(option => `${option.label} ${option.text}`.toLocaleLowerCase().includes(search)) : group.section === section);
  const categories = [...new Set(groups.map(group => group.category))];
  const presets = fragments.filter(item => search ? `${item.section} ${item.section === "约束" ? "参考图与一致性" : "人物视角"} 常用片段 ${item.name} ${item.text}`.toLocaleLowerCase().includes(search) : section === item.section);
  const matchingItems = items.filter(item => `${item.name} ${item.text}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())).sort((a,b) => b.updatedAt.localeCompare(a.updatedAt));

  async function refreshLibrary() {
    setLoading(true);
    try { const result = await requestJson<{ combinations: PromptCombination[] }>("/api/prompt-combinations", { cache: "no-store" }, { fallbackMessage: "无法读取组合" }); setItems(result.combinations); setLoadError(""); }
    catch (reason) { setLoadError(errorMessage(reason)); }
    finally { setLoading(false); }
  }
  async function refreshFragments(editId?: string) {
    setFragmentsLoading(true); setFragmentsError("");
    try {
      const latest = await fetchFragments(); setFragments(latest);
      if (editId) setEditingFragment(latest.find(item => item.id === editId) ?? null);
    } catch (reason) { setFragmentsError(errorMessage(reason)); }
    finally { setFragmentsLoading(false); }
  }
  useEffect(() => {
    let cancelled = false;
    fetchFragments().then(result => { if (!cancelled) setFragments(result); }).catch(reason => { if (!cancelled) setFragmentsError(errorMessage(reason)); }).finally(() => { if (!cancelled) setFragmentsLoading(false); });
    requestJson<{ combinations: PromptCombination[] }>("/api/prompt-combinations", { cache: "no-store" }, { fallbackMessage: "无法读取组合" }).then(result => { if (!cancelled) setItems(result.combinations); }).catch(reason => { if (!cancelled) setLoadError(errorMessage(reason)); }).finally(() => { if (!cancelled) setLoading(false); });
    try {
      const raw = window.sessionStorage.getItem(composerDraftKey);
      if (raw) {
        const saved = JSON.parse(raw) as Workspace;
        if (!saved?.draft || typeof saved.draft.text !== "string" || typeof saved.draft.custom !== "string" || typeof saved.draft.name !== "string" || !saved.draft.selections || typeof saved.draft.selections !== "object" || Object.values(saved.draft.selections).some(ids => !Array.isArray(ids) || ids.some(id => typeof id !== "string")) || (saved.draft.blocks !== undefined && (!Array.isArray(saved.draft.blocks) || saved.draft.blocks.some(block => !block || typeof block.text !== "string" || typeof block.target !== "string" || typeof block.name !== "string" || typeof block.enabled !== "boolean")))) throw new Error("invalid draft");
        if (saved.selected && (typeof saved.selected.text !== "string" || typeof saved.selected.custom !== "string" || !saved.selected.selections || !Number.isInteger(saved.selected.revision))) saved.selected = null;
        // Hydrate browser-only storage after SSR; the editor stays hidden until ready.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setWorkspace({ draft: loadCombination(saved.draft), selected: saved.selected ?? null });
        setMessage("已恢复本标签页的上次草稿");
      }
    } catch { setStorageError("无法恢复浏览器草稿；当前编辑仍可保存或复制。"); }
    setReady(true);
    return () => { cancelled = true; };
  }, []);
  useEffect(() => {
    if (!ready) return;
    try { if (dirty || selected) window.sessionStorage.setItem(composerDraftKey, JSON.stringify(workspace)); else window.sessionStorage.removeItem(composerDraftKey); }
    // Surface storage failures instead of falsely promising draft recovery.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    catch { setStorageError("浏览器无法暂存草稿，请及时保存组合或复制正文。"); }
  }, [workspace, dirty, ready, selected]);
  useEffect(() => {
    if (!dirty) return;
    const unload = (event: BeforeUnloadEvent) => { if (!intentionalLeave.current) event.preventDefault(); };
    const navigate = (event: MouseEvent) => {
      const anchor = (event.target as Element)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || anchor.target === "_blank" || anchor.hasAttribute("download")) return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin || (url.pathname === window.location.pathname && url.search === window.location.search)) return;
      event.preventDefault(); event.stopPropagation(); triggerRef.current = anchor;
      setConfirm({ title: "离开当前组合？", description: storageError ? "浏览器暂存不可用，离开可能丢失未保存内容。请先保存或复制。" : "修改尚未保存为组合。草稿已在本标签页暂存，再次进入时会恢复。", label: "离开页面", run: () => { window.removeEventListener("beforeunload", unload); window.location.assign(anchor.href); } });
    };
    window.addEventListener("beforeunload", unload); document.addEventListener("click", navigate, true);
    return () => { window.removeEventListener("beforeunload", unload); document.removeEventListener("click", navigate, true); };
  }, [dirty, storageError]);
  useEffect(() => {
    const panel = resultRef.current;
    if (!ready || !panel) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      if (window.innerWidth <= 780 || !panel.getClientRects().length) return;
      const top = Math.max(20, panel.getBoundingClientRect().top);
      // Keep a usable editor when the library temporarily pushes it below the fold.
      const height = Math.max(Math.min(320, window.innerHeight - 40), window.innerHeight - top - 20);
      panel.style.setProperty("--result-height", `${height}px`);
    };
    const schedule = () => { if (!frame) frame = window.requestAnimationFrame(measure); };
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    const main = panel.closest("main");
    for (const element of [main?.querySelector("header"), viewToolsRef.current, panel.parentElement, panel.parentElement?.querySelector("aside")]) {
      if (element) observer?.observe(element);
    }
    measure();
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, { passive: true });
    return () => {
      observer?.disconnect(); window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", schedule); window.removeEventListener("scroll", schedule);
    };
  }, [ready]);
  function revealBlock(id: string) {
    setActiveBlockId(id);
    if (!window.matchMedia("(max-width: 780px)").matches) window.requestAnimationFrame(() => document.getElementById(`combination-block-${id}`)?.scrollIntoView?.({ block: "nearest" }));
  }
  function edit(patch: Partial<PromptCombinationInput>) {
    undo.current = [...undo.current.slice(-29), draft]; setCanUndo(true);
    setWorkspace(current => ({ ...current, draft: updateCombination(current.draft, patch) }));
    setMessage(""); setNameError(""); setTextError("");
  }
  function changeView(next: string) {
    setView(next);
    if (window.matchMedia("(max-width: 780px)").matches) window.requestAnimationFrame(() => viewToolsRef.current?.scrollIntoView({ block: "start" }));
  }
  function undoEdit() {
    const previous = undo.current.pop(); if (previous) setWorkspace(current => ({ ...current, draft: previous }));
    setCanUndo(undo.current.length > 0); setMessage("已撤销上一步编辑");
  }
  function adopt(item: PromptCombination | null) {
    setActiveBlockId(null); setCustomOpen(false);
    setWorkspace({ draft: item ? loadCombination(item) : emptyCombination(), selected: item });
    undo.current = []; setCanUndo(false); setError(""); setNameError(""); setTextError(""); setConflict(false); setConfirm(null);
    setMessage(item && JSON.stringify(loadCombination(item).selections) !== JSON.stringify(item.selections) ? "已保留原有手写正文，可在片段中编辑；继续选词会追加新内容。" : "");
  }
  async function loadLatest(id: string) {
    setPending(true); setError("");
    try { const item = await requestJson<PromptCombination>(`/api/prompt-combinations/${encodeURIComponent(id)}`, { cache: "no-store" }, { fallbackMessage: "无法获取最新组合" }); setItems(current => [...current.filter(existing => existing.id !== id), item]); adopt(item); }
    catch (reason) { setError(errorMessage(reason)); }
    finally { setPending(false); }
  }
  function requestLoad(item: PromptCombination | null, trigger: HTMLElement) {
    triggerRef.current = trigger;
    const run = () => { if (item) void loadLatest(item.id); else adopt(null); };
    if (dirty) setConfirm({ title: "放弃当前修改？", description: "切换后当前草稿会被替换；需要保留时请先保存或另存为。", label: "放弃修改并切换", run }); else run();
  }
  function addBlock(item?: Pick<PromptCombination, "id" | "name" | "text">) {
    if ((draft.blocks?.length ?? 0) >= 40) { setError("最多添加 40 个片段"); return; }
    if (item && draft.blocks?.some(block => block.sourceId === item.id && block.text === item.text)) { setMessage("这个片段已加入，可直接编辑或重新启用。"); revealBlock(draft.blocks.find(block => block.sourceId === item.id && block.text === item.text)!.id); return; }
    const id = createBrowserId();
    if (!item) {
      blockEditRef.current = addBlockRef.current;
      setBlockEditor({ block: { id, name: "自定义片段", text: "", enabled: true, target: "" }, index: draft.blocks?.length ?? 0, isNew: true });
      return;
    }
    revealBlock(id);
    edit({ blocks: [...(draft.blocks ?? []), { id, name: item?.name ?? "自定义片段", text: item?.text ?? "", enabled: true, target: "", ...(item ? { sourceId: item.id } : {}) }] });
    setMessage(`已加入“${item.name}”`);
  }
  function patchBlock(id: string, patch: Partial<PromptBlock>) { edit({ blocks: (draft.blocks ?? []).map(block => block.id === id ? { ...block, ...patch } : block) }); }
  async function save(asNew = false) {
    if (!draft.name.trim()) { setNameError("请先填写组合名称"); setView("result"); window.requestAnimationFrame(() => nameRef.current?.focus()); return; }
    if (!draft.text.trim()) { setTextError("请先选择词条或填写自定义内容"); setView("result"); window.requestAnimationFrame(() => previewRef.current?.focus()); return; }
    if (draft.text.length > 12000) { setTextError("完整提示词不能超过 12000 字，请精简内容"); return; }
    setPending(true); setError(""); setMessage("");
    const create = asNew || !selected;
    let name = draft.name.trim();
    if (asNew && name === selected?.name) { let index = 1; const base = name.slice(0,65); name = `${base} 副本`; while (items.some(item => item.name === name)) name = `${base} 副本 ${++index}`; }
    try {
      const saved = await requestJson<PromptCombination>(create ? "/api/prompt-combinations" : `/api/prompt-combinations/${selected!.id}`, { method: create ? "POST" : "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...draft, name, revision: selected?.revision }) }, { fallbackMessage: "保存失败" });
      setItems(current => [...current.filter(item => item.id !== saved.id), saved]); adopt(saved); setMessage(`已保存“${saved.name}”`);
    } catch (reason) { setError(errorMessage(reason)); setConflict(reason instanceof ApiClientError && reason.status === 409 && !!selected); }
    finally { setPending(false); }
  }
  async function remove() {
    if (!selected) return; setPending(true); setError("");
    try { await requestEmpty(`/api/prompt-combinations/${selected.id}`, { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ revision: selected.revision }) }, { fallbackMessage: "删除失败" }); setItems(current => current.filter(item => item.id !== selected.id)); adopt(null); setMessage("组合已删除"); }
    catch (reason) { setError(errorMessage(reason)); }
    finally { setPending(false); setDeleteOpen(false); }
  }
  function useNow() {
    if (!draft.text.trim() || draft.text.length > 12000) return;
    try { const id = createBrowserId(); window.sessionStorage.setItem(handoffPrefix + id, JSON.stringify({ name: draft.name || "未命名组合", text: draft.text })); intentionalLeave.current = true; window.location.assign(`/prompts/new?combinationDraft=${id}`); }
    catch { setError("无法传递临时草稿，请复制正文或先保存组合。"); }
  }
  function convertToBlock(trigger: HTMLElement) {
    triggerRef.current = trigger;
    setConfirm({ title: "转为自由编辑片段？", description: "当前完整正文将原样保留为一个可编辑片段，选词会清空。之后新选的词继续加入正文；可用撤销恢复。", label: "保留正文并转换", run: () => {
      const block = { id: createBrowserId(), name: "自由编辑正文", text: draft.text, enabled: true, target: "" };
      revealBlock(block.id); edit({ selections: {}, custom: "", blocks: [block] });
      blockEditRef.current = trigger; setBlockEditor({ block, index: 0, isNew: false });
    } });
  }
  return <main className={styles.page}>
    <header className={styles.header}><div><p className="eyebrow">PROMPT COMBINATIONS</p><h1>提示词组合</h1></div><Link href="/prompts">返回提示词资料室</Link></header>
    {storageError && <p role="alert" className={styles.error}>{storageError}</p>}
    {!ready ? <p role="status">正在恢复工作区…</p> : <>
    <div ref={viewToolsRef} className={styles.workspaceTools}><button aria-expanded={libraryOpen} onClick={() => setLibraryOpen(!libraryOpen)}>我的组合（{items.length}）</button><div className={styles.viewSwitch} aria-label="工作区视图"><button aria-pressed={view === "words"} onClick={() => changeView("words")}>选词</button><button aria-pressed={view === "result"} onClick={() => changeView("result")}>正文与片段 · {choices.length} 词</button></div></div>
    <div className={styles.workspace} data-view={view} data-library-open={libraryOpen}>
      <aside className={styles.library} aria-label="已保存组合"><div className={styles.heading}><h2>我的组合</h2><button disabled={pending} onClick={event => requestLoad(null,event.currentTarget)}>新建组合</button></div>
        <label>搜索组合<input value={query} onChange={event => setQuery(event.target.value)} placeholder="名称或正文" /></label>
        {loading ? <p role="status">正在读取组合…</p> : loadError ? <div role="alert"><p>{loadError}</p><button onClick={() => void refreshLibrary()}>重新读取</button></div> : <div className={styles.savedList}>{matchingItems.map(item => <article key={item.id} data-selected={selected?.id === item.id}><button disabled={pending} aria-label={`载入组合：${item.name}`} aria-pressed={selected?.id === item.id} onClick={event => requestLoad(item,event.currentTarget)}><strong>{item.name}</strong><span>{item.text}</span></button><button disabled={pending} onClick={() => addBlock(item)} aria-label={`加入片段：${item.name}`}>{draft.blocks?.some(block => block.sourceId === item.id && block.text === item.text) ? "已加入" : "作为片段加入"}</button></article>)}{!matchingItems.length && <p className={styles.hint}>{items.length ? "没有匹配的组合" : "可以保存一套完整提示词，也可以只保存妆容、光线等常用片段。"}</p>}</div>}
      </aside>
      <section className={styles.vocabulary} aria-label="词条库"><div className={styles.heading}><h2>自由选词</h2><span>可多选，自由组合</span></div><label>搜索词条<input value={wordQuery} onChange={event => setWordQuery(event.target.value)} placeholder="妆容、头发、逆光…" /></label>
        <div className={styles.tabs} aria-label="词条分类">{promptSections.map(name => <button key={name} aria-pressed={!search && section === name} onClick={() => { setSection(name); setWordQuery(""); }}>{name}</button>)}</div>
        <fieldset disabled={pending} className={styles.wordGroups}><legend className={styles.srOnly}>选择需要的描述</legend>{categories.map(category => {
          const members = groups.filter(group => group.category === category); const ids = members.flatMap(group => group.options.map(option => option.id)); const count = choices.filter(choice => ids.includes(choice.id)).length; const collapsed = !search && closed.includes(category);
          return <section key={category} className={styles.wordSection} aria-label={category}><div className={styles.categoryHeader}><button aria-expanded={!collapsed} onClick={() => setClosed(current => current.includes(category) ? current.filter(name => name !== category) : [...current,category])}>{category} <span>{count ? `已选 ${count}` : ""} {collapsed ? "展开" : "收起"}</span></button><button disabled={!count} onClick={() => { const selections = { ...draft.selections }; for (const group of members) selections[group.id] = (selections[group.id] ?? []).filter(id => !ids.includes(id)); edit({ selections }); }}>清空本组</button></div>
          {!collapsed && members.map(group => <div key={group.key} className={styles.wordGroup}><h4>{group.label}</h4><div>{group.options.filter(option => !search || `${group.section} ${group.category} ${group.label} ${option.label} ${option.text}`.toLocaleLowerCase().includes(search)).map(option => <button key={option.id} title={option.text} aria-pressed={draft.selections[group.id]?.includes(option.id) ?? false} onClick={() => edit({ selections: togglePromptOption(draft.selections,group.id,option.id) })}>{option.label}</button>)}</div></div>)}</section>;
        })}{!categories.length && !presets.length && <p className={styles.hint}>没有匹配词条，可在正文区添加自定义片段。</p>}</fieldset>
        {fragmentsLoading && <p className={styles.hint} role="status">正在读取常用片段…</p>}
        {fragmentsError && <div><p className={styles.error} role="alert">{fragmentsError}</p><button className={styles.quietButton} disabled={fragmentsLoading} onClick={() => void refreshFragments()}>重新读取常用片段</button></div>}
        <section className={styles.presetSection} aria-label="常用片段"><div className={styles.presetHeading}><h3>常用片段</h3><button className={styles.quietButton} disabled={pending || fragmentsLoading || !!fragmentsError} onClick={event => { fragmentEditRef.current = event.currentTarget; setCreatingFragment(true); }}>＋ 新增常用片段</button></div>{!fragmentsLoading && !fragmentsError && !presets.length && <p>{search ? "没有匹配的常用片段" : "此分类暂无常用片段，可新增自己的描述。"}</p>}{presets.map(item => <article key={item.id}>
          <div className={styles.presetHeading}><h4>{item.name}</h4><div className={styles.presetActions}>
            <button disabled={pending || fragmentsLoading || !!fragmentsError} className={styles.presetEdit} title="编辑常用片段" aria-label={`编辑常用片段：${item.name}`} onClick={event => { fragmentEditRef.current = event.currentTarget; void refreshFragments(item.id); }}><svg aria-hidden="true" fill="none" viewBox="0 0 24 24"><path d="m14.7 5.3 4 4M4 20l3.6-.8L19.4 7.4a1.4 1.4 0 0 0 0-2l-.8-.8a1.4 1.4 0 0 0-2 0L4.8 16.4 4 20Z" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" /></svg></button>
            <button disabled={pending || fragmentsLoading || !!fragmentsError} className={styles.quietButton} aria-label={`${item.id.startsWith("builtin:") ? "添加内置片段" : "添加常用片段"}：${item.name}`} onClick={() => addBlock(item)}>{draft.blocks?.some(block => block.sourceId === item.id && block.text === item.text) ? "已加入" : "＋ 加入组合"}</button>
          </div></div><p>{item.text}</p></article>)}</section>
      </section>
      <section ref={resultRef} className={styles.result} aria-label="当前组合">
        <div className={styles.resultHeader}><h2>当前组合</h2><button className={styles.quietButton} disabled={!canUndo || pending} onClick={undoEdit}>撤销</button></div>
        <div className={styles.resultBody}>
          <fieldset disabled={pending}><legend className={styles.srOnly}>编辑组合</legend><div className={styles.resultFields}>
            <label className={styles.nameField}>组合名称<input ref={nameRef} aria-invalid={!!nameError} aria-describedby={nameError ? "combination-name-error" : undefined} maxLength={80} value={draft.name} onChange={event => edit({ name:event.target.value })} placeholder="保存时填写，如：暖光街头" /></label>
            {nameError && <p id="combination-name-error" role="alert" className={styles.error}>{nameError}</p>}
            <section className={styles.previewSection} aria-label="正文预览">
              <div className={styles.previewHeading}><label htmlFor="combination-preview">完整提示词 <span>实时预览</span></label><button className={styles.quietButton} disabled={!draft.text.trim()} onClick={() => { void navigator.clipboard.writeText(draft.text).then(() => setMessage("已复制完整提示词")).catch(() => setError("复制失败，请手动选择正文复制")); }}>复制正文</button></div>
              <textarea id="combination-preview" aria-label="完整提示词" ref={previewRef} readOnly aria-invalid={!!textError} aria-describedby={textError ? "combination-text-error" : undefined} className={styles.finalText} value={draft.text} placeholder="从左侧选词，或在下方添加补充和片段。" />
              {textError && <p id="combination-text-error" role="alert" className={styles.error}>{textError}</p>}
              <div className={styles.previewTools}><span>{draft.text.length} / 12000 字</span><button className={styles.quietButton} disabled={!draft.text} onClick={event => convertToBlock(event.currentTarget)}>整段自由编辑</button></div>
            </section>
            {needsReferences && <p className={styles.hint} role="note" aria-label="参考图提示">{referenceImageReminder}</p>}
            {!!warnings.length && <details className={styles.manual}><summary>选词提醒 <span>{warnings.length} 项</span></summary><p className={styles.hint}>冲突检查仅针对当前已选词条，不检查自定义补充和片段正文；提醒不限制保存或使用。</p>{warnings.map(warning => <p key={warning}>{warning}</p>)}</details>}
            <div className={styles.compositionSources}>
              <div className={styles.selectionTools}>
                <details className={styles.selectionSummary}><summary>已选词条 <span>{choices.length}</span></summary><div>{choices.map(choice => <button key={choice.id} aria-label={`移除${choice.groupLabel}：${choice.label}`} onClick={() => edit({ selections:togglePromptOption(draft.selections,choice.groupId,choice.id) })}>{choice.label} ×</button>)}{!choices.length && <p className={styles.hint}>从词条库选择需要的描述。</p>}</div></details>
                <button className={styles.quietButton} ref={saveSelectionRef} disabled={!choices.length} onClick={() => setSaveSelectionOpen(true)}>选词保存为片段</button>
              </div>
              <details className={styles.customSection} open={customOpen}>
                <summary onClick={event => { event.preventDefault(); setCustomOpen(!customOpen); }}>补充描述 <span>{draft.custom.trim() ? "已填写" : "未添加"}</span></summary>
                <label className={styles.srOnly} htmlFor="combination-custom">自定义补充</label><textarea id="combination-custom" rows={3} maxLength={6000} value={draft.custom} placeholder="补充具体主体、细节或需要出现的文字…" onChange={event => edit({ custom:event.target.value })} />
              </details>
              <section className={styles.fragmentsSection} aria-label="组合片段">
                <div className={styles.sourceHeading}><h3>组合片段 <span>{draft.blocks?.length ?? 0}</span></h3><button ref={addBlockRef} className={styles.quietButton} aria-label="添加自定义片段" onClick={() => addBlock()}>＋ 添加片段</button></div>
                <ul className={styles.blocks}>{(draft.blocks ?? []).map((block,index) => <li id={`combination-block-${block.id}`} key={block.id} className={styles.block} data-enabled={block.enabled} data-active={activeBlockId === block.id}>
                  <button className={styles.blockToggle} role="switch" aria-checked={block.enabled} aria-label={`启用片段：${block.name || "未命名片段"}`} title={block.enabled ? "停用片段" : "启用片段"} onClick={() => patchBlock(block.id,{enabled:!block.enabled})}><span /></button>
                  <button className={styles.blockEdit} aria-label={`编辑组合片段：${block.name || "未命名片段"}`} title={block.name || "未命名片段"} onClick={event => { blockEditRef.current = event.currentTarget; setBlockEditor({ block, index, isNew:false }); }}>
                    <span className={styles.blockTitle}>{block.name || "未命名片段"}{block.target && <small>{block.target}</small>}</span>
                    <svg aria-hidden="true" fill="none" viewBox="0 0 24 24"><path d="m14.7 5.3 4 4M4 20l3.6-.8L19.4 7.4a1.4 1.4 0 0 0 0-2l-.8-.8a1.4 1.4 0 0 0-2 0L4.8 16.4 4 20Z" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" /></svg>
                  </button>
                  <button className={styles.blockRemove} aria-label={`移除组合片段：${block.name || "未命名片段"}`} title="移除片段" onClick={event => { blockRemoveRef.current = event.currentTarget; setBlockToRemove(block); }}><svg aria-hidden="true" fill="none" viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v7m4-7v7" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" /></svg></button>
                </li>)}</ul>
              </section>
            </div>
          </div></fieldset>
        </div>
        <footer className={styles.actionDock}>
          {error && <p role="alert" className={styles.error}>{error}</p>}{message && <p role="status" className={styles.message}>{message}</p>}
          {conflict && selected && <div className={styles.actions}><button disabled={pending} onClick={event => requestLoad(selected,event.currentTarget)}>获取最新版</button><button disabled={pending} onClick={() => void save(true)}>保留为新组合</button></div>}
          <div className={styles.primaryActions}><button className={styles.primary} disabled={pending} onClick={() => void save()}>{pending ? "处理中…" : selected ? "保存修改" : "保存组合"}</button><button disabled={pending || !draft.text.trim() || draft.text.length > 12000} onClick={useNow}>用于新提示词 →</button></div>
          {selected && <details className={styles.manageActions}><summary>更多操作</summary><div><button disabled={pending} onClick={() => void save(true)}>另存为</button><button className={styles.deleteButton} disabled={pending} ref={deleteRef} onClick={() => setDeleteOpen(true)}>删除组合</button></div></details>}
        </footer>
      </section>
    </div></>}
    {blockEditor && <EditBlockDialog block={blockEditor.block} index={blockEditor.index} count={(draft.blocks?.length ?? 0) + (blockEditor.isNew ? 1 : 0)} isNew={blockEditor.isNew} returnFocusRef={blockEditRef} onClose={() => setBlockEditor(null)} onApply={(block, position) => {
      const blocks = (draft.blocks ?? []).filter(item => item.id !== block.id);
      blocks.splice(position, 0, block);
      if (JSON.stringify(blocks) !== JSON.stringify(draft.blocks ?? [])) edit({ blocks });
      setBlockEditor(null); setView("result"); revealBlock(block.id);
    }} />}
    <ConfirmationDialog open={!!blockToRemove} title="移除这个片段？" description={`将“${blockToRemove?.name || "未命名片段"}”从当前组合移除，不影响常用片段或原组合。移除后可撤销恢复。`} confirmLabel="移除片段" onCancel={() => setBlockToRemove(null)} onConfirm={() => {
      if (!blockToRemove) return;
      blockRemoveRef.current = addBlockRef.current;
      edit({ blocks: (draft.blocks ?? []).filter(item => item.id !== blockToRemove.id) });
      setBlockToRemove(null); setMessage("片段已移除，可撤销恢复");
    }} returnFocusRef={blockRemoveRef} />
    {(editingFragment || creatingFragment) && <EditFragmentDialog fragment={editingFragment ?? undefined} initialSection={section} returnFocusRef={fragmentEditRef} onClose={() => { setEditingFragment(null); setCreatingFragment(false); }} onSaved={item => {
      setFragments(current => current.some(existing => existing.id === item.id) ? current.map(existing => existing.id === item.id ? item : existing) : [...current, item]);
      setSection(item.section); setWordQuery("");
      setEditingFragment(null); setCreatingFragment(false); setMessage(`已保存常用片段“${item.name}”`);
    }} />}
    {saveSelectionOpen && <SaveSelectionDialog selections={draft.selections} returnFocusRef={saveSelectionRef} onClose={() => setSaveSelectionOpen(false)} onSaved={item => {
      setItems(current => [...current.filter(existing => existing.id !== item.id), item]);
      setSaveSelectionOpen(false); setLibraryOpen(true); setLoadError("");
      setMessage(`已保存片段“${item.name}”，可从“我的组合”作为片段加入`);
    }} />}
    <ConfirmationDialog open={!!confirm} mode="neutral" title={confirm?.title ?? "确认切换"} description={confirm?.description ?? ""} confirmLabel={confirm?.label ?? "确认"} onCancel={() => setConfirm(null)} onConfirm={() => { const action = confirm; setConfirm(null); action?.run(); }} returnFocusRef={triggerRef} />
    <ConfirmationDialog open={deleteOpen} pending={pending} title="删除这个组合？" description={`删除“${selected?.name ?? ""}”；已创建的提示词不受影响。`} confirmLabel="删除组合" onCancel={() => setDeleteOpen(false)} onConfirm={() => void remove()} returnFocusRef={deleteRef} />
  </main>;
}
