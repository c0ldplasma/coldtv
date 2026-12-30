/** A release that is followed by another press this soon is no release, in milliseconds. Nobody taps that fast. */
const bounce = 60;

/** A held button that repeated and then is silent for this long has been let go, even if the release got lost. */
const silence = 700;

/**
 * Tells a held button from several presses.
 *
 * Browsers mark the presses a held button repeats, but TVs differ: some don't mark them, some send a release before each
 * of them, and a release can get lost, e.g. to the TV's keyboard.
 */
export class HeldKeys {
  private readonly held: Record<number, { end: ReturnType<typeof setTimeout> | undefined; pressedAt: number }> = {};
  private readonly onRelease: (key: number) => void;

  constructor(onRelease: (key: number) => void) {
    this.onRelease = onRelease;
  }

  /** Returns whether the button was held already. */
  press(key: number): boolean {
    const before = this.held[key];
    const now = Date.now();
    clearTimeout(before?.end);
    const isHeld = before !== undefined && now - before.pressedAt < 1000;
    this.held[key] = { end: undefined, pressedAt: now };
    if (isHeld) this.endAfter(key, silence);
    return isHeld;
  }

  release(key: number): void {
    if (this.held[key]) this.endAfter(key, bounce);
  }

  private endAfter(key: number, delay: number): void {
    const held = this.held[key]!;
    clearTimeout(held.end);
    held.end = setTimeout(() => {
      delete this.held[key];
      this.onRelease(key);
    }, delay);
  }
}
