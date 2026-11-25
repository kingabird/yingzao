"use client";
/* eslint-disable @next/next/no-img-element -- 采集图片来自任意来源页，域名无法预先配置。 */

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ConfirmationDialog from "../confirmation-dialog";
import type { CaptureOrganizationJob } from "@/lib/capture-organization-jobs";
import { codexOrganizerModels, codexOrganizerReasoningEfforts, defaultCodexOrganizerOptions, type CodexOrganizerOptions } from "@/lib/codex-organizer-options";
import { parseCaptureInboxResponse } from "@/lib/capture-inbox";
import type { Capture, CaptureKind, CaptureStatus } from "@/lib/captures";

const kindLabel: Record<CaptureKind, string> = { text: "文字", image: "图片", page: "网页" };
const organizerModelOptions = codexOrganizerModels.map((model) => ({ value: model, label: model === "gpt-5.6-terra" ? "Terra" : "Sol" }));
const organizerEffortOptions = codexOrganizerReasoningEfforts.map((effort) => ({ value: effort, label: effort === "low" ? "低" : effort === "medium" ? "中等" : "高" }));

function OrganizerOptionsMenu({ value, onChange }: { value: CodexOrganizerOptions; onChange: (update: Partial<CodexOrganizerOptions>) => void }) {
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const modelLabel = organizerModelOptions.find((option) => option.value === value.model)?.label ?? value.model;
  const effortLabel = organizerEffortOptions.find((option) => option.value === value.reasoningEffort)?.label ?? value.reasoningEffort;
  const closeMenu = () => { if (detailsRef.current) detailsRef.current.open = false; };
  const updateOption = (update: Partial<CodexOrganizerOptions>) => {
    onChange(update);
    detailsRef.current?.querySelector<HTMLElement>("summary")?.focus({ preventScroll: true });
  };

  useEffect(() => {
    const closeOnOutsidePointer = (event: PointerEvent) => {
      const details = detailsRef.current;
      if (details?.open && event.target instanceof Node && !details.contains(event.target)) details.open = false;
    };
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") closeMenu(); };
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, []);

  return (
    <details className="capture-organizer-menu" ref={detailsRef}>
      <summary aria-label="整理模型与推理强度">
        <span>{modelLabel} · {effortLabel}</span>
        <svg aria-hidden="true" fill="none" viewBox="0 0 16 16"><path d="m4 6 4 4 4-4" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" /></svg>
      </summary>
      <div aria-label="整理选项" className="capture-organizer-popover" role="menu">
        <div className="capture-organizer-branch">
          <button aria-haspopup="menu" className="capture-organizer-branch-trigger" role="menuitem" type="button"><span>模型</span><span>{modelLabel}<svg aria-hidden="true" fill="none" viewBox="0 0 16 16"><path d="m6 4 4 4-4 4" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" /></svg></span></button>
          <div aria-label="整理模型" className="capture-organizer-submenu" role="menu">
            {organizerModelOptions.map((option) => <button aria-checked={option.value === value.model} key={option.value} onClick={() => updateOption({ model: option.value })} role="menuitemradio" type="button"><span>{option.label}</span>{option.value === value.model ? <span aria-hidden="true">✓</span> : null}</button>)}
          </div>
        </div>
        <div className="capture-organizer-branch">
          <button aria-haspopup="menu" className="capture-organizer-branch-trigger" role="menuitem" type="button"><span>强度</span><span>{effortLabel}<svg aria-hidden="true" fill="none" viewBox="0 0 16 16"><path d="m6 4 4 4-4 4" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" /></svg></span></button>
          <div aria-label="整理推理强度" className="capture-organizer-submenu" role="menu">
            {organizerEffortOptions.map((option) => <button aria-checked={option.value === value.reasoningEffort} key={option.value} onClick={() => updateOption({ reasoningEffort: option.value })} role="menuitemradio" type="button"><span>{option.label}</span>{option.value === value.reasoningEffort ? <span aria-hidden="true">✓</span> : null}</button>)}
          </div>
        </div>
      </div>
    </details>
  );
}

function displayTime(value: string) {
  return new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(value));
}

export default function CaptureInboxClient() {
  const [captures, setCaptures] = useState<Capture[]>([]);
  const [organizationJobs, setOrganizationJobs] = useState<CaptureOrganizationJob[]>([]);
  const [formatImportJobs, setFormatImportJobs] = useState<CaptureOrganizationJob[]>([]);
  const [organizationOptions, setOrganizationOptions] = useState<Record<string, CodexOrganizerOptions>>({});
  const [view, setView] = useState<CaptureStatus>("inbox");
  const [rawText, setRawText] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formattingCaptureIds, setFormattingCaptureIds] = useState<Set<string>>(() => new Set());
  const [deletingCaptureId, setDeletingCaptureId] = useState("");
  const [capturePendingDeletion, setCapturePendingDeletion] = useState<Capture | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const loadLibrary = useCallback(async () => {
    const response = await fetch("/api/captures", { cache: "no-store" });
    if (!response.ok) throw new Error("无法读取提示词采集箱");
    const library = parseCaptureInboxResponse(await response.json());
    setCaptures(library.captures);
    setOrganizationJobs(library.organizationJobs);
    setFormatImportJobs(library.formatImportJobs);
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/captures", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("无法读取提示词采集箱");
        return parseCaptureInboxResponse(await response.json());
      })
      .then((library) => {
        if (cancelled) return;
        setCaptures(library.captures);
        setOrganizationJobs(library.organizationJobs);
        setFormatImportJobs(library.formatImportJobs);
      })
      .catch((reason: Error) => { if (!cancelled) setError(reason.message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  const visible = useMemo(() => captures.filter((capture) => capture.status === view), [captures, view]);
  const inboxCount = captures.filter((capture) => capture.status === "inbox").length;
  const convertedCount = captures.length - inboxCount;
  const jobByCaptureId = useMemo(() => new Map(organizationJobs.map((job) => [job.captureId, job])), [organizationJobs]);
  const formatJobByCaptureId = useMemo(() => new Map(formatImportJobs.map((job) => [job.captureId, job])), [formatImportJobs]);
  const hasActiveJobs = [...organizationJobs, ...formatImportJobs].some((job) => job.status === "queued" || job.status === "running");

  useEffect(() => {
    if (!hasActiveJobs) return;
    const interval = window.setInterval(() => { void loadLibrary().catch((reason: Error) => setError(reason.message)); }, 1000);
    return () => window.clearInterval(interval);
  }, [hasActiveJobs, loadLibrary]);

  async function pasteFromClipboard() {
    setError("");
    try {
      setRawText(await navigator.clipboard.readText());
    } catch {
      setError("浏览器无法读取剪贴板，请在输入框中手动粘贴");
    }
  }

  async function saveCapture() {
    setSaving(true);
    setMessage("");
    setError("");
    try {
      const response = await fetch("/api/captures", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind: "text", rawText, sourceUrl }),
      });
      const body = await response.json() as Capture & { error?: string };
      if (!response.ok) throw new Error(body.error ?? "保存失败");
      setCaptures((current) => [body, ...current]);
      setRawText("");
      setSourceUrl("");
      setView("inbox");
      setMessage("已保存到采集箱");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "保存失败");
    } finally {
      setSaving(false);
    }
  }

  async function remove(capture: Capture) {
    setDeletingCaptureId(capture.id);
    try {
      const response = await fetch(`/api/captures/${capture.id}`, { method: "DELETE" });
      if (!response.ok) throw new Error("无法删除这条采集内容");
      setCaptures((current) => current.filter((item) => item.id !== capture.id));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "无法删除这条采集内容");
    } finally {
      setCapturePendingDeletion(null);
      setDeletingCaptureId("");
    }
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setMessage("已复制采集原文");
    } catch {
      setError("浏览器无法访问剪贴板");
    }
  }

  function organizationOptionFor(captureId: string) {
    return organizationOptions[captureId] ?? defaultCodexOrganizerOptions;
  }

  function setOrganizationOption(captureId: string, update: Partial<CodexOrganizerOptions>) {
    setOrganizationOptions((current) => ({ ...current, [captureId]: { ...defaultCodexOrganizerOptions, ...current[captureId], ...update } }));
  }

  async function organize(capture: Capture) {
    if (formattingCaptureIds.has(capture.id) || formatJobByCaptureId.has(capture.id)) return;
    setMessage("");
    setError("");
    try {
      const response = await fetch(`/api/captures/${capture.id}/organize`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(organizationOptionFor(capture.id)),
      });
      const body = await response.json() as { job?: CaptureOrganizationJob; error?: string };
      if (!response.ok || !body.job) throw new Error(body.error ?? "无法加入整理队列");
      setOrganizationJobs((current) => [body.job as CaptureOrganizationJob, ...current.filter((job) => job.id !== body.job?.id)]);
      setMessage(body.job.status === "queued" ? "已加入整理队列" : "该内容正在整理中");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "无法加入整理队列");
    }
  }

  async function formatCapture(capture: Capture) {
    if (formattingCaptureIds.has(capture.id) || jobByCaptureId.has(capture.id)) return;
    setFormattingCaptureIds((current) => new Set(current).add(capture.id));
    setMessage("");
    setError("");
    try {
      const response = await fetch(`/api/captures/${capture.id}/format`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(organizationOptionFor(capture.id)),
      });
      const body = await response.json() as { job?: CaptureOrganizationJob; error?: string };
      if (!response.ok || !body.job) throw new Error(body.error ?? "格式整理并入库失败");
      setFormatImportJobs((current) => [body.job as CaptureOrganizationJob, ...current.filter((job) => job.id !== body.job?.id)]);
      setMessage("已加入格式整理入库队列");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "格式整理并入库失败");
    } finally {
      setFormattingCaptureIds((current) => {
        const next = new Set(current);
        next.delete(capture.id);
        return next;
      });
    }
  }

  async function cancelOrganization(captureId: string) {
    try {
      const response = await fetch(`/api/captures/${captureId}/organize`, { method: "DELETE" });
      const body = await response.json() as { job?: CaptureOrganizationJob; error?: string };
      if (!response.ok || !body.job) throw new Error(body.error ?? "无法取消整理");
      setOrganizationJobs((current) => [body.job as CaptureOrganizationJob, ...current.filter((job) => job.id !== body.job?.id)]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "无法取消整理");
    }
  }

  async function cancelFormatImport(captureId: string) {
    try {
      const response = await fetch(`/api/captures/${captureId}/format`, { method: "DELETE" });
      const body = await response.json() as { job?: CaptureOrganizationJob; error?: string };
      if (!response.ok || !body.job) throw new Error(body.error ?? "无法取消格式整理");
      setFormatImportJobs((current) => [body.job as CaptureOrganizationJob, ...current.filter((job) => job.id !== body.job?.id)]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "无法取消格式整理");
    }
  }

  return (
    <main className="prompts-page">
      <header className="prompts-top inbox-top">
        <div><p className="eyebrow">PROMPT CAPTURE INBOX</p><h1>提示词采集箱</h1></div>
        <Link className="secondary-link" href="/prompts">提示词资料室</Link>
      </header>

      <div className="inbox-layout">
        <section className="capture-compose">
          <div className="capture-section-head">
            <div><p className="eyebrow">QUICK CAPTURE</p><h2>快速粘贴</h2></div>
            <button onClick={pasteFromClipboard} type="button">读取剪贴板</button>
          </div>
          <label>提示词原文<textarea rows={6} value={rawText} onChange={(event) => setRawText(event.target.value)} placeholder="在这里粘贴刚刚看到的提示词…" /></label>
          <label>来源网址 <small>选填</small><input value={sourceUrl} onChange={(event) => setSourceUrl(event.target.value)} placeholder="https://" /></label>
          {message ? <p className="ok">{message}</p> : null}
          {error ? <p className="bad">{error}</p> : null}
          <button className="primary capture-save" disabled={saving || !rawText.trim()} onClick={saveCapture} type="button">{saving ? "保存中…" : "保存到采集箱"}</button>
          <div className="extension-note">
            <strong>浏览网页时直接采集</strong>
            <p>安装仓库中的 Yingzao Capture 扩展后，选中文字右键或按 Command + Shift + Y，即可把原文和来源页送到这里。</p>
            <code>extensions/yingzao-capture</code>
          </div>
        </section>

        <section className="capture-library">
          <div className="capture-library-head">
            <div><p className="eyebrow">CAPTURED ITEMS</p><h2>{view === "inbox" ? `${inboxCount} 条待整理` : `${convertedCount} 条已整理`}</h2></div>
            <div className="capture-tabs" role="tablist" aria-label="采集状态">
              <button aria-selected={view === "inbox"} onClick={() => setView("inbox")} role="tab" type="button">待整理 {inboxCount}</button>
              <button aria-selected={view === "converted"} onClick={() => setView("converted")} role="tab" type="button">已整理 {convertedCount}</button>
            </div>
          </div>

          {loading ? <p className="state">正在读取…</p> : visible.length === 0 ? (
            <div className="capture-empty"><strong>{view === "inbox" ? "采集箱还是空的" : "还没有整理完成的内容"}</strong><p>{view === "inbox" ? "粘贴一段提示词，或者通过浏览器扩展快速收录。" : "待整理内容转成正式提示词后会保留在这里。"}</p></div>
          ) : (
            <div className="capture-list">
              {visible.map((capture) => (
                <article className="capture-card" key={capture.id}>
                  {capture.imageUrl ? <a className="capture-image" href={capture.imageUrl} rel="noreferrer" target="_blank"><img alt="采集的网页参考图" src={capture.imageUrl} /></a> : null}
                  <div className="capture-card-body">
                    <div className="capture-meta"><span>{kindLabel[capture.kind]}</span><time>{displayTime(capture.capturedAt)}</time></div>
                    {capture.rawText ? <p>{capture.rawText}</p> : <p className="capture-muted">仅采集了来源页面或图片</p>}
                    <div className="capture-source">
                      {capture.sourceUrl ? <a href={capture.sourceUrl} rel="noreferrer" target="_blank" title={capture.sourceUrl}>查看来源 ↗</a> : <span>未记录来源</span>}
                    </div>
                    {jobByCaptureId.get(capture.id)?.status === "queued" ? <p className="capture-job-state" data-status="queued">Codex 整理排队中</p> : null}
                    {jobByCaptureId.get(capture.id)?.status === "running" ? <p className="capture-job-state" data-status="running">正在由 Codex 整理…</p> : null}
                    {formatJobByCaptureId.get(capture.id)?.status === "queued" ? <p className="capture-job-state" data-status="queued">格式整理排队中</p> : null}
                    {formatJobByCaptureId.get(capture.id)?.status === "running" && formatJobByCaptureId.get(capture.id)?.stage === "formatting" ? <p className="capture-job-state" data-status="formatting">正在按语义整理格式…</p> : null}
                    {formatJobByCaptureId.get(capture.id)?.status === "running" && formatJobByCaptureId.get(capture.id)?.stage === "extracting" ? <p className="capture-job-state" data-status="running">正在提取标题、分类、标签，并在需要时生成中文版本…</p> : null}
                    {jobByCaptureId.get(capture.id)?.status === "failed" ? <p className="capture-card-error" role="alert">{jobByCaptureId.get(capture.id)?.error}</p> : null}
                    {formatJobByCaptureId.get(capture.id)?.status === "failed" ? <p className="capture-card-error" role="alert">{formatJobByCaptureId.get(capture.id)?.error}</p> : null}
                    {jobByCaptureId.get(capture.id)?.status === "cancelled" ? <p className="capture-job-state" data-status="cancelled">已取消整理</p> : null}
                    {formatJobByCaptureId.get(capture.id)?.status === "cancelled" ? <p className="capture-job-state" data-status="cancelled">已取消格式整理</p> : null}
                    {jobByCaptureId.get(capture.id)?.partial ? <p className="capture-card-error" role="alert">{jobByCaptureId.get(capture.id)?.error || "提示词已创建，但采集状态未完整更新"}</p> : null}
                    <div className="capture-actions">
                      {capture.rawText ? <button onClick={() => copy(capture.rawText)} type="button">复制原文</button> : null}
                      {capture.status === "inbox" && capture.rawText ? ["queued", "running"].includes(jobByCaptureId.get(capture.id)?.status ?? "") ? (
                        <button className="capture-cancel" onClick={() => cancelOrganization(capture.id)} type="button">取消 Codex 整理</button>
                      ) : ["queued", "running"].includes(formatJobByCaptureId.get(capture.id)?.status ?? "") ? (
                        <button className="capture-cancel" onClick={() => cancelFormatImport(capture.id)} type="button">取消格式整理</button>
                      ) : (
                        <>
                          <OrganizerOptionsMenu onChange={(update) => setOrganizationOption(capture.id, update)} value={organizationOptionFor(capture.id)} />
                          <button className="capture-format" disabled={formattingCaptureIds.has(capture.id)} onClick={() => formatCapture(capture)} type="button">{formattingCaptureIds.has(capture.id) ? "格式整理中…" : "格式整理并入库"}</button>
                          <button className="capture-organize" disabled={formattingCaptureIds.has(capture.id)} onClick={() => organize(capture)} type="button">{jobByCaptureId.get(capture.id)?.status === "failed" ? "重新整理" : "整理并入库"}</button>
                        </>
                      ) : capture.promptId ? <Link href={`/prompts/${capture.promptId}`}>查看提示词</Link> : null}
                      {jobByCaptureId.get(capture.id)?.partial && jobByCaptureId.get(capture.id)?.promptId ? <Link href={`/prompts/${jobByCaptureId.get(capture.id)?.promptId}`}>打开已创建提示词</Link> : null}
                      <button className="danger-link" disabled={formattingCaptureIds.has(capture.id) || ["queued", "running"].includes(jobByCaptureId.get(capture.id)?.status ?? "") || ["queued", "running"].includes(formatJobByCaptureId.get(capture.id)?.status ?? "")} onClick={() => setCapturePendingDeletion(capture)} type="button">删除</button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
      <ConfirmationDialog
        confirmLabel="删除采集内容"
        description="这条采集原文、来源信息和尚未入库的素材关联都会被永久移除。"
        onCancel={() => setCapturePendingDeletion(null)}
        onConfirm={() => { if (capturePendingDeletion) void remove(capturePendingDeletion); }}
        open={capturePendingDeletion !== null}
        pending={Boolean(deletingCaptureId)}
        title="删除这条采集内容？"
      />
    </main>
  );
}
