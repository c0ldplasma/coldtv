import type { Channel, ChannelInfo, LiveStream, StreamCategory, Video } from "../core/twitchAPI.ts";
import type { WatchProgress } from "../core/watchProgress.ts";
import { h, show } from "./dom.ts";
import type { Card } from "./grid.ts";
import { openMenu } from "./menu.ts";
import { changePicture, lazyPicture } from "./page.ts";
import { clock, compact, date, t } from "./text.ts";

export interface StreamActions {
  watch(stream: LiveStream): void;
  openChannel(channel: Channel): void;
}

/** Twitch replaces the picture under the same address, so the time keeps an old one out of the cache. */
function previewAddress(stream: LiveStream): string | null {
  return stream.thumbnail && `${stream.thumbnail}?t=${Math.floor(Date.now() / 60_000)}`;
}

export function streamCard(first: LiveStream, actions: StreamActions): Card<LiveStream> {
  let stream = first;
  const picture = lazyPicture(previewAddress(stream));
  const viewers = h("span", {});
  const badge = h("div", { class: "picture-badge" }, h("i", { class: "live-dot" }), viewers);
  const name = h("div", { class: "card-name" });
  const title = h("div", { class: "card-line" });
  const game = h("div", { class: "card-line muted" });
  const target = h(
    "div", { class: "card wide", tabindex: "-1", "data-focus": "", "data-hold": "" }, picture, badge);
  target.addEventListener("click", () => actions.watch(stream));
  target.addEventListener("hold", () => {
    openMenu(() => [{ label: t("Go to channel"), action: () => actions.openChannel(stream.channel) }]);
  });
  const write = () => {
    viewers.textContent = stream.viewers === null ? "" : compact(stream.viewers);
    show(badge, stream.viewers !== null);
    name.textContent = stream.channel.name;
    title.textContent = stream.title;
    game.textContent = stream.game;
  };
  write();
  return {
    element: h("div", {}, target, name, title, game), target,
    update(changed) {
      stream = changed;
      changePicture(picture, previewAddress(stream));
      write();
    },
  };
}

export function categoryCard(category: StreamCategory, open: () => void): Card<StreamCategory> {
  const target = h("div", { class: "card tall", tabindex: "-1", "data-focus": "" }, lazyPicture(category.image));
  target.addEventListener("click", open);
  return { element: h("div", {}, target, h("div", { class: "card-line two" }, category.name)), target };
}

export function channelCard({ channel, avatar }: ChannelInfo, open: () => void): Card<ChannelInfo> {
  const target = h("div", { class: "card avatar", tabindex: "-1", "data-focus": "" }, lazyPicture(avatar));
  target.addEventListener("click", open);
  return { element: h("div", { class: "centered" }, target, h("div", { class: "card-line" }, channel.name)), target };
}

export function videoCard(
  video: Video, progress: WatchProgress, play: (video: Video, fromStart: boolean) => void,
): Card<Video> {
  const fraction = progress.fraction(video.id);
  const watched = h("div", { class: "watched" }, h("div", { style: `width: ${(fraction ?? 0) * 100}%` }));
  show(watched, fraction !== null);
  const target = h(
    "div", { class: "card wide", tabindex: "-1", "data-focus": "", "data-hold": "" }, lazyPicture(video.thumbnail),
    h("div", { class: `picture-badge${fraction === null ? "" : " above-watched"}` }, clock(video.duration)), watched);
  target.addEventListener("click", () => play(video, false));
  target.addEventListener("hold", () => {
    openMenu(() => [{ label: t("Start from the beginning"), action: () => play(video, true) }]);
  });
  const details = [video.createdAt === null ? "" : date(video.createdAt), t("{s} views", compact(video.views))];
  return {
    element: h("div", {}, target, h("div", { class: "card-line two" }, video.title),
      h("div", { class: "card-line muted" }, details.filter(Boolean).join(" · "))),
    target,
  };
}
