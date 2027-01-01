/*
  Serve o front como o Cloudflare Pages serviria, com os cabeçalhos de
  _headers. Usado pelos testes e por `npm start`.
*/
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = new URL("../", import.meta.url);
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8",
};

/* Subconjunto de _headers que o projeto usa: caminho com "*" no fim. */
export function parseHeadersFile(source) {
  const rules = [];
  for (const line of source.split("\n")) {
    if (!line.trim() || line.startsWith("#")) continue;
    if (!/^\s/.test(line)) rules.push({ path: line.trim(), headers: {} });
    else {
      const colon = line.indexOf(":");
      rules.at(-1).headers[line.slice(0, colon).trim().toLowerCase()] = line.slice(colon + 1).trim();
    }
  }
  return (path) => Object.assign({}, ...rules
    .filter((rule) => rule.path.endsWith("*") ? path.startsWith(rule.path.slice(0, -1)) : path === rule.path)
    .map((rule) => rule.headers));
}

export async function startSite(port = 0) {
  const headersFor = parseHeadersFile(await readFile(new URL("_headers", ROOT), "utf8"));
  const server = createServer(async (req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname));
    const file = path === "/" ? "/index.html" : path;
    if (!/^\/(?:index\.html|assets\/[\w./-]+)$/.test(file)) {
      res.writeHead(404).end();
      return;
    }
    try {
      const body = await readFile(new URL(`.${file}`, ROOT));
      res.writeHead(200, { ...headersFor(path), "content-type": TYPES[extname(file)] || "application/octet-stream" });
      res.end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));
  return { url: `http://localhost:${server.address().port}`, close: () => server.close() };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const site = await startSite(4173);
  console.log(`Edital Vivo em ${site.url}`);
}
