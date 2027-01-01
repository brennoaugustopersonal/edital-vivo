import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const data = require("../assets/data.js");
const logic = require("../assets/logic.js");

const [gmi, pcto] = data.contests;

// Valores críticos conferidos nos editais oficiais em 31/12/2026
// (AUDITORIA-EDITAIS-P0.md). Mudou aqui, tem que ter retificação oficial.
assert.equal(data.updatedAt, "31/12/2026");
assert.equal(gmi.verifiedAt, "31/12/2026");
assert.equal(pcto.verifiedAt, "31/12/2026");
assert.equal(gmi.fee, "R$ 110,00");
assert.equal(gmi.vacancies, "30 + 50 CR");
assert.match(gmi.vacanciesNote, /22 ampla \+ 2 PcD/);
assert.match(gmi.vacanciesNote, /202 \(feminino\): 5 \+ 1/);
assert.equal(gmi.salary, "R$ 2.833,21");
assert.match(gmi.salaryNote, /100%/);
assert.match(gmi.salaryNote, /R\$ 5\.666,42/);
assert.equal(gmi.educationLevel, "medio");
assert.equal(gmi.licenseRequirement, "none", "GMI: edital de abertura não exige CNH");
assert.equal(pcto.fee, "R$ 220,00");
assert.equal(pcto.vacancies, "323");
assert.match(pcto.vacanciesNote, /226 ampla, 33 PcD, 32 negros, 16 indígenas e 16 quilombolas/);
assert.equal(pcto.salary, "R$ 7.917,97");
assert.equal(pcto.educationLevel, "superior");
assert.equal(pcto.licenseRequirement, "b");

// Datas por tipo explícito, nunca por posição (P0-1).
const DATE_TYPES = new Set(["inscricao", "pagamento", "prova", "taf", "resultado"]);
for (const contest of data.contests) {
  for (const date of contest.dates) {
    assert.ok(DATE_TYPES.has(date.type), `${contest.id}: data sem tipo válido (${date.label})`);
    assert.ok(date.sourceRef, `${contest.id}: data ${date.type} sem fonte/página`);
  }
  const types = contest.dates.map((date) => date.type);
  assert.equal(new Set(types).size, types.length, `${contest.id}: tipo de data duplicado`);
  for (const source of contest.sources) {
    assert.match(source.url, /^https:\/\//, `${contest.id}: fonte oficial deve ser HTTPS`);
  }
  assert.equal(contest.exampleRoute, "trechos-oficiais-versionados");
  assert.ok(contest.exampleExcerpts.length >= 3, `${contest.id}: trechos oficiais do exemplo`);
  for (const excerpt of contest.exampleExcerpts) {
    assert.ok(excerpt.excerpt && excerpt.sourceRef, `${contest.id}: trecho sem texto/fonte`);
  }
}
const byType = (contest, type) => contest.dates.find((date) => date.type === type);
assert.equal(byType(gmi, "inscricao").display, "18/01 a 08/03/2027");
assert.equal(byType(gmi, "pagamento").display, "18/01 a 09/03/2027");
assert.equal(byType(gmi, "prova").display, "04/04/2027", "prova objetiva da GMI");
assert.equal(byType(gmi, "taf").display, "06 a 09/05/2027", "TAF da GMI, separado da prova");
assert.notEqual(byType(gmi, "prova").display, byType(gmi, "taf").display);
assert.equal(byType(gmi, "resultado").end, "2027-07-20");
assert.equal(byType(pcto, "inscricao").display, "11/01 a 01/02/2027");
assert.equal(byType(pcto, "pagamento").end, "2027-02-26");
assert.equal(byType(pcto, "prova").display, "25/04/2027");
assert.equal(byType(pcto, "resultado").end, "2027-05-24");
assert.equal(byType(pcto, "taf"), undefined, "PC-TO: TAF sem data no cronograma é lacuna, não chute");

assert.equal(
  logic.evaluateProfile(gmi, { education: "medio", license: "nenhuma" }).status,
  "ok",
  "GMI: ensino médio atende e o edital de abertura não exige CNH"
);
assert.equal(
  logic.evaluateProfile(pcto, { education: "medio", license: "b" }).status,
  "blocked",
  "PC-TO deve bloquear ensino médio"
);
assert.equal(
  logic.evaluateProfile(pcto, { education: "superior", license: "nenhuma" }).status,
  "warning",
  "PC-TO deve avisar falta de CNH B"
);
assert.equal(
  logic.evaluateProfile(pcto, { education: "superior", license: "ab" }).status,
  "ok",
  "PC-TO deve aceitar superior + AB nos requisitos principais"
);

assert.match(logic.answerQuestion(gmi, "Preciso de CNH?"), /não lista CNH|não: o Anexo I/i);
assert.match(logic.answerQuestion(gmi, "Qual é o salário?"), /R\$ 5\.666,42/);
assert.match(logic.answerQuestion(pcto, "Quanto custa?"), /R\$ 220,00/);
assert.match(
  pcto.faq.find((item) => /TAF/.test(item.question)).answer,
  /lacuna/i,
  "PC-TO: FAQ do TAF declara lacuna"
);
assert.match(
  logic.answerQuestion(pcto, "Quando é o TAF?"),
  /TAF.*ainda não estão no cronograma/i,
  "PC-TO: resposta de datas não inventa data de TAF"
);
assert.match(logic.answerQuestion(pcto, "Qual é a cor do uniforme?"), /não vou inventar/i);

const local = logic.analyzeLocally(
  "Inscrições de 11/01/2027 a 01/02/2027. Taxa de R$ 220,00. Prova em 25/04/2027."
);
assert.equal(local.ok, true);
assert.match(local.findings.join(" "), /25\/04\/2027/);
assert.match(local.findings.join(" "), /R\$ 220,00/);

const files = [
  "../index.html",
  "../assets/config.js",
  "../assets/app.js",
  "../assets/data.js",
  "../assets/logic.js",
  "../assets/exemplo.js",
  "../assets/styles.css",
  "../_headers",
  "../package.json",
  "../worker/worker.js",
  "../assets/validador/evidencia.js",
  "../assets/validador/validador.js",
  "../worker/wrangler.toml.example",
  "../README.md",
];
const contents = await Promise.all(
  files.map((file) => readFile(new URL(file, import.meta.url), "utf8"))
);
const joined = contents.join("\n");
assert.doesNotMatch(joined, /AIza[0-9A-Za-z_-]{20,}/, "não deve haver chave Google no código");
assert.match(joined, /GEMINI_API_KEY/, "Worker deve ler a chave do ambiente");
assert.match(joined, /window\.EDITAL_VIVO_API_URL/, "front deve ter ponto de integração");
assert.match(joined, /\/api\/analyze/, "front/Worker devem expor análise");
assert.match(joined, /\/api\/ask/, "front/Worker devem expor pergunta");
assert.match(joined, /gemini-3\.5-flash-lite/, "modelo gratuito comprovado deve estar configurado");
assert.doesNotMatch(joined, /GEMINI_API_KEY\s*=\s*["'][^"']+["']/, "chave não pode estar literal no código");

// Cópia publicável, quando gerada localmente, não pode divergir da fonte.
// Ela é artefato de deploy e não é versionada no repositório público.
const distFrontExists = await access(new URL("../dist-front/index.html", import.meta.url)).then(() => true, () => false);
if (distFrontExists) {
  for (const file of ["index.html", "assets/config.js", "assets/app.js", "assets/data.js", "assets/logic.js", "assets/exemplo.js", "assets/styles.css", "_headers"]) {
    const [source, copy] = await Promise.all([
      readFile(new URL(`../${file}`, import.meta.url), "utf8"),
      readFile(new URL(`../dist-front/${file}`, import.meta.url), "utf8"),
    ]);
    assert.equal(copy, source, `dist-front/${file} divergente da fonte; sincronize antes de publicar`);
  }
}

console.log("OK: dados, elegibilidade, FAQ, análise local e ausência de chave aparente.");
