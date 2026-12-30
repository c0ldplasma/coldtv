import design from "../../../Spec/design.json";

/**
 * The glass of the controls, as in ColdChat: what is behind them, blurred and tinted, with a hairline around it.
 *
 * TVs from 2021 on blur by themselves (`backdrop-filter`). Older ones can't, so there every glass element gets a tiny
 * copy of the pictures behind it, which the browser smooths while scaling it up. Some TVs show video on a layer of its
 * own that can't be copied; over the video the glass is then only tinted, and a little more solid.
 */
export type GlassMode = "backdrop" | "copy" | "tint";

const SCALE = 1 / 28;
const VIDEO_INTERVAL = 120;
/** The same as --glass in style.css. */
const TINT = "rgba(41, 42, 47, 0.74)";
const small = document.createElement("canvas");

export const supportsBackdrop =
  CSS.supports("backdrop-filter", "blur(1px)") || CSS.supports("-webkit-backdrop-filter", "blur(1px)");

export let glassMode: GlassMode = supportsBackdrop ? "backdrop" : "copy";
/** Whether the video can be copied; null until one has played. */
export let canCopyVideo: boolean | null = null;

const canvases = new WeakMap<Element, HTMLCanvasElement>();
let timer = 0;
let blackSince = 0;

export function setGlassMode(mode: GlassMode): void {
  glassMode = mode;
  document.documentElement.setAttribute("data-glass", mode);
  updateGlass();
}

/** Call after anything behind a glass element has moved or changed. A playing video is followed by itself. */
export function updateGlass(): void {
  window.clearTimeout(timer);
  timer = 0;
  if (glassMode !== "copy") return;
  const video = document.querySelector<HTMLVideoElement>(".screen:not(.covered) > video");
  const isPlaying = video !== null && video.readyState >= 2 && !video.paused;
  if (isPlaying && canCopyVideo === null) canCopyVideo = checkCopy(video);
  const pictures = Array.from(document.querySelectorAll<HTMLImageElement>("img[data-behind-glass]"));
  for (const glass of Array.from(document.querySelectorAll<HTMLElement>(".glass"))) {
    const rect = glass.getBoundingClientRect();
    if (rect.width === 0) continue;
    // Until it's known, it's better to assume that it can't: the copy would be black.
    const usesVideo = video !== null && canCopyVideo === true;
    const sources = usesVideo ? [video] : video === null ? pictures.filter((picture) => picture.complete) : [];
    glass.classList.toggle("glass-solid", sources.length === 0);
    if (sources.length > 0) draw(glass, rect, sources);
  }
  if (isPlaying && canCopyVideo !== false) timer = window.setTimeout(updateGlass, VIDEO_INTERVAL);
}

/**
 * Draws the finished glass, already rounded and tinted: these browsers don't clip to rounded corners while something
 * moves.
 */
function draw(glass: HTMLElement, rect: ClientRect, sources: (HTMLImageElement | HTMLVideoElement)[]): void {
  let canvas = canvases.get(glass);
  if (!canvas || canvas.parentNode !== glass) {
    canvas = document.createElement("canvas");
    canvas.className = "glass-copy";
    glass.insertBefore(canvas, glass.firstChild);
    canvases.set(glass, canvas);
  }
  const smallWidth = Math.max(2, Math.round(rect.width * SCALE));
  const smallHeight = Math.max(2, Math.round(rect.height * SCALE));
  small.width = smallWidth;
  small.height = smallHeight;
  const copy = small.getContext("2d")!;
  copy.fillStyle = design.colors.surface;
  copy.fillRect(0, 0, smallWidth, smallHeight);
  copy.imageSmoothingEnabled = true;
  if ("imageSmoothingQuality" in copy) copy.imageSmoothingQuality = "medium";
  const x = smallWidth / rect.width;
  const y = smallHeight / rect.height;
  for (const source of sources) {
    const from = source.getBoundingClientRect();
    if (from.right < rect.left || from.left > rect.right || from.bottom < rect.top || from.top > rect.bottom) continue;
    copy.drawImage(source, (from.left - rect.left) * x, (from.top - rect.top) * y, from.width * x, from.height * y);
  }

  const width = glass.clientWidth;
  const height = glass.clientHeight;
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const context = canvas.getContext("2d")!;
  const radius = Math.min(parseFloat(getComputedStyle(glass).borderTopLeftRadius) || 0, width / 2, height / 2);
  context.save();
  context.clearRect(0, 0, width, height);
  context.beginPath();
  context.arc(radius, radius, radius, Math.PI, Math.PI * 1.5);
  context.arc(width - radius, radius, radius, Math.PI * 1.5, 0);
  context.arc(width - radius, height - radius, radius, 0, Math.PI / 2);
  context.arc(radius, height - radius, radius, Math.PI / 2, Math.PI);
  context.closePath();
  context.clip();
  context.drawImage(small, 0, 0, width, height);
  context.fillStyle = TINT;
  context.fillRect(0, 0, width, height);
  context.restore();
}

/** A video on its own layer copies as nothing or as pure black. A dark scene does too, so only believe it after 4 s. */
function checkCopy(video: HTMLVideoElement): boolean | null {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 4;
  const context = canvas.getContext("2d")!;
  try {
    context.drawImage(video, 0, 0, 4, 4);
    const { data } = context.getImageData(0, 0, 4, 4);
    for (let index = 0; index < data.length; index += 4) {
      if (data[index]! + data[index + 1]! + data[index + 2]! > 12) return true;
    }
  } catch {
    return false;
  }
  blackSince = blackSince || Date.now();
  return Date.now() - blackSince > 4000 ? false : null;
}
