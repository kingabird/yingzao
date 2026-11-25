import { resolveAdjacentImageIndex } from "@/lib/prompt-preview";
import CloseButton from "@/app/components/close-button";
import ImageCarousel, { type ImageCarouselItem } from "./image-carousel";

export type ImagePreviewItem = ImageCarouselItem;

type ImagePreviewDialogFrameProps = {
  activeId: string;
  classNames?: {
    close: string;
    dialog: string;
    navigation: string;
    zoom: string;
  };
  dialogRef?: React.Ref<HTMLElement>;
  items: ImagePreviewItem[];
  label?: string;
  onClose: () => void;
  onSelect: (id: string, direction?: -1 | 1) => void;
  onZoomIn?: () => void;
  onZoomOut?: () => void;
  slideDirection?: -1 | 1 | null;
  zoom: number;
};

const defaultClassNames = { close: "", dialog: "", navigation: "", zoom: "" };

export function ImagePreviewDialogFrame({ activeId, classNames = defaultClassNames, dialogRef, items, label = "放大查看图片", onClose, onSelect, onZoomIn = () => {}, onZoomOut = () => {}, slideDirection = null, zoom }: ImagePreviewDialogFrameProps) {
  const activeIndex = Math.max(0, items.findIndex((item) => item.id === activeId));
  const image = items[activeIndex] ?? items[0];
  if (!image) return null;

  function changeImage(direction: -1 | 1) {
    if (items.length <= 1) return;
    const nextIndex = resolveAdjacentImageIndex(items.length, activeIndex, direction);
    onSelect(items[nextIndex].id, direction);
  }

  return (
    <section aria-label={label} aria-modal="true" className={classNames.dialog} ref={dialogRef} role="dialog" tabIndex={-1}>
      <CloseButton aria-label="关闭图片预览" className={classNames.close} data-dialog-initial-focus onClick={onClose} />
      {items.length > 1 ? <>
        <button aria-label="查看上一张图片" className={classNames.navigation} data-direction="previous" onClick={() => changeImage(-1)} type="button">‹</button>
        <button aria-label="查看下一张图片" className={classNames.navigation} data-direction="next" onClick={() => changeImage(1)} type="button">›</button>
      </> : null}
      <ImageCarousel activeId={image.id} ariaLabel="放大图片列表" items={items} onActiveChange={onSelect} slideDirection={slideDirection} variant="dialog" zoom={zoom} />
      <div aria-label="图片缩放" className={classNames.zoom} role="group">
        <button aria-label="缩小图片" disabled={zoom <= 50} onClick={onZoomOut} type="button">−</button>
        <output aria-live="polite">{zoom}%</output>
        <button aria-label="放大图片" disabled={zoom >= 200} onClick={onZoomIn} type="button">＋</button>
      </div>
    </section>
  );
}
