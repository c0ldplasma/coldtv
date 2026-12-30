import { chatHistory, ChatConnection } from "../core/chatConnection.ts";
import { ChatLog } from "../core/chatLog.ts";
import { parseChatEvent, type ChatAssets, type ChatMessage } from "../core/chatMessage.ts";
import { loadEmotes } from "../core/emotes.ts";
import { transport } from "../core/http.ts";
import type { IRCMessage } from "../core/ircMessage.ts";
import type { Channel } from "../core/twitchAPI.ts";
import { account } from "./account.ts";
import { relay } from "./livePlayer.ts";
import { h, icon, show } from "./dom.ts";
import { t } from "./text.ts";

const shownMessages = 40;

/** A channel's chat: the newest messages, from the bottom up. It doesn't scroll, so the remote never gets stuck in it. */
export class Chat {
  readonly element: HTMLElement;
  private readonly channel: Channel;
  /** How long new messages wait, in milliseconds. */
  private readonly delay: () => number;
  private readonly list = h("div", { class: "chat-list" });
  private readonly connecting = h("div", { class: "chat-connecting" }, t("Connecting to chat…"));
  private readonly lines: Record<string, HTMLElement> = {};
  private readonly log = new ChatLog();
  private assets: ChatAssets | null = null;
  private connection: ChatConnection | null = null;
  private timer = 0;

  constructor(channel: Channel, delay: () => number) {
    this.channel = channel;
    this.delay = delay;
    this.element = h("div", { class: "chat" }, this.list, this.connecting);
  }

  async start(): Promise<void> {
    this.stop();
    this.timer = window.setInterval(() => {
      if (this.log.advance(Date.now())) this.write();
    }, 250);
    const { timer } = this;
    const { api } = account;
    if (!api) return;
    if (!this.assets) {
      const [emotes, badges] = await Promise.all([
        loadEmotes(this.channel.id, transport),
        // Badges are decoration; the chat works without them.
        api.badges(this.channel.id).catch(() => ({})),
      ]);
      this.assets = { emotes, badges, ownLogin: api.token.login };
    }
    if (timer !== this.timer) return;
    this.connection = new ChatConnection(this.channel.login, {
      onConnected: () => {
        show(this.connecting, false);
        // Fills the gap after a reconnect too; the log drops messages it already has.
        void chatHistory(this.channel.login, relay.transport).then((lines) => {
          for (const line of lines) this.add(line, 0);
        });
      },
      onDisconnected: () => show(this.connecting, true),
      onLine: (line) => this.add(line, this.delay()),
    });
  }

  stop(): void {
    window.clearInterval(this.timer);
    this.timer = 0;
    this.connection?.close();
    this.connection = null;
  }

  private add(line: IRCMessage, delay: number): void {
    const event = this.assets && parseChatEvent(line, this.assets);
    if (event) this.log.add(event, Date.now(), delay);
  }

  private write(): void {
    const messages = this.log.messages.slice(-shownMessages);
    const wanted: Record<string, true> = {};
    for (const { id } of messages) wanted[id] = true;
    for (const id of Object.keys(this.lines)) {
      if (wanted[id]) continue;
      this.list.removeChild(this.lines[id]!);
      delete this.lines[id];
    }
    // Messages from the history go between those that are there already.
    let next: Node | null = null;
    for (const message of messages.slice().reverse()) {
      const line: HTMLElement = this.lines[message.id] ?? (this.lines[message.id] = messageLine(message));
      if (line.parentNode !== this.list || line.nextSibling !== next) this.list.insertBefore(line, next);
      next = line;
    }
  }
}

function messageLine(message: ChatMessage): HTMLElement {
  const color = `color: ${message.color}`;
  const element = h("div", { class: `chat-line${message.notice ? " chat-notice" : ""}` });
  if (message.notice) element.appendChild(h("div", { class: "accent" }, message.notice));
  if (message.replyTo) element.appendChild(h("div", { class: "chat-reply" }, icon("reply"), message.replyTo));
  if (message.notice && message.tokens.length === 0) return element;
  const text = h("div", message.isAction ? { style: color } : {});
  for (const badge of message.badges) text.appendChild(h("img", { class: "chat-badge", src: badge }));
  text.appendChild(h("b", { style: color }, message.author + (message.isAction ? " " : ": ")));
  // Words next to each other become one piece of text, which is a lot less work for the TV.
  let words = "";
  const endWords = () => {
    if (words) text.appendChild(document.createTextNode(words));
    words = "";
  };
  for (const token of message.tokens) {
    if ("text" in token) {
      words += `${token.text} `;
      continue;
    }
    endWords();
    if ("mention" in token) {
      text.appendChild(h("span", { class: "chat-mention" }, token.mention));
    } else {
      const [first, ...overlays] = token.emote;
      text.appendChild(h("span", { class: "chat-emote" }, h("img", { src: first!.url }),
        ...overlays.map(({ url }) => h("img", { class: "chat-overlay", src: url }))));
    }
    words = " ";
  }
  endWords();
  element.appendChild(text);
  return element;
}
