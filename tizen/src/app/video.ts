import Hls from "hls.js/dist/hls.light.js";
import { pickVariant } from "../core/liveStreamSource.ts";
import { PlaybackAccess } from "../core/playbackAccess.ts";
import type { Video } from "../core/twitchAPI.ts";
import { WatchProgress } from "../core/watchProgress.ts";
import { h, icon, show } from "./dom.ts";
import { updateGlass } from "./glass.ts";
import { relay, withoutMetadata } from "./livePlayer.ts";
import { closeScreen, type Screen } from "./screens.ts";
import { storage } from "./storage.ts";
import { clock, errorText, t } from "./text.ts";
import { setScreenSaver } from "./tv.ts";

/** How far a press of left or right goes, in seconds; further while it's held. */
const seekSteps = [10, 30, 60];

export function loadProgress(): WatchProgress {
  return new WatchProgress(storage.json<WatchProgress["entries"]>("watchProgress") ?? {});
}

/** Plays a past broadcast, going on where it was left. */
export function videoScreen(video: Video, fromStart: boolean): Screen {
  const picture = h("video", { class: "video" });
  const message = h("div", { class: "player-message" }, "…");
  const sign = h("div", { class: "video-sign" }, icon("pause"));
  const position = h("div", { class: "video-time" });
  const duration = h("div", { class: "video-time" });
  const played = h("div", { class: "video-played" });
  const bar = h("div", { class: "glass video-bar" }, sign, position,
    h("div", { class: "video-track" }, played), duration);
  const controls = h("div", { class: "controls hidden" }, h("div", { class: "stream-name" }, video.title), bar);

  let hls: Hls | null = null;
  let run = 0;
  let isReady = false;
  /** Where to start next time; the position when the app comes back from the background. */
  let start = fromStart ? 0 : (loadProgress().resumePosition(video.id) ?? 0);
  let target: number | null = null;
  let repeats = 0;
  let seekTimer = 0;
  let hideTimer = 0;
  let saveTimer = 0;

  // The recording of a running stream has no end yet.
  const length = () => (isFinite(picture.duration) && picture.duration > 0
    ? picture.duration : Math.max(video.duration, picture.currentTime));

  const write = () => {
    const time = target ?? (isReady ? picture.currentTime : start);
    position.textContent = clock(time);
    duration.textContent = clock(length());
    played.style.width = `${Math.min(time / Math.max(length(), 1), 1) * 100}%`;
    const wanted = picture.paused && isReady ? "play" : "pause";
    if (sign.getAttribute("data-icon") !== wanted) {
      sign.setAttribute("data-icon", wanted);
      sign.replaceChild(icon(wanted), sign.firstChild!);
    }
  };

  const save = () => {
    if (!isReady || picture.currentTime < 5) return;
    const progress = loadProgress();
    progress.save(video.id, picture.currentTime, length(), Date.now());
    storage.set("watchProgress", JSON.stringify(progress.entries));
  };

  const showControls = () => {
    write();
    show(controls, true);
    updateGlass();
    window.clearTimeout(hideTimer);
    hideTimer = window.setTimeout(() => {
      if (picture.paused) return showControls();
      show(controls, false);
    }, 5000);
  };

  const seek = (direction: 1 | -1, isRepeated: boolean) => {
    if (!isReady) return;
    repeats = isRepeated ? repeats + 1 : 0;
    const step = seekSteps[Math.min(Math.floor(repeats / 8), seekSteps.length - 1)]!;
    target = Math.min(Math.max((target ?? picture.currentTime) + direction * step, 0), Math.max(length() - 5, 0));
    showControls();
    // Only loads where the presses end up.
    window.clearTimeout(seekTimer);
    seekTimer = window.setTimeout(() => {
      picture.currentTime = target!;
      target = null;
    }, 600);
  };

  const togglePause = () => {
    if (!isReady) return;
    if (picture.paused) void picture.play();
    else picture.pause();
    showControls();
  };

  /**
   * With the TV's own player. Twitch's servers for past broadcasts refuse other websites, and a TV may take an installed
   * app for one; the TV itself they don't refuse.
   */
  const playNatively = (address: string, fail: (error: unknown) => void) => {
    const current = run;
    if (!picture.canPlayType("application/vnd.apple.mpegurl")) return fail(new Error(t("The video can't be played")));
    picture.onerror = () => {
      if (current === run) fail(new Error(t("The video can't be played")));
    };
    picture.onloadedmetadata = () => {
      picture.onloadedmetadata = null;
      if (start > 0) picture.currentTime = start;
      void picture.play();
    };
    picture.src = address;
  };

  const play = async () => {
    const current = run;
    const fail = (error: unknown) => {
      if (current !== run) return;
      message.textContent = errorText(error);
      hls?.destroy();
      hls = null;
    };
    try {
      const variants = await new PlaybackAccess(relay.transport).videoVariants(video.id);
      if (current !== run) return;
      const variant = pickVariant(storage.get("quality") || null, variants, [])!;
      const player = new Hls({
        ...withoutMetadata, startPosition: start, backBufferLength: 20, maxBufferLength: 30, liveDurationInfinity: false,
      });
      hls = player;
      let recoveries = 0;
      player.on(Hls.Events.ERROR, (_, data) => {
        if (!data.fatal || current !== run) return;
        recoveries += 1;
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR && !isReady) {
          player.destroy();
          hls = null;
          playNatively(variant.url, fail);
        } else if (recoveries > 3) fail(new Error(t("The video can't be played")));
        else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) player.recoverMediaError();
        else player.startLoad();
      });
      player.on(Hls.Events.MANIFEST_PARSED, () => void Promise.resolve(picture.play()).catch(() => {}));
      player.loadSource(variant.url);
      player.attachMedia(picture);
    } catch (error) {
      fail(error);
    }
  };

  picture.addEventListener("playing", () => {
    isReady = true;
    message.textContent = "";
    write();
  });
  picture.addEventListener("waiting", () => { message.textContent = "…"; });
  picture.addEventListener("timeupdate", () => { if (!controls.classList.contains("hidden")) write(); });
  picture.addEventListener("ended", () => {
    save();
    closeScreen(screen);
  });

  const screen: Screen = {
    element: h("div", { class: "screen player" }, picture, message, controls),
    onShow() {
      run += 1;
      isReady = false;
      setScreenSaver(false);
      message.textContent = "…";
      showControls();
      void play();
      // Often enough for when the app gets killed.
      saveTimer = window.setInterval(save, 10_000);
    },
    onHide() {
      run += 1;
      save();
      if (isReady) start = picture.currentTime;
      for (const timer of [seekTimer, hideTimer]) window.clearTimeout(timer);
      window.clearInterval(saveTimer);
      setScreenSaver(true);
      hls?.destroy();
      hls = null;
      picture.onerror = picture.onloadedmetadata = null;
      picture.removeAttribute("src");
      picture.load();
    },
    onKey(key, isRepeated) {
      if (key === "back") closeScreen(screen);
      else if (key === "left") seek(-1, isRepeated);
      else if (key === "right") seek(1, isRepeated);
      else if (key === "enter" || key === "playPause") togglePause();
      else showControls();
    },
  };
  return screen;
}
