import type { Transport } from "./http.ts";
import type { StreamVariant } from "./m3u8.ts";
import { PlaybackAccess } from "./playbackAccess.ts";

/**
 * One channel's viewing sessions at Twitch, by player type.
 *
 * On many channels every new session starts with an ad, whose time passes from when the session is opened. So they are
 * worth keeping.
 */
export class StreamSessions {
  /** The only type for which Twitch leaves out the ads when the viewer is logged in. */
  static readonly playerWithLogin = "autoplay";

  readonly login: string;
  readonly accessToken: string | null;
  private readonly access: PlaybackAccess;
  private readonly opening: Record<string, Promise<StreamVariant[]> | undefined> = {};
  private readonly opened: Record<string, StreamVariant[] | undefined> = {};

  constructor(login: string, send: Transport, accessToken: string | null = null) {
    this.login = login;
    this.accessToken = accessToken;
    this.access = new PlaybackAccess(send);
  }

  /** The qualities of the session, which is opened if there is none. A type can have a second one with `-backup`. */
  variants(player: string): Promise<StreamVariant[]> {
    const known = this.opening[player];
    if (known) return known;
    const accessToken = player === StreamSessions.playerWithLogin ? this.accessToken : null;
    const opening = this.access.masterURL({ login: this.login }, player.replace("-backup", ""), accessToken)
      .then((master) => this.access.variants(master));
    this.opening[player] = opening;
    opening.then((variants) => {
      if (this.opening[player] === opening) this.opened[player] = variants;
    }, () => {
      if (this.opening[player] === opening) this.close(player);
    });
    return opening;
  }

  /** The qualities of a session that is open already. */
  known(player: string): StreamVariant[] {
    return this.opened[player] ?? [];
  }

  close(player: string): void {
    delete this.opening[player];
    delete this.opened[player];
  }
}

/** Keeps the sessions of the channels that were opened last. Times are in milliseconds. */
export class StreamSessionStore {
  static readonly lifetime = 10 * 60_000;
  private static readonly capacity = 30;

  private entries: { sessions: StreamSessions; usedAt: number }[] = [];
  private readonly send: Transport;
  private readonly accessToken: () => string | null;
  private readonly now: () => number;

  constructor(send: Transport, accessToken: () => string | null = () => null, now: () => number = Date.now) {
    this.send = send;
    this.accessToken = accessToken;
    this.now = now;
  }

  /** The channel's sessions, which are kept for a while from now on. */
  sessions(login: string): StreamSessions {
    const now = this.now();
    this.entries = this.entries.filter(({ usedAt }) => now - usedAt < StreamSessionStore.lifetime);
    const accessToken = this.accessToken();
    // What was opened with another login, or none, may have ads that this one doesn't get.
    let entry = this.entries.find(({ sessions }) =>
      sessions.login === login && sessions.accessToken === accessToken);
    if (!entry) {
      entry = { sessions: new StreamSessions(login, this.send, accessToken), usedAt: now };
      this.entries.push(entry);
      if (this.entries.length > StreamSessionStore.capacity) this.entries.shift();
    }
    entry.usedAt = now;
    return entry.sessions;
  }
}
