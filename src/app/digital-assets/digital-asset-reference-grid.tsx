"use client";
/* eslint-disable @next/next/no-img-element -- images use controlled asset file endpoints. */

import ImageOverlayActions, { ImageOverlayAction, imageOverlayHostClassName } from "@/app/components/image-overlay-actions";
import SelectMenu from "@/app/components/select-menu";
import { canonicalReferenceCategory, referenceCategoriesFor } from "@/lib/digital-asset-schema";
import type { DigitalAsset, DigitalAssetReference } from "@/lib/digital-assets";

export type ReferenceGridActions = {
  onPreview: (id: string, trigger: HTMLElement, referenceIds: string[]) => void;
  onDelete: (id: string, trigger: HTMLElement) => void;
  onCategoryChange: (id: string, role: string) => void;
  savingId: string;
  deleting: boolean;
};

export default function DigitalAssetReferenceGrid({ asset, references, outfits, actions, selection, coverId, onSetCover, pending = false }: {
  asset: DigitalAsset;
  references: DigitalAssetReference[];
  outfits: Array<{ id: string; name: string }>;
  actions: ReferenceGridActions;
  selection?: { ids: string[]; onToggle: (id: string) => void };
  coverId?: string;
  onSetCover?: (id: string) => void;
  pending?: boolean;
}) {
  const categoryOptions = referenceCategoriesFor(asset.kind).map((category) => ({ value: category.key, label: category.label }));
  return <div className={`asset-reference-grid${selection ? " asset-reference-selection" : ""}`}>
    {references.map((reference) => {
      const image = <img alt={`${asset.name} 的${reference.label}`} decoding="async" loading="lazy" src={`/api/digital-assets/${asset.id}/references/${reference.id}/file`} />;
      const group = asset.outfitGroups?.find((item) => item.id === reference.outfitGroupId);
      if (selection) return <label data-selected={selection.ids.includes(reference.id)} key={reference.id}>
        <input aria-label={`选择归组图片${reference.label}`} checked={selection.ids.includes(reference.id)} disabled={pending} onChange={() => selection.onToggle(reference.id)} type="checkbox" />
        {image}<span><strong>{reference.label}</strong><small>{group?.name || "待分组"}</small></span>
      </label>;
      return <figure key={reference.id}>
        <div className={`asset-reference-visual ${imageOverlayHostClassName}`}>
          <button aria-label={`放大查看${reference.label}`} className="asset-reference-preview-trigger" onClick={(event) => actions.onPreview(reference.id, event.currentTarget, references.map((item) => item.id))} type="button">{image}</button>
          <ImageOverlayActions label={`${reference.label}图片操作`}>
            {onSetCover ? <ImageOverlayAction aria-label={`设为穿搭主图${reference.label}`} aria-pressed={coverId === reference.id} disabled={pending || coverId === reference.id} onClick={() => onSetCover(reference.id)}>
              <svg aria-hidden="true" fill="none" viewBox="0 0 24 24"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9L12 3Z" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.7" /></svg>
            </ImageOverlayAction> : null}
            <ImageOverlayAction aria-label={`删除参考图${reference.label}`} disabled={actions.savingId === reference.id || actions.deleting || pending} onClick={(event) => actions.onDelete(reference.id, event.currentTarget)} tone="danger"><svg aria-hidden="true" fill="none" viewBox="0 0 24 24"><path d="M4 7h16m-10 4v6m4-6v6M9 7l1-2h4l1 2m-9 0 1 13h10l1-13" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" /></svg></ImageOverlayAction>
          </ImageOverlayActions>
        </div>
        <figcaption><strong>{reference.label}</strong>{coverId === reference.id ? <small className="asset-outfit-primary">穿搭主图</small> : group ? <small>{group.name}</small> : null}
          {reference.sourceAssetId ? <small>来源服饰：{outfits.find((outfit) => outfit.id === reference.sourceAssetId)?.name || reference.sourceAssetId}</small> : null}
          <label><span>分类</span><SelectMenu ariaLabel={`${reference.label}的分类`} disabled={actions.savingId === reference.id || actions.deleting || pending} onChange={(role) => actions.onCategoryChange(reference.id, role)} options={categoryOptions} value={canonicalReferenceCategory(asset.kind, reference.role)} /></label>
        </figcaption>
      </figure>;
    })}
  </div>;
}
