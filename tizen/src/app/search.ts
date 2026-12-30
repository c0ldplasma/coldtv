import design from "../../../Spec/design.json";
import type { ChannelInfo, LiveStream } from "../core/twitchAPI.ts";
import { load } from "./account.ts";
import { channelCard, streamCard } from "./cards.ts";
import { h, show, textField } from "./dom.ts";
import { Grid } from "./grid.ts";
import { openChannel, openStream } from "./open.ts";
import { Page } from "./page.ts";
import type { View } from "./streamList.ts";
import { errorText, t } from "./text.ts";

/** Finds channels by name: first those that are live, below them the others. */
export function searchView(): View {
  let timer = 0;
  let newest = 0;
  const live = new Grid<LiveStream>(
    design.sizes.streamColumns, ({ channel }) => channel.id,
    (stream) => streamCard(stream, { watch: openStream, openChannel }));
  const offline = new Grid<ChannelInfo>(
    design.sizes.offlineColumns, ({ channel }) => channel.id, (info) => channelCard(info, () => openChannel(info.channel)));
  const liveTitle = h("div", { class: "headline hidden" }, t("Live"));
  const offlineTitle = h("div", { class: "headline hidden" }, t("Offline"));
  const message = h("div", { class: "message" }, t("Search for a channel"));
  const field = textField(t("Channel"), "search", {
    onInput(text) {
      window.clearTimeout(timer);
      // Wait for a pause in typing.
      timer = window.setTimeout(() => search(text.trim()), 500);
    },
  });
  const page = new Page(h("div", { class: "list-bar centered" }, field), liveTitle, live.element, offlineTitle, offline.element);

  const write = (streams: LiveStream[], channels: ChannelInfo[]) => {
    live.set(streams);
    offline.set(channels);
    show(liveTitle, streams.length > 0);
    show(offlineTitle, channels.length > 0);
    page.loadPictures();
  };

  const search = (text: string) => {
    newest += 1;
    const run = newest;
    if (!text) {
      write([], []);
      message.textContent = t("Search for a channel");
      return;
    }
    void load((api) => api.search(text), (found) => {
      if (run !== newest) return;
      write(found.live, found.offline);
      message.textContent = found.live.length + found.offline.length === 0 ? t("No channel found") : "";
    }, (error) => {
      if (run !== newest) return;
      write([], []);
      message.textContent = errorText(error);
    });
  };

  return {
    element: h("div", { class: "view" }, page.element, message),
    onShow() {},
    onHide() {},
    focus() {
      field.focus();
      return true;
    },
  };
}
