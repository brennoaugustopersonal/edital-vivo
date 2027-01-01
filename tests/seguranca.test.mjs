import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { handleRequest } from "../worker/worker.js";
import { ENV, EMPTY, geminiStub, request } from "./helpers.mjs";
import { parseHeadersFile } from "./site.mjs";

const read = (file) => readFile(new URL(`../${file}`, import.meta.url), "utf8");
const site = parseHeadersFile(await read("_headers"));

test("Pages: CSP fechada, sem inline, com a API exata de config.js", async () => {
  const headers = site("/index.html");
  const csp = Object.fromEntries(headers["content-security-policy"].split(";")
    .map((part) => part.trim().split(/\s+/)).map(([name, ...values]) => [name, values.join(" ")]));
  assert.equal(csp["default-src"], "'none'");
  assert.equal(csp["script-src"], "'self'");
  assert.equal(csp["style-src"], "'self'");
  assert.equal(csp["frame-ancestors"], "'none'");
  assert.equal(csp["base-uri"], "'none'");
  const api = (await read("assets/config.js")).match(/EDITAL_VIVO_API_URL = "([^"]+)"/)[1];
  assert.equal(csp["connect-src"], api);
  assert.doesNotMatch(headers["content-security-policy"], /unsafe|\*/);
  assert.equal(headers["x-content-type-options"], "nosniff");
  assert.match(headers["strict-transport-security"], /max-age=\d{7,}/);
  assert.ok(headers["referrer-policy"] && headers["permissions-policy"]);
});

test("Pages: nada no HTML ou no JS depende de inline", async () => {
  const html = await read("index.html");
  const app = await read("assets/app.js");
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>|<style|\sstyle=|\son[a-z]+=/i);
  assert.doesNotMatch(app, /\sstyle=["']|\son(?:click|error|load)=|\beval\(|new Function/i);
  for (const [, src] of html.matchAll(/<script src="([^"]+)"/g)) await read(src);
});

const EXPECTED = {
  "content-security-policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  "strict-transport-security": "max-age=31536000",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "no-referrer",
  "cross-origin-resource-policy": "cross-origin",
};
const TEXT = "Taxa de inscrição: R$ 85,00. Inscrições: 01/02/2027 a 20/02/2027.";
const preflight = new Request("https://api.example/api/ask", {
  method: "OPTIONS", headers: { Origin: "http://localhost:4173", "Access-Control-Request-Method": "POST" },
});
for (const [name, req, status] of [
  ["health", request("/health"), 200],
  ["preflight", preflight, 204],
  ["rota inexistente", request("/nada"), 404],
  ["entrada inválida", request("/api/analyze", { input: "x" }), 400],
  ["análise", request("/api/analyze", { input: TEXT }), 200],
  ["origem proibida", request("/api/ask", { input: TEXT, question: "Quanto custa?" }, { Origin: "https://outro.example" }), 403],
]) {
  test(`Worker: cabeçalhos de segurança em ${name}`, async () => {
    const response = await handleRequest(req, ENV, geminiStub(EMPTY));
    assert.equal(response.status, status);
    for (const [header, value] of Object.entries(EXPECTED)) {
      assert.equal(response.headers.get(header), value, header);
    }
    assert.equal(response.headers.get("access-control-allow-origin"),
      name === "origem proibida" ? null : "http://localhost:4173");
  });
}
