/*
  Navegador de verdade + Worker de verdade + Gemini simulado.
  O front chama a URL de produção; a rota é interceptada e respondida por
  handleRequest. Nenhuma chamada sai da máquina.
*/
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { handleRequest } from "../worker/worker.js";
import { ENV, EMPTY } from "./helpers.mjs";
import { startSite } from "./site.mjs";
import { A, aOut, B, bOut } from "./fixtures/editais.mjs";
import { GMI, gmiOut } from "./fixtures/oficiais.mjs";

const require = createRequire(import.meta.url);
export const api = (await readFile(new URL("../assets/config.js", import.meta.url), "utf8"))
  .match(/EDITAL_VIVO_API_URL = "([^"]+)"/)[1];

export async function launch() {
  let playwright;
  try {
    playwright = require("playwright");
  } catch {
    return null; // sem navegador instalado: os testes de tela são pulados, com aviso
  }
  const [browser, site] = await Promise.all([playwright.chromium.launch(), startSite()]);
  return { browser, site, close: async () => { await browser.close(); site.close(); } };
}

const exemplo = require("../assets/exemplo.js").analysis;
const FIELDS = ["orgao", "cargo", "vagas", "remuneracao", "taxa_inscricao", "escolaridade", "cnh"];
const ANSWERS = [
  [/custa/i, { encontrado: true, resposta: "A taxa de inscrição é de R$ 110,00.", fonte_trecho: "Taxa de inscrição: R$ 110,00." }],
  [/prova/i, { encontrado: true, resposta: "A prova objetiva será em 04/04/2027.", fonte_trecho: "Prova objetiva: 04/04/2027." }],
  [/TAF/i, { encontrado: true, resposta: "O TAF é gratuito.", fonte_trecho: "Teste de Aptidão Física (TAF): 06/05/2027 a 09/05/2027." }],
];
/* O "modelo": devolve saídas plausíveis; quem aprova ou barra é o Worker. */
function fakeGemini(body) {
  const prompt = body.contents[0].parts[0].text;
  if (prompt.includes("Extraia tudo o que ESTÁ")) {
    if (prompt.includes(A.slice(0, 60))) return aOut;
    if (prompt.includes(B.slice(0, 40))) return bOut;
    if (prompt.includes(GMI.slice(0, 90))) return gmiOut;
    if (prompt.includes("Texto de exemplo preparado")) {
      return { ...exemplo, fontes_manchete: Object.fromEntries(FIELDS.map((f) => [f, exemplo.manchetes[f]?.fonte_trecho ?? null])) };
    }
    return EMPTY;
  }
  const question = prompt.match(/<pergunta[^>]*>([\s\S]*?)<\/pergunta/i)?.[1] ?? prompt;
  const found = ANSWERS.find(([pattern]) => pattern.test(question));
  return { encontrado: false, resposta: "Não encontrei.", fonte_trecho: null, pagina: null, lacunas: [], proximo_passo: null, ...(found?.[1] || {}) };
}

export async function openApp({ browser, site }, { api: mode = "ok", delay = 0, init, tamper, block, ...context } = {}) {
  const ctx = await browser.newContext({ locale: "pt-BR", viewport: { width: 375, height: 812 }, ...context });
  const page = await ctx.newPage();
  const calls = [];
  const sent = [];
  const problems = [];
  if (block) await page.route(block, (route) => route.abort());
  page.on("console", (message) => { if (message.type() === "error") problems.push(message.text()); });
  page.on("pageerror", (error) => problems.push(String(error)));
  if (init) await page.addInitScript(init);
  await page.route(`${api}/**`, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path !== "/health" && request.method() === "POST") { calls.push(path); sent.push(request.postDataJSON()); }
    if (mode === "down") return route.abort();
    const env = { ...ENV, ALLOWED_ORIGINS: new URL(page.url()).origin };
    const response = await handleRequest(new Request(request.url(), {
      method: request.method(),
      headers: { Origin: new URL(page.url()).origin, "Content-Type": "application/json", "CF-Connecting-IP": `t${Math.random()}` },
      body: request.method() === "POST" ? request.postData() : undefined,
    }), env, async (_url, init) => {
      if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
      if (mode === "quota" && path !== "/health") return new Response("{}", { status: 429 });
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(fakeGemini(JSON.parse(init.body))) }] } }] }));
    });
    return route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: tamper ? tamper(await response.text()) : await response.text() });
  });
  await page.goto(site.url, { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  return { page, ctx, calls, sent, problems };
}
