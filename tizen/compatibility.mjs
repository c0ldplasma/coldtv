import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// esbuild rewrites newer syntax, but not newer functions and styles. These came after Chromium 56, the browser of
// 2018 TVs, and fail there silently or at runtime only.
const missing = {
  ts: [
    /\.finally\(/, /\.flat(Map)?\(/, /\.replaceAll\(/, /\.matchAll\(/, /\.at\(/, /\.trim(Start|End)\(/,
    /Object\.fromEntries/, /\bglobalThis\b/, /\bqueueMicrotask\b/, /\bstructuredClone\b/, /\bAbortController\b/,
    /\bResizeObserver\b/, /\.replaceChildren\(/, /\.allSettled\(/, /\(\?<[=!]/, /\.scrollIntoView\(\{/, /\.pad(Start|End)\(/, /Intl\.(DisplayNames|RelativeTimeFormat|ListFormat)/, /preventScroll/,
  ],
  css: [
    /\bgap:/, /\binset:/, /\baspect-ratio:/, /display:\s*grid/, /:focus-visible/, /:is\(/, /:where\(/, /:has\(/,
    /\b(min|max|clamp)\(/, /\boverflow:\s*clip/, /^\s+(translate|scale|rotate):/m,
  ],
};

export function checkCompatibility(folder) {
  const problems = [];
  for (const name of readdirSync(folder, { recursive: true })) {
    const patterns = missing[name.split(".").pop()];
    if (!patterns) continue;
    readFileSync(join(folder, name), "utf8").split("\n").forEach((line, index) => {
      const code = line.replace(/\/\*.*?\*\/|\/\/.*$/g, "");
      if (/^\s*(\/?\*)/.test(line)) return;
      for (const pattern of patterns) {
        if (pattern.test(code)) problems.push(`${name}:${index + 1}: ${line.trim()}`);
      }
    });
  }
  if (problems.length > 0) {
    console.error(`Not available on 2018 TVs:\n${problems.join("\n")}`);
    process.exit(1);
  }
}
