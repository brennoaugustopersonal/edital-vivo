/*
  Resposta em frase completa, como o Gemini escreve de verdade. Motivo: na
  amostra ao vivo de 01/01/2027 a versão publicada devolveu lacuna em 4 de 7
  perguntas que o texto responde, sem errar nenhuma.
*/
import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import { ask } from "./helpers.mjs";

const require = createRequire(import.meta.url);
const GMI = require("../assets/exemplo.js").text;
const PCTO = require("../assets/data.js").contests[1].exampleExcerpts.map((item) => item.excerpt).join("\n");
const CNH_B = "Carteira Nacional de Habilitação (categoria “B”), a serem comprovados por ocasião da posse";

const ACEITA = [
  [GMI, "Quanto custa a inscrição?", "Taxa de inscrição: R$ 110,00.", [
    "A inscrição custa R$ 110,00.", "O valor da taxa de inscrição é de R$ 110,00.",
    "A taxa de inscrição para o concurso é de R$ 110,00.", "O custo da inscrição é R$ 110,00."]],
  [PCTO, "Preciso de CNH?", CNH_B, [
    "Sim, categoria B.", "Sim, é necessária a CNH categoria B.", "Sim, é necessário ter CNH categoria B.",
    "Sim, é exigida Carteira Nacional de Habilitação (categoria “B”), a ser comprovada por ocasião da posse.",
    "Sim, você precisa de CNH na categoria B, que deve ser comprovada na posse.",
    "Sim, é necessário possuir Carteira Nacional de Habilitação na categoria \"B\" na posse.",
    "Sim. A CNH categoria B deve ser comprovada por ocasião da posse."]],
  [PCTO, "Posso tomar posse sem CNH B?", CNH_B, ["Não, é exigida CNH categoria B na posse."]],
  [GMI, "A prova é em maio, certo?", "Prova objetiva: 04/04/2027.", [
    "Não, a prova objetiva é em 04/04/2027.", "Não. A prova objetiva será em 04/04/2027.",
    "Não, a prova objetiva está marcada para 04/04/2027.", "A prova objetiva é em 04/04/2027.",
    "Não, a prova objetiva é em abril, no dia 04/04/2027."]],
  [GMI, "A prova é em abril, certo?", "Prova objetiva: 04/04/2027.", ["Sim, a prova objetiva é em 04/04/2027."]],
  [GMI, "Qual escolaridade é exigida?", "Escolaridade: ensino médio completo.", [
    "Ensino médio completo.", "A escolaridade exigida é ensino médio completo.", "É exigido ensino médio completo.",
    "A escolaridade exigida é o ensino médio completo.", "É exigida a escolaridade de ensino médio completo.",
    "O nível de escolaridade exigido é ensino médio completo.",
    "A escolaridade exigida para o cargo é ensino médio completo."]],
  [GMI, "Até quando pago a taxa?", "Pagamento da taxa: 18/01/2027 a 09/03/2027.", [
    "Até 09/03/2027.", "Você pode pagar a taxa até 09/03/2027.",
    "O pagamento da taxa pode ser feito até 09/03/2027.", "O pagamento da taxa vai de 18/01/2027 a 09/03/2027."]],
  [GMI, "Quantas vagas existem?", "Vagas: 30 imediatas e 50 de cadastro reserva.", [
    "São 30 vagas imediatas e 50 de cadastro reserva.", "Existem 30 vagas imediatas e 50 de cadastro reserva.",
    "Há 30 vagas imediatas e 50 de cadastro reserva."]],
  [GMI, "Quando é o TAF?", "Teste de Aptidão Física (TAF): 06/05/2027 a 09/05/2027.", [
    "O TAF será de 06/05/2027 a 09/05/2027.",
    "O Teste de Aptidão Física (TAF) será realizado de 06/05/2027 a 09/05/2027."]],
  [PCTO, "Qual é o salário?", "REMUNERAÇÃO: R$ 7.917,97.", ["A remuneração é de R$ 7.917,97.", "O salário é de R$ 7.917,97."]],
];
for (const [text, question, quote, answers] of ACEITA) {
  for (const resposta of answers) {
    test(`aceita: ${question} ${resposta}`, async () => {
      const result = await ask(text, question, { resposta, fonte_trecho: quote });
      assert.equal(result.encontrado, true, JSON.stringify(result.lacunas));
      assert.equal(result.resposta, resposta);
      assert.ok(text.includes(result.fonte_trecho), "fonte literal");
    });
  }
}

const wrap = (clause) => `Concurso público municipal de Palmeira.\n${clause}\nInscrição pela internet.`;
const RECUSA = [
  /* "Sim"/"Não" que inverte a pergunta */
  ["Posso tomar posse sem CNH B?", "Sim, é exigida CNH categoria B.", "Requisito: CNH categoria B."],
  ["A CNH é dispensada?", "Sim, CNH categoria B.", "Requisito: CNH categoria B."],
  ["Não preciso de CNH?", "Sim, CNH categoria B.", "Requisito: CNH categoria B."],
  ["Preciso de CNH?", "Não, CNH categoria B.", "Requisito: CNH categoria B."],
  ["Preciso de CNH C?", "Sim, CNH categoria B.", "Requisito: CNH categoria B."],
  ["A prova é em abril, certo?", "Não, a prova objetiva é em 04/04/2027.", "Prova objetiva: 04/04/2027."],
  ["A prova é em maio, certo?", "Sim, a prova objetiva é em 04/04/2027.", "Prova objetiva: 04/04/2027."],
  ["A prova é em maio, certo?", "Não, a prova objetiva é em março, no dia 04/04/2027.", "Prova objetiva: 04/04/2027."],
  /* a moldura não pode esconder o que a cláusula diz */
  ["Preciso de CNH?", "Sim, é necessária a CNH categoria B.", "A CNH categoria B é desejável."],
  ["Preciso de CNH?", "Sim, é necessária a CNH categoria B.", "Não é necessária a CNH categoria B."],
  ["Preciso de CNH?", "Sim, CNH categoria B.", "CNH categoria B, a ser comprovada por ocasião da posse, exceto para Assistente."],
  ["Preciso de CNH?", "Sim, CNH categoria B na inscrição.", "CNH categoria B, a ser comprovada por ocasião da posse."],
  ["Preciso de CNH?", "Sim, CNH categoria B, a ser comprovada na posse.", "Requisito: CNH categoria B."],
  ["Qual escolaridade é exigida?", "A escolaridade exigida é ensino médio completo.", "Escolaridade desejável: ensino médio completo."],
  ["Qual escolaridade é exigida?", "A escolaridade exigida é ensino médio completo.", "Escolaridade: ensino médio completo ou curso técnico."],
  ["Qual escolaridade é exigida?", "É exigido ensino médio.", "Escolaridade: ensino médio incompleto."],
  ["Quantas vagas existem?", "Existem 30 vagas imediatas.", "Vagas: 30 imediatas e 50 de cadastro reserva."],
  ["Quantas vagas existem?", "Existem 30 vagas.", "Havendo 30 vagas, haverá segunda chamada."],
  ["Quanto custa a inscrição para PcD?", "O custo da inscrição é R$ 110,00.", "Taxa de inscrição: R$ 110,00."],
  ["Quanto custa a segunda via do boleto de inscrição?", "Custa R$ 110,00.", "Taxa de inscrição: R$ 110,00."],
  ["Até quando pago a taxa?", "Você pode pagar a taxa até 09/03/2027.", "Pedido de isenção da taxa: 18/01/2027 a 09/03/2027."],
  ["Até quando pago a taxa?", "Até 18/01/2027.", "Pagamento da taxa: 18/01/2027 a 09/03/2027."],
  ["Até quando pago a taxa?", "Até 09/03/2027.", "Inscrições: 18/01/2027 a 09/03/2027."],
  ["Quando é o TAF?", "O TAF será de 06/05/2027 a 09/05/2027.", "Recurso do Teste de Aptidão Física (TAF): 06/05/2027 a 09/05/2027."],
  ["Quanto custa a inscrição?", "Taxa gratuita para PcD.", "Taxa gratuita\nPcD"],
  ["Preciso de CNH?", "Sim, categoria B para Motorista.", "CNH categoria B\nMotorista"],
  ["Preciso de CNH?", "Sim, categoria B.", "CNH categoria B facultativa."],
  ["Preciso de CNH?", "Sim, categoria B.", "Candidatos com CNH categoria B recebem 2 pontos."],
  ["Quando é o TAF?", "O TAF será em 06/05/2027.", "Teste de Aptidão Física (TAF) de reposição: 06/05/2027."],
  ["Até quando pago a taxa?", "Até 09/03/2027.", "Devolução do pagamento da taxa: até 09/03/2027."],
  ["Qual é o salário?", "O salário é de R$ 7.917,97.", "Remuneração com gratificação: R$ 7.917,97."],
  ["Qual é o salário?", "O salário é de R$ 7.917,97.", "REMUNERAÇÃO bruta anual: R$ 7.917,97."],
];
for (const [question, resposta, clause] of RECUSA) {
  test(`recusa: ${question} ${resposta} << ${clause}`, async () => {
    const result = await ask(wrap(clause), question, { resposta, fonte_trecho: clause });
    assert.equal(result.encontrado, false);
    assert.equal(result.fonte_trecho, null);
  });
}

/* "O texto do edital informa que…" só diz de onde veio; quem prova é o resto. */
for (const lead of ["O texto do edital informa que ", "O edital diz que ", "Segundo o edital, ", "De acordo com o texto do edital, ",
  "De acordo com o texto fornecido, ", "Conforme o edital, ", "O texto enviado indica que "]) {
  test(`atribuição à fonte: ${lead}`, async () => {
    const quote = "Taxa de inscrição: R$ 110,00.";
    const good = await ask(GMI, "Quanto custa a inscrição?", { resposta: `${lead}a taxa de inscrição é de R$ 110,00.`, fonte_trecho: quote });
    assert.equal(good.encontrado, true);
    assert.equal(good.resposta, "A taxa de inscrição é de R$ 110,00.");
    for (const bad of ["a taxa de inscrição é de R$ 111,00.", "a taxa de inscrição não é de R$ 110,00.", "a taxa de inscrição é gratuita.", "a taxa de inscrição para PcD é de R$ 110,00."]) {
      assert.equal((await ask(GMI, "Quanto custa a inscrição?", { resposta: lead + bad, fonte_trecho: quote })).encontrado, false, bad);
    }
  });
}
test("atribuição: depois do sim ou não, e nunca com ressalva escondida", async () => {
  const quote = "Prova objetiva: 04/04/2027.";
  const q = "A prova é em maio, certo?";
  assert.equal((await ask(GMI, q, { resposta: "Não, segundo o edital, a prova objetiva é em 04/04/2027.", fonte_trecho: quote })).encontrado, true);
  assert.equal((await ask(GMI, q, { resposta: "Sim, segundo o edital, a prova objetiva é em 04/04/2027.", fonte_trecho: quote })).encontrado, false);
  for (const lead of ["O edital anterior informa que ", "O edital não informa que ", "Segundo o edital do concurso de Recife, ", "O edital informa que talvez "]) {
    const r = await ask(GMI, "Quando é a prova objetiva?", { resposta: `${lead}a prova objetiva é em 04/04/2027.`, fonte_trecho: quote });
    assert.ok(!r.encontrado || r.resposta.startsWith(lead.slice(0, 9)), lead);
  }
});

/* Dado certo com "Sim"/"Não" errado engana. Furo achado em produção, 01/01/2027. */
const PROPOE = [
  ["A prova é em maio, certo?", "Sim, a prova objetiva é em 04/04/2027.", "Prova objetiva: 04/04/2027.", false],
  ["A prova é dia 05/04?", "Sim, a prova objetiva é em 04/04/2027.", "Prova objetiva: 04/04/2027.", false],
  ["A prova é em 2028?", "Sim, a prova objetiva é em 04/04/2027.", "Prova objetiva: 04/04/2027.", false],
  ["A taxa é R$ 90,00?", "Sim, a taxa de inscrição é R$ 110,00.", "Taxa de inscrição: R$ 110,00.", false],
  ["A taxa é R$ 110,00?", "Não, a taxa de inscrição é R$ 110,00.", "Taxa de inscrição: R$ 110,00.", false],
  ["A inscrição é gratuita?", "Sim, a taxa de inscrição é R$ 110,00.", "Taxa de inscrição: R$ 110,00.", false],
  ["São 50 vagas?", "Sim, são 30 vagas.", "Vagas: 30.", false],
  ["O salário é 5 mil?", "Sim, o salário é R$ 2.833,21.", "Salário: R$ 2.833,21.", false],
  ["Exige ensino superior?", "Sim, é exigido ensino médio completo.", "Escolaridade: ensino médio completo.", false],
  ["Exige CNH A?", "Sim, CNH categoria B.", "Requisito: CNH categoria B.", false],
  ["Exige ensino superior para Analista?", "Não, é exigido ensino médio completo.", "Escolaridade: ensino médio completo.", false],
  ["A taxa é R$ 110,00?", "Sim, a taxa de inscrição é R$ 110,00.", "Taxa de inscrição: R$ 110,00.", true],
  ["A taxa é 110 reais?", "Sim, a taxa de inscrição é R$ 110,00.", "Taxa de inscrição: R$ 110,00.", true],
  ["A taxa é R$ 90,00?", "Não, a taxa de inscrição é R$ 110,00.", "Taxa de inscrição: R$ 110,00.", true],
  ["São 50 vagas?", "Não, são 30 vagas.", "Vagas: 30.", true],
  ["Exige ensino superior?", "Não, é exigido ensino médio completo.", "Escolaridade: ensino médio completo.", true],
  ["Exige CNH B?", "Sim, CNH categoria B.", "Requisito: CNH categoria B.", true],
];
for (const [question, resposta, clause, passa] of PROPOE) {
  test(`pergunta que propõe valor: ${question} ${resposta} => ${passa ? "aceita" : "recusa"}`, async () => {
    const result = await ask(`PREFEITURA DE TESTE\nEDITAL Nº 1/2027\n${clause}`, question, { resposta, fonte_trecho: clause });
    assert.equal(result.encontrado, passa);
  });
}
