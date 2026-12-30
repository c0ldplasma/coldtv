import { HeldKeys } from "../core/heldKeys.ts";

export type Key = "left" | "up" | "right" | "down" | "enter" | "back" | "playPause";

const keys: Record<number, Key> = {
  37: "left", 38: "up", 39: "right", 40: "down", 13: "enter",
  // Back on the remote, Escape and Backspace on a computer.
  10009: "back", 27: "back", 8: "back",
  // Play/pause, play, pause; space on a computer.
  10252: "playPause", 415: "playPause", 19: "playPause", 32: "playPause",
};
/** Done and Cancel on the TV's keyboard. */
const keyboardDone = 65376;
const keyboardCancel = 65385;
const holdTime = 550;

/** Calls `onKey` for every press. Holding Enter on an element sends it a `hold` event instead, if it has `data-hold`. */
export function listenToRemote(onKey: (key: Key, isRepeated: boolean) => void, onRelease: (key: Key) => void): void {
  for (const name of ["MediaPlayPause", "MediaPlay", "MediaPause"]) {
    try {
      window.tizen?.tvinputdevice.registerKey(name);
    } catch {
      // Not every remote has every key.
    }
  }
  let holdTimer = 0;
  const held = new HeldKeys((code) => {
    const key = keys[code];
    if (!key) return;
    onRelease(key);
    if (key !== "enter" || !holdTimer) return;
    window.clearTimeout(holdTimer);
    holdTimer = 0;
    onKey("enter", false);
  });
  document.addEventListener("keydown", (event) => {
    const isRepeated = held.press(event.keyCode) || event.repeat;
    const focused = document.activeElement as HTMLElement | null;
    if (focused instanceof HTMLInputElement) return writeInField(event, focused);
    const key = keys[event.keyCode];
    if (!key) return;
    event.preventDefault();
    if (key !== "enter") return onKey(key, isRepeated);
    if (isRepeated || holdTimer) return;
    if (!focused?.hasAttribute("data-hold")) return onKey(key, false);
    holdTimer = window.setTimeout(() => {
      holdTimer = 0;
      focused.dispatchEvent(new Event("hold"));
    }, holdTime);
  });
  document.addEventListener("keyup", (event) => held.release(event.keyCode));
}

/** While writing, the keys belong to the keyboard, except for those that end it. */
function writeInField(event: KeyboardEvent, input: HTMLInputElement): void {
  const isDone = event.keyCode === 13 || event.keyCode === keyboardDone;
  if (!isDone && [keyboardCancel, 10009, 27, 38, 40].indexOf(event.keyCode) < 0) return;
  event.preventDefault();
  (input.parentNode as HTMLElement).focus();
  if (isDone) input.dispatchEvent(new Event("submit-text"));
}

/** Moves the focus to the closest `[data-focus]` element in that direction. Returns whether there was one. */
export function moveFocus(root: Element, key: Key): boolean {
  const all = focusable(root);
  const current = document.activeElement as HTMLElement | null;
  if (!current || all.indexOf(current) < 0) {
    all[0]?.focus();
    return all.length > 0;
  }
  const from = current.getBoundingClientRect();
  const isHorizontal = key === "left" || key === "right";
  let best: HTMLElement | null = null;
  let bestDistance = Infinity;
  for (const element of all) {
    if (element === current) continue;
    const to = element.getBoundingClientRect();
    const ahead =
      key === "left" ? from.left - to.right : key === "right" ? to.left - from.right
        : key === "up" ? from.top - to.bottom : to.top - from.bottom;
    // A focused element is a little larger, and may overlap its neighbours.
    if (ahead < -40) continue;
    // Sideways never leaves the row.
    if (isHorizontal && (to.top >= from.bottom || to.bottom <= from.top)) continue;
    const aside = isHorizontal ? Math.abs(to.top - from.top)
      // Nothing to do when one is above the other, however wide.
      : Math.max(0, to.left - from.right, from.left - to.right) + Math.abs(to.left - from.left) / 100;
    const distance = Math.max(ahead, 0) * 3 + aside;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = element;
    }
  }
  best?.focus();
  return best !== null;
}

export function focusable(root: Element): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>("[data-focus]")).filter((element) => element.offsetWidth > 0);
}
