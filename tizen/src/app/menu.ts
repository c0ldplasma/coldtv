import { h, icon } from "./dom.ts";
import { focusable, moveFocus } from "./remote.ts";
import { closeScreen, openScreen, type Screen } from "./screens.ts";

export interface MenuItem {
  label: string;
  isChecked?: boolean;
  /** Stays open after a click, for choosing several. */
  staysOpen?: boolean;
  action(): void;
}

/** A list to choose from, on top of the screen. `items` is asked again after each click. */
export function openMenu(items: () => MenuItem[]): void {
  const list = h("div", { class: "menu-list" });
  const menu: Screen = {
    element: h("div", { class: "screen menu-back" }, h("div", { class: "glass menu" }, h("div", { class: "menu-window" }, list))),
    isOverlay: true,
    onShow: () => {
      if (!list.children.length) fill(-1);
    },
    onKey(key) {
      if (key === "back" || key === "left") closeScreen(menu);
      else if (key === "enter") (document.activeElement as HTMLElement).click();
      else if (key === "up" || key === "down") moveFocus(list, key);
    },
  };
  let scrolled = 0;
  const fill = (focused: number) => {
    const entries = items();
    list.textContent = "";
    for (const item of entries) {
      const row = h("div", { class: "menu-item", tabindex: "-1", "data-focus": "" }, item.label);
      if (item.isChecked) row.appendChild(icon("check"));
      row.addEventListener("click", () => {
        const index = Array.from(list.children).indexOf(row);
        if (!item.staysOpen) closeScreen(menu);
        item.action();
        if (item.staysOpen) fill(index);
      });
      row.addEventListener("focus", () => {
        // Keeps the focused row inside.
        const height = 780;
        if (row.offsetTop < scrolled) scrolled = row.offsetTop;
        if (row.offsetTop + row.offsetHeight > scrolled + height) scrolled = row.offsetTop + row.offsetHeight - height;
        list.style.transform = `translateY(${-scrolled}px)`;
      });
      list.appendChild(row);
    }
    const checked = entries.findIndex((item) => item.isChecked);
    focusable(list)[focused >= 0 ? focused : Math.max(checked, 0)]?.focus();
  };
  openScreen(menu);
}
