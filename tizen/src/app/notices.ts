import { LiveTracker } from "../core/liveTracker.ts";
import type { LiveStream } from "../core/twitchAPI.ts";
import { load } from "./account.ts";
import { h } from "./dom.ts";
import { updateGlass } from "./glass.ts";
import { settings } from "./settings.ts";
import { t } from "./text.ts";

/** Tells when a followed channel goes live, at the top right of whatever is on screen. */
export class LiveNotices {
  private readonly tracker = new LiveTracker();
  private queue: LiveStream[] = [];
  private isShowing = false;
  private isRunning = true;
  private readonly timer: number;

  constructor() {
    this.look();
    this.timer = window.setInterval(() => this.look(), 60_000);
  }

  stop(): void {
    this.isRunning = false;
    window.clearInterval(this.timer);
  }

  private look(): void {
    if (document.hidden) return;
    void load((api) => api.followedStreams(), (streams) => {
      if (!this.isRunning) return;
      // Also looks while switched off, so that switching it on doesn't announce old news.
      const news = this.tracker.update(streams, Date.now());
      this.queue = settings.showsNotices() ? this.queue.concat(news) : [];
      this.showNext();
      // Errors show up in the lists; here the next try is soon enough.
    }, () => {});
  }

  /** Shows one after the other. */
  private showNext(): void {
    const stream = this.queue[0];
    if (this.isShowing || !stream || !this.isRunning) return;
    this.queue = this.queue.slice(1);
    this.isShowing = true;
    const element = h("div", { class: "glass live-notice" }, h("i", { class: "live-dot" }),
      h("div", {}, h("b", {}, t("{s} is live", stream.channel.name)),
        h("div", { class: "muted" }, stream.game || stream.title)));
    document.body.appendChild(element);
    updateGlass();
    window.setTimeout(() => element.classList.add("in"), 50);
    window.setTimeout(() => element.classList.remove("in"), 7000);
    window.setTimeout(() => {
      document.body.removeChild(element);
      this.isShowing = false;
      this.showNext();
    }, 7600);
  }
}
