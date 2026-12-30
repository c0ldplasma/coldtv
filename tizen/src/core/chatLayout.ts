/** Where the chat sits on top of the video, in the order a button goes through them: clockwise. */
export const chatPositions = [
  "topLeft", "top", "topRight", "right", "bottomRight", "bottom", "bottomLeft", "left",
] as const;
export type ChatPosition = (typeof chatPositions)[number];

/** In percent of the screen's height. */
export const chatHeights = [25, 33, 50, 66, 75, 100] as const;
/** How solid the background is, in percent; 0 is none at all. */
export const chatBackgrounds = [0, 20, 40, 60, 80, 100] as const;

/** The element after `current`, starting over after the last one. */
export function nextAfter<T>(list: readonly T[], current: T): T {
  return list[(list.indexOf(current) + 1) % list.length]!;
}
