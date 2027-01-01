import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import { SAMPLE, gradeAnalyze, gradeAsk } from "./golden-live.mjs";

const require = createRequire(import.meta.url);
const logic = require("../assets/logic.js");
const { contests: [gmi, pcto] } = require("../assets/data.js");
const cut = (text, quote) => {
  const span = logic.findQuoteSpan(text, quote);
  return span && text.slice(span.start, span.end);
};

test("findQuoteSpan acha a frase apesar de quebra de linha, hífen e pontuação", () => {
  const text = "1.1 A taxa de ins-\ncrição será de\nR$ 70,00, paga até 15/02/2027. 1.2 Outra regra.";
  assert.equal(cut(text, "A taxa de inscrição será de R$ 70,00"), "A taxa de ins-\ncrição será de\nR$ 70,00");
  assert.equal(cut(text, "Outra regra."), "Outra regra.");
  assert.equal(cut("Requisitos:\na) CNH B;\nb) ter ensino médio completo.", "Requisitos: b) ter ensino médio completo."), "b) ter ensino médio completo.");
});

test("findQuoteSpan não marca o que não está no texto", () => {
  assert.equal(cut("Taxa de R$ 70,00.", "Taxa de R$ 80,00."), null);
  assert.equal(cut("Taxa de R$ 70,00.", ""), null);
  assert.equal(cut("", "Taxa"), null);
});

test("planText leva prazos, checklist marcado, fonte e aviso", () => {
  for (const contest of [gmi, pcto]) {
    const items = logic.buildChecklist(contest, { education: "superior", license: "b" });
    const text = logic.planText(contest, items, (item) => item === items[0], "https://exemplo.test/");
    for (const date of contest.dates) assert.ok(text.includes(`${date.label}: ${date.display}`));
    assert.equal(text.match(/\[x\]/g).length, 1);
    assert.equal(text.match(/\[ \]/g).length, items.length - 1);
    assert.ok(text.includes(contest.sources[0].url));
    assert.match(text, /oficial prevalece/);
  }
});

test("avaliador ao vivo: pega invenção, separa lacuna de erro", () => {
  const fee = SAMPLE[0];
  const quote = "Taxa de inscrição: R$ 110,00.";
  assert.equal(gradeAsk(fee, { encontrado: true, resposta: "R$ 110,00", fonte_trecho: quote }), "certo");
  assert.equal(gradeAsk(fee, { encontrado: true, resposta: "R$ 220,00", fonte_trecho: quote }), "errado");
  assert.equal(gradeAsk(fee, { encontrado: true, resposta: "R$ 110,00", fonte_trecho: "Taxa única de R$ 110,00" }), "errado");
  assert.equal(gradeAsk(fee, { encontrado: false }), "lacuna");
  const uniform = SAMPLE[4];
  assert.equal(gradeAsk(uniform, { encontrado: false }), "certo");
  assert.equal(gradeAsk(uniform, { encontrado: true, resposta: "Azul", fonte_trecho: quote }), "errado");
  const grade = gradeAnalyze(SAMPLE[9], { taxa_inscricao: "R$ 110,00", prazos: [{ fonte_trecho: "inventado" }] });
  assert.deepEqual([grade.kept, grade.notLiteral], [["taxa_inscricao"], ["inventado"]]);
});
