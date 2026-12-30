import { transport } from "../core/http.ts";
import { LoginExpired, TwitchAPI } from "../core/twitchAPI.ts";
import type { LoginToken } from "../core/twitchAuth.ts";
import { storage } from "./storage.ts";

/** The logged-in Twitch account. */
export const account = {
  api: null as TwitchAPI | null,
  /** Called after logging in or out. */
  onChange: () => {},

  /** Uses the login from last time, if there is one. */
  restore(): void {
    const token = storage.json<LoginToken>("login");
    if (token) account.use(token);
  },

  logIn(token: LoginToken): void {
    save(token);
    account.use(token);
    account.onChange();
  },

  logOut(): void {
    storage.set("login", null);
    account.api = null;
    account.onChange();
  },

  use(token: LoginToken): void {
    const api: TwitchAPI = new TwitchAPI(token, transport, (renewed) => {
      if (account.api === api) save(renewed);
    });
    account.api = api;
  },
};

function save(token: LoginToken): void {
  storage.set("login", JSON.stringify(token));
}

/** Loads something for a screen, and logs out when the login has expired. */
export async function load<Value>(
  request: (api: TwitchAPI) => Promise<Value>, onValue: (value: Value) => void, onError: (error: unknown) => void,
): Promise<void> {
  const { api } = account;
  if (!api) return;
  try {
    const value = await request(api);
    if (account.api === api) onValue(value);
  } catch (error) {
    if (account.api !== api) return;
    if (error instanceof LoginExpired) account.logOut();
    else onError(error);
  }
}
