"use client";

import { useCallback, useState } from "react";
import type { Asset } from "@/lib/assets";
import type { PromptPreviewMode } from "@/lib/prompt-assets";
import type { loadedPromptClientState } from "@/lib/prompt-client-state";

export function usePromptMediaState() {
  const [activeResultId, setActiveResultId] = useState("");
  const [sourceAssets, setSourceAssets] = useState<Asset[]>([]);
  const [activeSourceAssetId, setActiveSourceAssetId] = useState("");
  const [previewMode, setPreviewMode] = useState<PromptPreviewMode>("generated");
  const [previewSlideDirection, setPreviewSlideDirection] = useState<-1 | 1 | null>(null);

  const initializeMedia = useCallback((state: ReturnType<typeof loadedPromptClientState>) => {
    setActiveResultId(state.activeResultId);
    setSourceAssets(state.sourceAssets);
    setActiveSourceAssetId(state.activeSourceAssetId);
    setPreviewMode(state.previewMode);
    setPreviewSlideDirection(null);
  }, []);

  return {
    activeResultId, sourceAssets, activeSourceAssetId, previewMode, previewSlideDirection,
    setActiveResultId, setSourceAssets, setActiveSourceAssetId, setPreviewMode, setPreviewSlideDirection, initializeMedia,
  };
}
