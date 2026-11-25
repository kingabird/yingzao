import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NarrationPlayer } from "@/app/tools/video-narration/narration-record";

afterEach(cleanup);

test("player seeks, pauses the previous track and exposes playback failures", async (t) => {
  const pause = t.mock.method(window.HTMLMediaElement.prototype, "pause", function (this: HTMLMediaElement) {
    Object.defineProperty(this, "paused", { configurable: true, value: true });
    fireEvent.pause(this);
  });
  const play = t.mock.method(window.HTMLMediaElement.prototype, "play", async function (this: HTMLMediaElement) {
    Object.defineProperty(this, "paused", { configurable: true, value: false });
    fireEvent.play(this);
  });
  const view = render(<><NarrationPlayer src="/audio?one" duration={10} /><NarrationPlayer src="/audio?two" duration={20} /></>);
  const [first, second] = Array.from(view.container.querySelectorAll("audio"));
  assert.equal(first.controls, false);
  Object.defineProperty(first, "duration", { configurable: true, value: 10 });
  fireEvent.loadedMetadata(first);
  fireEvent.change(screen.getAllByRole("slider")[0], { target: { value: "4.5" } });
  assert.equal(first.currentTime, 4.5);
  assert.equal(screen.getAllByRole("slider")[0].getAttribute("aria-valuetext"), "0:04 / 0:10");
  fireEvent.click(screen.getAllByRole("button", { name: "播放配音" })[0]);
  await screen.findByRole("button", { name: "暂停配音" });
  fireEvent.click(screen.getByRole("button", { name: "播放配音" }));
  await waitFor(() => assert.equal(play.mock.callCount(), 2));
  assert.equal(pause.mock.calls[0].this, first);
  assert.equal(first.paused, true);
  assert.equal(second.paused, false);
  fireEvent.click(screen.getByRole("button", { name: "暂停配音" }));
  assert.equal(second.paused, true);
  play.mock.mockImplementation(async () => { throw new Error("blocked"); });
  fireEvent.click(screen.getAllByRole("button", { name: "播放配音" })[0]);
  assert.match((await screen.findByRole("alert")).textContent || "", /下载音轨试听/);
  assert.equal(screen.getAllByRole("link", { name: "下载总音轨" })[0].getAttribute("href"), "/audio?one&download=1");
  cleanup();
});
