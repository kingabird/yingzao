export function carouselItemIndex(slideIndex: number, itemCount: number) {
  if (itemCount <= 0) return 0;
  return ((slideIndex % itemCount) + itemCount) % itemCount;
}

export function carouselMiddleSlideIndex(itemIndex: number, itemCount: number) {
  if (itemCount <= 1) return Math.max(0, itemIndex);
  return itemCount + carouselItemIndex(itemIndex, itemCount);
}

export function nearestCarouselSlideIndex(itemIndex: number, currentSlideIndex: number, itemCount: number) {
  if (itemCount <= 1) return 0;
  const normalizedItemIndex = carouselItemIndex(itemIndex, itemCount);
  const candidates = [normalizedItemIndex, itemCount + normalizedItemIndex, itemCount * 2 + normalizedItemIndex];
  return candidates.reduce((nearest, candidate) => (
    Math.abs(candidate - currentSlideIndex) < Math.abs(nearest - currentSlideIndex) ? candidate : nearest
  ));
}

type CarouselScrollInput = {
  currentSlideIndex: number;
  itemCount: number;
  previousViewportWidth: number;
  programmaticTargetSlideIndex: number | null;
  scrollLeft: number;
  viewportWidth: number;
};

export function resolveCarouselScroll({ currentSlideIndex, itemCount, previousViewportWidth, programmaticTargetSlideIndex, scrollLeft, viewportWidth }: CarouselScrollInput) {
  if (itemCount <= 0 || viewportWidth <= 0) {
    return {
      announceItemIndex: null,
      currentSlideIndex,
      programmaticTargetSlideIndex,
      realignLeft: null,
    };
  }
  if (viewportWidth !== previousViewportWidth) {
    const alignmentSlide = programmaticTargetSlideIndex ?? currentSlideIndex;
    return {
      announceItemIndex: null,
      currentSlideIndex: alignmentSlide,
      programmaticTargetSlideIndex: null,
      realignLeft: alignmentSlide * viewportWidth,
    };
  }

  const slideIndex = Math.round(scrollLeft / viewportWidth);
  if (programmaticTargetSlideIndex !== null) {
    return {
      announceItemIndex: null,
      currentSlideIndex: slideIndex,
      programmaticTargetSlideIndex: slideIndex === programmaticTargetSlideIndex ? null : programmaticTargetSlideIndex,
      realignLeft: null,
    };
  }
  return {
    announceItemIndex: slideIndex === currentSlideIndex ? null : carouselItemIndex(slideIndex, itemCount),
    currentSlideIndex: slideIndex,
    programmaticTargetSlideIndex: null,
    realignLeft: null,
  };
}

export type ImageSize = { width: number; height: number };

export function fitImageWithinViewport(naturalSize: ImageSize, viewportSize: ImageSize): ImageSize {
  if (naturalSize.width <= 0 || naturalSize.height <= 0 || viewportSize.width <= 0 || viewportSize.height <= 0) {
    return { width: 0, height: 0 };
  }
  const scale = Math.min(1, viewportSize.width / naturalSize.width, viewportSize.height / naturalSize.height);
  return { width: naturalSize.width * scale, height: naturalSize.height * scale };
}

export function resolveDialogCarouselGeometry(anchorNaturalSize: ImageSize, activeNaturalSize: ImageSize, viewportSize: ImageSize, zoom: number) {
  const baseFrameSize = fitImageWithinViewport(anchorNaturalSize, viewportSize);
  const fittedSize = fitImageWithinViewport(activeNaturalSize, baseFrameSize);
  const scale = zoom / 100;
  const scaledSize = { width: fittedSize.width * scale, height: fittedSize.height * scale };
  const frameSize = {
    width: Math.min(baseFrameSize.width * scale, viewportSize.width),
    height: Math.min(baseFrameSize.height * scale, viewportSize.height),
  };
  return { baseFrameSize, frameSize, scaledSize };
}

export function bindPanWheelNavigationGuard(surface: EventTarget) {
  function preventHorizontalNavigation(event: Event) {
    const wheelEvent = event as WheelEvent;
    if (Math.abs(wheelEvent.deltaX) > Math.abs(wheelEvent.deltaY)) event.preventDefault();
  }
  surface.addEventListener("wheel", preventHorizontalNavigation, { passive: false });
  return () => surface.removeEventListener("wheel", preventHorizontalNavigation);
}

export function hasHorizontalImageOverflow(imageWidth: number, frameWidth: number) {
  return imageWidth - frameWidth > 1;
}

export function resolveDialogDragMode(horizontalOverflow: boolean, verticalOverflow: boolean) {
  return horizontalOverflow || verticalOverflow ? "pan" as const : "ignore" as const;
}

export function normalizedPanPosition(offset: number, contentSize: number, viewportSize: number) {
  const range = Math.max(0, contentSize - viewportSize);
  if (range <= 0) return 0.5;
  return Math.min(1, Math.max(0, offset / range));
}

export function panOffsetForPosition(position: number, contentSize: number, viewportSize: number) {
  const range = Math.max(0, contentSize - viewportSize);
  return range * Math.min(1, Math.max(0, position));
}
