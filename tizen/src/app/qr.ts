import qrcode from "qrcode-generator";
import { h } from "./dom.ts";

export function qrCode(text: string): HTMLElement {
  const code = qrcode(0, "M");
  code.addData(text);
  code.make();
  const count = code.getModuleCount();
  const size = Math.floor(440 / count) * count;
  const canvas = h("canvas", { width: String(size), height: String(size) });
  const context = canvas.getContext("2d")!;
  for (let row = 0; row < count; row += 1) {
    for (let column = 0; column < count; column += 1) {
      if (code.isDark(row, column)) context.fillRect(column * (size / count), row * (size / count), size / count, size / count);
    }
  }
  return h("div", { class: "qr" }, canvas);
}
