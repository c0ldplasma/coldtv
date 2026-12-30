import design from "../../../Spec/design.json";
import type { StreamCategory } from "../core/twitchAPI.ts";
import { load } from "./account.ts";
import { categoryCard } from "./cards.ts";
import { h } from "./dom.ts";
import { Grid } from "./grid.ts";
import { Page } from "./page.ts";
import { moveFocus } from "./remote.ts";
import { closeScreen, openScreen, type Screen } from "./screens.ts";
import { StreamList, type View } from "./streamList.ts";
import { errorText, t } from "./text.ts";

export function categoriesView(): View {
  const grid = new Grid<StreamCategory>(
    design.sizes.categoryColumns, ({ id }) => id, (category) => categoryCard(category, () => openCategory(category)));
  const page = new Page(grid.element);
  const message = h("div", { class: "message" }, "…");
  let isLoaded = false;
  return {
    element: h("div", { class: "view" }, page.element, message),
    onShow() {
      if (isLoaded) return;
      void load((api) => api.topCategories(), (categories) => {
        isLoaded = true;
        message.textContent = "";
        grid.set(categories);
        page.loadPictures();
      }, (error) => { message.textContent = errorText(error); });
    },
    onHide() {},
    focus: () => grid.focus(),
  };
}

function openCategory(category: StreamCategory): void {
  const list = new StreamList(
    t("Nobody is live in {s}", category.name), (api, languages) => api.topStreams(languages, category.id), category.name);
  const screen: Screen = {
    element: h("div", { class: "screen no-tabs" }, list.element),
    onShow: () => list.onShow(),
    onHide: () => list.onHide(),
    onKey(key) {
      if (key === "back") closeScreen(screen);
      else if (key === "enter") (document.activeElement as HTMLElement).click();
      else if (key !== "playPause" && !list.element.contains(document.activeElement)) list.focus();
      else if (key !== "playPause") moveFocus(list.element, key);
    },
  };
  openScreen(screen);
  list.focus();
}
