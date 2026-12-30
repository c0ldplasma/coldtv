import type { Transport } from "./http.ts";

const kinds: [string, RegExp][] = [
  ["qualities", /^https:\/\/usher\.ttvnw\.net\//],
  ["playlists", /^https:\/\/[a-z0-9-]+\.playlist\.ttvnw\.net\//],
  ["history", /^https:\/\/recent-messages\.robotty\.de\//],
];

/**
 * Asks servers directly, and through the relay (functions/relay.js) those that refuse the TV, or that it doesn't trust.
 *
 * Which TVs that concerns isn't known in advance, so the first refusal that the relay doesn't get decides from then on.
 */
export class Relay {
  /** What goes through the relay, for the diagnostics. */
  readonly relayed: Record<string, boolean> = {};
  private readonly address: string;
  private readonly direct: Transport;

  constructor(address: string, direct: Transport) {
    this.address = address;
    this.direct = direct;
  }

  readonly transport: Transport = async (request) => {
    const kind = kinds.find(([, pattern]) => pattern.test(request.url))?.[0];
    if (!kind) return this.direct(request);
    const viaRelay = { url: `${this.address}?url=${encodeURIComponent(request.url)}` };
    if (this.relayed[kind]) return this.direct(viaRelay);
    let answer: Awaited<ReturnType<Transport>> | null = null;
    let problem: unknown;
    try {
      answer = await this.direct(request);
      // 403 is also what an expired address gets; then the relay gets it too.
      if (answer.status !== 403) return answer;
    } catch (error) {
      problem = error;
    }
    try {
      const second = await this.direct(viaRelay);
      if (second.status >= 200 && second.status < 300) {
        this.relayed[kind] = true;
        return second;
      }
      return answer ?? second;
    } catch {
      if (answer) return answer;
      throw problem;
    }
  };
}
