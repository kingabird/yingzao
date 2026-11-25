"use client";

import { useMemo, useRef, useState } from "react";
import type {
  VideoDigitalAssetAssociationOption,
  VideoPromptAssociationOption,
  VideoRelatedDigitalAsset,
  VideoRelatedPrompt,
} from "@/lib/video-project-associations";
import { removeVideoAssetLink, removeVideoPromptLink } from "@/lib/video-workspace-api";

type AssociationDialog = "prompt" | "asset" | null;

export function useVideoProjectAssociations({
  projectId,
  relatedPrompts,
  relatedAssets,
  assetOptions,
  setMessage,
}: {
  projectId: string;
  relatedPrompts: VideoRelatedPrompt[];
  relatedAssets: VideoRelatedDigitalAsset[];
  assetOptions: VideoDigitalAssetAssociationOption[];
  setMessage: (message: string) => void;
}) {
  const [promptAssociations, setPromptAssociations] = useState(relatedPrompts);
  const [assetAssociations, setAssetAssociations] = useState(relatedAssets);
  const [availableAssets, setAvailableAssets] = useState(assetOptions);
  const [associationDialog, setAssociationDialog] = useState<AssociationDialog>(null);
  const [associationSavingId, setAssociationSavingId] = useState("");
  const promptAssociationTriggerRef = useRef<HTMLButtonElement | null>(null);
  const assetAssociationTriggerRef = useRef<HTMLButtonElement | null>(null);

  const explicitPromptIds = useMemo(
    () => new Set(promptAssociations.filter((item) => item.canRemove).map((item) => item.id)),
    [promptAssociations],
  );

  function savePromptAssociation(option: VideoPromptAssociationOption) {
    setPromptAssociations((current) => {
      const existing = current.find((item) => item.id === option.id);
      if (!existing) return [...current, { ...option, associationSource: "explicit", canRemove: true }];
      return current.map((item) =>
        item.id === option.id
          ? { ...item, associationSource: item.associationSource === "frame" ? "both" : item.associationSource, canRemove: true }
          : item,
      );
    });
    setAssociationDialog(null);
    setMessage(`已关联提示词“${option.title}”。`);
  }

  function saveAssetAssociation(
    option: VideoDigitalAssetAssociationOption,
    link: { role: string; note: string; referenceIds: string[] },
  ) {
    setAvailableAssets((current) => current.map((item) => (item.id === option.id ? { ...item, link } : item)));
    setAssetAssociations((current) => {
      const existing = current.find((item) => item.id === option.id);
      if (!existing) {
        return [
          ...current,
          {
            id: option.id,
            href: option.href,
            name: option.name,
            kind: option.kind,
            referenceCount: option.references.length,
            revision: option.revision,
            associationSource: "explicit",
            canRemove: true,
          },
        ];
      }
      return current.map((item) =>
        item.id === option.id
          ? { ...item, associationSource: item.associationSource === "frame" ? "both" : item.associationSource, canRemove: true }
          : item,
      );
    });
    setAssociationDialog(null);
    setMessage(`已关联数字资产“${option.name}”。`);
  }

  async function removePromptAssociation(promptId: string) {
    const item = promptAssociations.find((prompt) => prompt.id === promptId);
    if (!item?.canRemove || associationSavingId) return;
    setAssociationSavingId(`prompt:${promptId}`);
    setMessage("");
    try {
      await removeVideoPromptLink(projectId, promptId);
      setPromptAssociations((current) =>
        current.flatMap((prompt) =>
          prompt.id !== promptId
            ? [prompt]
            : prompt.associationSource === "both"
              ? [{ ...prompt, associationSource: "frame" as const, canRemove: false }]
              : [],
        ),
      );
      setMessage(`已移除提示词“${item.title}”的手动关联。`);
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "无法移除提示词关联");
    } finally {
      setAssociationSavingId("");
    }
  }

  async function removeAssetAssociation(assetId: string) {
    const item = assetAssociations.find((asset) => asset.id === assetId);
    if (!item?.canRemove || associationSavingId) return;
    setAssociationSavingId(`asset:${assetId}`);
    setMessage("");
    try {
      await removeVideoAssetLink(projectId, assetId);
      setAvailableAssets((current) => current.map((asset) => (asset.id === assetId ? { ...asset, link: undefined } : asset)));
      setAssetAssociations((current) =>
        current.flatMap((asset) =>
          asset.id !== assetId
            ? [asset]
            : asset.associationSource === "both"
              ? [{ ...asset, associationSource: "frame" as const, canRemove: false }]
              : [],
        ),
      );
      setMessage(`已移除数字资产“${item.name}”的手动关联。`);
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "无法移除数字资产关联");
    } finally {
      setAssociationSavingId("");
    }
  }

  return {
    promptAssociations,
    setPromptAssociations,
    assetAssociations,
    setAssetAssociations,
    availableAssets,
    setAvailableAssets,
    associationDialog,
    setAssociationDialog,
    associationSavingId,
    explicitPromptIds,
    promptAssociationTriggerRef,
    assetAssociationTriggerRef,
    savePromptAssociation,
    saveAssetAssociation,
    removePromptAssociation,
    removeAssetAssociation,
  };
}
