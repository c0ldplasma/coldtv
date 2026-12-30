import { chatBackgrounds, chatHeights, chatPositions, nextAfter, type ChatPosition } from "../core/chatLayout.ts";
import type { LiveStream } from "../core/twitchAPI.ts";
import { account } from "./account.ts";
import { Chat } from "./chat.ts";
import { button, h, icon, show, textField } from "./dom.ts";
import { updateGlass } from "./glass.ts";
import { LivePlayer } from "./livePlayer.ts";
import { openMenu } from "./menu.ts";
import { openChannel } from "./open.ts";
import { moveFocus } from "./remote.ts";
import { closeScreen, isTop, type Screen } from "./screens.ts";
import { settings } from "./settings.ts";
import { storage } from "./storage.ts";
import { describe, setScreenSaver } from "./tv.ts";
import { age, errorText, number, t } from "./text.ts";

/** How long the controls stay after the last press, in milliseconds. */
const controlsTime = 8000;

/** The chat's settings, kept between launches. */
const chatOptions = {
  isShown: () => storage.isOn("showsChat", true),
  isOverVideo: () => storage.isOn("chatOverVideo", false),
  isInSync: () => storage.isOn("chatInSync", true),
  position(): ChatPosition {
    const position = storage.get("chatPosition") as ChatPosition;
    return chatPositions.indexOf(position) >= 0 ? position : "right";
  },
  height: () => Number(storage.get("chatHeight") ?? 100) as (typeof chatHeights)[number],
  background: () => Number(storage.get("chatBackground") ?? 40) as (typeof chatBackgrounds)[number],
};

const positionNames: Record<ChatPosition, () => string> = {
  topLeft: () => t("Top left"), top: () => t("Top"), topRight: () => t("Top right"), right: () => t("Right"),
  bottomRight: () => t("Bottom right"), bottom: () => t("Bottom"), bottomLeft: () => t("Bottom left"),
  left: () => t("Left"),
};

export function playerScreen(stream: LiveStream): Screen {
  const { channel } = stream;
  const video = h("video", { class: "video" });
  const player = new LivePlayer(video, channel.login, () => update());
  const chat = new Chat(channel, () => (chatOptions.isInSync() ? Math.min(Math.max(player.latency ?? 0, 0), 60) * 1000 : 0));

  let quality = storage.get("quality") || null;
  let isLowLatency = storage.isOn("lowLatency", true);
  let isEditingLayout = false;
  let hideTimer = 0;
  let detailsTimer = 0;
  const restart = () => player.start(quality, isLowLatency);

  // What is on the video

  const message = h("div", { class: "player-message" });
  const pauseSign = h("div", { class: "pause-sign" }, icon("pause"));
  const adNotice = h("div", { class: "ad-notice" });
  const details = h("pre", {});
  const detailsPanel = h("div", { class: "glass details" }, details);

  const update = () => {
    const { state, status } = player;
    const waits = status?.kind === "waitingForAd" && (state.kind === "loading" || video.readyState < 3);
    const isPaused = state.kind === "playing" && video.paused;
    message.textContent = waits ? t("Waiting for an ad to end")
      : state.kind === "failed" ? errorText(state.error) : state.kind === "loading" ? "…" : "";
    show(pauseSign, isPaused);
    show(adNotice, status?.kind === "blockingAd");
    if (status?.kind === "blockingAd") adNotice.textContent = t("Blocking ad · {s}", status.quality);
    pause.set(isPaused ? "play" : "pause");
    qualityButton.set("quality", quality ?? t("Best"));
    show(detailsPanel, settings.showsDetails());
    if (settings.showsDetails()) details.textContent = describe(video, player);
    updateGlass();
  };

  // Controls

  const pause = button("pause", "", () => player.togglePause());
  const qualityButton = button("quality", "", () => {
    openMenu(() => {
      const choose = (value: string | null) => () => {
        if (value === quality) return;
        quality = value;
        storage.set("quality", value);
        restart();
        update();
      };
      return [
        { label: t("Best"), isChecked: quality === null, action: choose(null) },
        ...player.qualities.map((name) => ({ label: name, isChecked: name === quality, action: choose(name) })),
        {
          label: t("Low latency"), isChecked: isLowLatency, staysOpen: true,
          action() {
            isLowLatency = !isLowLatency;
            storage.set("lowLatency", String(isLowLatency));
            restart();
          },
        },
      ];
    });
  });
  const channelButton = button("person", t("Channel"), () => openChannel(channel, true));
  const chatButton = button("chat", "", () => {
    storage.set("showsChat", String(!chatOptions.isShown()));
    writeLayout();
  });
  const layoutButton = button("layout", "", () => {
    storage.set("showsChat", "true");
    isEditingLayout = true;
    writeLayout();
    overVideo.element.focus();
  });
  const sendError = h("div", { class: "send-error" });
  const messageField = textField(t("Send a message"), null, {
    onSubmit(text) {
      if (!text.trim()) return;
      account.api?.sendMessage(text.trim(), channel.id)
        .then(() => { sendError.textContent = ""; }, (error) => { sendError.textContent = errorText(error); });
    },
  });
  const game = h("div", { class: "muted small" });
  const playerBar = h("div", { class: "player-bar" },
    h("div", { class: "stream-name" }, channel.name), h("div", { class: "stream-title" }, stream.title), game,
    h("div", { class: "buttons" }, pause.element, qualityButton.element, channelButton.element, chatButton.element,
      layoutButton.element, messageField),
    sendError);

  /** Only a row of buttons, so that the chat stays visible while it changes. */
  const overVideo = button("beside", "", () => {
    storage.set("chatOverVideo", String(!chatOptions.isOverVideo()));
    writeLayout();
  });
  const position = button("position", "", () => {
    storage.set("chatPosition", nextAfter(chatPositions, chatOptions.position()));
    writeLayout();
  });
  const height = button("height", "", () => {
    storage.set("chatHeight", String(nextAfter(chatHeights, chatOptions.height())));
    writeLayout();
  });
  const background = button("background", "", () => {
    storage.set("chatBackground", String(nextAfter(chatBackgrounds, chatOptions.background())));
    writeLayout();
  });
  const sync = button("clock", "", () => {
    storage.set("chatInSync", String(!chatOptions.isInSync()));
    writeLayout();
  });
  const endLayout = () => {
    isEditingLayout = false;
    writeLayout();
    layoutButton.element.focus();
  };
  const done = button("check", t("Done"), endLayout);
  const layoutBar = h("div", { class: "layout-bar buttons" },
    overVideo.element, position.element, height.element, background.element, sync.element, done.element);

  const controls = h("div", { class: "controls hidden" }, playerBar, layoutBar);
  const element = h("div", { class: "screen player" }, video, h("div", { class: "video-corners" }), chat.element, message, pauseSign, adNotice, detailsPanel, controls);

  const writeLayout = () => {
    const isShown = chatOptions.isShown();
    const isOver = chatOptions.isOverVideo();
    const place = chatOptions.position();
    element.classList.toggle("beside", isShown && !isOver);
    chat.element.className = `chat${isShown ? "" : " hidden"}${isOver ? ` over ${place}` : ""}`
      + (isOver && chatOptions.background() < 60 ? " shadowed" : "");
    chat.element.style.height = isOver ? `${(1080 * chatOptions.height()) / 100 - 60}px` : "";
    chat.element.style.backgroundColor = isOver ? `rgba(18, 19, 24, ${chatOptions.background() / 100})` : "";
    chatButton.set(isShown ? "chat" : "chatOutline", isShown ? t("Hide chat") : t("Show chat"));
    overVideo.set("beside", isOver ? t("Over video") : t("Beside video"));
    position.set("position", positionNames[place]());
    height.set("height", t("Height {n}%", chatOptions.height()));
    background.set("background", t("Background {n}%", chatOptions.background()));
    sync.set("clock", chatOptions.isInSync() ? t("In sync") : t("Not in sync"));
    for (const option of [position, height, background]) show(option.element, isOver);
    show(playerBar, !isEditingLayout);
    show(layoutBar, isEditingLayout);
    controls.classList.toggle("editing", isEditingLayout);
    // Out of the way of a chat at the bottom.
    layoutBar.classList.toggle("at-top", isOver && place.startsWith("bottom"));
    updateGlass();
  };

  const showControls = (isShown: boolean) => {
    window.clearTimeout(hideTimer);
    if (isShown) {
      if (controls.classList.contains("hidden")) {
        isEditingLayout = false;
        writeLayout();
        const facts = [
          stream.game, stream.viewers === null ? "" : t("{s} viewers", number(stream.viewers)),
          stream.startedAt === null ? "" : t("live for {s}", age(stream.startedAt)),
        ];
        game.textContent = facts.filter(Boolean).join(" · ");
        show(controls, true);
        pause.element.focus();
      }
      hideTimer = window.setTimeout(() => {
        // Not while writing, or while a menu is open.
        if (isTop(screen) && !(document.activeElement instanceof HTMLInputElement)) showControls(false);
        else showControls(true);
      }, controlsTime);
    } else {
      show(controls, false);
      (document.activeElement as HTMLElement | null)?.blur();
    }
    updateGlass();
  };

  for (const event of ["playing", "pause", "waiting"]) video.addEventListener(event, update);

  const screen: Screen = {
    element,
    onShow() {
      setScreenSaver(false);
      restart();
      void chat.start();
      window.clearInterval(detailsTimer);
      detailsTimer = window.setInterval(() => { if (settings.showsDetails()) update(); }, 1000);
      update();
      // Back from the channel's page, which was opened from them.
      if (!controls.classList.contains("hidden")) showControls(true);
    },
    onHide() {
      setScreenSaver(true);
      window.clearInterval(detailsTimer);
      window.clearTimeout(hideTimer);
      player.stop();
      chat.stop();
    },
    onKey(key) {
      const isShown = !controls.classList.contains("hidden");
      if (key === "playPause") return player.togglePause();
      if (key === "back") {
        if (isShown && isEditingLayout) endLayout();
        else if (isShown) showControls(false);
        else closeScreen(screen);
        return;
      }
      // The first press only brings up the controls.
      showControls(true);
      if (!isShown) return;
      if (key === "enter") (document.activeElement as HTMLElement).click();
      else moveFocus(controls, key);
    },
  };
  writeLayout();
  return screen;
}
