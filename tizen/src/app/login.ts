import { transport } from "../core/http.ts";
import { TwitchAuth } from "../core/twitchAuth.ts";
import { account } from "./account.ts";
import { button, h, marked, show } from "./dom.ts";
import { qrCode } from "./qr.ts";
import type { Screen } from "./screens.ts";
import { errorText, t } from "./text.ts";

export function loginScreen(): Screen {
  const code = h("div", { class: "login-code" });
  const instructions = marked(t("Scan the code with your phone, or open **twitch.tv/activate** and enter:"));
  const problem = h("div", {});
  const retry = button(null, t("Try again"), () => void start());
  const picture = h("div", { class: "qr-place" });
  let run = 0;

  const start = async () => {
    run += 1;
    const current = run;
    const isCancelled = () => run !== current;
    const write = (error: string) => {
      problem.textContent = error;
      for (const element of [problem, retry.element]) show(element, error !== "");
      for (const element of [instructions, code, picture]) show(element, error === "");
      if (error) retry.element.focus();
    };
    write("");
    code.textContent = "········";
    picture.textContent = "";
    try {
      const auth = new TwitchAuth(transport);
      const device = await auth.requestCode();
      if (isCancelled()) return;
      code.textContent = device.userCode;
      picture.appendChild(qrCode(device.verificationURL));
      const token = await auth.waitForLogin(device, isCancelled);
      if (token) account.logIn(token);
    } catch (error) {
      if (!isCancelled()) write(errorText(error));
    }
  };

  return {
    element: h("div", { class: "screen split" },
      h("div", { class: "split-text" }, h("div", { class: "login-title" }, "ColdTV"), instructions, code, problem,
        retry.element),
      picture),
    onShow: () => void start(),
    onHide() { run += 1; },
    onKey(key) {
      if (key === "back") window.tizen?.application.getCurrentApplication().exit();
      else if (key === "enter") (document.activeElement as HTMLElement).click();
    },
  };
}
