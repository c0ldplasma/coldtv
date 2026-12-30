import { updateGlass } from "./glass.ts";
import type { Key } from "./remote.ts";

/** Something that fills the screen, or with `isOverlay` lies on top of what stays visible. */
export interface Screen {
  element: HTMLElement;
  isOverlay?: boolean;
  onKey(key: Key, isRepeated: boolean): void;
  onRelease?(key: Key): void;
  /** Opened, or visible again. */
  onShow?(): void;
  /** Covered by another screen, closed, or the app is in the background. */
  onHide?(): void;
}

const container = document.getElementById("app")!;
let stack: { screen: Screen; focus: HTMLElement | null }[] = [];

function top() {
  return stack[stack.length - 1];
}

/** The screens that can be seen: the top one, and what is under overlays. */
function visible(): Screen[] {
  let index = stack.length - 1;
  while (index > 0 && stack[index]!.screen.isOverlay) index -= 1;
  return stack.slice(Math.max(index, 0)).map(({ screen }) => screen);
}

export function openScreen(screen: Screen): void {
  const below = visible();
  const current = top();
  if (current) current.focus = document.activeElement as HTMLElement | null;
  stack.push({ screen, focus: null });
  container.appendChild(screen.element);
  if (!screen.isOverlay) {
    for (const covered of below) {
      covered.onHide?.();
      covered.element.classList.add("covered");
    }
  }
  screen.onShow?.();
  updateGlass();
}

/** Closes the screen, and everything on top of it. */
export function closeScreen(screen: Screen): void {
  const index = stack.map((entry) => entry.screen).indexOf(screen);
  if (index < 0) return;
  const before = visible();
  const closed = stack.splice(index);
  for (const entry of closed) {
    if (before.indexOf(entry.screen) >= 0) entry.screen.onHide?.();
    container.removeChild(entry.screen.element);
  }
  for (const uncovered of visible()) {
    if (before.indexOf(uncovered) >= 0) continue;
    uncovered.element.classList.remove("covered");
    uncovered.onShow?.();
  }
  const current = top();
  if (current?.focus && document.contains(current.focus)) current.focus.focus();
  updateGlass();
}

/** Closes everything and starts over with `screen`. */
export function startWith(screen: Screen): void {
  if (stack[0]) closeScreen(stack[0].screen);
  openScreen(screen);
}

export function isTop(screen: Screen): boolean {
  return top()?.screen === screen;
}

export function sendKey(key: Key, isRepeated: boolean): void {
  top()?.screen.onKey(key, isRepeated);
}

export function sendRelease(key: Key): void {
  top()?.screen.onRelease?.(key);
}

document.addEventListener("visibilitychange", () => {
  for (const screen of visible()) {
    if (document.hidden) screen.onHide?.();
    else screen.onShow?.();
  }
});
