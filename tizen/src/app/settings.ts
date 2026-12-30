import { account } from "./account.ts";
import { button, h, marked } from "./dom.ts";
import { storage } from "./storage.ts";
import type { View } from "./streamList.ts";
import { t } from "./text.ts";

export const settings = {
  showsNotices: () => storage.isOn("liveNotices", true),
  showsDetails: () => storage.isOn("details", false),
};

export function settingsView(): View {
  const toggle = (label: string, name: string, isOn: () => boolean) => {
    const element = h(
      "div", { class: "glass button toggle", tabindex: "-1", "data-focus": "" }, h("span", {}, label),
      h("i", { class: "switch" }));
    const write = () => element.classList.toggle("on", isOn());
    element.addEventListener("click", () => {
      storage.set(name, String(!isOn()));
      write();
    });
    write();
    return element;
  };
  const notices = toggle(t("Tell me when followed channels go live"), "liveNotices", settings.showsNotices);
  return {
    element: h("div", { class: "view settings" },
      marked(t("Logged in as **{s}**", account.api?.token.login ?? "")), notices,
      toggle(t("Show technical details while watching"), "details", settings.showsDetails),
      button(null, t("Log out"), () => account.logOut()).element,
      h("div", { class: "small muted" }, t("Version {s}", window.ColdTVShell?.version ?? "–"))),
    onShow() {},
    onHide() {},
    focus() {
      notices.focus();
      return true;
    },
  };
}
