/*
  Dados locais dos exemplos, conferidos em 31/12/2026 contra os editais
  oficiais de abertura (ver AUDITORIA-EDITAIS-P0.md). Não são uma cópia
  integral dos editais e não substituem retificações posteriores.
  Campo não confirmado vira "lacuna" na interface, nunca chute.

  Datas têm `type` explícito (inscricao/pagamento/prova/taf/resultado):
  o significado nunca vem da posição na lista. Em especial, o TAF da GMI
  (06 a 09/05/2027) não é a prova objetiva (04/04/2027).

  Perguntas do exemplo (P0-4, rota preferida): `exampleExcerpts` guarda
  trechos curtos e literais do edital oficial, com página/item, para a
  pergunta do exemplo responder a partir de texto oficial versionado —
  não de resumo local apresentado como citação. Enquanto a interface não
  usar esses trechos, vale a rota mínima honesta: resposta a partir dos
  dados locais registrados em 31/12/2026.
*/
(function (root) {
  "use strict";

  const contests = [
    {
      id: "gmi",
      shortName: "GMI Imperatriz",
      title: "Guarda Municipal de Imperatriz",
      role: "Guarda Municipal (cód. 201) e Guarda Municipal – Feminino (cód. 202)",
      board: "FSADU",
      notice: "Edital nº 001 de 28/12/2026",
      location: "Imperatriz/MA",
      summary:
        "Concurso municipal para Guarda Municipal, com ensino médio, 30 vagas imediatas e 50 de cadastro reserva. A prova objetiva está prevista para 4 de abril de 2027, em Imperatriz; o TAF, para 6 a 9 de maio de 2027.",
      vacancies: "30 + 50 CR",
      vacanciesNote:
        "cód. 201: 22 ampla + 2 PcD imediatas e 36 + 4 CR; cód. 202 (feminino): 5 + 1 imediatas e 9 + 1 CR",
      salary: "R$ 2.833,21",
      salaryNote:
        "vencimento-base; o Anexo I prevê adicional por risco de morte de 100% sobre a base (R$ 5.666,42 brutos somando os dois, antes de gratificação noturna e descontos), jornada de até 42h semanais",
      fee: "R$ 110,00",
      education: "Ensino médio",
      educationLevel: "medio",
      // Conferido: Anexo I (requisito = Ensino Médio) e Capítulo 17
      // (investidura) não listam CNH. A CNH só aparece como documento de
      // identificação aceito. "none" = sem exigência registrada no edital
      // de abertura; retificação pode mudar.
      licenseRequirement: "none",
      licenseNote:
        "Sem exigência de CNH no edital de abertura (Anexo I e Capítulo 17); acompanhar retificações.",
      verifiedAt: "31/12/2026",
      dates: [
        {
          type: "inscricao",
          label: "Inscrições",
          display: "18/01 a 08/03/2027",
          start: "2027-01-18",
          end: "2027-03-08",
          detail:
            "Das 10h de 18/01 às 17h de 08/03. O edital (Cap. 1, item 5) manda seguir o horário em vigor no Maranhão.",
          sourceRef: "Edital nº 001/2026, p. 1, Cap. 1, item 4 (calendário) e p. 2, item 5",
        },
        {
          type: "pagamento",
          label: "Pagamento da taxa",
          display: "18/01 a 09/03/2027",
          start: "2027-01-18",
          end: "2027-03-09",
          detail: "Período de pagamento do valor de inscrição de R$ 110,00, por boleto.",
          sourceRef: "Edital nº 001/2026, p. 1, Cap. 1, item 4 (calendário)",
        },
        {
          type: "prova",
          label: "Prova objetiva",
          display: "04/04/2027",
          start: "2027-04-04",
          end: "2027-04-04",
          detail:
            "Prevista para Imperatriz/MA (outra cidade só se faltar local adequado), com duração de 4 horas. Não confundir com o TAF de maio.",
          sourceRef:
            "Edital nº 001/2026, p. 1, Cap. 1, item 4; p. 2, itens 7–8; p. 9, Cap. 7, item 2",
        },
        {
          type: "taf",
          label: "TAF",
          display: "06 a 09/05/2027",
          start: "2027-05-06",
          end: "2027-05-09",
          detail:
            "Teste de Aptidão Física conforme edital de convocação (convocação até 03/05/2027); no mesmo período, exames médicos, avaliação psicológica e entrega de documentos da investigação social.",
          sourceRef: "Edital nº 001/2026, p. 2, Cap. 1, item 4 (calendário)",
        },
        {
          type: "resultado",
          label: "Resultado final após fase recursal",
          display: "até 20/07/2027",
          start: null,
          end: "2027-07-20",
          detail: "Data-limite do calendário do edital; pode mudar por retificação.",
          sourceRef: "Edital nº 001/2026, p. 2, Cap. 1, item 4 (calendário)",
        },
      ],
      requirements: [
        "Ensino médio, com certificado/diploma apresentado na posse (Anexo I e Cap. 17).",
        "Idade mínima de 18 anos completos até a data da posse (Cap. 17, item 1, b).",
        "Sem exigência de CNH registrada no edital de abertura; acompanhar retificações.",
        "Etapas: prova objetiva, TAF, exames médicos, avaliação psicológica e investigação social (Cap. 6, item 1).",
        "Acompanhar inscrição, convocações e retificações pela página oficial do certame na FSADU.",
      ],
      gaps: [
        "O valor da gratificação por atividade noturna não é informado no Anexo I; só o adicional de risco de morte (100% da base) tem percentual no edital.",
        "O calendário do edital traz duas datas que parecem erro de digitação (recurso das inscrições indeferidas em 17–18/02, antes da divulgação de 16/03; recurso do TAF de 02/06 a 03/07). Elas não são exibidas aqui; aguardar retificação oficial.",
        "Local e horário exatos da prova e do TAF dependem do documento de confirmação e do edital de convocação.",
      ],
      sources: [
        {
          label: "FSADU — página oficial do certame (edital, inscrições e retificações)",
          url: "https://1394.sousandrade.org.br/",
        },
        {
          label: "FSADU — central de concursos",
          url: "https://www.fsaduconcursos.org.br/c/central/",
        },
        {
          label: "Prefeitura de Imperatriz",
          url: "https://imperatriz.ma.gov.br",
        },
      ],
      fieldSources: {
        vacancies: "Edital nº 001/2026, p. 20, Anexo I (cód. 201 e 202)",
        salary: "Edital nº 001/2026, p. 20, Anexo I e nota ***",
        fee: "Edital nº 001/2026, p. 2, Cap. 1, item 6",
        education: "Edital nº 001/2026, p. 20, Anexo I",
        licenseRequirement: "Edital nº 001/2026, p. 20, Anexo I; p. 15, Cap. 17 (sem CNH)",
        dates: "Edital nº 001/2026, pp. 1–2, Cap. 1, item 4 (calendário)",
      },
      exampleRoute: "trechos-oficiais-versionados",
      exampleExcerpts: [
        {
          question: "Quanto custa a inscrição?",
          excerpt: "Valor de Inscrição: R$ 110,00",
          sourceRef: "Edital nº 001/2026, p. 2, Cap. 1, item 6",
        },
        {
          question: "Quando são as inscrições e a prova?",
          excerpt: "Período de pagamento do Valor de Inscrição 18/01/2027 a 09/03/2027",
          sourceRef: "Edital nº 001/2026, p. 1, Cap. 1, item 4 (calendário)",
        },
        {
          question: "Qual é o salário?",
          excerpt:
            "adicional por Risco de Morte, que corresponde a 100% sobre o valor do vencimento-base",
          sourceRef: "Edital nº 001/2026, p. 20, Anexo I, nota ***",
        },
        {
          question: "Preciso de CNH?",
          excerpt: "ter idade mínima de 18 (dezoito) anos completos até a data da posse",
          sourceRef:
            "Edital nº 001/2026, p. 15, Cap. 17, item 1, b (lista de investidura sem CNH)",
        },
      ],
      faq: [
        {
          question: "Posso fazer com ensino médio?",
          answer:
            "Sim. O requisito do Anexo I é ensino médio, com certificado/diploma na posse, e idade mínima de 18 anos até a posse.",
        },
        {
          question: "Quanto custa a inscrição?",
          answer:
            "A taxa é R$ 110,00, com pagamento de 18/01 a 09/03/2027 (Cap. 1, itens 4 e 6 do edital).",
        },
        {
          question: "Quando são as inscrições e a prova?",
          answer:
            "Inscrições de 18/01/2027, às 10h, até 08/03/2027, às 17h, no horário do Maranhão. A prova objetiva está prevista para 04/04/2027, em Imperatriz. O TAF é depois: 06 a 09/05/2027.",
        },
        {
          question: "Preciso de CNH?",
          answer:
            "No edital de abertura, não: o Anexo I pede ensino médio e o Capítulo 17, de investidura, não lista CNH (ela só aparece como documento de identificação aceito). Conferido em 31/12/2026; acompanhe retificações na FSADU.",
        },
        {
          question: "Qual é o salário?",
          answer:
            "O vencimento-base é R$ 2.833,21 e o Anexo I prevê adicional por risco de morte de 100% sobre a base: somando os dois, R$ 5.666,42 brutos, antes da gratificação noturna (valor não informado) e dos descontos. Jornada de até 42h semanais.",
        },
        {
          question: "Quantas vagas são?",
          answer:
            "30 imediatas e 50 de cadastro reserva: cód. 201 com 22 ampla + 2 PcD imediatas (36 + 4 CR) e cód. 202, feminino, com 5 + 1 imediatas (9 + 1 CR).",
        },
      ],
    },
    {
      id: "pcto",
      shortName: "PC-TO",
      title: "Polícia Civil do Tocantins",
      role: "Oficial Investigador de Polícia Civil",
      board: "Cebraspe",
      notice: "Edital nº 1 – PCTO – Oficial Investigador de Polícia Civil, de 17/12/2026",
      location: "Araguaína, Gurupi e Palmas/TO",
      summary:
        "Concurso estadual para Oficial Investigador de Polícia Civil, com 323 vagas, graduação em qualquer área e CNH categoria B na posse. Provas objetiva e discursiva previstas para 25 de abril de 2027.",
      vacancies: "323",
      vacanciesNote: "226 ampla, 33 PcD, 32 negros, 16 indígenas e 16 quilombolas",
      salary: "R$ 7.917,97",
      salaryNote: "remuneração do edital; jornada de 40h semanais",
      fee: "R$ 220,00",
      education: "Superior, qualquer área",
      educationLevel: "superior",
      licenseRequirement: "b",
      licenseNote: "CNH categoria B, comprovada na posse (item 2 do edital).",
      verifiedAt: "31/12/2026",
      dates: [
        {
          type: "inscricao",
          label: "Inscrições",
          display: "11/01 a 01/02/2027",
          start: "2027-01-11",
          end: "2027-02-01",
          detail:
            "Das 10h de 11/01 às 18h de 01/02, horário oficial de Brasília/DF (inclui pedido de isenção).",
          sourceRef: "Edital nº 1 – PCTO, p. 64, Anexo I (cronograma previsto)",
        },
        {
          type: "pagamento",
          label: "Pagamento da taxa",
          display: "até 26/02/2027",
          start: null,
          end: "2027-02-26",
          detail: "Data final para pagamento dos R$ 220,00.",
          sourceRef: "Edital nº 1 – PCTO, p. 64, Anexo I; taxa no item 6.1, p. 13",
        },
        {
          type: "prova",
          label: "Provas objetiva e discursiva",
          display: "25/04/2027",
          start: "2027-04-25",
          end: "2027-04-25",
          detail:
            "Manhã, duração de 4h30, em Araguaína, Gurupi ou Palmas/TO. Data prevista no cronograma; pode mudar por edital.",
          sourceRef: "Edital nº 1 – PCTO, p. 64, Anexo I; itens 1.3 e 7.2, pp. 1 e 23",
        },
        {
          type: "resultado",
          label: "Resultado final da objetiva e provisório da discursiva",
          display: "24/05/2027",
          start: null,
          end: "2027-05-24",
          detail:
            "Divulgação prevista no cronograma. As datas seguintes (exames, TAF, psicológico, investigação social e curso de formação) ainda não estão no cronograma.",
          sourceRef: "Edital nº 1 – PCTO, pp. 64–65, Anexo I e nota **",
        },
      ],
      requirements: [
        "Diploma de graduação em qualquer área, reconhecido pelo MEC, comprovado na posse (item 2).",
        "CNH categoria B, comprovada na posse (item 2).",
        "Idade mínima de 18 anos completos na data da posse (item 3.7).",
        "Prova objetiva de 80 questões de múltipla escolha, valendo 80 pontos; erro ou branco vale 0, sem desconto, e nota abaixo de 40 elimina (itens 7.1, 8.1 e 8.11.2–8.11.4).",
        "Prova discursiva (redação de até 15 linhas) valendo 20 pontos, com mínimo de 10 para aprovação (itens 9.1 e 9.7.6).",
        "Depois das provas: exames médicos, TAF, avaliação psicológica, investigação social e curso de formação (item 1.2).",
      ],
      gaps: [
        "O cronograma do Anexo I vai só até 24/05/2027: TAF, exames médicos, avaliação psicológica, investigação social e curso de formação ainda não têm data no edital de abertura (nota ** do Anexo I).",
        "Unidades de lotação inicial serão definidas depois, por ato convocatório (item 4.2).",
        "Regras detalhadas de cotas, documentos e critérios de cada fase precisam ser lidos no edital completo do Cebraspe.",
      ],
      sources: [
        {
          label: "Cebraspe — Edital nº 1 PC-TO Oficial Investigador (PDF oficial)",
          url: "https://cdn.cebraspe.org.br/concursos/pc_to_26_oficial/arquivos/9AA639E159051A4D037572AAB72400EC68C7C5BBDA6A371FFE7E92A2FFC723B6.pdf",
        },
        {
          label: "Cebraspe — página do concurso PC-TO Oficial Investigador",
          url: "https://www.cebraspe.org.br/concursos/pc_to_26_oficial",
        },
      ],
      fieldSources: {
        vacancies: "Edital nº 1 – PCTO, item 4.1, pp. 2–3",
        salary: "Edital nº 1 – PCTO, item 2, p. 2",
        fee: "Edital nº 1 – PCTO, item 6.1, p. 13",
        education: "Edital nº 1 – PCTO, item 2, p. 2",
        licenseRequirement: "Edital nº 1 – PCTO, item 2, p. 2 (CNH B na posse)",
        dates: "Edital nº 1 – PCTO, Anexo I, pp. 64–65",
      },
      exampleRoute: "trechos-oficiais-versionados",
      exampleExcerpts: [
        {
          question: "Preciso de CNH?",
          excerpt: "Carteira Nacional de Habilitação (categoria “B”), a serem comprovados por ocasião da posse",
          sourceRef: "Edital nº 1 – PCTO, item 2, p. 2",
        },
        {
          question: "Qual é o salário?",
          excerpt: "REMUNERAÇÃO: R$ 7.917,97.",
          sourceRef: "Edital nº 1 – PCTO, item 2, p. 2",
        },
        {
          question: "Quanto custa a inscrição?",
          excerpt: "6.1 TAXA: R$ 220,00.",
          sourceRef: "Edital nº 1 – PCTO, item 6.1, p. 13",
        },
        {
          question: "Quando e onde é a prova?",
          excerpt: "Aplicação das provas objetiva e discursiva 25/4/2027",
          sourceRef: "Edital nº 1 – PCTO, Anexo I, p. 64",
        },
      ],
      faq: [
        {
          question: "Posso fazer com ensino médio?",
          answer:
            "Não. Para Oficial Investigador de Polícia Civil da PC-TO, o item 2 do edital pede diploma de graduação em qualquer área, comprovado na posse.",
        },
        {
          question: "Preciso de CNH?",
          answer:
            "Sim. O item 2 do edital exige CNH categoria B, comprovada na posse. Se ainda não tiver, o plano precisa incluir tirar a CNH antes da posse.",
        },
        {
          question: "Quanto custa a inscrição?",
          answer: "A taxa é R$ 220,00 (item 6.1), com pagamento até 26/02/2027 (Anexo I).",
        },
        {
          question: "Quando e onde é a prova?",
          answer:
            "As provas objetiva e discursiva estão previstas para a manhã de 25/04/2027, com 4h30 de duração, em Araguaína, Gurupi ou Palmas/TO (itens 1.3 e 7.2; Anexo I).",
        },
        {
          question: "Quantas vagas são?",
          answer:
            "São 323 vagas (item 4.1): 226 de ampla concorrência, 33 para PcD, 32 para negros, 16 para indígenas e 16 para quilombolas.",
        },
        {
          question: "Quando é o TAF?",
          answer:
            "Isso é uma lacuna do edital de abertura: o cronograma do Anexo I vai até 24/05/2027 e as datas do TAF e das fases seguintes serão informadas em editais subsequentes. Não vou chutar uma data.",
        },
      ],
    },
  ];

  root.EDITAL_VIVO_DATA = { contests, updatedAt: "31/12/2026" };
  if (typeof module !== "undefined" && module.exports) {
    module.exports = root.EDITAL_VIVO_DATA;
  }
})(typeof window !== "undefined" ? window : globalThis);
