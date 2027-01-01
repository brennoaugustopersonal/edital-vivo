import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import { analyze, ask } from "./helpers.mjs";

const require = createRequire(import.meta.url);
const exemplo = require("../assets/exemplo.js");
const { contests } = require("../assets/data.js");
const FIELDS = ["orgao", "cargo", "vagas", "remuneracao", "taxa_inscricao", "escolaridade", "cnh"];

test("resultado preparado do exemplo passa inteiro pelo validador do Worker", async () => {
  const prepared = exemplo.analysis;
  const live = await analyze(exemplo.text, {
    ...prepared,
    resumo_simples: "Taxa de inscrição: R$ 110,00.",
    requisitos: [
      ...prepared.requisitos,
      { texto: "Ter 18 anos", fonte_trecho: "Idade mínima: 18 anos completos até a data da posse.", pagina: null },
    ],
    fontes_manchete: Object.fromEntries(FIELDS.map((field) =>
      [field, prepared.manchetes[field]?.fonte_trecho ?? null])),
  });
  for (const field of FIELDS) {
    assert.equal(live[field], prepared[field], field);
    assert.deepEqual(live.manchetes[field], prepared.manchetes[field], field);
  }
  assert.deepEqual(live.prazos, prepared.prazos);
  assert.deepEqual(live.requisitos, prepared.requisitos);
  assert.equal(live.trechos_literais[0].texto, prepared.trechos_literais[0].texto);
});

test("cada frase de fonte e cada valor do exemplo existem no texto e nos dados conferidos", () => {
  const gmi = contests.find((contest) => contest.id === "gmi");
  const sources = [
    ...Object.values(exemplo.analysis.manchetes),
    ...exemplo.analysis.prazos, ...exemplo.analysis.requisitos,
    ...Object.values(exemplo.answers),
  ].map((entry) => entry.fonte_trecho).filter(Boolean);
  for (const source of sources) assert.ok(exemplo.text.split("\n").includes(source), source);
  for (const value of [gmi.fee, gmi.salary, "08/03/2027", "09/03/2027", "04/04/2027", "09/05/2027"]) {
    assert.ok(exemplo.text.includes(value), value);
  }
  assert.ok(gmi.vacancies === "30 + 50 CR" && exemplo.text.includes("30 imediatas e 50 de cadastro reserva"));
});

/* Jeitos comuns de o modelo responder às perguntas sugeridas. */
const REPLIES = [
  ["Quanto custa a inscrição?", "Taxa de inscrição: R$ 110,00.", [
    "A taxa de inscrição é de R$ 110,00.", "R$ 110,00.", "A inscrição custa R$ 110,00.",
    "O valor da taxa de inscrição é R$ 110,00.", "Custa R$ 110,00."]],
  ["Quando é a prova objetiva?", "Prova objetiva: 04/04/2027.", [
    "A prova objetiva será em 04/04/2027.", "04/04/2027.", "A prova objetiva é em 04/04/2027.",
    "A prova objetiva está marcada para 04/04/2027.", "A prova objetiva será realizada em 04/04/2027."]],
  ["Até quando vão as inscrições?", "Inscrições: 18/01/2027 a 08/03/2027.", [
    "As inscrições vão até 08/03/2027.", "Até 08/03/2027.",
    "As inscrições vão de 18/01/2027 a 08/03/2027."]],
];
for (const [question, source, replies] of REPLIES) {
  for (const reply of replies) {
    test(`pergunta sugerida ao vivo: ${question} -> ${reply}`, async () => {
      const result = await ask(exemplo.text, question, { resposta: reply, fonte_trecho: source });
      assert.equal(result.encontrado, true, JSON.stringify(result));
      assert.equal(result.resposta, reply);
      assert.equal(result.fonte_trecho, source);
    });
  }
}
test("pergunta sugerida ao vivo: data errada não passa", async () => {
  const result = await ask(exemplo.text, "Quando é a prova objetiva?", {
    resposta: "A prova objetiva será em 06/05/2027.", fonte_trecho: "Prova objetiva: 04/04/2027." });
  assert.equal(result.encontrado, false);
});

/* Cada um destes parece resposta, mas muda a data, o assunto ou a certeza. */
for (const [name, source, question, reply] of [
  ["começo do intervalo como limite", "Inscrições: 18/01/2027 a 08/03/2027.", "Até quando vão as inscrições?", "As inscrições vão até 18/01/2027."],
  ["data provável", "Prova objetiva (data provável): 04/04/2027.", "Quando é a prova objetiva?", "A prova objetiva será em 04/04/2027."],
  ["outra prova", "Prova objetiva: 04/04/2027.", "Quando é a prova discursiva?", "04/04/2027."],
  ["recurso, não prova", "Recurso da prova objetiva: 06/04/2027.", "Quando é a prova objetiva?", "06/04/2027."],
  ["intervalo cortado", "Inscrições: 18/01/2027 a 08/03/2027.", "Quando são as inscrições?", "As inscrições são em 18/01/2027."],
  ["resultado parcial", "Resultado parcial: 24/05/2027.", "Quando sai o resultado?", "O resultado sai em 24/05/2027."],
]) {
  test(`quando: ${name} não passa`, async () => {
    const result = await ask(`Cargo: Agente.\n${source}`, question, { resposta: reply, fonte_trecho: source });
    assert.equal(result.encontrado, false, JSON.stringify(result));
  });
}
