/** The settings, kept between launches. A full or blocked storage is no reason to fail, so then they last for now. */
const unsaved: Record<string, string | null> = {};

export const storage = {
  get(name: string): string | null {
    if (name in unsaved) return unsaved[name]!;
    try {
      return localStorage.getItem(name);
    } catch {
      return null;
    }
  },

  set(name: string, value: string | null): void {
    try {
      if (value === null) localStorage.removeItem(name);
      else localStorage.setItem(name, value);
      delete unsaved[name];
    } catch {
      unsaved[name] = value;
    }
  },

  isOn(name: string, otherwise: boolean): boolean {
    const value = storage.get(name);
    return value === null ? otherwise : value === "true";
  },

  json<T>(name: string): T | null {
    try {
      return JSON.parse(storage.get(name) ?? "null") as T | null;
    } catch {
      return null;
    }
  },
};
