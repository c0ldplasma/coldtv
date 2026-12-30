import design from "../../../Spec/design.json";
import type { Channel, LiveStream, Video } from "../core/twitchAPI.ts";
import { load } from "./account.ts";
import { videoCard } from "./cards.ts";
import { button, h, show } from "./dom.ts";
import { followScreen } from "./follow.ts";
import { Grid } from "./grid.ts";
import { openStream, openVideo } from "./open.ts";
import { lazyPicture, Page } from "./page.ts";
import { moveFocus } from "./remote.ts";
import { closeScreen, openScreen, type Screen } from "./screens.ts";
import { errorText, number, t } from "./text.ts";
import { loadProgress } from "./video.ts";

/** A channel's page, live or not, with its past broadcasts. */
export function channelScreen(channel: Channel, isWatchingLive: boolean): Screen {
  let stream: LiveStream | null = null;
  let videos: Video[] | null = null;
  let isFollowing: boolean | null = null;

  const avatar = h("div", { class: "profile-avatar" });
  const followers = h("div", { class: "muted small" });
  const description = h("div", { class: "description small" });
  const status = h("div", { class: "status muted small" });
  const watch = button("play", t("Watch live"), () => {
    if (isWatchingLive) closeScreen(screen);
    else if (stream) openStream(stream);
  });
  const follow = button("heartOutline", t("Follow"), () => {
    openScreen(followScreen(channel, isFollowing ?? false, (value) => {
      isFollowing = value;
      writeFollow();
    }));
  });
  const message = h("div", { class: "muted list-message" }, "…");
  let progress = loadProgress();
  const newGrid = () => new Grid<Video>(
    design.sizes.streamColumns, ({ id }) => id, (video) => videoCard(video, progress, openVideo));
  let grid = newGrid();
  const page = new Page(
    h("div", { class: "profile" }, avatar,
      h("div", { class: "profile-text" }, h("div", { class: "profile-name" }, channel.name), followers, description,
        h("div", { class: "buttons" }, watch.element, follow.element, status))),
    h("div", { class: "headline" }, t("Past broadcasts")), grid.element, message);
  show(watch.element, false);

  const writeFollow = () => {
    follow.set(isFollowing ? "heart" : "heartOutline", isFollowing ? t("Following") : t("Follow"));
  };

  const loadAll = () => {
    void load((api) => api.profile(channel), (profile) => {
      stream = profile.stream;
      avatar.textContent = "";
      avatar.appendChild(lazyPicture(profile.avatar));
      followers.textContent = profile.followers === null ? "" : t("{s} followers", number(profile.followers));
      description.textContent = profile.description;
      status.textContent = stream ? [stream.game, stream.title].filter(Boolean).join(" · ") : t("Offline");
      const isFollowFocused = document.activeElement === follow.element;
      show(watch.element, stream !== null);
      if (stream && isFollowFocused) watch.element.focus();
      page.loadPictures();
    }, (error) => { followers.textContent = errorText(error); });
    void load((api) => api.videos(channel), (list) => {
      videos = list;
      grid.set(list);
      message.textContent = list.length === 0 ? t("This channel has no past broadcasts") : "";
      page.loadPictures();
    }, (error) => { message.textContent = errorText(error); });
    void load((api) => api.isFollowing(channel), (value) => {
      isFollowing = value;
      writeFollow();
    }, () => {});
  };

  const screen: Screen = {
    element: h("div", { class: "screen no-tabs" }, h("div", { class: "view" }, page.element)),
    onShow() {
      if (!videos) {
        follow.element.focus();
        return loadAll();
      }
      // Back from a broadcast: shows how far it has been watched now.
      progress = loadProgress();
      const old = grid;
      const index = Array.from(old.element.children).findIndex((card) => card.contains(lastFocus));
      grid = newGrid();
      grid.set(videos);
      old.element.parentNode!.replaceChild(grid.element, old.element);
      page.loadPictures();
      if (index >= 0) grid.focus(index);
    },
    onHide() { lastFocus = document.activeElement; },
    onKey(key) {
      if (key === "back") closeScreen(screen);
      else if (key === "enter") (document.activeElement as HTMLElement).click();
      else if (key !== "playPause") moveFocus(screen.element, key);
    },
  };
  let lastFocus: Element | null = null;
  return screen;
}
