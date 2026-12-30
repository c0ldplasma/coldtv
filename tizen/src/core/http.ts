export class HTTPError extends Error {
  readonly status: number;
  /** What the server says about it, or nothing. */
  readonly reason: string;

  constructor(status: number, message: string) {
    super(message ? `${message} (${status})` : `Request failed (${status})`);
    this.status = status;
    this.reason = message;
  }
}

export class NoConnection extends Error {}

export interface Request {
  url: string;
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  body?: string;
}

export interface Response {
  status: number;
  body: string;
}

/** Sends a request and returns the body with its status. Replaceable in tests. */
export type Transport = (request: Request) => Promise<Response>;

/** XMLHttpRequest, because TVs before 2020 can't cancel a `fetch`, so it couldn't time out. */
export const transport: Transport = (request) =>
  new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(request.method ?? "GET", request.url);
    xhr.timeout = 10_000;
    const headers = request.headers ?? {};
    for (const name of Object.keys(headers)) xhr.setRequestHeader(name, headers[name]!);
    xhr.onload = () => resolve({ status: xhr.status, body: xhr.responseText });
    xhr.onerror = () => reject(new NoConnection("No connection"));
    xhr.ontimeout = () => reject(new NoConnection("The server doesn't answer"));
    xhr.send(request.body);
  });

export async function checked(request: Request, send: Transport): Promise<string> {
  const { status, body } = await send(request);
  if (status >= 200 && status < 300) return body;
  let message = "";
  try {
    message = String(JSON.parse(body).message ?? "");
  } catch {
    // Not every server explains itself.
  }
  throw new HTTPError(status, message);
}

export function url(base: string, query: [string, string][]): string {
  const text = query.map(([name, value]) => `${encodeURIComponent(name)}=${encodeURIComponent(value)}`).join("&");
  return text ? `${base}?${text}` : base;
}
