import design from "../../../Spec/design.json";
import { h } from "./dom.ts";

export interface Card<Item> {
  element: HTMLElement;
  /** What the remote's focus is on. */
  target: HTMLElement;
  update?(item: Item): void;
}

/** Cards in columns. New items keep the cards that are there already, and with them the focus. */
export class Grid<Item> {
  readonly element: HTMLElement;
  private cards: Record<string, Card<Item>> = {};
  private readonly columns: number;
  private readonly key: (item: Item) => string;
  private readonly create: (item: Item) => Card<Item>;

  constructor(columns: number, key: (item: Item) => string, create: (item: Item) => Card<Item>) {
    this.columns = columns;
    this.key = key;
    this.create = create;
    this.element = h("div", { class: "grid", style: `margin: 0 ${-design.sizes.columnSpacing / 2}px` });
  }

  set(items: Item[]): void {
    const focused = document.activeElement;
    const index = Array.from(this.element.children).findIndex((element) => element.contains(focused));
    const old = this.cards;
    this.cards = {};
    items.forEach((item, position) => {
      const key = this.key(item);
      if (this.cards[key]) return;
      let card = old[key];
      if (card) {
        card.update?.(item);
      } else {
        card = this.create(item);
        card.element.classList.add("cell");
        card.element.style.width = `${100 / this.columns}%`;
        card.element.style.padding = `0 ${design.sizes.columnSpacing / 2}px`;
      }
      this.cards[key] = card;
      const there = this.element.children[position];
      if (there !== card.element) this.element.insertBefore(card.element, there ?? null);
    });
    const count = Object.keys(this.cards).length;
    while (this.element.children.length > count) this.element.removeChild(this.element.lastChild!);
    if (index < 0 || !focused) return;
    // Moving a card takes the focus away from it. If it's gone, the one in its place gets the focus.
    if (this.element.contains(focused)) (focused as HTMLElement).focus();
    else this.focus(index);
  }

  focus(index = 0): boolean {
    const element = this.element.children[Math.min(index, this.element.children.length - 1)];
    const target = Object.keys(this.cards).map((key) => this.cards[key]!).find((card) => card.element === element)?.target;
    target?.focus();
    return target !== undefined;
  }
}
