import { h } from "./dom.ts";
import { updateGlass } from "./glass.ts";

/** Where the focused row stands, below the tab bar. */
const focusTop = 190;

/** Content that scrolls along with the focus. */
export class Page {
  readonly element: HTMLElement;
  readonly content: HTMLElement;
  private scrolled = 0;

  constructor(...children: HTMLElement[]) {
    this.content = h("div", { class: "page-content" }, ...children);
    this.element = h("div", { class: "page" }, this.content);
    this.content.addEventListener("focusin", (event) => this.reveal(event.target as HTMLElement));
  }

  /** Loads the pictures that are, or are about to be, on screen. */
  loadPictures(): void {
    const end = this.scrolled + 1080 * 2;
    for (const picture of Array.from(this.content.querySelectorAll<HTMLImageElement>("img[data-src]"))) {
      if (this.top(picture) > end) continue;
      picture.src = picture.getAttribute("data-src")!;
      picture.removeAttribute("data-src");
    }
  }

  private reveal(element: HTMLElement): void {
    if (element instanceof HTMLInputElement) return;
    const scrolled = Math.max(0, this.top(element) - focusTop);
    if (scrolled !== this.scrolled) {
      this.scrolled = scrolled;
      this.content.style.transform = `translate3d(0, ${-scrolled}px, 0)`;
      // While the page moves, the glass above it follows.
      const until = Date.now() + 300;
      const follow = () => {
        updateGlass();
        if (Date.now() < until) requestAnimationFrame(follow);
      };
      follow();
    }
    this.loadPictures();
  }

  /** The distance from the top of the content, however far that is scrolled at the moment. */
  private top(element: HTMLElement): number {
    let top = 0;
    let current: HTMLElement | null = element;
    while (current && current !== this.content) {
      top += current.offsetTop;
      current = current.offsetParent as HTMLElement | null;
    }
    return top;
  }
}

/** A picture that `Page` loads when it gets close. */
export function lazyPicture(address: string | null): HTMLImageElement {
  const picture = h("img", address ? { "data-src": address, "data-behind-glass": "" } : {});
  picture.addEventListener("load", () => {
    picture.classList.add("loaded");
    updateGlass();
  });
  return picture;
}

/** Shows the new picture once it's there, so that the old one doesn't flash away. */
export function changePicture(picture: HTMLImageElement, address: string | null): void {
  if (!address) return;
  if (picture.hasAttribute("data-src")) return picture.setAttribute("data-src", address);
  if (picture.src === address) return;
  const next = new Image();
  next.onload = () => { picture.src = address; };
  next.src = address;
}
