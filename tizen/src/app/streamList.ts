import design from "../../../Spec/design.json";
import { languageCodes, readSelection, selectionText } from "../core/streamLanguage.ts";
import type { LiveStream, TwitchAPI } from "../core/twitchAPI.ts";
import { load } from "./account.ts";
import { streamCard } from "./cards.ts";
import { button, h } from "./dom.ts";
import { Grid } from "./grid.ts";
import { openMenu } from "./menu.ts";
import { openChannel, openStream } from "./open.ts";
import { Page } from "./page.ts";
import { storage } from "./storage.ts";
import { errorText, languageName, t } from "./text.ts";

const refreshTime = 60_000;

/** A part of a screen that is only at work while it can be seen. */
export interface View {
  element: HTMLElement;
  onShow(): void;
  onHide(): void;
  /** Puts the remote's focus on the content. Returns whether there is any. */
  focus(): boolean;
}

/** A grid of live channels that keeps itself up to date. */
export class StreamList implements View {
  readonly element: HTMLElement;
  private readonly page: Page;
  private readonly message = h("div", { class: "message" });
  private readonly grid = new Grid<LiveStream>(
    design.sizes.streamColumns, ({ channel }) => channel.id,
    (stream) => streamCard(stream, { watch: openStream, openChannel }));
  private readonly languages = button("globe", "", () => this.chooseLanguages());
  private readonly request: (api: TwitchAPI, languages: string[]) => Promise<LiveStream[]>;
  private readonly empty: string;
  private isLoaded = false;
  private isShown = false;
  private timer = 0;
  /** Counts the requests, so that only the answer to the newest one is shown. */
  private newest = 0;

  /** `request` gets the languages to show, none for all. */
  constructor(empty: string, request: (api: TwitchAPI, languages: string[]) => Promise<LiveStream[]>, title?: string) {
    this.empty = empty;
    this.request = request;
    this.page = new Page(
      h("div", { class: "list-bar" }, h("div", { class: "page-title" }, title ?? ""), this.languages.element),
      this.grid.element);
    this.element = h("div", { class: "view" }, this.page.element, this.message);
  }

  onShow(): void {
    this.isShown = true;
    this.refresh();
  }

  onHide(): void {
    this.isShown = false;
    window.clearTimeout(this.timer);
  }

  focus(): boolean {
    if (!this.grid.focus()) this.languages.element.focus();
    return true;
  }

  private refresh(): void {
    window.clearTimeout(this.timer);
    this.newest += 1;
    const run = this.newest;
    const languages = readSelection(storage.get("languages") ?? "");
    this.languages.set(
      "globe", languages.length === 0 ? t("All languages") : languages.map(languageName).sort().join(", "));
    if (!this.isLoaded) this.message.textContent = "…";
    const done = () => {
      if (this.isShown) this.timer = window.setTimeout(() => this.refresh(), refreshTime);
    };
    void load((api) => this.request(api, languages), (streams) => {
      if (run !== this.newest) return;
      // The remote had nowhere better to go than the button until now.
      const hasWaited = !this.isLoaded && document.activeElement === this.languages.element;
      this.isLoaded = true;
      this.grid.set(streams);
      if (hasWaited) this.grid.focus();
      this.page.loadPictures();
      this.message.textContent = streams.length > 0 ? ""
        : languages.length === 0 ? this.empty : t("Nobody is live in the selected languages");
      done();
    }, (error) => {
      if (run !== this.newest) return;
      // Old streams are better than none.
      if (!this.isLoaded) this.message.textContent = errorText(error);
      done();
    });
  }

  private chooseLanguages(): void {
    const change = (languages: string[]) => {
      storage.set("languages", selectionText(languages));
      this.refresh();
    };
    openMenu(() => {
      const languages = readSelection(storage.get("languages") ?? "");
      return [
        { label: t("All languages"), isChecked: languages.length === 0, staysOpen: true, action: () => change([]) },
        ...languageCodes.map((code) => {
          const isChecked = languages.indexOf(code) >= 0;
          return {
            label: languageName(code), isChecked, staysOpen: true,
            action: () => change(isChecked ? languages.filter((other) => other !== code) : languages.concat(code)),
          };
        }),
      ];
    });
  }
}
