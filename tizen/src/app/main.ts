import { account } from "./account.ts";
import { glassMode, setGlassMode } from "./glass.ts";
import { homeScreen } from "./home.ts";
import { loginScreen } from "./login.ts";
import { LiveNotices } from "./notices.ts";
import { listenToRemote } from "./remote.ts";
import { sendKey, sendRelease, startWith } from "./screens.ts";
import { language } from "./text.ts";
import "./style.css";

let notices: LiveNotices | null = null;

function start(): void {
  notices?.stop();
  notices = account.api ? new LiveNotices() : null;
  startWith(account.api ? homeScreen() : loginScreen());
}

document.documentElement.lang = language;
setGlassMode(glassMode);
listenToRemote(sendKey, sendRelease);
account.onChange = start;
account.restore();
start();
window.ColdTVShell?.ready();
