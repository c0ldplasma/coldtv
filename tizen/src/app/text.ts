import shared from "../../../Spec/strings/de.json";
import own from "./de.json";
import languages from "./languages.json";
import { HTTPError, NoConnection } from "../core/http.ts";
import { StreamError } from "../core/playbackAccess.ts";
import { LoginExpired } from "../core/twitchAPI.ts";
import { CodeExpired } from "../core/twitchAuth.ts";

const german: Record<string, string> = { ...shared, ...own };
/** The app follows the TV's language: German, or else English. */
export const language = /^de\b/i.test(navigator.language) ? "de" : "en";

/** The text in the TV's language, with `value` in place of `{s}` or `{n}`. */
export function t(text: keyof typeof shared | keyof typeof own, value?: string | number): string {
  const translated = language === "de" ? german[text]! : text;
  return value === undefined ? translated : translated.replace(/\{[sn]\}/, () => String(value));
}

export function languageName(code: string): string {
  return (languages[language] as Record<string, string>)[code] ?? code;
}

export function number(value: number): string {
  return value.toLocaleString(language);
}

/** Like 1.2K, or in German 12.345 and 1,2 Mio. */
export function compact(value: number): string {
  const short = (divided: number) =>
    divided.toLocaleString(language, { maximumFractionDigits: divided < 100 ? 1 : 0 });
  if (value >= 1e6) return language === "de" ? `${short(value / 1e6)} Mio.` : `${short(value / 1e6)}M`;
  return language === "en" && value >= 1000 ? `${short(value / 1000)}K` : number(value);
}

export function date(time: number): string {
  return new Date(time).toLocaleDateString(language, { day: "numeric", month: "short", year: "numeric" });
}

/** Like 6:02:30. */
export function clock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  const two = (value: number) => (value < 10 ? `0${value}` : String(value));
  return `${Math.floor(whole / 3600)}:${two(Math.floor(whole / 60) % 60)}:${two(whole % 60)}`;
}

/** Like 2h 5m. */
export function age(since: number): string {
  const minutes = Math.max(0, Math.floor((Date.now() - since) / 60_000));
  const hours = Math.floor(minutes / 60);
  const units = language === "de" ? [" Std.", " Min."] : ["h", "m"];
  return `${hours > 0 ? `${hours}${units[0]} ` : ""}${minutes % 60}${units[1]}`;
}

/** What to tell the user. Reasons that come from Twitch itself are in English. */
export function errorText(error: unknown): string {
  if (error instanceof StreamError) {
    if (error.kind === "offline") return t("The stream is offline");
    if (error.kind === "videoGone") return t("This video no longer exists");
    return t("Twitch does not provide this without a subscription or in your region");
  }
  if (error instanceof CodeExpired) return t("The code has expired");
  if (error instanceof LoginExpired) return t("Your Twitch login has expired");
  if (error instanceof HTTPError) return error.reason || t("Twitch reported an error ({n})", error.status);
  if (error instanceof NoConnection) return t("No connection");
  return error instanceof Error ? error.message : String(error);
}
