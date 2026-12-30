/**
 * The part of the app that is installed on the TV and never changes. It gets the current app from the update address,
 * keeps it for the next start, and runs it.
 *
 * - Without a connection it runs what it has: the version from last time, or the one that was installed.
 * - A version that fails to start twice in a row is dropped until there is another one, so a bad update can't leave a
 *   TV without a working app. The app says that it started by calling `ColdTVShell.ready()`.
 */
declare const UPDATE_URL: string;
declare const BUNDLED: AppVersion;

interface AppVersion {
  version: string;
  script: string;
  style: string;
}

const PATIENCE = 4000;

function read<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(`shell.${key}`) ?? "null") as T | null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    if (value === null) localStorage.removeItem(`shell.${key}`);
    else localStorage.setItem(`shell.${key}`, JSON.stringify(value));
  } catch {
    // It's loaded again next time.
  }
}

function get(path: string, timeout: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("GET", UPDATE_URL + path);
    xhr.timeout = timeout;
    // A TV app runs from a file, and there an answer from the server has status 200 as well.
    xhr.onload = () => (xhr.status === 200 ? resolve(xhr.responseText) : reject(new Error(String(xhr.status))));
    xhr.onerror = xhr.ontimeout = () => reject(new Error("No connection"));
    xhr.send();
  });
}

async function update(current: AppVersion, dropped: string | null): Promise<AppVersion> {
  // The time keeps caches on the way from answering with an old version.
  const latest = JSON.parse(await get(`version.json?${Date.now()}`, PATIENCE)) as AppVersion;
  if (latest.version === current.version || latest.version === dropped) return current;
  const [script, style] = await Promise.all([get(latest.script, 20_000), get(latest.style, 20_000)]);
  const next = { version: latest.version, script, style };
  write("app", next);
  return next;
}

async function start(): Promise<void> {
  let dropped = read<string>("dropped");
  const attempt = read<{ version: string; count: number }>("attempt");
  let app = read<AppVersion>("app") ?? BUNDLED;
  if (attempt && attempt.count >= 2 && attempt.version === app.version && app.version !== BUNDLED.version) {
    dropped = app.version;
    write("dropped", dropped);
    write("app", null);
    write("attempt", null);
    app = BUNDLED;
  }
  let origin = app === BUNDLED ? "installed" : "saved";
  try {
    const latest = await update(app, dropped);
    if (latest !== app) origin = "updated";
    app = latest;
  } catch {
    // Offline, or the server has a problem: go on with what's there.
  }

  const count = attempt && attempt.version === app.version ? attempt.count : 0;
  write("attempt", { version: app.version, count: count + 1 });
  window.ColdTVShell = { version: app.version, origin, updateURL: UPDATE_URL, ready: () => write("attempt", null) };
  const style = document.createElement("style");
  style.textContent = app.style;
  document.head.appendChild(style);
  const script = document.createElement("script");
  script.textContent = app.script;
  document.body.appendChild(script);
}

void start();
