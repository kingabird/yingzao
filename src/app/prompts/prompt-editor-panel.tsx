"use client";
/* eslint-disable @next/next/no-img-element -- pose images are served by protected dynamic file routes. */

import { imageStylePresets, isImageStylePresetApplied } from "@/lib/prompt-style-presets";
import type { PromptMediaType } from "@/lib/prompts";
import SelectMenu from "@/app/components/select-menu";
import type { usePromptDetail } from "./use-prompt-detail";

function displayDate(value: string) {
  return new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "numeric", day: "numeric" }).format(new Date(value));
}

export default function PromptEditorPanel({ controller }: { controller: ReturnType<typeof usePromptDetail>["editor"] }) {
  const {
    selected, draft, tagsInputValue, saving, previewMode, activeResult, activePositive, activeNegative, activeActionPrompt,
    isActionGroup, hasBothPromptLanguages, promptLanguage, stylePresetCopy, stylePresetLanguage, message,
    error, setDraft, setPromptLanguage, setMediaType, changeTagsInput, requestSourceTextRestore, restoreSourceTextTriggerRef, toggleStylePreset, updateActiveAction,
    selectedPose, selectedPoseVariant, posePickerTriggerRef, setPosePickerOpen, clearPose,
    selectedArticle, articlePickerTriggerRef, articleReaderTriggerRef, linkingArticle, setArticlePickerOpen, setArticleReaderOpen, linkArticle, copy, save,
  } = controller;

  return (
    <aside className="editor">
      <div className="editor-head">
        <div><p className="eyebrow">{selected ? `EDIT PROMPT · v${selected.versions.length}` : "NEW PROMPT"}</p><h2>提示词内容</h2></div>
        <button disabled={!activePositive} onClick={copy} type="button">{activeActionPrompt ? "复制组合提示词" : selectedPoseVariant ? "复制提示词 · 另有动作参考" : "复制提示词"}</button>
      </div>

      {message ? <p className="ok">{message}</p> : null}
      {error ? <p className="bad">{error}</p> : null}

      <div className="form detail-form">
        {previewMode === "generated" && activeResult && (isActionGroup || activeResult.action || activeResult.actionPrompt) ? <section className="action-prompt-editor" aria-labelledby="active-action-heading">
          <div className="action-prompt-editor-head"><div><span id="active-action-heading">当前动作</span><strong>{activeResult.action || "未命名动作"}</strong></div><small>复制时追加到基础提示词</small></div>
          <label>动作名称<input value={activeResult.action ?? ""} onChange={(event) => updateActiveAction({ action: event.target.value, actionPrompt: activeResult.actionPrompt })} /></label>
          <label>动作提示词<textarea rows={4} value={activeResult.actionPrompt ?? activeResult.action ?? ""} onChange={(event) => updateActiveAction({ action: activeResult.action, actionPrompt: event.target.value })} /></label>
        </section> : null}
        <div className="prompt-context-cards">
          {draft.mediaType === "image" ? <section className="prompt-pose-control" aria-labelledby="prompt-pose-heading">
            <div className="prompt-pose-control-head"><div><span id="prompt-pose-heading">动作控制</span><small>独立视觉参考，不写入动作提示词</small></div>{selectedPoseVariant ? <button onClick={clearPose} type="button">移除</button> : null}</div>
            {selectedPose && selectedPoseVariant ? <><div className="prompt-pose-selected"><img alt={`${selectedPose.name} · ${selectedPoseVariant.label}`} src={`/api/pose-assets/${selectedPose.id}/variants/${selectedPoseVariant.id}/file`} /><div><strong>{selectedPose.name}</strong><span>{selectedPoseVariant.label}</span><small>生成时解析并传入这一张图片</small></div><button onClick={() => setPosePickerOpen(true)} ref={posePickerTriggerRef} type="button">更换</button></div>{selectedPose.status === "archived" ? <p className="prompt-pose-warning">这条动作已归档，当前引用仅供查看；恢复动作后才能生成。</p> : <p className="prompt-pose-hint">视觉动作控制已启用，动作文字仅补充表情、力度或细节。</p>}</> : <button className="prompt-pose-empty" onClick={() => setPosePickerOpen(true)} ref={posePickerTriggerRef} type="button"><strong>选择动作参考</strong><span>从动作库选择中性模型、融合图或其他视觉版本</span></button>}
          </section> : null}
          <section className="prompt-article-control" aria-labelledby="prompt-article-heading">
            <div className="prompt-article-control-head"><div><span id="prompt-article-heading">关联文章</span><small>仅关联已完成文章，点击标题可直接阅读</small></div></div>
            {draft.articleId ? <div className="prompt-article-linked">
              <button className="prompt-article-open" disabled={!selectedArticle} onClick={() => setArticleReaderOpen(true)} ref={articleReaderTriggerRef} type="button"><span>{selectedArticle?.title ?? "关联的文章已不存在"}</span><small>{selectedArticle ? `${selectedArticle.type === "carousel" ? "图文轮播" : "普通文章"} · 查看文章` : draft.articleId}</small></button>
              <div><button disabled={linkingArticle} onClick={() => setArticlePickerOpen(true)} ref={articlePickerTriggerRef} type="button">更换</button><button disabled={linkingArticle} onClick={() => void linkArticle(undefined)} type="button">移除</button></div>
            </div> : <button className="prompt-article-empty-action" disabled={!selected} onClick={() => setArticlePickerOpen(true)} ref={articlePickerTriggerRef} type="button"><strong>{selected ? "关联已完成文章" : "保存提示词后可关联文章"}</strong><span>关联后可从当前提示词直接打开文章阅读弹窗</span></button>}
          </section>
        </div>
        <div className="prompt-textarea-field">
          <div className="prompt-textarea-head">
            <label htmlFor="positive-prompt">{isActionGroup ? "基础提示词" : "正向提示词"}</label>
            {hasBothPromptLanguages ? <div className="prompt-language-switch" aria-label="提示词语言"><button aria-pressed={promptLanguage === "zh"} onClick={() => setPromptLanguage("zh")} type="button">中文</button><button aria-pressed={promptLanguage === "source"} onClick={() => setPromptLanguage("source")} type="button">EN</button></div> : null}
          </div>
          {draft.mediaType === "image" ? <section className="style-presets" aria-labelledby="style-presets-heading">
            <div className="style-presets-head"><span id="style-presets-heading">{stylePresetCopy.heading}</span><small>{stylePresetCopy.hint}</small></div>
            <div className="style-presets-list">
              {imageStylePresets.map((preset) => <button aria-pressed={isImageStylePresetApplied(activePositive, preset, stylePresetLanguage)} key={preset.id} onClick={() => toggleStylePreset(preset)} title={preset.description[stylePresetLanguage]} type="button">{preset.label[stylePresetLanguage]}</button>)}
            </div>
          </section> : null}
          <textarea className="positive-prompt-textarea" id="positive-prompt" value={activePositive} onChange={(event) => setDraft((current) => promptLanguage === "zh" ? { ...current, positiveZh: event.target.value } : { ...current, positive: event.target.value })} placeholder="描述画面、构图、光线与风格…" />
        </div>
        <label>负向提示词<textarea rows={4} value={activeNegative} onChange={(event) => setDraft((current) => promptLanguage === "zh" ? { ...current, negativeZh: event.target.value } : { ...current, negative: event.target.value })} /></label>
        <label>备注<textarea rows={3} value={draft.note} onChange={(event) => setDraft((current) => ({ ...current, note: event.target.value }))} /></label>

        <details className="editor-section" open>
          <summary><span>基本信息</span><small>与列表展示和筛选保持一致</small></summary>
          <div className="editor-section-fields">
            <div>
              <label>提示词类型<SelectMenu ariaLabel="提示词类型" onChange={(value) => setMediaType(value as PromptMediaType)} options={[{ value: "image", label: "图片提示词" }, { value: "video", label: "视频提示词" }]} value={draft.mediaType} /></label>
              <label>分类<input value={draft.category} onChange={(event) => setDraft((current) => ({ ...current, category: event.target.value }))} /></label>
            </div>
            <label>标签 <small>以逗号分隔</small><input value={tagsInputValue} onChange={(event) => changeTagsInput(event.target.value)} /></label>
          </div>
        </details>

        <details className="editor-section">
          <summary><span>更多</span><small>采集原文与来源</small></summary>
          <div className="editor-section-fields">
            {draft.sourceText ? (
              <section className="more-subsection source-text-section" aria-labelledby="source-text-heading">
                <div className="more-subsection-head"><h3 id="source-text-heading">采集原文</h3><small>只读保留，不会被整理覆盖</small></div>
                <pre>{draft.sourceText}</pre>
                <div className="source-text-actions">
                  <button className="section-action" onClick={requestSourceTextRestore} ref={restoreSourceTextTriggerRef} type="button">恢复为正向提示词</button>
                  {draft.source ? <a href={draft.source} rel="noreferrer" target="_blank">查看来源 ↗</a> : null}
                </div>
              </section>
            ) : null}
            {selected ? <p className="version-summary">当前版本 v{selected.versions.length} · 最后更新于 {displayDate(selected.updatedAt)}</p> : null}
          </div>
        </details>
      </div>

      <div className="actions editor-actions">
        <button disabled={saving} onClick={() => save("draft")} type="button">保存草稿</button>
        <button disabled={saving} className="publish" onClick={() => save("published")} type="button">{saving ? "保存中…" : "发布更新"}</button>
      </div>
    </aside>
  );
}
