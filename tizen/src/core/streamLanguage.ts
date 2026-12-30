import type { LiveStream } from "./twitchAPI.ts";

/** The languages of the filter, by the codes Twitch uses. */
export const languageCodes = [
  "de", "en", "ar", "cs", "da", "el", "es", "fi", "fr", "hu", "it", "ja", "ko", "nl", "no", "pl", "pt", "ro", "ru",
  "sv", "th", "tr", "uk", "vi", "zh",
];

/** The selection as one text, for the settings. Empty for all languages. */
export function readSelection(text: string): string[] {
  return text.split(",").filter(Boolean);
}

export function selectionText(selection: string[]): string {
  return selection.slice().sort().join(",");
}

/** Only streams in one of `languages`, or all when there is none. */
export function inLanguages(streams: LiveStream[], languages: string[]): LiveStream[] {
  return languages.length === 0 ? streams : streams.filter(({ language }) => languages.indexOf(language) >= 0);
}
