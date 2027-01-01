/*
  Lógica pura e fallback local do Edital Vivo. Sem rede e sem chave.
  A chamada real ao Gemini fica no Cloudflare Worker; veja worker/worker.js.
*/
(function (root) {
  "use strict";

  const educationRank = { fundamental: 1, medio: 2, superior: 3 };
  const educationLabel = {
    fundamental: "ensino fundamental",
    medio: "ensino médio",
    superior: "ensino superior",
  };

  function normalize(text) {
    return String(text || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
  }

  function hasLicenseB(license) {
    return license === "b" || license === "ab";
  }

  /*
    Datas por TIPO, nunca por posição na lista.
    Se data.js trouxer type/tipo explícito (ex.: "inscricao", "pagamento",
    "prova", "taf"), ele manda. Sem tipo, o fallback lê o rótulo — e nunca
    chama TAF/teste físico de prova, nem usa dates[0]/dates.at(-1).
  */
  const DATE_TYPE_ALIASES = {
    inscricao: ["inscricao", "inscricoes", "inscription", "registration"],
    pagamento: ["pagamento", "taxa", "payment", "fee"],
    prova: ["prova", "prova_objetiva", "objetiva", "provas", "exam", "test"],
    taf: ["taf", "aptidao_fisica", "teste_fisico"],
    resultado: ["resultado", "result"],
  };

  function dateTypeOf(date) {
    const raw = normalize(date?.type || date?.tipo || "").replace(/[\s-]+/g, "_");
    if (!raw) return null;
    for (const [canonical, aliases] of Object.entries(DATE_TYPE_ALIASES)) {
      if (aliases.includes(raw)) return canonical;
    }
    return raw;
  }

  function findDateByType(contest, wanted) {
    const dates = Array.isArray(contest?.dates) ? contest.dates : [];
    const byType = dates.find((date) => dateTypeOf(date) === wanted);
    if (byType) return byType;
    // Fallback seguro por rótulo, só para datas sem tipo explícito.
    return (
      dates.find((date) => {
        if (dateTypeOf(date)) return false; // tipo explícito diferente: não é esta
        const label = normalize(date.label);
        if (wanted === "inscricao") return /inscri/.test(label);
        if (wanted === "pagamento") return /pagamento|vencimento.*taxa/.test(label);
        if (wanted === "prova")
          return /prova/.test(label) && !/taf|aptidao|fisic/.test(label);
        if (wanted === "taf") return /taf|aptidao fisica/.test(label);
        if (wanted === "resultado") return /resultado/.test(label);
        return false;
      }) || null
    );
  }

  function evaluateProfile(contest, profile) {
    const educationOk =
      educationRank[profile.education] >= educationRank[contest.educationLevel];

    if (!educationOk) {
      return {
        status: "blocked",
        title: "Pela escolaridade, não dá neste edital.",
        message: `Você informou ${educationLabel[profile.education]}, mas o requisito registrado é ${contest.education.toLowerCase()}.`,
      };
    }

    if (contest.licenseRequirement === "b" && !hasLicenseB(profile.license)) {
      return {
        status: "warning",
        title: "Dá para mirar, mas falta a CNH B.",
        message:
          "Sua escolaridade atende. Como a CNH B é exigida na posse, coloque a habilitação no plano e confirme o momento exato no edital.",
      };
    }

    if (!contest.licenseRequirement) {
      return {
        status: "warning",
        title: "Escolaridade ok; CNH é lacuna da demo.",
        message:
          "Você atende à escolaridade registrada. A exigência de CNH não está nos dados locais, então confira no edital oficial antes de fechar a decisão.",
      };
    }

    if (contest.licenseRequirement === "none") {
      return {
        status: "ok",
        title: "Você atende aos requisitos principais registrados.",
        message:
          "Escolaridade atende e o edital de abertura conferido não exige CNH. Ainda confira documentos, cotas e retificações na fonte oficial.",
      };
    }

    return {
      status: "ok",
      title: "Você atende aos requisitos principais registrados.",
      message:
        "Escolaridade e CNH estão compatíveis com os dados locais. Ainda confira documentos, cotas e retificações na fonte oficial.",
    };
  }

  function buildChecklist(contest, profile) {
    const verdict = evaluateProfile(contest, profile);
    const items = [
      {
        id: "fonte",
        title: "Abrir a fonte oficial e salvar o edital",
        detail: "Guarde o PDF/link e acompanhe retificações. O resumo não substitui o documento.",
        tag: "comece aqui",
      },
      {
        id: "escolaridade",
        title:
          verdict.status === "blocked"
            ? "Confirmar se existe outro cargo compatível"
            : "Separar comprovante de escolaridade",
        detail:
          verdict.status === "blocked"
            ? `Este cargo pede ${contest.education.toLowerCase()}. Não pague a taxa antes de confirmar uma opção válida.`
            : `Deixe diploma/certificado e documento de identidade fáceis de encontrar.`,
        tag: verdict.status === "blocked" ? "atenção" : "documentos",
        urgent: verdict.status === "blocked",
      },
    ];

    if (contest.licenseRequirement === "b") {
      items.push({
        id: "cnh",
        title: hasLicenseB(profile.license)
          ? "Conferir validade da CNH categoria B"
          : "Planejar a CNH categoria B",
        detail: hasLicenseB(profile.license)
          ? "Veja vencimento e se os dados estão atualizados."
          : "A exigência registrada é na posse. Pesquise prazos da autoescola e confirme a regra no edital.",
        tag: hasLicenseB(profile.license) ? "documentos" : "urgente",
        urgent: !hasLicenseB(profile.license),
      });
    } else if (contest.licenseRequirement === "none") {
      items.push({
        id: "cnh-nao-exigida",
        title: "CNH não exigida no edital de abertura",
        detail: contest.licenseNote || "Conferido no edital de abertura; acompanhe retificações.",
        tag: "conferido",
      });
    } else {
      items.push({
        id: "cnh-lacuna",
        title: "Confirmar se o edital exige CNH",
        detail: "Essa informação não está nos dados locais da demo. Marque a página/item do edital quando confirmar.",
        tag: "lacuna",
        urgent: true,
      });
    }

    const inscricao = findDateByType(contest, "inscricao");
    const pagamento = findDateByType(contest, "pagamento");
    const prova = findDateByType(contest, "prova");
    items.push(
      {
        id: "inscricao",
        title: inscricao
          ? `Fazer a inscrição: ${inscricao.display}`
          : "Confirmar o período de inscrição no edital",
        detail: inscricao
          ? inscricao.detail
          : "Período de inscrição não registrado nos dados locais. Não chute: confira na fonte oficial.",
        tag: "prazo",
        urgent: true,
      },
      {
        id: "taxa",
        title: `Pagar a taxa de ${contest.fee}`,
        detail: pagamento
          ? `Pagamento registrado: ${pagamento.display}. Guarde o comprovante.`
          : "Confira a data-limite de pagamento no edital/boleto. Guarde o comprovante.",
        tag: "dinheiro",
        urgent: true,
      },
      {
        id: "prova",
        title: prova
          ? `Preparar logística da prova: ${prova.display}`
          : "Confirmar a data da prova no edital",
        detail: prova
          ? `${contest.location}. Planeje transporte, documento com foto e chegada com antecedência.`
          : "Data da prova não registrada nos dados locais (TAF não é prova). Confira na fonte oficial.",
        tag: "prova",
      },
      {
        id: "retificacoes",
        title: "Revisar retificações toda semana",
        detail: "Prazo, local e regra podem mudar. A fonte oficial manda.",
        tag: "hábito",
      }
    );

    return items;
  }

  /*
    Fallback local CONSERVADOR: só responde quando a pergunta casa uma
    intenção conhecida E os requisitos dessa intenção (ex.: escolaridade
    informada comparada ao requisito; "quanto custa" só é taxa quando o
    objeto é inscrição/taxa/concurso ou nenhum objeto é citado).
    Palavra solta em comum com uma FAQ não basta: fora disso, lacuna.
  */
  function answerQuestion(contest, question) {
    const q = normalize(question).trim();
    if (!q) {
      return "Escreva uma pergunta curta, por exemplo: “quanto custa?” ou “posso fazer com ensino médio?”";
    }
    const lacuna =
      "Isso não está nos dados locais deste protótipo, então eu não vou inventar. Confira na fonte oficial ou cole o trecho do edital na área de análise.";
    const sourceRef = (field) =>
      contest.fieldSources?.[field] ? ` (Fonte: ${contest.fieldSources[field]}.)` : "";

    /* Temas sem dado local: nunca cair numa FAQ por palavra em comum. */
    const unknownTopic =
      /uniforme|farda|cor d|transporte|passagem|hospedagem|alimentacao|apostila|material de estudo|curso preparatorio|conteudo programatico|materias|disciplinas|quantas questoes|numero de questoes|nota de corte|concorrencia|isencao|carteira de trabalho|endereco exato|local exato|laudo|exame medico.*custa|custa.*exame/.test(
        q
      );

    const parts = [];

    /* --- escolaridade / elegibilidade --- */
    const mentionedLevels = [];
    if (/ensino fundamental|fundamental completo|fundamental incompleto|so o fundamental|apenas o fundamental/.test(q))
      mentionedLevels.push("fundamental");
    if (/ensino medio|segundo grau/.test(q)) mentionedLevels.push("medio");
    if (/ensino superior|curso superior|graduacao|faculdade|bacharelado|licenciatura|diploma de graduacao/.test(q))
      mentionedLevels.push("superior");
    const negatedSuperior =
      /(nao tenho|sem|ainda nao).{0,24}(graduacao|ensino superior|faculdade)/.test(q);
    const onlyLevel = q.match(/(?:so|apenas|somente)\s+(?:o\s+)?(?:ensino\s+)?(fundamental|medio)/);
    let userLevel = null;
    if (onlyLevel) userLevel = onlyLevel[1];
    else if (mentionedLevels.length) {
      const affirmed = mentionedLevels.filter(
        (level) => !(level === "superior" && negatedSuperior)
      );
      if (affirmed.length)
        userLevel = affirmed.reduce((a, b) => (educationRank[a] >= educationRank[b] ? a : b));
    }
    const asksEligibility =
      /posso|consigo|da para|da pra|serve|aceita|e aceito|tenho|com ensino|so com|apenas com/.test(q);
    const asksEducationRequirement =
      /qual.*(escolaridade|formacao)|escolaridade (exigida|necessaria|pedida)|precisa de (qual|que) (escolaridade|formacao)|exige (graduacao|ensino|diploma)|preciso (ter|de) (graduacao|ensino|diploma|faculdade)/.test(
        q
      );
    if (userLevel && (asksEligibility || mentionedLevels.length)) {
      const required = contest.educationLevel;
      if (educationRank[userLevel] < educationRank[required]) {
        parts.push(
          `Não. Com ${educationLabel[userLevel]} não basta para este cargo: o requisito registrado é ${contest.education.toLowerCase()}${sourceRef("education")} Não pague a taxa contando com uma exceção que não está nos dados locais.`
        );
      } else {
        const cnhNote =
          contest.licenseRequirement === "b"
            ? " Mas ainda é exigida CNH categoria B na posse."
            : contest.licenseRequirement === "none"
              ? " O edital de abertura conferido não exige CNH."
              : " A exigência de CNH é lacuna dos dados locais.";
        parts.push(
          `Pela escolaridade, sim: ${educationLabel[userLevel]} atende ao requisito registrado (${contest.education.toLowerCase()}).${cnhNote} Confira os demais requisitos (idade, documentos, cotas) no edital oficial.${sourceRef("education")}`
        );
      }
    } else if (negatedSuperior && asksEligibility) {
      parts.push(
        contest.educationLevel === "superior"
          ? `Não sem graduação: o requisito registrado é ${contest.education.toLowerCase()}, comprovado na posse.${sourceRef("education")}`
          : `Graduação não é o requisito registrado aqui (${contest.education.toLowerCase()}); sem saber sua escolaridade, não afirmo que você pode — confira se atende a esse requisito.${sourceRef("education")}`
      );
    } else if (asksEducationRequirement) {
      parts.push(
        `Escolaridade registrada para este cargo: ${contest.education}.${sourceRef("education")}`
      );
    }

    /* --- CNH (carteira de trabalho não é CNH) --- */
    if (/cnh|habilitacao|carteira de motorista/.test(q) && !/carteira de trabalho/.test(q)) {
      if (contest.licenseRequirement === "b")
        parts.push(
          `Sim, precisa de CNH categoria B, comprovada na posse.${sourceRef("licenseRequirement")}`
        );
      else if (contest.licenseRequirement === "none")
        parts.push(
          `No edital de abertura conferido, não há exigência de CNH: a lista de investidura não lista CNH (ela só aparece como documento de identificação aceito). Acompanhe retificações.${sourceRef("licenseRequirement")}`
        );
      else
        parts.push(
          "A exigência de CNH não está nos dados locais deste protótipo, então eu não vou inventar. Confira no edital oficial."
        );
    }

    /* --- taxa: só quando o objeto é inscrição/taxa/concurso ou é genérico --- */
    const asksCost = /quanto custa|qual (o |e o )?(valor|preco)|valor da|preco da|taxa/.test(q);
    const costObjectIsFee =
      /inscric|taxa|concurso|participar|fazer (a prova|o concurso)|prova/.test(q) ||
      /^quanto custa\??$/.test(q) ||
      /quanto custa (para|pra) (me inscrever|participar)/.test(q);
    if (asksCost && costObjectIsFee && !unknownTopic) {
      const pagamento = findDateByType(contest, "pagamento");
      parts.push(
        `Taxa de inscrição registrada: ${contest.fee}${pagamento ? `, com pagamento ${pagamento.display}` : ""}. Confira isenção e vencimento no edital oficial.${sourceRef("fee")}`
      );
    }

    /* --- datas por tipo pedido, nunca "qualquer quando" --- */
    const dateTypesAsked = [];
    if (/inscric/.test(q) && /quando|prazo|data|ate quando|periodo|comeca|termina|abre|fecha/.test(q))
      dateTypesAsked.push("inscricao");
    if (/pagamento|pagar|vencimento|boleto/.test(q) && /quando|prazo|data|ate quando|vencimento/.test(q))
      dateTypesAsked.push("pagamento");
    if (/\btaf\b|aptidao fisica|teste fisico/.test(q)) dateTypesAsked.push("taf");
    if (/prova/.test(q) && /quando|data|dia/.test(q) && !/taf|aptidao/.test(q))
      dateTypesAsked.push("prova");
    if (/resultado/.test(q) && /quando|data|sai|divulg/.test(q)) dateTypesAsked.push("resultado");
    const asksAllDates = /quais.*(prazos|datas)|todos os prazos|cronograma/.test(q);
    if (!unknownTopic && (dateTypesAsked.length || asksAllDates)) {
      const wanted = asksAllDates
        ? contest.dates
        : [...new Set(dateTypesAsked)].map((type) => ({ type, date: findDateByType(contest, type) }));
      for (const entry of wanted) {
        const date = asksAllDates ? entry : entry.date;
        const type = asksAllDates ? entry.type : entry.type;
        if (date) {
          parts.push(
            `${date.label}: ${date.display}. ${date.detail}${date.sourceRef ? ` (Fonte: ${date.sourceRef}.)` : ""}`
          );
        } else if (type === "taf") {
          parts.push(
            "TAF: data não registrada nos dados locais — as fases seguintes ainda não estão no cronograma do edital de abertura, então eu não vou inventar uma data."
          );
        } else {
          parts.push(
            `A data de ${type} não está registrada nos dados locais, então eu não vou inventar. Confira na fonte oficial.`
          );
        }
      }
    }

    /* --- vagas / salário / local / idade / requisitos: intenção explícita --- */
    if (/quantas vagas|numero de vagas|vagas (sao|tem|existem)/.test(q)) {
      parts.push(
        `Vagas registradas: ${contest.vacancies}. ${contest.vacanciesNote}.${sourceRef("vacancies")}`
      );
    }
    if (/salario|remuneracao|vencimento|quanto ganha|quanto recebe/.test(q) && !unknownTopic) {
      parts.push(
        `Remuneração registrada: ${contest.salary} (${contest.salaryNote}). Confira o edital para adicionais e descontos.${sourceRef("salary")}`
      );
    }
    if (/onde|qual (a )?cidade|em que cidade/.test(q) && /prova|concurso|lotacao|trabalhar/.test(q) && !unknownTopic) {
      parts.push(
        `Local registrado: ${contest.location}. O local exato (escola/prédio) depende do documento de confirmação — isso é lacuna até a convocação.`
      );
    }
    if (/idade (minima|precisa)|quantos anos (precisa|tem que ter)/.test(q)) {
      const ageReq = (contest.requirements || []).find((item) => /idade/i.test(item));
      parts.push(ageReq || lacuna);
    }
    if (/quais.*requisitos|requisitos (sao|exigidos)|o que (precisa|e exigido) para/.test(q)) {
      parts.push(`Requisitos registrados: ${(contest.requirements || []).join(" ")}`);
    }

    if (parts.length) return parts.join(" ");
    return lacuna;
  }

  function analyzeLocally(input) {
    const text = String(input || "").trim();
    if (!text) {
      return { ok: false, message: "Cole um link oficial ou um trecho do edital primeiro." };
    }

    const isUrl = /^https?:\/\/\S+$/i.test(text);
    if (isUrl) {
      return {
        ok: true,
        kind: "url",
        message:
          "Link recebido. Por segurança, esta versão não baixa a página automaticamente. Abra a fonte oficial, copie o texto do edital e cole aqui para analisar.",
        findings: [`Fonte informada: ${text}`],
      };
    }

    const dates = [...new Set(text.match(/\b\d{2}\/\d{2}\/\d{4}\b/g) || [])];
    const money = [...new Set(text.match(/R\$\s?\d{1,3}(?:\.\d{3})*,\d{2}/g) || [])];
    const keywords = ["inscrições", "inscricao", "taxa", "prova", "vagas", "escolaridade", "CNH", "cadastro reserva"]
      .filter((word) => normalize(text).includes(normalize(word)));

    const findings = [];
    if (dates.length) findings.push(`Datas encontradas: ${dates.join(", ")}.`);
    if (money.length) findings.push(`Valores encontrados: ${money.join(", ")}.`);
    if (keywords.length) findings.push(`Temas detectados: ${keywords.join(", ")}.`);
    if (!findings.length) {
      findings.push("Não encontrei data, valor ou tema conhecido nesse trecho. Cole um trecho maior, com prazos e requisitos.");
    }

    return {
      ok: true,
      kind: "text",
      message:
        "Análise local de fallback concluída. Isto não é Gemini: é extração simples no navegador para você não ficar sem resposta.",
      findings,
    };
  }

  /*
    Posição de uma frase no texto original, ignorando quebra de linha, espaço,
    acento, caixa e pontuação. Palavras, não: têm de ser as mesmas e na ordem.
  */
  function wordSpans(text) {
    const spans = [];
    for (const match of String(text || "").matchAll(/[\p{L}\p{N}]+/gu)) {
      spans.push({ word: normalize(match[0]), start: match.index, end: match.index + match[0].length });
    }
    return spans;
  }
  function findQuoteSpan(text, quote) {
    /* Palavra partida no fim da linha do PDF ("adminis-\ntrativo"): mesma largura. */
    const source = String(text || "");
    const words = wordSpans(source);
    const search = (wanted) => {
      if (!wanted.length) return null;
      outer: for (let i = 0; i + 1 <= words.length; i += 1) {
        let at = i;
        for (const { word } of wanted) {
          let current = words[at];
          if (!current) continue outer;
          let joined = current.word;
          while (joined !== word && word.startsWith(joined) && words[at + 1] &&
                 /^-\s*\n\s*$/.test(source.slice(words[at].end, words[at + 1].start))) {
            at += 1;
            joined += words[at].word;
          }
          if (joined !== word) continue outer;
          at += 1;
        }
        let end = words[at - 1].end;
        if (/[.;!?)”"]/.test(source[end] || "")) end += 1;
        return { start: words[i].start, end };
      }
      return null;
    };
    const wanted = wordSpans(quote);
    /* "Requisitos: a) ..." junta a frase-guia ao item; no texto elas podem estar separadas. */
    const tail = String(quote || "").split(/:\s+/).slice(1).join(": ");
    return search(wanted) || (wordSpans(tail).length >= 3 ? search(wordSpans(tail)) : null);
  }

  /* Texto do plano para compartilhar: só dados conferidos, com fonte e aviso. */
  function planText(contest, items, isDone, appUrl) {
    return [
      `${contest.title}: ${contest.role}`,
      `${contest.notice} (${contest.board})`,
      "",
      "Prazos",
      ...contest.dates.map((date) => `- ${date.label}: ${date.display}`),
      "",
      "Checklist",
      ...items.map((item) => `${isDone(item) ? "[x]" : "[ ]"} ${item.title}`),
      "",
      `Fonte oficial: ${contest.sources[0].url}`,
      `Dados conferidos em ${contest.verifiedAt}. Retificações podem mudar tudo: o edital oficial prevalece.`,
      ...(appUrl ? ["", `Feito no Edital Vivo: ${appUrl}`] : []),
    ].join("\n");
  }

  const api = {
    findQuoteSpan,
    planText,
    evaluateProfile,
    buildChecklist,
    answerQuestion,
    analyzeLocally,
    normalize,
    findDateByType,
    dateTypeOf,
  };
  root.EDITAL_VIVO_LOGIC = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
