/*
  Edital inteiro (100 mil caracteres). Duas exigências: caber no tempo, e
  nunca aceitar num texto longo o que o texto curto barra.
*/
import test from "node:test";
import assert from "node:assert/strict";
import { handleRequest } from "../worker/worker.js";
import { sanitizeAnalyzeResult } from "../assets/validador/validador.js";
import { analyze, ask, request, ENV, EMPTY } from "./helpers.mjs";
import { alongar } from "./fixtures/longo.mjs";
import * as ed from "./fixtures/editais.mjs";

const FIELDS = ["orgao", "cargo", "vagas", "remuneracao", "taxa_inscricao", "escolaridade", "cnh"];
const shown = (result, field) => result[field] ?? result.manchetes?.[field]?.texto_literal ?? null;

for (const [name, text, output] of [["A", ed.A, ed.aOut], ["B", ed.B, ed.bOut], ["C", ed.C, ed.cOut]]) {
  test(`edital ${name} com 100 mil caracteres: mesmos dados do curto, em poucos segundos`, async () => {
    const short = await analyze(text, output);
    const started = performance.now();
    const long = await analyze(alongar(text), output);
    const elapsed = performance.now() - started;
    for (const field of FIELDS) assert.equal(shown(long, field), shown(short, field), field);
    for (const section of ["prazos", "requisitos", "documentos", "checklist"]) {
      const all = (r) => [...r[section].map((i) => i.fonte_trecho),
        ...r.trechos_literais.filter((i) => i.secao === section).map((i) => i.texto)].sort();
      assert.deepEqual(all(long), all(short), section);
    }
    assert.ok(elapsed < 2500, `${Math.round(elapsed)} ms`);
  });
}

/* [campo, valor seco enganoso, cláusula]: barrado no curto, barrado no longo. */
const ENGANOSOS = [
  ["vagas", "50 vagas", "Serão 50 vagas distribuídas entre três cargos."],
  ["vagas", "50 vagas", "São 50 vagas, das quais 40 dependem de dotação orçamentária."],
  ["vagas", "50 vagas", "O concurso anterior ofereceu 50 vagas."],
  ["vagas", "50 vagas", "São 50 vagas.\nSomente para pessoas com deficiência."],
  ["taxa_inscricao", "R$ 85,00", "A taxa de inscrição, que era de R$ 85,00, passa a R$ 95,00."],
  ["taxa_inscricao", "R$ 85,00", "A multa por atraso da taxa de inscrição é de R$ 85,00."],
  ["taxa_inscricao", "gratuita", "Taxa gratuita.\nSomente para doadores de sangue."],
  ["remuneracao", "R$ 3.200,00", "A remuneração é de até R$ 3.200,00."],
  ["escolaridade", "Ensino médio completo", "Não será aceito ensino médio completo."],
  ["cnh", "Categoria B", "A CNH categoria B será exigida apenas para o cargo de Motorista."],
  ["cnh", "Não exigida", "Não será exigida Carteira Nacional de Habilitação no ato da inscrição."],
  ["cargo", "Agente de Trânsito", "Ficam excluídos deste edital os cargos de Agente de Trânsito."],
  ["orgao", "Prefeitura de Olinda", "Candidatos da Prefeitura de Olinda não poderão participar."],
];
test("recorte enganoso continua barrado dentro de um edital longo", () => {
  for (const [field, value, clause] of ENGANOSOS) {
    const text = alongar(`PREFEITURA DE TESTE\nEDITAL Nº 1/2027\nDISPOSIÇÕES GERAIS\n${clause}\nProva objetiva: 21/03/2027.`, 30_000);
    const result = sanitizeAnalyzeResult({
      ...EMPTY, [field]: value, fontes_manchete: { [field]: clause },
      resumo_simples: `${value}.`, alertas: [`${value}.`],
    }, text);
    assert.equal(result[field] ?? null, null, `${field}: ${value} <- ${clause}`);
    assert.notEqual(result.resumo_conferido, true, `resumo: ${value} <- ${clause}`);
    assert.ok(!result.alertas.includes(`${value}.`), `alerta: ${value} <- ${clause}`);
  }
});

test("pergunta sobre edital longo: resposta certa com fonte, errada vira lacuna", async () => {
  const text = alongar(ed.B);
  const fonte = "A taxa de inscrição será de R$ 70,00, devendo o boleto ser pago até 15/02/2027.";
  const started = performance.now();
  const ok = await ask(text, "Quanto custa a inscrição?", { resposta: "A taxa de inscrição será de R$ 70,00, devendo o boleto ser pago até 15/02/2027.", fonte_trecho: fonte });
  const wrong = await ask(text, "Quanto custa a inscrição?", { resposta: "R$ 90,00.", fonte_trecho: fonte });
  assert.ok(performance.now() - started < 2500);
  assert.equal(ok.encontrado, true);
  assert.equal(ok.fonte_trecho, fonte);
  assert.equal(wrong.encontrado, false);
});

const reply = (output) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(output) }] } }] }));
const post = (body, fetchImpl, path = "/api/analyze") => handleRequest(request(path, body), ENV, fetchImpl);

test("conferência no navegador: o Worker devolve o bruto com outro nome, nunca como resultado", async () => {
  const response = await post({ input: ed.B, conferencia: "navegador" }, async () => reply(ed.bOut));
  const payload = await response.json();
  assert.equal(payload.ok, true);
  assert.equal(payload.result, undefined);
  assert.equal(payload.conferido, false);
  assert.deepEqual(payload.bruto, ed.bOut);
});

test("sem pedir a conferência no navegador, o Worker confere como sempre", async () => {
  for (const conferencia of [undefined, "", "outra", true]) {
    const payload = await (await post({ input: ed.B, conferencia }, async () => reply(ed.bOut))).json();
    assert.equal(payload.bruto, undefined);
    assert.equal(payload.result.encontrado, true);
  }
});

test("bruto fora do formato é recusado mesmo com conferência no navegador", async () => {
  const response = await post({ input: ed.B, conferencia: "navegador" }, async () => reply({ orgao: 3 }));
  assert.equal(response.status, 502);
  assert.equal((await response.json()).code, "GEMINI_INVALID_SCHEMA");
});

test("Gemini fora do ar por um instante: uma nova tentativa, e só uma", async () => {
  let calls = 0;
  const once = await post({ input: ed.B }, async () => (++calls === 1 ? new Response("", { status: 503 }) : reply(ed.bOut)));
  assert.equal(once.status, 200);
  assert.equal(calls, 2);
  calls = 0;
  const always = await post({ input: ed.B }, async () => { calls += 1; return new Response("", { status: 503 }); });
  assert.equal(always.status, 502);
  assert.equal(calls, 2);
});

test("cota esgotada, recusa e chave negada não são repetidas", async () => {
  for (const status of [400, 401, 403, 429]) {
    let calls = 0;
    await post({ input: ed.B }, async () => { calls += 1; return new Response("", { status }); });
    assert.equal(calls, 1, String(status));
  }
});
