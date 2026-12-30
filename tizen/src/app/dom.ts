type Child = Node | string | null | undefined | false;

/** Creates an element. Text always goes in as text, so nothing from Twitch is ever read as HTML. */
export function h<Tag extends keyof HTMLElementTagNameMap>(
  tag: Tag, attributes: Record<string, string>, ...children: Child[]
): HTMLElementTagNameMap[Tag] {
  const element = document.createElement(tag);
  for (const name of Object.keys(attributes)) element.setAttribute(name, attributes[name]!);
  for (const child of children) {
    if (child) element.appendChild(typeof child === "string" ? document.createTextNode(child) : child);
  }
  return element;
}

export function show(element: HTMLElement, isShown: boolean): void {
  element.classList.toggle("hidden", !isShown);
}

/** A text in which `**…**` is bold. */
export function marked(text: string): HTMLElement {
  return h("div", {}, ...text.split("**").map((part, index) => (index % 2 === 1 ? h("b", {}, part) : part)));
}

/** From Google's Material Icons (Apache License 2.0). */
const icons = {
  heart: "M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z",
  heartOutline: "M16.5 3c-1.74 0-3.41.81-4.5 2.09C10.91 3.81 9.24 3 7.5 3 4.42 3 2 5.42 2 8.5c0 3.78 3.4 6.86 8.55 11.54L12 21.35l1.45-1.32C18.6 15.36 22 12.28 22 8.5 22 5.42 19.58 3 16.5 3zm-4.4 15.55l-.1.1-.1-.1C7.14 14.24 4 11.39 4 8.5 4 6.5 5.5 5 7.5 5c1.54 0 3.04.99 3.57 2.36h1.87C13.46 5.99 14.96 5 16.5 5c2 0 3.5 1.5 3.5 3.5 0 2.89-3.14 5.74-7.9 10.05z",
  flame: "M13.5.67s.74 2.65.74 4.8c0 2.06-1.35 3.73-3.41 3.73-2.07 0-3.63-1.67-3.63-3.73l.03-.36C5.21 7.51 4 10.62 4 14c0 4.42 3.58 8 8 8s8-3.58 8-8C20 8.61 17.41 3.8 13.5.67zM11.71 19c-1.78 0-3.22-1.4-3.22-3.14 0-1.62 1.05-2.76 2.81-3.12 1.77-.36 3.6-1.21 4.62-2.58.39 1.29.59 2.65.59 4.04 0 2.65-2.15 4.8-4.8 4.8z",
  grid: "M3 3h8v8H3zM13 3h8v8h-8zM3 13h8v8H3zM13 13h8v8h-8z",
  search: "M15.5 14h-.79l-.28-.27A6.471 6.471 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z",
  gear: "M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.488.488 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.484.484 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z",
  play: "M8 5v14l11-7z",
  pause: "M6 5h4v14H6zM14 5h4v14h-4z",
  fromStart: "M6 6h2v12H6zm3.500 6l8.500 6V6z",
  quality: "M3 17v2h6v-2H3zM3 5v2h10V5H3zm10 16v-2h8v-2h-8v-2h-2v6h2zM7 9v2H3v2h4v2h2V9H7zm14 4v-2H11v2h10zm-6-4h2V7h4V5h-4V3h-2v6z",
  person: "M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 3c1.66 0 3 1.34 3 3s-1.34 3-3 3-3-1.34-3-3 1.34-3 3-3zm0 14.2c-2.5 0-4.71-1.28-6-3.22.03-1.99 4-3.08 6-3.08 1.99 0 5.97 1.09 6 3.08-1.29 1.94-3.5 3.22-6 3.22z",
  chat: "M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2z",
  chatOutline: "M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm0 14H6l-2 2V4h16v12z",
  layout: "M19 7h-8v6h8V7zm2-4H3c-1.1 0-2 .9-2 2v14c0 1.1.9 1.98 2 1.98h18c1.1 0 2-.88 2-1.98V5c0-1.1-.9-2-2-2zm0 16.01H3V4.98h18v14.03z",
  beside: "M2 4h12v16H2zM16 4h6v16h-6z",
  position: "M10 9h4V6h3l-5-5-5 5h3v3zm-1 1H6V7l-5 5 5 5v-3h3v-4zm14 2l-5-5v3h-3v4h3v3l5-5zm-9 3h-4v3H7l5 5 5-5h-3v-3z",
  height: "M13 6.99h3L12 3 8 6.99h3v10.02H8L12 21l4-3.99h-3z",
  background: "M12 22c5.52 0 10-4.48 10-10S17.52 2 12 2 2 6.48 2 12s4.48 10 10 10zm1-17.93c3.94.49 7 3.85 7 7.93s-3.050 7.440-7 7.930V4.070z",
  clock: "M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm.5-13H11v6l5.25 3.150.75-1.230-4.500-2.670z",
  check: "M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z",
  globe: "M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zm6.93 6h-2.950c-.32-1.250-.78-2.450-1.380-3.560 1.840.63 3.370 1.910 4.330 3.560zM12 4.040c.83 1.200 1.480 2.530 1.910 3.960h-3.820c.43-1.430 1.080-2.760 1.910-3.960zM4.260 14C4.100 13.360 4 12.690 4 12s.1-1.360.260-2h3.380c-.080.660-.140 1.320-.140 2 0 .680.060 1.340.140 2H4.260zm.820 2h2.950c.320 1.250.780 2.450 1.380 3.560-1.840-.630-3.370-1.900-4.330-3.560zm2.950-8H5.080c.960-1.660 2.490-2.930 4.330-3.560C8.810 5.550 8.350 6.750 8.030 8zM12 19.960c-.830-1.200-1.480-2.530-1.910-3.960h3.820c-.430 1.430-1.080 2.760-1.910 3.960zM14.340 14H9.660c-.090-.660-.160-1.320-.160-2 0-.680.070-1.350.160-2h4.680c.090.650.160 1.320.160 2 0 .680-.070 1.340-.160 2zm.250 5.560c.600-1.110 1.060-2.310 1.380-3.560h2.950c-.960 1.650-2.490 2.930-4.330 3.560zM16.360 14c.080-.660.140-1.320.140-2 0-.680-.060-1.340-.140-2h3.380c.160.640.260 1.310.260 2s-.100 1.360-.260 2h-3.380z",
  reply: "M10 9V5l-7 7 7 7v-4.100c5 0 8.500 1.600 11 5.100-1-5-4-10-11-11z",
};
export type Icon = keyof typeof icons;

export function icon(name: Icon): SVGSVGElement {
  const namespace = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(namespace, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  const path = document.createElementNS(namespace, "path");
  path.setAttribute("d", icons[name]);
  svg.appendChild(path);
  return svg;
}

export interface Button {
  element: HTMLElement;
  /** Changes what it says, without a label for a round one. */
  set(icon: Icon | null, label?: string): void;
}

/** A glass button the remote can reach. */
export function button(name: Icon | null, label: string, action: () => void): Button {
  const element = h("div", { tabindex: "-1", "data-focus": "" });
  let shown = "";
  const set = (name: Icon | null, label = "") => {
    if (shown === `${name} ${label}`) return;
    shown = `${name} ${label}`;
    element.className = `glass button${label ? "" : " round"}`;
    const glass = element.querySelector("canvas");
    element.textContent = "";
    if (glass) element.appendChild(glass);
    if (name) element.appendChild(icon(name));
    if (label) element.appendChild(h("span", {}, label));
  };
  set(name, label);
  element.addEventListener("click", action);
  return { element, set };
}

/** A field to write in. The TV's keyboard opens with a click, not already when the remote passes by. */
export function textField(
  placeholder: string, name: Icon | null, options: { onInput?: (text: string) => void; onSubmit?: (text: string) => void },
): HTMLElement {
  const input = h("input", { type: "text", placeholder, tabindex: "-1", autocomplete: "off", spellcheck: "false" });
  const element = h(
    "div", { class: "glass button field", tabindex: "-1", "data-focus": "" }, name && icon(name), input);
  element.addEventListener("click", () => input.focus());
  input.addEventListener("input", () => options.onInput?.(input.value));
  // Sent by remote.ts when the keyboard closes.
  input.addEventListener("submit-text", () => {
    if (!options.onSubmit) return;
    const { value } = input;
    input.value = "";
    options.onSubmit(value);
  });
  return element;
}
