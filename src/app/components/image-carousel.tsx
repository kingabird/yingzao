"use client";
/* eslint-disable @next/next/no-img-element -- 本地素材与生成结果地址不可预先配置 Next 图片域名。 */

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { bindPanWheelNavigationGuard, carouselItemIndex, carouselMiddleSlideIndex, fitImageWithinViewport, hasHorizontalImageOverflow, nearestCarouselSlideIndex, normalizedPanPosition, panOffsetForPosition, resolveCarouselScroll, resolveDialogCarouselGeometry, resolveDialogDragMode, type ImageSize } from "@/lib/image-carousel";

export type ImageCarouselItem = { id: string; src: string; alt: string };

type ImageCarouselProps = {
  activeId: string;
  ariaLabel: string;
  items: ImageCarouselItem[];
  onActiveChange: (id: string, direction?: -1 | 1) => void;
  onActivate?: (id: string) => void;
  slideDirection?: -1 | 1 | null;
  variant: "preview" | "dialog";
  zoom?: number;
};

type DragState = {
  pointerId: number;
  startX: number;
  startY: number;
  startScrollLeft: number;
  startScrollTop: number;
};

const recenterDelay = 180;

function availableDialogSize(): ImageSize {
  if (typeof window === "undefined") return { width: 1200, height: 800 };
  return {
    width: Math.min(1200, Math.max(1, window.innerWidth - 40)),
    height: Math.max(1, window.innerHeight - 40),
  };
}

function useNativeSnapCarousel({ activeId, currentSlideRef, enabled = true, items, onActiveChange, viewportRef }: Pick<ImageCarouselProps, "activeId" | "items" | "onActiveChange"> & { currentSlideRef: RefObject<number>; enabled?: boolean; viewportRef: RefObject<HTMLDivElement | null> }) {
  const recenterTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const initializedItemsRef = useRef("");
  const lastAnnouncedIdRef = useRef(activeId);
  const programmaticTargetSlideRef = useRef<number | null>(null);
  const viewportWidthRef = useRef(0);
  const itemIds = items.map((item) => item.id).join("\u001f");
  const stableItems = useMemo(() => items, [itemIds]); // eslint-disable-line react-hooks/exhaustive-deps
  const slides = useMemo(() => {
    if (stableItems.length <= 1) return stableItems;
    return [...stableItems, ...stableItems, ...stableItems];
  }, [stableItems]);

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (!enabled) {
      initializedItemsRef.current = "";
      return;
    }
    if (!viewport || stableItems.length === 0 || initializedItemsRef.current === itemIds) return;
    initializedItemsRef.current = itemIds;
    const itemIndex = Math.max(0, stableItems.findIndex((item) => item.id === activeId));
    const slideIndex = carouselMiddleSlideIndex(itemIndex, stableItems.length);
    currentSlideRef.current = slideIndex;
    viewportWidthRef.current = viewport.clientWidth;
    if (viewport.clientWidth > 0) viewport.scrollLeft = slideIndex * viewport.clientWidth;
  }, [activeId, currentSlideRef, enabled, itemIds, stableItems, viewportRef]);

  useEffect(() => {
    const viewport = viewportRef.current;
    lastAnnouncedIdRef.current = activeId;
    if (!enabled || !viewport || stableItems.length === 0 || viewport.clientWidth === 0) return;
    const itemIndex = stableItems.findIndex((item) => item.id === activeId);
    if (itemIndex < 0 || carouselItemIndex(currentSlideRef.current, stableItems.length) === itemIndex) {
      programmaticTargetSlideRef.current = null;
      return;
    }
    const slideIndex = nearestCarouselSlideIndex(itemIndex, currentSlideRef.current, stableItems.length);
    programmaticTargetSlideRef.current = slideIndex;
    viewport.scrollTo({ left: slideIndex * viewport.clientWidth, behavior: "smooth" });
  }, [activeId, currentSlideRef, enabled, stableItems, viewportRef]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!enabled || !viewport || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      const width = viewport.clientWidth;
      if (width <= 0 || width === viewportWidthRef.current) return;
      const alignmentSlide = programmaticTargetSlideRef.current ?? currentSlideRef.current;
      viewportWidthRef.current = width;
      currentSlideRef.current = alignmentSlide;
      programmaticTargetSlideRef.current = null;
      viewport.scrollLeft = alignmentSlide * width;
    });
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [currentSlideRef, enabled, itemIds, viewportRef]);

  useEffect(() => () => {
    if (recenterTimerRef.current) clearTimeout(recenterTimerRef.current);
  }, []);

  function handleScroll() {
    const viewport = viewportRef.current;
    if (!enabled || !viewport || viewport.clientWidth === 0 || stableItems.length === 0) return;
    const resolution = resolveCarouselScroll({
      currentSlideIndex: currentSlideRef.current,
      itemCount: stableItems.length,
      previousViewportWidth: viewportWidthRef.current,
      programmaticTargetSlideIndex: programmaticTargetSlideRef.current,
      scrollLeft: viewport.scrollLeft,
      viewportWidth: viewport.clientWidth,
    });
    viewportWidthRef.current = viewport.clientWidth;
    currentSlideRef.current = resolution.currentSlideIndex;
    programmaticTargetSlideRef.current = resolution.programmaticTargetSlideIndex;
    if (resolution.realignLeft !== null) {
      viewport.scrollLeft = resolution.realignLeft;
      return;
    }
    if (resolution.announceItemIndex !== null) {
      const item = stableItems[resolution.announceItemIndex];
      if (item && item.id !== lastAnnouncedIdRef.current) {
        lastAnnouncedIdRef.current = item.id;
        onActiveChange(item.id);
      }
    }
    if (stableItems.length <= 1) return;
    if (recenterTimerRef.current) clearTimeout(recenterTimerRef.current);
    recenterTimerRef.current = setTimeout(() => {
      const currentViewport = viewportRef.current;
      const count = stableItems.length;
      if (!currentViewport || count <= 1) return;
      const settledSlide = Math.round(currentViewport.scrollLeft / currentViewport.clientWidth);
      if (settledSlide >= count && settledSlide < count * 2) return;
      const middleSlide = carouselMiddleSlideIndex(carouselItemIndex(settledSlide, count), count);
      currentSlideRef.current = middleSlide;
      currentViewport.scrollLeft = middleSlide * currentViewport.clientWidth;
    }, recenterDelay);
  }

  return { handleScroll, slides, stableItems };
}

function DialogImageCarousel({ activeId, ariaLabel, items, onActiveChange, slideDirection, zoom = 100 }: Omit<ImageCarouselProps, "onActivate" | "variant">) {
  const dialogSurfaceRef = useRef<HTMLDivElement>(null);
  const panViewportRef = useRef<HTMLDivElement>(null);
  const nativeViewportRef = useRef<HTMLDivElement>(null);
  const nativeCurrentSlideRef = useRef(0);
  const dragRef = useRef<DragState | null>(null);
  const panPositionRef = useRef({ x: 0.5, y: 0.5 });
  const [frameAnchorId] = useState(activeId);
  const [availableSize, setAvailableSize] = useState(availableDialogSize);
  const [loadedImages, setLoadedImages] = useState<Record<string, ImageSize>>({});
  const activeIndex = Math.max(0, items.findIndex((item) => item.id === activeId));
  const activeItem = items[activeIndex] ?? items[0];
  const naturalSize = activeItem ? loadedImages[activeItem.id] ?? null : null;
  const anchorNaturalSize = loadedImages[frameAnchorId] ?? naturalSize ?? availableSize;
  const geometry = resolveDialogCarouselGeometry(anchorNaturalSize, naturalSize ?? anchorNaturalSize, availableSize, zoom);
  const { baseFrameSize, frameSize, scaledSize } = geometry;
  const horizontalOverflow = hasHorizontalImageOverflow(scaledSize.width, frameSize.width);
  const verticalOverflow = scaledSize.height - frameSize.height > 1;
  const nativeCarousel = useNativeSnapCarousel({ activeId, currentSlideRef: nativeCurrentSlideRef, enabled: !horizontalOverflow, items, onActiveChange, viewportRef: nativeViewportRef });

  function rememberImageSize(id: string, size: ImageSize) {
    setLoadedImages((current) => {
      const previous = current[id];
      if (previous?.width === size.width && previous.height === size.height) return current;
      return { ...current, [id]: size };
    });
  }

  function activePanViewport() {
    if (horizontalOverflow) return panViewportRef.current;
    const track = nativeViewportRef.current;
    if (!track) return null;
    return track.querySelector<HTMLElement>(`[data-slide-index="${nativeCurrentSlideRef.current}"] .native-image-carousel-dialog-slide-viewport`);
  }

  useEffect(() => {
    function updateAvailableSize() {
      setAvailableSize(availableDialogSize());
    }
    window.addEventListener("resize", updateAvailableSize);
    return () => window.removeEventListener("resize", updateAvailableSize);
  }, []);

  useEffect(() => {
    const surface = dialogSurfaceRef.current;
    if (!horizontalOverflow || !surface) return;
    return bindPanWheelNavigationGuard(surface);
  }, [horizontalOverflow]);

  useLayoutEffect(() => {
    const viewport = activePanViewport();
    if (!viewport) return;
    if (horizontalOverflow) viewport.scrollLeft = panOffsetForPosition(panPositionRef.current.x, viewport.scrollWidth, viewport.clientWidth);
    viewport.scrollTop = panOffsetForPosition(panPositionRef.current.y, viewport.scrollHeight, viewport.clientHeight);
  }, [activeId, frameSize.height, frameSize.width, horizontalOverflow, scaledSize.height, scaledSize.width]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!activeItem) return null;

  function finishPointerGesture(event: React.PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    dragRef.current = null;
  }

  return (
    <div
      aria-label={ariaLabel}
      className="native-image-carousel-dialog"
      data-mode={horizontalOverflow ? "pan" : "carousel"}
      data-horizontal-overflow={horizontalOverflow || undefined}
      data-pan-enabled={horizontalOverflow || verticalOverflow || undefined}
      data-zoom={zoom}
      onPointerCancel={finishPointerGesture}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        const viewport = activePanViewport();
        if (!viewport) return;
        const mode = resolveDialogDragMode(horizontalOverflow, verticalOverflow);
        if (mode === "ignore") return;
        dragRef.current = {
          pointerId: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          startScrollLeft: viewport.scrollLeft,
          startScrollTop: viewport.scrollTop,
        };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        const drag = dragRef.current;
        const viewport = activePanViewport();
        if (!drag || drag.pointerId !== event.pointerId || !viewport) return;
        const deltaX = event.clientX - drag.startX;
        const deltaY = event.clientY - drag.startY;
        if (horizontalOverflow) viewport.scrollLeft = drag.startScrollLeft - deltaX;
        if (verticalOverflow) viewport.scrollTop = drag.startScrollTop - deltaY;
        event.preventDefault();
      }}
      onPointerUp={(event) => finishPointerGesture(event)}
      ref={dialogSurfaceRef}
      role="region"
      style={{ width: `${frameSize.width}px`, height: `${frameSize.height}px` }}
    >
      {horizontalOverflow ? (
        <div className="native-image-carousel-dialog-viewport" onScroll={(event) => {
          const viewport = event.currentTarget;
          panPositionRef.current = {
            x: normalizedPanPosition(viewport.scrollLeft, viewport.scrollWidth, viewport.clientWidth),
            y: normalizedPanPosition(viewport.scrollTop, viewport.scrollHeight, viewport.clientHeight),
          };
        }} ref={panViewportRef}>
          <div className={`native-image-carousel-dialog-canvas${slideDirection === 1 ? " image-preview-slide-next" : slideDirection === -1 ? " image-preview-slide-previous" : ""}`} key={activeItem.id} style={{ width: `${Math.max(frameSize.width, scaledSize.width)}px`, height: `${Math.max(frameSize.height, scaledSize.height)}px` }}>
            <img alt={activeItem.alt} draggable={false} onLoad={(event) => rememberImageSize(activeItem.id, { width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })} src={activeItem.src} style={naturalSize ? { width: `${scaledSize.width}px`, height: `${scaledSize.height}px` } : undefined} />
          </div>
        </div>
      ) : (
        <div className="native-image-carousel native-image-carousel-dialog-track" onScroll={nativeCarousel.handleScroll} ref={nativeViewportRef}>
          {nativeCarousel.slides.map((item, slideIndex) => {
            const itemNaturalSize = loadedImages[item.id];
            const itemFittedSize = itemNaturalSize ? fitImageWithinViewport(itemNaturalSize, baseFrameSize) : null;
            const itemScaledSize = itemFittedSize ? { width: itemFittedSize.width * zoom / 100, height: itemFittedSize.height * zoom / 100 } : null;
            return (
              <div className="native-image-carousel-slide" data-slide-index={slideIndex} key={`${slideIndex}-${item.id}`}>
                <div className="native-image-carousel-dialog-slide-viewport" onScroll={(event) => {
                  const viewport = event.currentTarget;
                  panPositionRef.current.y = normalizedPanPosition(viewport.scrollTop, viewport.scrollHeight, viewport.clientHeight);
                }}>
                  <div className="native-image-carousel-dialog-canvas" style={{ width: `${frameSize.width}px`, height: `${Math.max(frameSize.height, itemScaledSize?.height ?? frameSize.height)}px` }}>
                    <img alt={item.alt} draggable={false} onLoad={(event) => rememberImageSize(item.id, { width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })} src={item.src} style={itemScaledSize ? { width: `${itemScaledSize.width}px`, height: `${itemScaledSize.height}px` } : undefined} />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function PreviewImageCarousel({ activeId, ariaLabel, items, onActiveChange, onActivate }: Omit<ImageCarouselProps, "variant" | "zoom">) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const currentSlideRef = useRef(0);
  const nativeCarousel = useNativeSnapCarousel({ activeId, currentSlideRef, items, onActiveChange, viewportRef });

  return (
    <div aria-label={ariaLabel} className="native-image-carousel native-image-carousel-preview" onScroll={nativeCarousel.handleScroll} ref={viewportRef} role="region">
      {nativeCarousel.slides.map((item, slideIndex) => (
        <div className="native-image-carousel-slide" key={`${slideIndex}-${item.id}`}>
          {onActivate ? (
            <button aria-label={`放大查看第 ${carouselItemIndex(slideIndex, items.length) + 1} 张图片`} className="native-image-carousel-activate" onClick={() => onActivate(item.id)} type="button">
              <img alt={item.alt} className="result-media" loading={item.id === activeId && slideIndex >= nativeCarousel.stableItems.length && slideIndex < nativeCarousel.stableItems.length * 2 ? "eager" : "lazy"} src={item.src} />
            </button>
          ) : <img alt={item.alt} className="result-media" src={item.src} />}
        </div>
      ))}
    </div>
  );
}

export default function ImageCarousel(props: ImageCarouselProps) {
  if (props.variant === "dialog") {
    return <DialogImageCarousel activeId={props.activeId} ariaLabel={props.ariaLabel} items={props.items} onActiveChange={props.onActiveChange} slideDirection={props.slideDirection} zoom={props.zoom} />;
  }
  return <PreviewImageCarousel activeId={props.activeId} ariaLabel={props.ariaLabel} items={props.items} onActivate={props.onActivate} onActiveChange={props.onActiveChange} />;
}
