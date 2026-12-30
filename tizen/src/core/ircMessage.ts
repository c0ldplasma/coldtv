export interface IRCMessage {
  tags: Record<string, string>;
  prefix: string | null;
  command: string;
  parameters: string[];
}

export function parseIRC(line: string): IRCMessage | null {
  let rest = line;
  const word = () => {
    const end = rest.indexOf(" ");
    const word = end < 0 ? rest : rest.slice(0, end);
    rest = end < 0 ? "" : rest.slice(end).replace(/^ +/, "");
    return word;
  };
  const tags: Record<string, string> = {};
  if (rest.startsWith("@")) {
    for (const tag of word().slice(1).split(";")) {
      const equals = tag.indexOf("=");
      if (tag) tags[equals < 0 ? tag : tag.slice(0, equals)] = equals < 0 ? "" : unescapeTag(tag.slice(equals + 1));
    }
  }
  const prefix = rest.startsWith(":") ? word().slice(1) : null;
  const command = word();
  if (!command) return null;
  const parameters: string[] = [];
  while (rest) {
    if (rest.startsWith(":")) {
      parameters.push(rest.slice(1));
      break;
    }
    parameters.push(word());
  }
  return { tags, prefix, command, parameters };
}

/** Undoes the escaping of tag values (https://ircv3.net/specs/extensions/message-tags#escaping-values). */
function unescapeTag(value: string): string {
  const escapes: Record<string, string> = { ":": ";", s: " ", r: "\r", n: "\n" };
  return value.replace(/\\([^]?)/g, (_, character: string) => escapes[character] ?? character);
}
