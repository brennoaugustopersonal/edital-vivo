/* Editais de verdade, com calendário e quadro quebrados pelo PDF. */
import test from "node:test";
import assert from "node:assert/strict";
import { analyze, EMPTY } from "./helpers.mjs";
import { alongar } from "./fixtures/longo.mjs";
import { GMI, PCTO } from "./fixtures/oficiais.mjs";

const pz = (rotulo, data, fonte_trecho) => ({ rotulo, data, fonte_trecho, pagina: null });
const head = (field, value, quote = value) => ({ ...EMPTY, [field]: value, fontes_manchete: { [field]: quote } });
const shown = (r, field) => r[field] ?? r.manchetes?.[field]?.texto_literal ?? null;

const CALENDARIO = [
  pz("Período de Inscrição", "18/01/2027 a 08/03/2027", "Período de Inscrição (www.fsaduconcursos.org.br) de 10h do dia 18/01/2027 às 17h do dia 08/03/2027"),
  pz("Pagamento do Valor de Inscrição", "18/01/2027 a 09/03/2027", "Período de pagamento do Valor de Inscrição 18/01/2027 a 09/03/2027"),
  pz("Solicitação de isenção", "até 18 a 20/01/2027", "Período de solicitação de Isenção da Taxa de Inscrição até 18 a 20/01/2027"),
  pz("Prova Objetiva", "04/04/2027", "Prova Objetiva 04/04/2027"),
  pz("Gabarito preliminar", "até 05/04/2027", "Divulgação do Gabarito Preliminar da Prova Objetiva até 05/04/2027"),
  pz("Teste de Aptidão Física (TAF)", "06, 07, 08 e 09/05/2027", "Teste de Aptidão Física (TAF) 06, 07, 08 e 09/05/2027 conforme edital de convocação"),
];
const LINHAS = {
  "Período de Inscrição": ["08/03/2027"], "Período de pagamento": ["09/03/2027"], "Isenção": ["20/01/2027"],
  "Prova Objetiva 04": ["04/04/2027"], "Gabarito": ["05/04/2027"], "TAF": ["09/05/2027"],
};

for (const [name, text] of [["trecho", GMI], ["edital longo", alongar(GMI, 60_000)]]) {
  test(`calendário em tabela (${name}): cada data com o seu evento, sem a linha vizinha`, async () => {
    const result = await analyze(text, { ...EMPTY, prazos: CALENDARIO });
    const rows = [...result.prazos.map((i) => i.fonte_trecho),
      ...result.trechos_literais.filter((i) => i.secao === "prazos").map((i) => i.texto)];
    assert.equal(rows.length, CALENDARIO.length, JSON.stringify(rows, null, 1));
    for (const [event, dates] of Object.entries(LINHAS)) {
      const row = rows.find((r) => r.includes(event));
      assert.ok(row && dates.every((d) => row.includes(d)), `${event}: ${row}`);
    }
    /* Nenhuma linha traz data ou evento de outra. */
    for (const row of rows) {
      const events = ["Período de", "Prova Objetiva 0", "Divulgação", "Teste de", "Entrega"].filter((e) => row.includes(e));
      assert.equal(events.length, 1, row);
      assert.match(row, /^[A-ZÀ-Ý]/, "linha começa pelo evento, não pela data de cima");
    }
    assert.ok(result.prazos.some((i) => i.rotulo === "Prova Objetiva" && i.data === "04/04/2027"));
  });
}

test("dois eventos seguidos de duas datas: o par não é adivinhado", async () => {
  const text = `PREFEITURA DE TESTE
EDITAL Nº 1/2027
DATA / PERÍODO

Período de Inscrição

18/01/2027 a 08/03/2027

Recurso contra o resultado da solicitação de isenção da taxa de inscrição
Divulgação do julgamento dos recursos contra o resultado da isenção

de 10h do dia 03/02/2027
às 17h do dia 04/02/2027
até 18/02/2027

Prova Objetiva

04/04/2027`;
  const result = await analyze(text, { ...EMPTY, prazos: [
    pz("Período de Inscrição", "18/01/2027 a 08/03/2027", "Período de Inscrição 18/01/2027 a 08/03/2027"),
    pz("Julgamento dos recursos da isenção", "03/02/2027 a 04/02/2027", "Divulgação do julgamento dos recursos contra o resultado da isenção de 10h do dia 03/02/2027 às 17h do dia 04/02/2027"),
    pz("Prova Objetiva", "04/04/2027", "Prova Objetiva 04/04/2027"),
  ] });
  assert.deepEqual(result.prazos.map((i) => i.rotulo), ["Período de Inscrição", "Prova Objetiva"]);
  assert.doesNotMatch(JSON.stringify([result.prazos, result.trechos_literais]), /03\/02\/2027/);
  assert.match(result.lacunas.join(" "), /calendário/);
});

test("data na coluna da esquerda: evento não recebe a data da linha seguinte", async () => {
  const text = `PREFEITURA DE TESTE\nEDITAL Nº 1/2027\nDATA\n\n18/01/2027\n\nInscrição\n\n08/03/2027\n\nProva Objetiva\n\n04/04/2027\n\nResultado final`;
  const result = await analyze(text, { ...EMPTY, prazos: [pz("Inscrição", "08/03/2027", "Inscrição 08/03/2027"), pz("Prova Objetiva", "04/04/2027", "Prova Objetiva 04/04/2027")] });
  assert.deepEqual(result.prazos, []);
  assert.deepEqual(result.trechos_literais, []);
});

test("restrição na linha de baixo continua governando, mesmo perto de tabela", async () => {
  const text = "PREFEITURA DE TESTE\nEDITAL Nº 1/2027\nTaxa gratuita.\nSomente para doadores de sangue\n04/04/2027\nProva Objetiva\n04/04/2027";
  const result = await analyze(text, head("taxa_inscricao", "gratuita", "Taxa gratuita."));
  assert.equal(result.taxa_inscricao, null);
  assert.match(shown(result, "taxa_inscricao") ?? "doadores", /doadores/);
});

test("órgão: quem torna público o concurso, no preâmbulo", async () => {
  const quote = "A Prefeitura Municipal de Imperatriz – MA, por meio da Secretaria Municipal de Administração e Modernização – SEAMO";
  assert.equal((await analyze(GMI, head("orgao", "Prefeitura Municipal de Imperatriz – MA", quote))).orgao, "Prefeitura Municipal de Imperatriz – MA");
  assert.equal((await analyze(GMI, head("orgao", "Prefeitura Municipal de Imperatriz", quote))).orgao, "Prefeitura Municipal de Imperatriz");
});

test("órgão: linha inteira do cabeçalho, sozinha ou em conjunto", async () => {
  for (const value of [
    "Polícia Civil do Estado do Tocantins", "Polícia Civil do Estado do Tocantins (PCTO)",
    "Secretaria da Segurança Pública do Estado do Tocantins (SSP/TO)",
    "Secretaria da Administração do Estado do Tocantins (SECAD/TO), Secretaria da Segurança Pública do Estado do Tocantins (SSP/TO) e Polícia Civil do Estado do Tocantins (PCTO)",
  ]) assert.equal((await analyze(PCTO, head("orgao", value))).orgao, value);
});

test("órgão: banca, pedaço de linha e nome trocado não passam", async () => {
  for (const [text, value] of [
    [GMI, "Fundação Sousândrade de Apoio ao Desenvolvimento da UFMA"],
    [PCTO, "Centro Brasileiro de Pesquisa em Avaliação e Seleção e de Promoção de Eventos"],
    [PCTO, "Polícia Civil do Estado do Maranhão"],
    [PCTO, "Secretaria da Administração"],
    [`FUNDAÇÃO CARLOS CHAGAS\nEDITAL Nº 1/2027\nO concurso será executado pela Fundação Carlos Chagas.\nProva objetiva: 04/04/2027.`, "Fundação Carlos Chagas"],
    [`PREFEITURA DE OLINDA\nEDITAL Nº 1/2027\nA Prefeitura de Recife não torna pública esta seleção.\nProva objetiva: 04/04/2027.`, "Prefeitura de Recife"],
  ]) assert.equal((await analyze(text, head("orgao", value))).orgao ?? null, null, value);
});

test("quadro: valor sem rótulo na linha vem com o cabeçalho do quadro, nunca seco", async () => {
  const pay = await analyze(GMI, head("remuneracao", "R$ 2.833,21", "R$ 2.833,21***"));
  assert.equal(pay.remuneracao, null);
  assert.match(pay.manchetes.remuneracao.texto_literal, /VENCIMENTO.*Guarda Municipal Ensino Médio R\$ 2\.833,21\*\*\*/);
  assert.equal(pay.manchetes.remuneracao.quadro, true);
  const jobs = await analyze(GMI, head("vagas", "30 vagas imediatas e 50 de cadastro reserva", "22 2 36 4"));
  assert.equal(jobs.vagas, null);
  assert.match(jobs.manchetes.vagas.texto_literal, /VAGAS IMEDIATAS CADASTRO RESERVA AMPLA PcD AMPLA PcD .*22 2 36 4$/);
  const pcto = await analyze(PCTO, head("vagas", "323 vagas", "226 33 323"));
  assert.match(pcto.manchetes.vagas.texto_literal, /Total de.*vagas.*226 33 323$/s);
});

test("quadro: número solto sem cabeçalho do assunto continua fora", async () => {
  const text = `PREFEITURA DE TESTE\nEDITAL Nº 1/2027\nA multa contratual é tratada no item 9 deste edital, que vale para todos.\nCÓDIGO\n\nVALOR\n\nR$ 500,00`;
  const result = await analyze(text, head("remuneracao", "R$ 500,00", "R$ 500,00"));
  assert.equal(shown(result, "remuneracao"), null);
});

test("calendário: evento de uma palavra só também recebe a data dele", async () => {
  const text = `PREFEITURA DE TESTE\nEDITAL Nº 1/2027\nEVENTO\n\nDATA\n\nInscrições\n\n08/03/2027\n\nProva Objetiva\n\n04/04/2027`;
  const result = await analyze(text, { ...EMPTY, prazos: [pz("Inscrições", "08/03/2027", "Inscrições 08/03/2027"), pz("Prova Objetiva", "04/04/2027", "Prova Objetiva 04/04/2027")] });
  assert.deepEqual(result.prazos.map((i) => i.data), ["08/03/2027", "04/04/2027"]);
});

test("calendário com data à esquerda: página, rodapé ou evento novo no meio não trocam o par", async () => {
  for (const middle of ["2", "www.banca.org.br", "Fase do TAF\n\n01/03/2027"]) {
    const text = `PREFEITURA DE TESTE\nEDITAL Nº 1/2027\nDATA\n\n18/01/2027\n\n${middle}\n\nInscrição\n\n08/03/2027\n\nProva Objetiva\n\n04/04/2027\n\nResultado final`;
    const result = await analyze(text, { ...EMPTY, prazos: [pz("Inscrição", "08/03/2027", "Inscrição 08/03/2027"), pz("Prova Objetiva", "04/04/2027", "Prova Objetiva 04/04/2027")] });
    assert.deepEqual([result.prazos, result.trechos_literais], [[], []], middle);
  }
});

test("calendário: ressalva logo abaixo da data não some", async () => {
  for (const [note, seen] of [["(data provável)", /provável/], ["Cancelada", /cancelada/i], ["*Sujeita a alteração", /alteração/]]) {
    const text = `PREFEITURA DE TESTE\nEDITAL Nº 1/2027\nEVENTO\n\nDATA\n\nProva Objetiva\n\n04/04/2027\n\n${note}`;
    const result = await analyze(text, { ...EMPTY, prazos: [pz("Prova Objetiva", "04/04/2027", "Prova Objetiva 04/04/2027")] });
    for (const row of [...result.prazos.map((i) => i.fonte_trecho), ...result.trechos_literais.map((i) => i.texto)]) assert.match(row, seen, note);
  }
});

test("calendário do concurso anterior não vira prazo", async () => {
  const text = `PREFEITURA DE TESTE\nEDITAL Nº 1/2027\nCRONOGRAMA DO CONCURSO ANTERIOR\n\nInscrição\n\n08/03/2026\n\nProva Objetiva\n\n04/04/2026`;
  const result = await analyze(text, { ...EMPTY, prazos: [pz("Prova Objetiva", "04/04/2026", "Prova Objetiva 04/04/2026"), pz("Inscrição", "08/03/2026", "Inscrição 08/03/2026")] });
  assert.deepEqual([result.prazos, result.trechos_literais], [[], []]);
});

test("órgão: fundação no topo junto de outro órgão não é dada como quem contrata", async () => {
  const text = "FUNDAÇÃO CARLOS CHAGAS\nTRIBUNAL DE JUSTIÇA DO MARANHÃO\nEDITAL Nº 1/2027\nProva objetiva: 04/04/2027.";
  assert.equal((await analyze(text, head("orgao", "Fundação Carlos Chagas"))).orgao ?? null, null);
  assert.equal((await analyze(text, head("orgao", "Tribunal de Justiça do Maranhão"))).orgao, "Tribunal de Justiça do Maranhão");
});

test("quadro: ressalva abaixo da célula aparece junto ou derruba o valor", async () => {
  for (const note of ["(revogado)", "(valor anual)", "*sem reajuste"]) {
    const text = `PREFEITURA DE TESTE\nEDITAL Nº 1/2027\nCARGO\n\nVENCIMENTO\n\nGuarda\n\nR$ 2.000,00\n\n${note}`;
    const literal = shown(await analyze(text, head("remuneracao", "R$ 2.000,00")), "remuneracao");
    assert.ok(literal === null || literal.includes(note), `${note}: ${literal}`);
  }
});

test("fonte do cargo: modelo de formulário com lacunas só na falta de frase melhor", async () => {
  const form = "Atesto que o(a) Sr(a.) ____________, CPF nº. ________, cumpre as exigências do Edital nº 1/2027 para o cargo de Guarda Municipal.";
  const text = `PREFEITURA DE TESTE\nEDITAL Nº 1/2027\nMODELO DO ATESTADO\n${form}\nA carga horária para o cargo de Guarda Municipal será de 42 horas semanais.`;
  const result = await analyze(text, head("cargo", "Guarda Municipal", "cargo de Guarda Municipal"));
  assert.equal(result.cargo, "Guarda Municipal");
  assert.doesNotMatch(result.manchetes.cargo.fonte_trecho, /___/);
});
