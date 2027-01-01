/*
  Texto de exemplo identificado e o seu resultado PREPARADO.

  - O texto é montado só com dados já conferidos da GMI Imperatriz (data.js).
    Não é cópia integral do edital oficial, e a interface diz isso.
  - O resultado preparado tem o mesmo formato da API. tests/exemplo.test.mjs
    passa cada afirmação dele pelo validador real do Worker: se uma frase de
    fonte deixar de sustentar a afirmação, o teste quebra.
  - Nada aqui é apresentado como resposta ao vivo do Gemini.
*/
(function (root) {
  "use strict";

  const text = [
    "Texto de exemplo preparado a partir dos dados conferidos da GMI Imperatriz (não é cópia integral do edital oficial).",
    "Cargo: Guarda Municipal.",
    "Vagas: 30 imediatas e 50 de cadastro reserva.",
    "Vencimento-base: R$ 2.833,21.",
    "Escolaridade: ensino médio completo.",
    "Taxa de inscrição: R$ 110,00.",
    "Inscrições: 18/01/2027 a 08/03/2027.",
    "Pagamento da taxa: 18/01/2027 a 09/03/2027.",
    "Prova objetiva: 04/04/2027.",
    "Teste de Aptidão Física (TAF): 06/05/2027 a 09/05/2027.",
    "Idade mínima: 18 anos completos até a data da posse.",
  ].join("\n");

  const item = (fields, fonte_trecho) => ({ ...fields, fonte_trecho, pagina: null });
  const literal = (fonte_trecho) => ({ texto_literal: fonte_trecho, fonte_trecho });
  const sourced = (fonte_trecho) => ({ texto_literal: null, fonte_trecho });

  const analysis = {
    encontrado: true,
    orgao: null,
    cargo: "Guarda Municipal",
    vagas: null,
    remuneracao: null,
    taxa_inscricao: "R$ 110,00",
    escolaridade: "Ensino médio completo",
    cnh: null,
    manchetes: {
      cargo: sourced("Cargo: Guarda Municipal."),
      vagas: literal("Vagas: 30 imediatas e 50 de cadastro reserva."),
      remuneracao: literal("Vencimento-base: R$ 2.833,21."),
      taxa_inscricao: sourced("Taxa de inscrição: R$ 110,00."),
      escolaridade: sourced("Escolaridade: ensino médio completo."),
    },
    resumo_simples:
      "Concurso para Guarda Municipal com ensino médio completo. A inscrição custa R$ 110,00 e vai até 08/03/2027; a prova é em 04/04/2027.",
    prazos: [
      item({ rotulo: "Inscrições", data: "18/01/2027 a 08/03/2027" }, "Inscrições: 18/01/2027 a 08/03/2027."),
      item({ rotulo: "Pagamento da taxa", data: "18/01/2027 a 09/03/2027" }, "Pagamento da taxa: 18/01/2027 a 09/03/2027."),
      item({ rotulo: "Prova objetiva", data: "04/04/2027" }, "Prova objetiva: 04/04/2027."),
      item({ rotulo: "TAF", data: "06/05/2027 a 09/05/2027" }, "Teste de Aptidão Física (TAF): 06/05/2027 a 09/05/2027."),
    ],
    requisitos: [
      item({ texto: "Ensino médio completo" }, "Escolaridade: ensino médio completo."),
    ],
    documentos: [],
    checklist: [],
    trechos_literais: [
      { secao: "requisitos", tema: "Idade", texto: "Idade mínima: 18 anos completos até a data da posse.", pagina: null },
    ],
    alertas: [],
    lacunas: [
      "O texto de exemplo não traz documentos para a posse.",
      "O texto de exemplo não diz se há isenção da taxa.",
    ],
  };

  /* Usadas só quando o Gemini ao vivo não responde; sempre rotuladas. */
  const answers = {
    "quanto custa a inscricao?": {
      encontrado: true,
      resposta: "A taxa de inscrição é de R$ 110,00.",
      fonte_trecho: "Taxa de inscrição: R$ 110,00.",
      pagina: null,
      lacunas: [],
      proximo_passo: "Confirme isenção e data-limite de pagamento no edital oficial.",
    },
    "quando e a prova objetiva?": {
      encontrado: true,
      resposta: "A prova objetiva é em 04/04/2027.",
      fonte_trecho: "Prova objetiva: 04/04/2027.",
      pagina: null,
      lacunas: [],
      proximo_passo: "Confira o local de prova no edital oficial.",
    },
    "qual e a cor do uniforme?": {
      encontrado: false,
      resposta: "O texto de exemplo não fala do uniforme. Não vou inventar.",
      fonte_trecho: null,
      pagina: null,
      lacunas: [],
      proximo_passo: "Confira o edital oficial completo.",
    },
  };

  const sourceUrl = "https://1394.sousandrade.org.br/publicacoes/1/arquivo";
  root.EDITAL_VIVO_EXEMPLO = { text, analysis, answers, sourceUrl };
  if (typeof module !== "undefined" && module.exports) module.exports = root.EDITAL_VIVO_EXEMPLO;
})(typeof window !== "undefined" ? window : globalThis);
