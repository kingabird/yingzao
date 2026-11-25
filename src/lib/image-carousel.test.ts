import assert from "node:assert/strict";
import test from "node:test";
import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ImageCarousel from "../app/components/image-carousel";
import { bindPanWheelNavigationGuard, carouselItemIndex, carouselMiddleSlideIndex, fitImageWithinViewport, hasHorizontalImageOverflow, nearestCarouselSlideIndex, normalizedPanPosition, panOffsetForPosition, resolveCarouselScroll, resolveDialogCarouselGeometry, resolveDialogDragMode } from "./image-carousel";

test("three-cycle carousel maps consecutive native snap positions to consecutive images", () => {
  const itemCount = 5;
  const firstMiddleSlide = carouselMiddleSlideIndex(0, itemCount);

  assert.equal(carouselItemIndex(firstMiddleSlide, itemCount), 0);
  assert.equal(carouselItemIndex(firstMiddleSlide + 1, itemCount), 1);
  assert.equal(carouselItemIndex(firstMiddleSlide + 2, itemCount), 2);
});

test("carousel wraps both directions without exposing an edge", () => {
  assert.equal(carouselItemIndex(4, 5), 4);
  assert.equal(carouselItemIndex(5, 5), 0);
  assert.equal(carouselItemIndex(14, 5), 4);
});

test("external selection scrolls to the closest repeated slide", () => {
  assert.equal(nearestCarouselSlideIndex(4, 5, 5), 4);
  assert.equal(nearestCarouselSlideIndex(0, 9, 5), 10);
  assert.equal(nearestCarouselSlideIndex(3, 6, 5), 8);
});

test("settled edge slides recenter to the middle cycle", () => {
  assert.equal(carouselMiddleSlideIndex(4, 5), 9);
  assert.equal(carouselMiddleSlideIndex(0, 5), 5);
});

test("carousel layout width changes realign the current slide without selecting another image", () => {
  const result = resolveCarouselScroll({
    currentSlideIndex: 7,
    itemCount: 5,
    previousViewportWidth: 0,
    programmaticTargetSlideIndex: null,
    scrollLeft: 0,
    viewportWidth: 480,
  });

  assert.equal(result.announceItemIndex, null);
  assert.equal(result.currentSlideIndex, 7);
  assert.equal(result.realignLeft, 3360);
});

test("carousel programmatic scrolling does not announce intermediate images", () => {
  const intermediate = resolveCarouselScroll({
    currentSlideIndex: 5,
    itemCount: 5,
    previousViewportWidth: 600,
    programmaticTargetSlideIndex: 8,
    scrollLeft: 6 * 600,
    viewportWidth: 600,
  });
  const settled = resolveCarouselScroll({
    currentSlideIndex: 7,
    itemCount: 5,
    previousViewportWidth: 600,
    programmaticTargetSlideIndex: 8,
    scrollLeft: 8 * 600,
    viewportWidth: 600,
  });

  assert.equal(intermediate.announceItemIndex, null);
  assert.equal(intermediate.programmaticTargetSlideIndex, 8);
  assert.equal(settled.announceItemIndex, null);
  assert.equal(settled.programmaticTargetSlideIndex, null);
});

test("dialog without horizontal overflow uses the same native three-cycle snap track as the page", () => {
  const markup = renderToStaticMarkup(createElement(ImageCarousel as ComponentType<Record<string, unknown>>, {
    activeId: "two",
    ariaLabel: "preview",
    items: [
      { id: "one", src: "/one.png", alt: "one" },
      { id: "two", src: "/two.png", alt: "two" },
    ],
    onActiveChange() {},
    variant: "dialog",
    zoom: 100,
  }));

  assert.match(markup, /data-mode="carousel"/);
  assert.match(markup, /native-image-carousel-dialog-track/);
  assert.match(markup, /src="\/one\.png"/);
  assert.match(markup, /src="\/two\.png"/);
});

test("dialog with horizontal overflow renders only the active image on its drag surface", () => {
  const markup = renderToStaticMarkup(createElement(ImageCarousel as ComponentType<Record<string, unknown>>, {
    activeId: "two",
    ariaLabel: "preview",
    items: [
      { id: "one", src: "/one.png", alt: "one" },
      { id: "two", src: "/two.png", alt: "two" },
    ],
    onActiveChange() {},
    slideDirection: 1,
    variant: "dialog",
    zoom: 125,
  }));

  assert.match(markup, /aria-label="preview"/);
  assert.match(markup, /data-mode="pan"/);
  assert.match(markup, /data-zoom="125"/);
  assert.match(markup, /image-preview-slide-next/);
  assert.match(markup, /src="\/two\.png"/);
  assert.doesNotMatch(markup, /src="\/one\.png"/);
});

test("portrait images fit completely inside the initial preview frame", () => {
  const fitted = fitImageWithinViewport({ width: 1122, height: 1402 }, { width: 1200, height: 680 });

  assert.equal(fitted.height, 680);
  assert.equal(fitted.width, 1122 * 680 / 1402);
});

test("mixed aspect ratios keep one stable carousel frame while the active image changes", () => {
  const viewport = { width: 1200, height: 680 };
  const anchor = { width: 1122, height: 1402 };
  const first = resolveDialogCarouselGeometry(anchor, anchor, viewport, 100);
  const narrower = resolveDialogCarouselGeometry(anchor, { width: 1024, height: 1536 }, viewport, 100);

  assert.equal(first.frameSize.height, 680);
  assert.ok(Math.abs(first.frameSize.width - 544.1940085592012) < 0.000001);
  assert.deepEqual(narrower.frameSize, first.frameSize);
  assert.deepEqual(narrower.scaledSize, { width: 453.3333333333333, height: 680 });
});

test("pan mode consumes horizontal wheel gestures before the browser can navigate", () => {
  const surface = new EventTarget();
  const unbind = bindPanWheelNavigationGuard(surface);
  const horizontal = new Event("wheel", { cancelable: true });
  Object.assign(horizontal, { deltaX: -120, deltaY: 4 });
  const vertical = new Event("wheel", { cancelable: true });
  Object.assign(vertical, { deltaX: 4, deltaY: 120 });

  assert.equal(surface.dispatchEvent(horizontal), false);
  assert.equal(horizontal.defaultPrevented, true);
  assert.equal(surface.dispatchEvent(vertical), true);
  assert.equal(vertical.defaultPrevented, false);

  unbind();
  const afterCleanup = new Event("wheel", { cancelable: true });
  Object.assign(afterCleanup, { deltaX: -120, deltaY: 4 });
  assert.equal(surface.dispatchEvent(afterCleanup), true);
});

test("horizontal panning is enabled only after the scaled image exceeds the frame", () => {
  assert.equal(hasHorizontalImageOverflow(1199, 1200), false);
  assert.equal(hasHorizontalImageOverflow(1200, 1200), false);
  assert.equal(hasHorizontalImageOverflow(1202, 1200), true);
});

test("pointer dragging pans overflowing images and never navigates between images", () => {
  assert.equal(resolveDialogDragMode(false, false), "ignore");
  assert.equal(resolveDialogDragMode(true, false), "pan");
  assert.equal(resolveDialogDragMode(false, true), "pan");
  assert.equal(resolveDialogDragMode(true, true), "pan");
});

test("dialog images retain the same relative pan position across different sizes", () => {
  const position = normalizedPanPosition(450, 1400, 800);

  assert.equal(position, 0.75);
  assert.equal(panOffsetForPosition(position, 1200, 800), 300);
  assert.equal(normalizedPanPosition(0, 800, 800), 0.5);
});
