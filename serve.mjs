/* Bundles the demos for the browser and serves them at http://localhost:5173.
   Run it with: npm install, then npm start. Change a demo, reload the page. */

import { build } from "esbuild";
import { createServer } from "node:http";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT ?? 5173);
const slugs = readdirSync(path.join(root, "demos")).filter((slug) => existsSync(path.join(root, "demos", slug, "demo.ts"))).sort();

async function bundle() {
  const result = await build({
    entryPoints: [{ in: path.join(root, "play", "page.ts"), out: "page" }, ...slugs.map((slug) => ({ in: path.join(root, "demos", slug, "demo.ts"), out: `demo-${slug}` }))],
    bundle: true,
    splitting: true,
    format: "esm",
    target: "es2020",
    outdir: path.join(root, "dist"),
    write: false,
    logLevel: "warning",
  });
  return new Map(result.outputFiles.map((file) => ["/dist/" + path.basename(file.path), file.contents]));
}

const TYPES = { ".html": "text/html; charset=utf-8", ".json": "application/json", ".js": "application/javascript; charset=utf-8" };

createServer(async (request, response) => {
  const url = new URL(request.url ?? "/", "http://localhost").pathname;
  try {
    if (url.startsWith("/dist/")) {
      // bundled again on every page load, so a change to a demo shows after a reload
      const files = await bundle();
      const body = files.get(url);
      if (!body) throw new Error("no such file");
      response.writeHead(200, { "content-type": TYPES[".js"], "cache-control": "no-store" }).end(body);
      return;
    }
    const file = url === "/" ? "index.html" : url.slice(1);
    if (!["index.html", "demos.json"].includes(file)) throw new Error("no such file");
    response.writeHead(200, { "content-type": TYPES[path.extname(file)], "cache-control": "no-store" }).end(readFileSync(path.join(root, file)));
  } catch (error) {
    response.writeHead(error.message === "no such file" ? 404 : 500, { "content-type": "text/plain; charset=utf-8" }).end(String(error.message ?? error));
  }
}).listen(port, () => console.log(`${slugs.length} demos at http://localhost:${port}`));
