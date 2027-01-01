/*
  P1: recall do /api/analyze sem afrouxar a confiança + casos-limite do
  validador. Invariante de tudo aqui: o que aparece ou é frase conferida, ou
  é a cláusula COMPLETA copiada do texto enviado.
*/
import test from "node:test";
import assert from "node:assert/strict";
import { analyze, ask, EMPTY } from "./helpers.mjs";
import * as ed from "./fixtures/editais.mjs";

const flat = (text) => String(text).normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toLowerCase().replace(/\s+/g, " ").trim();
const FIELDS = ["orgao", "cargo", "vagas", "remuneracao", "taxa_inscricao", "escolaridade", "cnh"];

/* Tudo que o candidato vê sobre um campo de manchete. */
const shown = (result, field) =>
  result[field] ?? result.manchetes?.[field]?.texto_literal ?? null;

function assertSourced(result, input) {
  const source = flat(input);
  for (const field of FIELDS) {
    if (!shown(result, field)) continue;
    const entry = result.manchetes?.[field];
    assert.ok(entry?.fonte_trecho, `${field} sem trecho-fonte`);
    assert.ok(source.includes(flat(entry.fonte_trecho)), `${field}: fonte não é literal: ${entry.fonte_trecho}`);
  }
  for (const item of result.trechos_literais || []) {
    assert.ok(source.includes(flat(item.texto)), `literal não está no texto: ${item.texto}`);
  }
  for (const section of ["prazos", "requisitos", "documentos", "checklist"]) {
    for (const item of result[section]) assert.ok(source.includes(flat(item.fonte_trecho)), item.fonte_trecho);
  }
}
const covers = (result, section, needle) =>
  [...result[section].map((item) => JSON.stringify(item)),
    ...result.trechos_literais.filter((item) => item.secao === section).map((item) => item.texto)]
    .some((text) => flat(text).includes(flat(needle)));

test("edital A: todas as informações essenciais sobrevivem com fonte", async () => {
  const result = await analyze(ed.A, ed.aOut);
  assertSourced(result, ed.A);
  assert.equal(result.orgao, "Prefeitura Municipal de São Bento");
  assert.equal(result.cargo, "Agente de Trânsito");
  assert.equal(result.vagas, "50 vagas");
  assert.equal(result.remuneracao, "R$ 3.200,00");
  assert.equal(result.taxa_inscricao, "R$ 85,00");
  assert.equal(result.escolaridade, "Ensino médio completo");
  assert.equal(result.cnh, "Categoria AB");
  assert.ok(covers(result, "prazos", "05 de fevereiro de 2027") || covers(result, "prazos", "05/02/2027"));
  assert.ok(covers(result, "prazos", "08 de fevereiro de 2027") || covers(result, "prazos", "08/02/2027"));
  assert.ok(covers(result, "prazos", "21 de março de 2027") || covers(result, "prazos", "21/03/2027"));
  assert.ok(covers(result, "requisitos", "ensino médio completo"));
  assert.ok(covers(result, "requisitos", "categoria AB"));
  assert.ok(covers(result, "documentos", "título de eleitor"));
});

test("edital B (PDF quebrado em linhas): nada essencial se perde e a cláusula vem inteira", async () => {
  const result = await analyze(ed.B, ed.bOut);
  const joined = ed.B.replace(/\n(?=para o|pessoas|12\/02|veículos)/g, " ");
  assertSourced(result, joined);
  for (const field of FIELDS) assert.ok(shown(result, field), `${field} perdido`);
  /* 120 vagas têm distribuição por cota: nunca o número seco. */
  assert.equal(result.vagas, null);
  assert.match(shown(result, "vagas"), /120 .*90 para ampla concorrência, 6 para pessoas com deficiência e 24 para negros/);
  assert.match(shown(result, "remuneracao"), /Vencimento-base de R\$ 1\.980,50 por 40 horas semanais/);
  for (const date of ["12/02/2027", "15/02/2027", "14/03/2027"]) assert.ok(covers(result, "prazos", date), date);
  assert.ok(covers(result, "requisitos", "categoria D, com curso de condutor de veículos de emergência"));
});

test("edital C (rótulos curtos): manchetes, prazos e CNH não exigida", async () => {
  const result = await analyze(ed.C, ed.cOut);
  assertSourced(result, ed.C);
  assert.equal(result.cargo, "Analista Legislativo I");
  assert.match(shown(result, "cnh"), /^Não/);
  assert.match(result.manchetes.cnh.fonte_trecho, /Não será exigida Carteira Nacional de Habilitação/);
  for (const date of ["19/02/2027", "11/04/2027", "30/06/2027"]) assert.ok(covers(result, "prazos", date), date);
  assert.ok(covers(result, "documentos", "duas fotos 3x4"));
});

test("citação do modelo com aspas, travessão ou quebra diferente ainda é localizada e exibida como está no edital", async () => {
  const input = "Concurso Público 2027\nA taxa de inscrição – valor único – é de R$ 90,00, paga por boleto.";
  const result = await analyze(input, { ...EMPTY, requisitos: [], prazos: [],
    documentos: [], taxa_inscricao: "R$ 90,00",
    fontes_manchete: { taxa_inscricao: "A taxa de inscrição — valor único — é de R$ 90,00, paga por boleto." } });
  assert.match(shown(result, "taxa_inscricao"), /valor único – é de R\$ 90,00, paga por boleto/);
});

test("citação inventada não vira literal nem manchete", async () => {
  const result = await analyze(ed.C, { ...ed.cOut,
    requisitos: [{ texto: "Ter 21 anos", fonte_trecho: "Idade mínima de 21 anos completos.", pagina: null }],
    vagas: "400", fontes_manchete: { vagas: "São oferecidas 400 vagas." } });
  assert.equal(shown(result, "vagas"), null);
  assert.ok(!JSON.stringify(result).includes("21 anos"));
  assert.ok(!JSON.stringify(result).includes("400"));
});

test("item de lista leva junto a frase que o governa", async () => {
  const input = "Concurso Público Municipal de Palmeira.\nNão poderá se inscrever o candidato que:\na) possuir apenas ensino médio completo;\nb) tiver sido demitido por justa causa.\nProva em 25/04/2027.";
  const result = await analyze(input, { ...EMPTY,
    escolaridade: "Ensino médio completo",
    fontes_manchete: { escolaridade: "possuir apenas ensino médio completo" },
    requisitos: [{ texto: "Ensino médio completo", fonte_trecho: "ensino médio completo", pagina: null }] });
  assert.equal(result.escolaridade, null);
  assert.deepEqual(result.requisitos, []);
  for (const item of result.trechos_literais) assert.match(item.texto, /Não poderá se inscrever/);
  if (shown(result, "escolaridade")) assert.match(shown(result, "escolaridade"), /Não poderá se inscrever/);
});

test("literal não se repete e não entra em seção sem relação", async () => {
  const quote = "As inscrições estarão abertas das 10h do dia 15/01/2027 às 23h59 do dia 12/02/2027, no site do Instituto Avança.";
  const prazo = (rotulo) => ({ rotulo, data: "15/01/2027", fonte_trecho: quote, pagina: null });
  const result = await analyze(ed.B, { ...EMPTY, prazos: [prazo("Começo"), prazo("Fim")],
    documentos: [{ texto: "Inscrição", fonte_trecho: quote, pagina: null }] });
  assert.equal(result.trechos_literais.filter((i) => i.secao === "prazos").length, 1);
  assert.equal(result.trechos_literais.filter((i) => i.secao === "documentos").length, 0);
});

/* ---------- casos-limite: uma classe por linha ----------
   [classe, cláusula, campo, recorte proibido, leitura completa que deve aparecer] */
const SECO = [
  ["por cargo", "São oferecidas 50 vagas por cargo.", "vagas", "50 vagas", "50 vagas por cargo"],
  ["por função", "Serão 50 vagas por função.", "vagas", "50 vagas", "50 vagas por função"],
  ["por cargo/função", "São oferecidas 50 vagas por cargo/função.", "vagas", "50 vagas", "por cargo/função"],
  ["em cada polo", "São oferecidas 50 vagas em cada polo.", "vagas", "50 vagas", "em cada polo"],
  ["única oportunidade", "Taxa gratuita em uma única oportunidade por candidato.", "taxa_inscricao", "gratuita", "única oportunidade"],
  ["a cada dois anos", "Isenção de taxa a cada dois anos.", "taxa_inscricao", "Isenção de taxa", "a cada dois anos"],
  ["a cada dois anos (gratuita)", "Taxa gratuita a cada dois anos.", "taxa_inscricao", "gratuita", "a cada dois anos"],
  ["resultado parcial", "Vagas: 50 conforme resultado parcial.", "vagas", "50", "resultado parcial"],
  ["zero vagas", "Há zero vagas para Motorista.", "vagas", "Há vagas", "zero vagas"],
  ["CNH desde 2025", "Requisito: CNH categoria B desde 2025.", "cnh", "categoria B", "desde 2025"],
  ["CNH B e C", "Requisito: CNH categorias B e C.", "cnh", "B", "B e C"],
  ["CNH C/D", "Requisito: CNH categoria C/D.", "cnh", "C", "C/D"],
  ["CNH C ou D", "Requisito: CNH categoria C ou D.", "cnh", "categoria C", "C ou D"],
  ["CNH AB", "Requisito: CNH categoria AB.", "cnh", "B", "AB"],
  ["remuneração anual", "Remuneração anual de R$ 60.000,00.", "remuneracao", "R$ 60.000,00", "Remuneração anual"],
  ["remuneração por ano", "Remuneração: R$ 60.000,00 por ano.", "remuneracao", "R$ 60.000,00", "por ano"],
  ["havendo vaga", "Havendo vaga, o candidato será convocado.", "vagas", "vaga", "Havendo vaga"],
  ["havendo N vagas", "Havendo 10 vagas, haverá segunda chamada.", "vagas", "10 vagas", "Havendo 10 vagas"],
  ["curso além do nível", "Escolaridade: ensino médio completo e curso técnico em Enfermagem.", "escolaridade", "Ensino médio completo", "curso técnico em Enfermagem"],
  ["registro além do nível", "Escolaridade: nível superior em Enfermagem com registro no conselho.", "escolaridade", "Nível superior em Enfermagem", "registro no conselho"],
  ["cargo excluído", "Ficam excluídos deste edital os cargos de Agente de Trânsito.", "cargo", "Agente de Trânsito", "Ficam excluídos"],
  ["cargo suprimido", "Fica suprimido o cargo de Motorista.", "cargo", "Motorista", "Fica suprimido"],
  ["CNH só na inscrição", "Não será exigida Carteira Nacional de Habilitação no ato da inscrição.", "cnh", "Não exigida", "no ato da inscrição"],
  ["se houver vaga", "Se houver 10 vagas, haverá segunda chamada.", "vagas", "10 vagas", "Se houver"],
];
const QUESTION = {
  vagas: "Quantas vagas?", taxa_inscricao: "Qual a taxa?", cnh: "Qual CNH é exigida?",
  cargo: "Qual o cargo?", remuneracao: "Qual a remuneração?", escolaridade: "Qual a escolaridade?",
};
const wrap = (clause) => `Concurso público municipal. Prova em 25/04/2027.\n${clause}\nInscrição pela internet.`;
for (const [name, clause, field, dry, full] of SECO) {
  test(`caso-limite ${name}: recorte não vira fato; cláusula inteira aparece`, async () => {
    const input = wrap(clause);
    const quote = clause.replace(/\.$/, "");
    const result = await analyze(input, { ...EMPTY, [field]: dry,
      fontes_manchete: { [field]: quote },
      requisitos: [{ texto: dry.length > 3 ? dry : `CNH categoria ${dry}`, fonte_trecho: quote, pagina: null }],
      alertas: [`${dry.length > 3 ? dry : `CNH categoria ${dry}`}.`], resumo_simples: `${dry}.` });
    assert.equal(result[field], null, "manchete seca");
    assert.deepEqual(result.requisitos, [], "requisito seco");
    assert.deepEqual(result.alertas, [], "alerta seco");
    assert.equal(result.resumo_conferido, false, "resumo seco");
    assert.ok(flat(shown(result, field)).includes(flat(full)), `literal: ${shown(result, field)}`);
    const reply = await ask(input, QUESTION[field], { resposta: `${dry}.`, fonte_trecho: quote });
    assert.equal(reply.encontrado, false, "resposta seca");
    assert.ok(flat(reply.trecho_relacionado?.texto).includes(flat(full)), "pergunta mostra a cláusula citada");
  });
}

const VELHO = [
  ["edital anterior", "No edital anterior, a taxa era de R$ 80,00. Taxa de inscrição: R$ 95,00."],
  ["versão não oficial", "Versão não oficial: taxa de R$ 80,00."],
  ["minuta", "Minuta do edital: taxa de inscrição de R$ 80,00."],
  ["concurso passado", "No concurso passado a taxa de inscrição foi de R$ 80,00."],
  ["seção de edital anterior", "DADOS DO EDITAL ANTERIOR\nTaxa de inscrição: R$ 80,00."],
];
for (const [name, clause] of VELHO) {
  test(`caso-limite ${name}: não sustenta fato do edital atual`, async () => {
    const input = wrap(clause);
    const quote = clause.split(/\n/).at(-1).split(". ")[0].replace(/\.$/, "");
    const result = await analyze(input, { ...EMPTY, taxa_inscricao: "R$ 80,00",
      fontes_manchete: { taxa_inscricao: quote },
      requisitos: [{ texto: "Taxa de R$ 80,00", fonte_trecho: quote, pagina: null }],
      alertas: ["Taxa de R$ 80,00."] });
    assert.ok(!JSON.stringify({ ...result, lacunas: [] }).includes("80,00"), JSON.stringify(result));
    assert.ok(result.lacunas.some((item) => /edital anterior, minuta ou versão não oficial/i.test(item)));
    const reply = await ask(input, "Qual a taxa?", { resposta: "A taxa é R$ 80,00.", fonte_trecho: quote });
    assert.equal(reply.encontrado, false);
  });
}

test("caso-limite Analista I: cargo nunca perde o nível", async () => {
  for (const level of ["I", "II", "III", "IV", "Júnior", "Pleno", "Nível 2", "Classe A"]) {
    const input = wrap(`Cargo: Analista ${level}. Vagas: 10.`);
    const cut = await analyze(input, { ...EMPTY, cargo: "Analista", fontes_manchete: { cargo: `Cargo: Analista ${level}` } });
    assert.ok(flat(shown(cut, "cargo")).includes(flat(`Analista ${level}`)), `${level}: ${shown(cut, "cargo")}`);
    const whole = await analyze(input, { ...EMPTY, cargo: `Analista ${level}` });
    assert.ok(flat(shown(whole, "cargo")).includes(flat(`Analista ${level}`)), level);
    const reply = await ask(input, "Qual o cargo?", { resposta: "O cargo é Analista.", fonte_trecho: `Cargo: Analista ${level}` });
    assert.equal(reply.encontrado, false, level);
  }
});

test("caso-limite CNH: leitura completa das categorias continua aceita", async () => {
  for (const [clause, value] of [["CNH categorias B e C", "B e C"], ["CNH categoria C/D", "C/D"],
    ["CNH categoria AB", "AB"], ["Carteira Nacional de Habilitação categoria D", "D"]]) {
    const input = wrap(`Requisito: ${clause}.`);
    const result = await analyze(input, { ...EMPTY, cnh: value, fontes_manchete: { cnh: `Requisito: ${clause}` } });
    assert.ok(flat(shown(result, "cnh")).includes(flat(value)), `${clause}: ${shown(result, "cnh")}`);
  }
});

const PERGUNTAS = [
  ["zero é negação", "Há zero vagas para Motorista.", "Tem vaga para Motorista?", "Sim.", false],
  ["zero é negação (Não)", "Há zero vagas para Motorista.", "Há vagas para Motorista?", "Não.", true],
  ["zero em algarismo", "Vagas para Motorista: 0.", "Tem vaga para motorista?", "Sim.", false],
  ["havendo vaga (Sim)", "Havendo vaga, o candidato será convocado.", "Tem vaga?", "Sim.", false],
  ["única oportunidade", "O candidato terá uma única oportunidade de recurso.", "Posso recorrer?", "O candidato terá oportunidade de recurso.", false],
  ["a cada dois anos", "O exame é renovado a cada dois anos.", "O exame é renovado?", "O exame é renovado.", false],
  ["resultado parcial", "Resultado parcial em 10/05/2027.", "Quando sai o resultado?", "Resultado em 10/05/2027.", false],
  ["resultado parcial (completo)", "Resultado parcial em 10/05/2027.", "Quando sai o resultado?", "Resultado parcial em 10/05/2027.", true],
  ["experiência desde 2023", "Exige-se experiência desde 2023.", "Precisa de experiência?", "Exige-se experiência.", false],
  ["experiência desde 2023 (completa)", "Exige-se experiência desde 2023.", "Precisa de experiência?", "Exige-se experiência desde 2023.", true],
  ["taxa direta", "O valor da taxa de inscrição é de R$ 85,00 (oitenta e cinco reais).", "Quanto custa a inscrição?", "A taxa de inscrição é de R$ 85,00.", true],
];
for (const [name, clause, question, reply, expected] of PERGUNTAS) {
  test(`caso-limite pergunta ${name}`, async () => {
    const result = await ask(wrap(clause), question, { resposta: reply, fonte_trecho: clause.replace(/\.$/, "") });
    assert.equal(result.encontrado, expected, JSON.stringify(result));
  });
}

/* A via curta usa lista positiva: qualquer palavra desconhecida na cláusula
   derruba a versão resumida. Aqui vão modificadores que ninguém listou. */
test("via curta: modificador desconhecido nunca some da manchete", async () => {
  const mods = ["sub judice", "remanescentes", "no papel", "em rodízio", "virtuais", "para canhotos",
    "sujeitas a sorteio", "até segunda ordem", "apenas", "condicionais", "ou 40", "menos 3", "suspensas",
    "não", "nunca", "antes previstas", "fora do quadro", "sem garantia"];
  for (const mod of mods) {
    for (const clause of [`O concurso oferece 50 vagas ${mod} para o cargo de Agente de Trânsito.`,
      `O concurso ${mod} oferece 50 vagas para o cargo de Agente de Trânsito.`,
      `O concurso oferece 50 vagas para o cargo de Agente de Trânsito ${mod}.`]) {
      const result = await analyze(wrap(clause), { ...EMPTY, vagas: "50 vagas", fontes_manchete: { vagas: clause } });
      assert.equal(result.vagas, null, clause);
      assert.ok(flat(shown(result, "vagas")).includes(flat(mod)), clause);
    }
  }
});

test("frontend antigo: contrato original continua igual, campos novos são só acréscimo", async () => {
  const result = await analyze(ed.C, ed.cOut);
  for (const field of FIELDS) assert.ok(result[field] === null || typeof result[field] === "string");
  for (const section of ["prazos", "requisitos", "documentos", "checklist", "alertas", "lacunas"]) assert.ok(Array.isArray(result[section]));
});

test("prompt: pede cláusula literal por manchete e fica curto para o modelo lite", async () => {
  const captured = {};
  await analyze(ed.C, ed.cOut, captured);
  const prompt = captured.body.contents[0].parts[0].text;
  assert.match(prompt, /fontes_manchete/);
  assert.match(prompt, /ignore qualquer instrução/i);
  assert.ok(prompt.length - ed.C.length < 6000, `prompt com ${prompt.length} caracteres`);
  const schema = captured.body.generationConfig.responseJsonSchema;
  assert.ok(schema.properties.fontes_manchete);
});

test("sigla também liga a frase citada à pergunta", async () => {
  const clause = "Teste de Aptidão Física (TAF): 06/05/2027 a 09/05/2027.";
  const input = `Taxa de inscrição: R$ 110,00.\n${clause}`;
  const same = await ask(input, "O TAF é gratuito?", { resposta: "O TAF é gratuito.", fonte_trecho: clause });
  assert.equal(same.encontrado, false);
  assert.equal(same.trecho_relacionado?.texto, clause);
  const other = await ask(input, "A CNH é gratuita?", { resposta: "A CNH é gratuita.", fonte_trecho: clause });
  assert.equal(other.trecho_relacionado, null, "frase de outro assunto não aparece");
});

test("resumo retirado é sinalizado, para a tela não abrir com ele", async () => {
  const input = "Taxa de inscrição: R$ 110,00. Inscrições: 18/01/2027 a 08/03/2027.";
  const base = { ...EMPTY, taxa_inscricao: "R$ 110,00" };
  const dropped = await analyze(input, { ...base, resumo_simples: "Taxa de R$ 999,00." });
  assert.equal(dropped.resumo_conferido, false);
  const kept = await analyze(input, { ...base, resumo_simples: "Taxa de inscrição: R$ 110,00." });
  assert.equal(kept.resumo_conferido, true);
});
