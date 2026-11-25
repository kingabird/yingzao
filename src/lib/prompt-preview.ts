import type { Asset } from "./assets";
import type { Prompt } from "./prompts";
import { promptResultMediaUrl } from "./prompt-assets";

export type PromptPreviewAsset = Pick<Asset, "id" | "kind" | "status" | "width" | "height" | "createdAt">;

export type PromptPreview = {
  url: string;
  origin: "generated" | "downloaded";
  isPortrait: boolean;
};

function isPortrait(width: number, height: number) {
  return width > 0 && height / width >= 1.5;
}

export function canExpandPromptPreview(kind?: "image" | "video") {
  return kind === "image";
}

const minPreviewZoom = 50;
const maxPreviewZoom = 200;
const previewZoomStep = 25;

export function resolveAdjacentImageIndex(count: number, current: number, direction: -1 | 1) {
  if (count <= 1) return 0;
  return (current + direction + count) % count;
}

export function promptPreviewSlideClass(direction: -1 | 1) {
  return direction === 1 ? "image-preview-slide-next" : "image-preview-slide-previous";
}

export function nextPromptPreviewZoom(current: number, direction: -1 | 1) {
  return Math.min(maxPreviewZoom, Math.max(minPreviewZoom, current + direction * previewZoomStep));
}

export function retainPromptPreviewZoom(zoom: number) {
  return zoom;
}

export function createImagePreviewSession(items: { id: string }[], activeId: string) {
  return {
    activeIndex: Math.max(0, items.findIndex((item) => item.id === activeId)),
    slideDirection: null as -1 | 1 | null,
    zoom: 100,
  };
}

export type PromptPreviewKeyboardAction = "close" | "previous" | "next";

export function bindPromptPreviewKeyboardShortcuts(target: EventTarget, onAction: (action: PromptPreviewKeyboardAction) => void) {
  const handleKeyDown: EventListener = (event) => {
    const key = (event as KeyboardEvent).key;
    const action = key === "Escape"
      ? "close"
      : key === "ArrowLeft"
        ? "previous"
        : key === "ArrowRight"
          ? "next"
          : null;
    if (!action) return;
    event.preventDefault();
    onAction(action);
  };
  target.addEventListener("keydown", handleKeyDown);
  return () => target.removeEventListener("keydown", handleKeyDown);
}

export function selectPromptPreview(prompt: Prompt, asset?: PromptPreviewAsset): PromptPreview | undefined {
  const result = [...prompt.results].reverse().find((item) => item.kind === "image" || Boolean(item.posterUrl));
  if (result) {
    const url = result.kind === "image" ? promptResultMediaUrl(prompt.id, result) : result.posterUrl!;
    return { url, origin: "generated", isPortrait: false };
  }
  if (asset?.kind === "image" && asset.status === "ready") {
    return { url: `/api/assets/${asset.id}/file`, origin: "downloaded", isPortrait: isPortrait(asset.width, asset.height) };
  }
  return undefined;
}
