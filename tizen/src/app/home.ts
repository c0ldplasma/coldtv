import { inLanguages } from "../core/streamLanguage.ts";
import { categoriesView } from "./categories.ts";
import { h, icon, type Icon } from "./dom.ts";
import { updateGlass } from "./glass.ts";
import { moveFocus } from "./remote.ts";
import type { Screen } from "./screens.ts";
import { searchView } from "./search.ts";
import { settingsView } from "./settings.ts";
import { StreamList, type View } from "./streamList.ts";
import { t } from "./text.ts";

export function homeScreen(): Screen {
  const tabs: { label: string; icon: Icon; create: () => View }[] = [
    {
      label: t("Following"), icon: "heart",
      create: () => new StreamList(t("None of the channels you follow is live"),
        async (api, languages) => inLanguages(await api.followedStreams(), languages)),
    },
    {
      label: t("Popular"), icon: "flame",
      create: () => new StreamList(t("Nobody is live"), (api, languages) => api.topStreams(languages)),
    },
    { label: t("Categories"), icon: "grid", create: categoriesView },
    { label: t("Search"), icon: "search", create: searchView },
    { label: t("Settings"), icon: "gear", create: settingsView },
  ];
  const views: (View | undefined)[] = [];
  const content = h("div", { class: "views" });
  const bar = h("div", { class: "glass tab-bar" });
  let selected = -1;
  let isShown = false;
  let timer = 0;

  const select = (index: number) => {
    window.clearTimeout(timer);
    if (index === selected) return;
    const old = views[selected];
    if (old) {
      old.onHide();
      old.element.classList.add("hidden");
    }
    selected = index;
    let view = views[index];
    if (!view) {
      view = views[index] = tabs[index]!.create();
      content.appendChild(view.element);
    }
    view.element.classList.remove("hidden");
    if (isShown) view.onShow();
    buttons.forEach((button, position) => button.classList.toggle("selected", position === index));
    updateGlass();
  };

  const buttons = tabs.map((tab, index) => {
    const button = h("div", { class: "tab", tabindex: "-1", "data-focus": "" }, icon(tab.icon), h("span", {}, tab.label));
    // As on Apple TV, a tab opens when the remote stops on it.
    button.addEventListener("focus", () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => select(index), 250);
    });
    button.addEventListener("click", () => {
      select(index);
      views[index]?.focus();
    });
    bar.appendChild(button);
    return button;
  });

  return {
    element: h("div", { class: "screen" }, content, bar),
    onShow() {
      isShown = true;
      if (selected < 0) {
        select(0);
        buttons[0]!.focus();
      } else {
        views[selected]?.onShow();
      }
    },
    onHide() {
      isShown = false;
      window.clearTimeout(timer);
      views[selected]?.onHide();
    },
    onKey(key) {
      const focused = document.activeElement as HTMLElement | null;
      const view = views[selected];
      if (bar.contains(focused)) {
        if (key === "back") window.tizen?.application.getCurrentApplication().exit();
        else if (key === "left" || key === "right") moveFocus(bar, key);
        else if (key === "enter") focused?.click();
        else if (key === "down") {
          select(buttons.indexOf(focused as HTMLDivElement));
          views[selected]?.focus();
        }
      } else if (key === "back") buttons[selected]?.focus();
      else if (key === "enter") focused?.click();
      else if (key !== "playPause" && view && !moveFocus(view.element, key) && key === "up") buttons[selected]?.focus();
    },
  };
}
