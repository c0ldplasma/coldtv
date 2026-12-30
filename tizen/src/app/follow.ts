import type { Channel } from "../core/twitchAPI.ts";
import { load } from "./account.ts";
import { button, h } from "./dom.ts";
import { qrCode } from "./qr.ts";
import { closeScreen, type Screen } from "./screens.ts";
import { t } from "./text.ts";

/** Twitch lets no other app follow channels, so this hands over to the phone, and notices when it's done. */
export function followScreen(channel: Channel, wasFollowing: boolean, onChange: (isFollowing: boolean) => void): Screen {
  let timer = 0;
  const cancel = button(null, t("Cancel"), () => closeScreen(screen));
  const check = () => {
    const again = () => { timer = window.setTimeout(check, 3000); };
    void load((api) => api.isFollowing(channel), (isFollowing) => {
      if (!timer) return;
      if (isFollowing === wasFollowing) return again();
      closeScreen(screen);
      onChange(isFollowing);
    }, again);
  };
  const screen: Screen = {
    element: h("div", { class: "screen split" },
      h("div", { class: "split-text" },
        h("div", { class: "profile-name" },
          wasFollowing ? t("Unfollow {s}", channel.name) : t("Follow {s}", channel.name)),
        h("div", { class: "muted" }, wasFollowing
          ? t("Scan the code with your phone and unfollow the channel there. This page closes by itself.")
          : t("Scan the code with your phone and follow the channel there. This page closes by itself.")),
        cancel.element),
      qrCode(`https://www.twitch.tv/${channel.login}`)),
    onShow() {
      cancel.element.focus();
      timer = window.setTimeout(check, 3000);
    },
    onHide() {
      window.clearTimeout(timer);
      timer = 0;
    },
    onKey(key) {
      if (key === "back") closeScreen(screen);
      else if (key === "enter") cancel.element.click();
    },
  };
  return screen;
}
