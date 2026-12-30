import Hls from "hls.js/dist/hls.light.js";
import { loadSeekPreviews, previewAt, seekSpeed, type SeekPreviews } from "../core/seeking.ts";
import { transport } from "../core/http.ts";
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

/** How far a press of left or right goes, and one of up or down, in seconds. */
const smallStep = 10;
const bigStep = 5 * 60;
/** A button held for longer than this goes on by itself, in milliseconds. */
const holdDelay = 400;
/** How long the chosen place waits for another press before the video goes there. */
const seekDelay = 1500;
/** The preview's size on screen. */
const preview = { width: 352, height: 198 };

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
  const current = h("div", { class: "video-current" });
  const previewPicture = h("div", { class: "seek-picture" });
  const previewTime = h("div", { class: "seek-time" });
  const previewBox = h("div", { class: "seek-preview hidden" }, previewPicture, previewTime);
  const bar = h("div", { class: "glass video-bar" }, sign, position,
    h("div", { class: "video-track" }, played, current, previewBox), duration);
  const controls = h("div", { class: "controls hidden" }, h("div", { class: "stream-name" }, video.title), bar,
    h("div", { class: "seek-help muted" },
      t("◀ ▶ 10 seconds, hold for fast · ▲ ▼ 5 minutes · OK plays from there, Back cancels")));

  let hls: Hls | null = null;
  let run = 0;
  let isReady = false;
  /** Where to start next time; the position when the app comes back from the background. */
  let start = fromStart ? 0 : (loadProgress().resumePosition(video.id) ?? 0);
  /** Where the presses have got to so far, null when not seeking. */
  let target: number | null = null;
  let seekTimer = 0;
  let holdTimer = 0;
  let previews: SeekPreviews | null | undefined;
  let hideTimer = 0;
  let saveTimer = 0;

  // The recording of a running stream has no end yet.
  const length = () => (isFinite(picture.duration) && picture.duration > 0
    ? picture.duration : Math.max(video.duration, picture.currentTime));

  const write = () => {
    const now = isReady ? picture.currentTime : start;
    const time = target ?? now;
    const percent = (seconds: number) => Math.min(seconds / Math.max(length(), 1), 1) * 100;
    position.textContent = clock(time);
    duration.textContent = clock(length());
    played.style.width = `${percent(time)}%`;
    current.style.left = `${percent(now)}%`;
    show(current, target !== null);
    show(previewBox, target !== null);
    // The preview is where the title is.
    controls.classList.toggle("seeking", target !== null);
    if (target !== null) {
      previewTime.textContent = clock(time);
      previewBox.style.left = `${percent(time)}%`;
      const found = previews ? previewAt(previews, time) : null;
      show(previewPicture, found !== null);
      if (found && previews) {
        previewPicture.style.backgroundImage = `url("${found.image}")`;
        previewPicture.style.backgroundSize = `${preview.width * previews.columns}px ${preview.height * previews.rows}px`;
        previewPicture.style.backgroundPosition = `${-preview.width * found.column}px ${-preview.height * found.row}px`;
      }
    }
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

  const loadPreviews = () => {
    if (previews !== undefined) return;
    previews = null;
    void loadSeekPreviews(video.id, transport).then((loaded) => {
      previews = loaded;
      // So that they are there when the seeking gets to them.
      for (const address of loaded?.images ?? []) new Image().src = address;
      write();
    });
  };

  const stopHolding = () => {
    window.clearTimeout(holdTimer);
    window.clearInterval(holdTimer);
    holdTimer = 0;
  };

  const endSeeking = (isAccepted: boolean) => {
    stopHolding();
    window.clearTimeout(seekTimer);
    if (isAccepted && target !== null) picture.currentTime = target;
    target = null;
    showControls();
  };

  /** Moves the place to go to. The video only goes there once the presses have ended, so nothing loads on the way. */
  const move = (seconds: number) => {
    target = Math.min(Math.max((target ?? picture.currentTime) + seconds, 0), Math.max(length() - 5, 0));
    showControls();
    window.clearTimeout(seekTimer);
    seekTimer = window.setTimeout(() => endSeeking(true), seekDelay);
  };

  const seek = (direction: 1 | -1, step: number, canHold: boolean) => {
    if (!isReady) return;
    loadPreviews();
    stopHolding();
    move(direction * step);
    if (!canHold) return;
    holdTimer = window.setTimeout(() => {
      const since = Date.now();
      let last = since;
      holdTimer = window.setInterval(() => {
        const now = Date.now();
        move(direction * seekSpeed((now - since) / 1000, length()) * ((now - last) / 1000));
        last = now;
      }, 50);
    }, holdDelay);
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
      stopHolding();
      target = null;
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
      // A held button moves by itself, evenly on every TV.
      if (isRepeated) return;
      const isShown = !controls.classList.contains("hidden");
      if (key === "back") {
        if (target !== null) endSeeking(false);
        else closeScreen(screen);
      } else if (key === "left") seek(-1, smallStep, true);
      else if (key === "right") seek(1, smallStep, true);
      else if (key === "enter" || key === "playPause") {
        if (target !== null) endSeeking(true);
        else togglePause();
      // The first press only brings up the bar.
      } else if (!isShown) showControls();
      else seek(key === "up" ? 1 : -1, bigStep, false);
    },
    onRelease(key) {
      if (key === "left" || key === "right") stopHolding();
    },
  };
  return screen;
}
