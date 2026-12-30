/** What a Samsung TV adds to the browser; missing on a computer. */
interface Window {
  tizen?: {
    application: { getCurrentApplication(): { exit(): void } };
    tvinputdevice: { registerKey(name: string): void };
  };
  webapis?: {
    appcommon?: {
      AppCommonScreenSaverState: { SCREEN_SAVER_OFF: number; SCREEN_SAVER_ON: number };
      setScreenSaver(state: number): void;
    };
    productinfo?: { getRealModel(): string; getFirmware(): string };
  };
  /** Provided by the installed shell, see src/shell/shell.ts. */
  ColdTVShell?: { version: string; origin: string; updateURL: string; ready(): void };
}

declare module "*.css";
declare module "hls.js/dist/hls.light.js" {
  export { default } from "hls.js";
}
