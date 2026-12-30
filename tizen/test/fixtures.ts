import { readFileSync } from "node:fs";
import { test } from "node:test";

/** Runs a test for every case of `Spec/<area>/fixtures/<name>.json`, which the Apple TV app has to pass as well. */
export function fixtures<Input, Expect>(key: string, run: (input: Input, expect: Expect) => void | Promise<void>): void {
  const [area, name] = key.split("/");
  const url = new URL(`../../Spec/${area}/fixtures/${name}.json`, import.meta.url);
  const { cases } = JSON.parse(readFileSync(url, "utf8")) as { cases: { name: string; input: Input; expect: Expect }[] };
  for (const { name, input, expect } of cases) test(`${key}: ${name}`, () => run(input, expect));
}
