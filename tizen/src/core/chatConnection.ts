import { checked, url, type Transport } from "./http.ts";
import { parseIRC, type IRCMessage } from "./ircMessage.ts";

export interface ChatListener {
  onConnected(): void;
  onDisconnected(): void;
  onLine(line: IRCMessage): void;
}

/**
 * Reads a channel's chat over Twitch's IRC WebSocket, reconnecting when necessary until it's closed.
 *
 * The connection is anonymous: it needs no token, and unlike a logged-in one it also gets the viewer's own messages.
 * Sending goes through `TwitchAPI.sendMessage`.
 */
export class ChatConnection {
  private readonly login: string;
  private readonly listener: ChatListener;
  private socket: WebSocket | null = null;
  private attempt = 0;
  private isClosed = false;
  private timers: number[] = [];

  constructor(login: string, listener: ChatListener) {
    this.login = login;
    this.listener = listener;
    this.connect();
  }

  close(): void {
    this.isClosed = true;
    this.end();
  }

  private end(): void {
    for (const timer of this.timers) window.clearTimeout(timer);
    this.timers = [];
    const { socket } = this;
    this.socket = null;
    socket?.close();
  }

  private connect(): void {
    const started = Date.now();
    const socket = new WebSocket("wss://irc-ws.chat.twitch.tv:443");
    this.socket = socket;
    let answerTimer = 0;
    const lost = () => {
      if (this.socket !== socket) return;
      this.end();
      this.listener.onDisconnected();
      this.attempt = Date.now() - started > 30_000 ? 0 : this.attempt + 1;
      this.timers.push(window.setTimeout(() => {
        if (!this.isClosed) this.connect();
      }, Math.min(2 ** this.attempt, 16) * 1000));
    };
    // A connection can die without an error, e.g. while the TV is on standby. A ping without answer ends it.
    const ping = () => {
      socket.send("PING :coldtv");
      answerTimer = window.setTimeout(lost, 10_000);
      this.timers.push(answerTimer, window.setTimeout(ping, 20_000));
    };
    socket.onopen = () => {
      for (const line of ["CAP REQ :twitch.tv/tags twitch.tv/commands", "NICK justinfan6969", `JOIN #${this.login}`]) {
        socket.send(line);
      }
      this.timers.push(window.setTimeout(ping, 20_000));
    };
    socket.onclose = socket.onerror = lost;
    socket.onmessage = ({ data }) => {
      if (this.socket !== socket || typeof data !== "string") return;
      for (const line of data.split(/\r?\n/)) {
        const message = parseIRC(line);
        if (!message) continue;
        switch (message.command) {
          case "PING": socket.send(`PONG :${message.parameters[message.parameters.length - 1] ?? ""}`); break;
          case "PONG": window.clearTimeout(answerTimer); break;
          case "RECONNECT": return lost();
          case "ROOMSTATE": this.listener.onConnected(); break;
          default: this.listener.onLine(message);
        }
      }
    };
    // Without this, a connection that never opens would hang forever.
    this.timers.push(window.setTimeout(() => {
      if (socket.readyState === WebSocket.CONNECTING) lost();
    }, 15_000));
  }
}

/** The last messages from before joining, from the community service recent-messages.robotty.de. */
export async function chatHistory(login: string, send: Transport): Promise<IRCMessage[]> {
  try {
    const address = url(`https://recent-messages.robotty.de/api/v2/recent-messages/${login}`, [["limit", "50"]]);
    const { messages } = JSON.parse(await checked({ url: address }, send)) as { messages: string[] };
    return messages.map(parseIRC).filter((message): message is IRCMessage => message !== null);
  } catch {
    return [];
  }
}
