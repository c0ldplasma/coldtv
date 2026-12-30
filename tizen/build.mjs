// Builds the app and the shell that is installed on the TV:
//
//   node build.mjs https://coldtv.example/    for that update address
//   node build.mjs --serve                    updates come from this computer, for testing
//
// dist/web goes to the update address. dist/ColdTV.wgt is installed once, see the README; dist/wgt is what's in it.
import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, createReadStream, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import { extname, join, normalize } from "node:path";
import { checkCompatibility } from "./compatibility.mjs";
import { onRequestGet } from "./functions/relay.js";

const PORT = 8787;
const root = import.meta.dirname;
const dist = join(root, "dist");
const [argument] = process.argv.slice(2);
const serves = argument === "--serve";
const address = Object.values(networkInterfaces()).flat().find((entry) => entry.family === "IPv4" && !entry.internal);
const updateURL = serves ? `http://${address?.address ?? "localhost"}:${PORT}/` : argument;
if (!updateURL || !/^https?:\/\/.+\/$/.test(updateURL)) {
  console.error("Usage: node build.mjs (--serve | https://update.address/)");
  process.exit(1);
}
if (!serves && !updateURL.startsWith("https:")) {
  console.error("The update address has to be https: whoever can change its answers controls the app.");
  process.exit(1);
}

checkCompatibility(join(root, "src"));

// 2018 TVs run Chromium 56.
const options = { bundle: true, minify: true, target: "chrome56", format: "iife", write: false, charset: "utf8" };
const app = await build({ ...options, entryPoints: [join(root, "src/app/main.ts")], outdir: dist });
const script = app.outputFiles.find((file) => file.path.endsWith(".js")).text;
const design = JSON.parse(readFileSync(join(root, "../Spec/design.json"), "utf8"));
const variables = Object.entries(design.colors).map(([name, value]) => `--${name}:${value}`)
  .concat(Object.entries(design.sizes).map(([name, value]) => `--${name}:${value}px`));
const style = `:root{${variables.join(";")}}` + app.outputFiles.find((file) => file.path.endsWith(".css")).text;
const hash = createHash("sha256").update(script).update(style).digest("hex").slice(0, 8);
const version = `${new Date().toISOString().slice(0, 10)}-${hash}`;

const shell = await build({
  ...options, entryPoints: [join(root, "src/shell/shell.ts")],
  define: { UPDATE_URL: JSON.stringify(updateURL), BUNDLED: JSON.stringify({ version, script, style }) },
});

rmSync(dist, { recursive: true, force: true });
mkdirSync(join(dist, "web"), { recursive: true });
mkdirSync(join(dist, "wgt"));
const names = { script: `app-${hash}.js`, style: `app-${hash}.css` };
writeFileSync(join(dist, "web", names.script), script);
writeFileSync(join(dist, "web", names.style), style);
writeFileSync(join(dist, "web/version.json"), JSON.stringify({ version, ...names }));
// Read by Cloudflare Pages: the TV's app isn't on this address, so it has to be allowed to load from it.
writeFileSync(join(dist, "web/_headers"), "/*\n  Access-Control-Allow-Origin: *\n/version.json\n  Cache-Control: no-store\n");
writeFileSync(join(dist, "wgt/shell.js"), shell.outputFiles[0].text);
for (const name of ["index.html", "config.xml", "icon.png"]) {
  copyFileSync(join(root, "src/shell", name), join(dist, "wgt", name));
}
// For others to install, with a certificate of their own. The one from `tizen package` contains the signer's details.
execFileSync("zip", ["-q", "-X", "-r", join(dist, "ColdTV.wgt"), "."], { cwd: join(dist, "wgt") });
console.log(`Built ${version} (${Math.round(script.length / 1024)} kB), updates from ${updateURL}`);

if (serves) {
  const types = { ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".html": "text/html" };
  createServer(async (request, response) => {
    const url = new URL(request.url, "http://x");
    if (url.pathname === "/relay") {
      const answer = await onRequestGet({ request: new Request(url) }).catch(() => new Response("", { status: 502 }));
      return response.writeHead(answer.status, { "Access-Control-Allow-Origin": "*" }).end(await answer.text());
    }
    // Updates at /, and the installed part at /tv/ to try it in a browser.
    const path = normalize(url.pathname);
    const file = path.startsWith("/tv/") ? join(dist, "wgt", path.slice(4) || "index.html") : join(dist, "web", path);
    if (!existsSync(file) || !extname(file)) return response.writeHead(404).end();
    response.writeHead(200, {
      "Content-Type": types[extname(file)] ?? "application/octet-stream", "Access-Control-Allow-Origin": "*",
      "Cache-Control": "no-store",
    });
    createReadStream(file).pipe(response);
  }).listen(PORT, () => console.log(`Serving updates; try the app at http://localhost:${PORT}/tv/`));
}
