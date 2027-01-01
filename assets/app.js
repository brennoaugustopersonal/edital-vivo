/*
  Interface do Edital Vivo.

  Integração real com Gemini:
  - Este arquivo roda no navegador e NÃO deve conter chave de API.
  - assets/config.js define somente a URL pública do Cloudflare Worker.
  - O navegador chama GET /health, POST /api/analyze e POST /api/ask.
  - O Worker lê a chave do secret do servidor e chama o Gemini.
  - Se o Worker/Gemini falhar, a interface avisa e usa fallback rotulado —
    nunca responde sobre um documento diferente do que está indicado.
  - Respostas do texto de exemplo podem vir de resultado preparado/local
    (cache da demonstração), sempre rotulado; repetir não chama a API.
*/
(function () {
  "use strict";

  const API_URL = String(window.EDITAL_VIVO_API_URL || "").trim().replace(/\/$/, "");
  const { contests } = window.EDITAL_VIVO_DATA;
  const logic = window.EDITAL_VIVO_LOGIC;
  const MAX_QUESTION = 1000;
  const MAX_NOTICE = 120000;
  const MIN_NOTICE = 40;

  /*
    Texto de exemplo identificado, montado SÓ com dados já registrados da
    GMI Imperatriz. Não é cópia integral do edital oficial.
  */
  const EXAMPLE_TEXT = [
    "Texto de exemplo preparado a partir dos dados locais registrados da GMI Imperatriz (não é cópia integral do edital oficial).",
    "Escolaridade: ensino médio completo.",
    "Taxa de inscrição: R$ 110,00.",
    "Inscrições: 18/01/2027 a 08/03/2027.",
    "Prova objetiva: 04/04/2027.",
  ].join("\n");

  /* Resultado preparado/local das perguntas sugeridas (cache da demo). */
  const PREPARED_ANSWERS = new Map([
    [
      "posso fazer com ensino medio?",
      {
        found: true,
        answer: "Sim. Pelo texto de exemplo, a escolaridade pedida é ensino médio completo.",
        excerpt: "Escolaridade: ensino médio completo.",
        next: "Confira documentos e requisitos completos no edital oficial.",
      },
    ],
    [
      "quanto custa e ate quando sao as inscricoes?",
      {
        found: true,
        answer:
          "A taxa registrada no texto de exemplo é R$ 110,00 e as inscrições vão de 18/01/2027 a 08/03/2027.",
        excerpt: "Taxa de inscrição: R$ 110,00. Inscrições: 18/01/2027 a 08/03/2027.",
        next: "Confirme isenção e data-limite de pagamento no edital oficial.",
      },
    ],
    [
      "qual e a cor do uniforme?",
      {
        found: false,
        answer:
          "Não encontrei isso no texto de exemplo. Não vou inventar: essa informação não está no trecho analisado.",
        excerpt: null,
        next: "Confira no edital oficial completo ou cole o trecho que trata do uniforme.",
      },
    ],
  ]);

  function storageGet(key) {
    try {
      const raw = window.localStorage.getItem(key);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  function storageSet(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* armazenamento bloqueado/cheio: o app continua sem persistir */
    }
  }

  const state = {
    contestId: "gmi",
    education: "medio",
    license: "nenhuma",
    checked: storageGet("edital-vivo-checked"),
    /* Documento atual das perguntas: contest | example | pasted */
    doc: { kind: "contest", text: "", sourceUrl: null, dirty: false, note: "", clearedSourceUrl: null },
    pendingSourceUrl: null,
    health: API_URL ? "checking" : "local",
    healthDetail: "",
    /* Corrida: uma operação por vez, com token + versão do documento. */
    busy: false,
    docVersion: 0,
    /* Texto digitado e não analisado guardado ao trocar de documento. */
    preservedDraft: null,
    /*
      Documento CAPTURADO ao qual cada caixa se refere (chave, não o atual).
      Na troca, caixa cuja chave difere do documento atual é limpa e
      renomeada — resposta velha nunca fica sob o indicador novo.
      Os placeholders iniciais do HTML já nomeiam o exemplo local GMI.
    */
    boxDoc: { answer: "contest:gmi", analysis: "contest:gmi" },
  };

  const $ = (selector) => document.querySelector(selector);
  const contestGrid = $("#contestGrid");
  const education = $("#education");
  const license = $("#license");
  const questionInput = $("#question");
  const noticeInput = $("#noticeInput");

  function currentContest() {
    return contests.find((contest) => contest.id === state.contestId) || contests[0];
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function prefersReducedMotion() {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }
  function scrollToEl(el) {
    el.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
  }

  function extLink(url, label) {
    return `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" aria-label="${escapeHtml(label)} (abre em nova aba)">${escapeHtml(label)} <span aria-hidden="true">↗</span></a>`;
  }

  /* ---------- status real via /health ---------- */
  function renderApiStatus() {
    const status = $("#apiStatus");
    const analyzeButton = $("#analyzeButton");
    const askButton = $("#askButton");
    const labels = {
      checking: "Verificando o servidor…",
      /* /health NÃO chama o Gemini: só confirma configuração no servidor. */
      ok: "Gemini configurado no servidor (health ok; chamada ao vivo não testada)",
      degraded: "Servidor no ar, Gemini não confirmado — modo local",
      down: "Servidor não confirmado agora — modo local honesto",
      local: "Modo local (sem servidor configurado)",
    };
    status.textContent = state.healthDetail || labels[state.health] || labels.down;
    status.dataset.health = state.health;
    if (isLocalMode()) {
      analyzeButton.textContent = "Analisar (extração local)";
      askButton.textContent = "Responder com os dados locais";
    } else {
      analyzeButton.textContent = "Analisar com Gemini";
      askButton.textContent = "Perguntar ao Gemini com fonte";
    }
  }

  function isLocalMode() {
    return state.health === "local" || state.health === "degraded";
  }

  async function checkHealth() {
    renderApiStatus();
    if (!API_URL) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(`${API_URL}/health`, { signal: controller.signal });
      const data = await response.json().catch(() => null);
      state.healthDetail = "";
      if (response.ok && data?.ok && data.geminiConfigured && data.modelAllowed === true) {
        state.health = "ok";
      } else if (response.ok && data?.ok && data.geminiConfigured && data.modelAllowed === false) {
        state.health = "degraded";
        state.healthDetail =
          "Servidor no ar, mas o modelo configurado não está na lista gratuita permitida — modo local";
      } else if (response.ok && data?.ok && data.geminiConfigured) {
        /* modelAllowed ausente: não dá para confirmar, não exagerar. */
        state.health = "degraded";
        state.healthDetail =
          "Servidor respondeu, mas não confirmou o modelo permitido — modo local";
      } else if (response.ok && data?.ok) {
        state.health = "degraded";
        state.healthDetail = "Servidor no ar, Gemini não configurado — modo local";
      } else state.health = "down";
    } catch {
      state.health = "down";
    } finally {
      clearTimeout(timeout);
      renderApiStatus();
    }
  }

  /* ---------- chamada com espera desenhada ---------- */
  function friendlyError(error) {
    if (error?.userCancelled) return "Você cancelou. Nada foi enviado além do que já estava a caminho; pode tentar de novo quando quiser.";
    if (error?.timedOut) return "Demorou demais e eu interrompi a espera. Tente de novo ou use o texto de exemplo.";
    if (error?.status === 429) return "Limite de uso do nível gratuito atingido agora. Espere um pouco e tente de novo — o exemplo preparado continua funcionando.";
    if (error?.status === 413) return "O texto é grande demais para esta análise. Cole um trecho menor, com prazos e requisitos.";
    if (error?.status === 400) return "O servidor recusou esse envio. Confira o texto/pergunta e tente de novo.";
    if (error?.status >= 500) return "O servidor falhou agora. Tente de novo em instantes.";
    return "Não consegui falar com o servidor agora (rede ou serviço indisponível). Tente de novo.";
  }

  async function postJson(path, payload, externalSignal) {
    const controller = new AbortController();
    let timedOut = false;
    const timeout = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 55_000);
    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) controller.abort();
      else externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
    try {
      const response = await fetch(`${API_URL}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.ok) {
        const error = new Error("request_failed");
        error.code = data?.code || `HTTP_${response.status}`;
        error.status = response.status;
        throw error;
      }
      return data;
    } catch (error) {
      if (error?.name === "AbortError") {
        const wrapped = new Error("aborted");
        wrapped.timedOut = timedOut;
        wrapped.userCancelled = !timedOut;
        throw wrapped;
      }
      throw error;
    } finally {
      clearTimeout(timeout);
      if (externalSignal) externalSignal.removeEventListener("abort", onExternalAbort);
    }
  }

  /*
    Token de operação/documento: capturado no início (documento, concurso,
    texto, sourceUrl e versão). Se o documento mudar durante a espera, o
    resultado é obsoleto e descartado — nunca atribuído ao documento novo.
  */
  let operationSeq = 0;
  let activeOperation = null;
  function beginOperation(snapshot) {
    const token = { id: ++operationSeq, docVersion: state.docVersion, ...snapshot };
    activeOperation = token;
    state.busy = true;
    return token;
  }
  function operationIsCurrent(token) {
    return Boolean(token) && activeOperation === token && token.docVersion === state.docVersion;
  }
  function endOperation(token) {
    if (activeOperation === token) {
      activeOperation = null;
      state.busy = false;
    }
  }
  function obsoleteError() {
    const error = new Error("obsolete_operation");
    error.obsolete = true;
    return error;
  }

  /* Controles que trocam documento/pergunta ficam inertes durante a espera. */
  const BUSY_SELECTOR =
    "#askButton,#analyzeButton,#question,#noticeInput,#backToExample,#education,#license,[data-suggested],[data-contest],[data-use-example]";
  function setBusyControls(disabled) {
    const els = [...document.querySelectorAll(BUSY_SELECTOR)];
    els.forEach((el) => {
      if (disabled) {
        el.dataset.busyWasDisabled = el.disabled ? "1" : "";
        el.disabled = true;
      } else {
        el.disabled = el.dataset.busyWasDisabled === "1";
        delete el.dataset.busyWasDisabled;
      }
    });
    return els;
  }

  /*
    Espera com aria-busy, etapas, tempo decorrido e cancelar.
    run(controller) faz a chamada; devolve o resultado ou lança.
    Foco: sai do controle desabilitado para o Cancelar e volta ao controle
    de origem ao terminar/cancelar (se a pessoa não tiver navegado para
    outro lugar) — nunca cai no body.
  */
  async function runWithWait({ box, button, title, stages, run, token }) {
    const controller = new AbortController();
    const started = Date.now();
    const originalButtonText = button.textContent;
    const previouslyFocused = document.activeElement;
    const disabledEls = setBusyControls(true);
    button.disabled = true;
    box.setAttribute("aria-busy", "true");
    box.innerHTML = `
      <strong>${escapeHtml(title)}</strong>
      <ol class="wait-stages">${stages.map((stage, i) => `<li data-stage="${i}" class="${i === 0 ? "active" : ""}">${escapeHtml(stage)}</li>`).join("")}</ol>
      <p class="wait-meta">Tempo decorrido: <span data-elapsed aria-hidden="true">0s</span>
        <button class="button small ghost" type="button" data-cancel>Cancelar</button></p>`;
    const elapsedEl = box.querySelector("[data-elapsed]");
    const stageEls = [...box.querySelectorAll("[data-stage]")];
    const cancelButton = box.querySelector("[data-cancel]");
    cancelButton.addEventListener("click", () => controller.abort());
    if (
      previouslyFocused === document.body ||
      (previouslyFocused && disabledEls.includes(previouslyFocused))
    ) {
      cancelButton.focus({ preventScroll: true });
    }
    const tick = setInterval(() => {
      const seconds = Math.floor((Date.now() - started) / 1000);
      if (elapsedEl) elapsedEl.textContent = `${seconds}s`;
      const active = Math.min(stages.length - 1, Math.floor(seconds / 6));
      stageEls.forEach((el, i) => el.classList.toggle("active", i === active));
    }, 500);
    try {
      const result = await run(controller);
      if (token && !operationIsCurrent(token)) throw obsoleteError();
      return result;
    } catch (error) {
      if (token && !operationIsCurrent(token) && !error?.obsolete) throw obsoleteError();
      throw error;
    } finally {
      clearInterval(tick);
      box.removeAttribute("aria-busy");
      setBusyControls(false);
      button.disabled = false;
      button.textContent = originalButtonText;
      renderApiStatus();
      endOperation(token);
      const active = document.activeElement;
      if (active === cancelButton || active === document.body || !document.contains(active)) {
        const target =
          previouslyFocused &&
          document.contains(previouslyFocused) &&
          !previouslyFocused.disabled &&
          previouslyFocused !== document.body
            ? previouslyFocused
            : button;
        target.focus({ preventScroll: true });
      }
    }
  }

  /* Resultado obsoleto: só limpa a espera se ninguém mais for dono da caixa. */
  function discardObsolete(box) {
    if (!state.busy && box.querySelector("[data-cancel]")) {
      const captured = currentCapturedDoc();
      const isAnswer = box.id === "answer";
      box.innerHTML = `
        <strong>Resultado descartado — ${escapeHtml(captured.titleLabel)}</strong>
        ${stampHtml(captured, isAnswer ? "desta resposta" : "deste resultado")}
        <p>O documento mudou durante a espera, então a resposta anterior não foi aplicada ao documento atual. Pergunte/analise de novo sobre o documento indicado.</p>`;
      markBox(isAnswer ? "answer" : "analysis", captured);
      if (state.preservedDraft) attachRestoreDraft(box);
    }
  }

  function attachRetry(box, label, action) {
    const wrap = document.createElement("p");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "button small ghost";
    btn.textContent = label;
    btn.addEventListener("click", action);
    wrap.appendChild(btn);
    box.appendChild(wrap);
  }

  /* ---------- contexto e rótulos por documento ---------- */
  function contestContext(contest) {
    return [
      `Edital: ${contest.title}`,
      `Cargo: ${contest.role}`,
      `Local: ${contest.location}`,
      `Banca/órgão: ${contest.board}`,
      `Resumo registrado: ${contest.summary}`,
      `Vagas: ${contest.vacancies}. ${contest.vacanciesNote}`,
      `Remuneração: ${contest.salary}. ${contest.salaryNote}`,
      `Taxa: ${contest.fee}`,
      `Escolaridade: ${contest.education}`,
      `CNH: ${contest.licenseRequirement === "b" ? "categoria B na posse" : contest.licenseRequirement === "none" ? "não exigida no edital de abertura conferido" : "não registrada nos dados locais"}`,
      "Fontes por campo (página/item do edital oficial):",
      ...Object.entries(contest.fieldSources || {}).map(([field, ref]) => `- ${field}: ${ref}`),
      "Trechos literais conferidos do edital oficial (com página/item):",
      ...(contest.exampleExcerpts || []).map(
        (item) => `- [${item.sourceRef || "fonte oficial"}] ${item.excerpt || item.text || ""}`
      ),
      "Prazos registrados:",
      ...contest.dates.map((date) => `- ${date.label}: ${date.display}. ${date.detail}`),
      "Requisitos registrados:",
      ...contest.requirements.map((item) => `- ${item}`),
      "Lacunas registradas:",
      ...contest.gaps.map((item) => `- ${item}`),
      "Perguntas frequentes registradas:",
      ...contest.faq.map((item) => `- ${item.question} ${item.answer}`),
    ].join("\n");
  }

  /*
    Identidade do documento capturado numa operação/caixa: chave estável
    (concurso, exemplo ou hash do texto colado — dois textos colados
    diferentes têm chaves diferentes), título curto e carimbo completo.
    É isto que nomeia a resposta; nunca o documento que estiver atual
    quando ela for lida depois de uma troca.
  */
  function capturedDoc(kind, contest, text) {
    if (kind === "example") {
      return {
        key: "example",
        titleLabel: "texto de exemplo identificado (GMI Imperatriz)",
        stampLabel: "texto de exemplo identificado (GMI Imperatriz)",
      };
    }
    if (kind === "pasted") {
      const value = String(text || "");
      let hash = 5381;
      for (let i = 0; i < value.length; i += 1) {
        hash = ((hash * 33) ^ value.charCodeAt(i)) >>> 0;
      }
      return {
        key: `pasted:${value.length}:${hash.toString(36)}`,
        titleLabel: "texto que você colou",
        stampLabel: "texto que você colou",
      };
    }
    const current = contest || currentContest();
    return {
      key: `contest:${current.id}`,
      titleLabel: `exemplo local — ${current.shortName}`,
      stampLabel: `exemplo local — ${current.shortName} (dados locais registrados, não o texto integral do edital)`,
    };
  }
  function currentCapturedDoc() {
    return capturedDoc(state.doc.kind, currentContest(), state.doc.text);
  }

  function docName() {
    const captured = currentCapturedDoc();
    if (state.doc.kind === "pasted" && state.doc.note) {
      return `${captured.stampLabel} (${state.doc.note})`;
    }
    return captured.stampLabel;
  }

  /* Carimbo visível do documento capturado, logo abaixo do título. */
  function stampHtml(captured, noun) {
    return `<p class="doc-stamp">Documento ${escapeHtml(noun)}: <strong>${escapeHtml(captured.stampLabel)}</strong></p>`;
  }
  function markBox(boxName, captured) {
    state.boxDoc[boxName] = captured.key;
    const box = boxName === "answer" ? $("#answer") : $("#analysisResult");
    if (box) box.dataset.docKey = captured.key;
  }
  /* Escreve numa caixa já registrando a qual documento ela se refere. */
  function setBox(boxName, html, captured) {
    const box = boxName === "answer" ? $("#answer") : $("#analysisResult");
    box.innerHTML = html;
    markBox(boxName, captured);
    return box;
  }

  /*
    Troca de documento/concurso/exemplo: caixa que se refere a outro
    documento é limpa e renomeada para o documento atual. Caixa que já
    é do documento atual (ex.: trocar o card com documento colado ativo)
    fica, carimbada com o documento capturado. Rascunho guardado ganha
    botão de restaurar de volta; foco dentro da caixa limpa vai para a
    própria caixa, nunca cai no body.
  */
  function clearStaleBoxes({ restore = true } = {}) {
    const current = currentCapturedDoc();
    const boxes = [
      {
        name: "answer",
        selector: "#answer",
        title: `Resposta — ${current.titleLabel}`,
        body: "A resposta anterior era de outro documento e foi limpa nesta troca. Faça uma pergunta sobre o documento indicado acima.",
        noun: "desta resposta",
      },
      {
        name: "analysis",
        selector: "#analysisResult",
        title: `Resultado da análise — ${current.titleLabel}`,
        body: "O resultado anterior era de outro documento e foi limpo nesta troca. Analise um texto para ver um novo resultado; as perguntas estão sobre o documento indicado acima.",
        noun: "deste resultado",
      },
    ];
    const cleared = [];
    boxes.forEach(({ name, selector, title, body, noun }) => {
      if (!state.boxDoc[name] || state.boxDoc[name] === current.key) return;
      const box = $(selector);
      const hadFocusInside = box.contains(document.activeElement);
      setBox(
        name,
        `
        <strong>${escapeHtml(title)}</strong>
        ${stampHtml(current, noun)}
        <p>${escapeHtml(body)}</p>`,
        current
      );
      if (hadFocusInside) box.focus({ preventScroll: true });
      cleared.push(box);
    });
    if (restore && cleared.length && state.preservedDraft) {
      attachRestoreDraft(cleared[0]);
    }
    return cleared;
  }

  /* Texto digitado no campo de análise que ainda não virou documento. */
  function hasUnanalyzedNotice() {
    const value = noticeInput.value.trim();
    return Boolean(value) && value !== state.doc.text;
  }

  function updateDocIndicator() {
    const warning = state.doc.dirty
      ? " — atenção: você alterou o texto e ainda não analisou a nova versão"
      : hasUnanalyzedNotice()
        ? " — atenção: há texto digitado ainda não analisado; as perguntas continuam sobre o documento indicado"
        : "";
    $("#docIndicatorName").textContent = docName() + warning;
    $("#backToExample").hidden =
      state.doc.kind === "contest" && !state.doc.dirty && !hasUnanalyzedNotice();
  }

  function setDoc(doc) {
    state.doc = {
      text: "",
      sourceUrl: null,
      dirty: false,
      note: "",
      clearedSourceUrl: null,
      ...doc,
    };
    /* Trocar de documento invalida qualquer operação em andamento. */
    state.docVersion += 1;
    updateDocIndicator();
  }

  /*
    Preserva texto digitado e não analisado antes de sobrescrever/limpar o
    campo (chip, exemplo, voltar). Restaurar devolve o texto como rascunho
    não analisado — nunca como se já fosse o documento das perguntas.
  */
  function stashUnanalyzedDraft() {
    const value = noticeInput.value;
    if (value.trim() && value.trim() !== state.doc.text && value.trim() !== EXAMPLE_TEXT) {
      state.preservedDraft = value;
    }
  }
  function attachRestoreDraft(box) {
    if (!state.preservedDraft || box.querySelector("[data-restore-draft]")) return;
    const wrap = document.createElement("p");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "button small ghost";
    btn.dataset.restoreDraft = "1";
    btn.textContent = "Restaurar o texto que eu tinha digitado (ainda não analisado)";
    btn.addEventListener("click", () => {
      if (state.busy || !state.preservedDraft) return;
      noticeInput.value = state.preservedDraft;
      state.preservedDraft = null;
      /* Pode haver botão de restaurar nas duas caixas: nenhum fica órfão. */
      document
        .querySelectorAll("[data-restore-draft]")
        .forEach((el) => el.closest("p")?.remove());
      syncNoticeDirty();
      updateCounters();
      const captured = currentCapturedDoc();
      setBox(
        "analysis",
        `
        <strong>Texto restaurado, ainda não analisado</strong>
        ${stampHtml(captured, "deste resultado")}
        <p>Ele voltou para o campo como rascunho. Clique em “Analisar” para as perguntas passarem a ser sobre ele; até lá, continuam sobre o documento carimbado acima.</p>`,
        captured
      );
      scrollToEl($("#analisar"));
      noticeInput.focus({ preventScroll: true });
    });
    wrap.appendChild(btn);
    box.appendChild(wrap);
  }
  /* dirty é derivado: reverter ao texto analisado limpa o aviso e o pareamento. */
  function syncNoticeDirty() {
    const value = noticeInput.value.trim();
    if (state.doc.kind === "example" || state.doc.kind === "pasted") {
      const dirty = value !== state.doc.text;
      if (dirty && !state.doc.dirty) {
        state.doc.clearedSourceUrl = state.doc.sourceUrl;
        state.doc.sourceUrl = null;
        state.pendingSourceUrl = null;
      } else if (!dirty && state.doc.dirty) {
        state.doc.sourceUrl = state.doc.clearedSourceUrl;
        state.doc.clearedSourceUrl = null;
      }
      state.doc.dirty = dirty;
    }
    updateDocIndicator();
  }

  /*
    Rótulo do trecho conforme a origem CAPTURADA na operação (não a atual):
    nunca lavar resumo local como edital nem atribuir ao documento errado.
  */
  function sourceExcerpt(item, capturedKind) {
    const kind = capturedKind || state.doc.kind;
    const label =
      kind === "contest"
        ? "Trecho dos dados locais enviados (não é citação do edital oficial)"
        : kind === "example"
          ? "Trecho do texto de exemplo"
          : "Trecho do texto que você colou";
    const ref = item?.sourceRef || item?.fieldSources || item?.fonte_ref;
    const refText = ref
      ? ` <span class="source-ref">Ref.: ${escapeHtml(typeof ref === "string" ? ref : JSON.stringify(ref))}</span>`
      : "";
    if (!item?.fonte_trecho && !item?.pagina) {
      return `<span class="source-excerpt">Fonte: trecho não localizado no texto enviado — confira no edital oficial.${refText}</span>`;
    }
    const page = item.pagina ? ` · página ${escapeHtml(item.pagina)}` : "";
    const quote = item.fonte_trecho ? `<q>${escapeHtml(item.fonte_trecho)}</q>` : "trecho não localizado";
    return `<span class="source-excerpt">${label}${page}: ${quote}${refText}</span>`;
  }

  function resultList(title, items, renderItem) {
    if (!Array.isArray(items) || !items.length) return "";
    return `
      <div class="result-section">
        <h4>${escapeHtml(title)}</h4>
        <ul>${items.map((item) => `<li>${renderItem(item)}</li>`).join("")}</ul>
      </div>`;
  }

  function renderGeminiAnalysis(payload, capturedKind, captured) {
    const result = payload.result || {};
    if (result.encontrado === false) {
      return `
        <strong>Não encontrei um edital utilizável — ${escapeHtml(captured.titleLabel)}</strong>
        ${stampHtml(captured, "deste resultado")}
        <p>${escapeHtml(result.resumo_simples || "O Gemini não localizou prazos/requisitos com fonte nesse texto.")}</p>
        ${resultList("Lacunas — não vou inventar", result.lacunas, (item) => escapeHtml(item))}
        <p class="fine-print">Cole um trecho maior, com prazos e requisitos, ou use o texto de exemplo.</p>`;
    }
    const facts = [
      ["Órgão", result.orgao],
      ["Cargo", result.cargo],
      ["Vagas", result.vagas],
      ["Remuneração", result.remuneracao],
      ["Taxa", result.taxa_inscricao],
      ["Escolaridade", result.escolaridade],
      ["CNH", result.cnh],
    ].filter(([, value]) => value);

    return `
      <strong>Análise do Gemini — ${escapeHtml(captured.titleLabel)}</strong>
      ${stampHtml(captured, "deste resultado")}
      <p>${escapeHtml(result.resumo_simples || "O Gemini não trouxe um resumo utilizável.")}</p>
      ${facts.length ? `<div class="result-facts">${facts.map(([label, value]) => `
        <div class="result-fact"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong>${result.fieldSources?.[label] ? `<small class="field-source">Fonte: ${escapeHtml(result.fieldSources[label])}</small>` : ""}</div>`).join("")}</div>` : ""}
      <p class="fine-print">Fatos de manchete acima são extração a conferir; prazos, requisitos e checklist abaixo trazem o trecho do texto enviado quando localizado.</p>
      ${resultList("Prazos", result.prazos, (item) => `
        <strong>${escapeHtml(item.rotulo)}:</strong> ${escapeHtml(item.data || "data não localizada")}
        ${sourceExcerpt(item, capturedKind)}`)}
      ${resultList("Requisitos", result.requisitos, (item) => `
        ${escapeHtml(item.texto)}${sourceExcerpt(item, capturedKind)}`)}
      ${resultList("Documentos", result.documentos, (item) => `
        ${escapeHtml(item.texto)}${sourceExcerpt(item, capturedKind)}`)}
      ${resultList("Checklist sugerido", result.checklist, (item) => `
        <strong>${escapeHtml(item.titulo)}</strong> — ${escapeHtml(item.detalhe)}
        ${sourceExcerpt(item, capturedKind)}`)}
      ${resultList("Alertas", result.alertas, (item) => escapeHtml(item))}
      ${resultList("Lacunas — não vou inventar", result.lacunas, (item) => escapeHtml(item))}
      <p class="fine-print">Modelo: ${escapeHtml(payload.model || "Gemini")}. Confira prazos e requisitos no edital oficial antes de pagar ou viajar.</p>`;
  }

  function renderLocalAnalysis(input, fallbackMessage = "", captured) {
    const result = logic.analyzeLocally(input);
    return `
      ${fallbackMessage ? `<p class="fallback-note"><strong>Fallback local (não é Gemini):</strong> ${escapeHtml(fallbackMessage)}</p>` : ""}
      <strong>${result.ok ? "Resultado da extração local" : "Falta o edital"} — ${escapeHtml(captured.titleLabel)}</strong>
      ${stampHtml(captured, "deste resultado")}
      <p>${escapeHtml(result.message)}</p>
      ${result.findings ? `<ul>${result.findings.map((finding) => `<li>${escapeHtml(finding)}</li>`).join("")}</ul>` : ""}`;
  }

  function renderPreparedAnalysis() {
    return `
      <p class="prepared-note"><strong>Resultado preparado/local (cache da demonstração)</strong> — montado a partir do texto de exemplo identificado abaixo. Não é uma chamada ao Gemini ao vivo e repetir não consome cota.</p>
      <strong>Análise — texto de exemplo identificado (GMI Imperatriz)</strong>
      ${stampHtml(capturedDoc("example"), "deste resultado")}
      <div class="result-facts">
        <div class="result-fact"><span>Escolaridade</span><strong>Ensino médio completo</strong></div>
        <div class="result-fact"><span>Taxa</span><strong>R$ 110,00</strong></div>
        <div class="result-fact"><span>Inscrições</span><strong>18/01/2027 a 08/03/2027</strong></div>
        <div class="result-fact"><span>Prova objetiva</span><strong>04/04/2027</strong></div>
      </div>
      <span class="source-excerpt">Trecho do texto de exemplo: <q>Escolaridade: ensino médio completo. Taxa de inscrição: R$ 110,00. Inscrições: 18/01/2027 a 08/03/2027. Prova objetiva: 04/04/2027.</q></span>
      <p class="fine-print">Agora toque numa pergunta sugerida em “Perguntas” — inclusive a que não tem resposta — ou escreva uma pergunta nova para chamar o Gemini ao vivo sobre este texto.</p>`;
  }

  /* ---------- cards de edital (seleção exclusiva, foco preservado) ---------- */
  function provaFact(contest) {
    const prova = logic.findDateByType(contest, "prova");
    return prova ? `Prova ${prova.display}` : "Prova: confirmar no edital";
  }

  function renderContestCards() {
    contestGrid.innerHTML = contests
      .map((contest) => {
        const selected = contest.id === state.contestId;
        return `
          <button class="contest-card" type="button" role="radio" aria-checked="${selected}"
            tabindex="${selected ? "0" : "-1"}" data-contest="${contest.id}"
            aria-label="Selecionar exemplo ${escapeHtml(contest.shortName)} — ${escapeHtml(contest.role)}, ${escapeHtml(contest.location)}">
            <span class="contest-top">
              <span class="badge">${escapeHtml(contest.board)}</span>
              <span>${escapeHtml(contest.notice)}</span>
            </span>
            <span class="contest-name">${escapeHtml(contest.shortName)}</span>
            <span class="contest-role"><strong>${escapeHtml(contest.role)}</strong> · ${escapeHtml(contest.location)}</span>
            <span class="contest-summary">${escapeHtml(contest.summary)}</span>
            <span class="card-facts">
              <span>${escapeHtml(contest.vacancies)} vagas</span>
              <span>Taxa ${escapeHtml(contest.fee)}</span>
              <span>${escapeHtml(provaFact(contest))}</span>
            </span>
            <span class="selected-mark" ${selected ? "" : "hidden"}>✓ Exemplo selecionado</span>
          </button>`;
      })
      .join("");

    contestGrid.querySelectorAll("[data-contest]").forEach((button) => {
      button.addEventListener("click", (event) => {
        selectContest(button.dataset.contest, { scroll: event.detail > 0 });
      });
      button.addEventListener("keydown", (event) => {
        if (!["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"].includes(event.key)) return;
        event.preventDefault();
        const cards = [...contestGrid.querySelectorAll("[data-contest]")];
        const index = cards.indexOf(button);
        const delta = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : -1;
        const next = cards[(index + delta + cards.length) % cards.length];
        selectContest(next.dataset.contest, { scroll: false });
        next.focus();
      });
    });
  }

  function selectContest(id, { scroll }) {
    if (state.busy) return;
    if (id === state.contestId) {
      if (scroll) scrollToEl($(".detail-section"));
      return;
    }
    state.contestId = id;
    state.docVersion += 1;
    /* Atualiza seleção no lugar: o card focado não é destruído. */
    contestGrid.querySelectorAll("[data-contest]").forEach((card) => {
      const selected = card.dataset.contest === id;
      card.setAttribute("aria-checked", String(selected));
      card.tabIndex = selected ? 0 : -1;
      const mark = card.querySelector(".selected-mark");
      if (mark) mark.hidden = !selected;
    });
    if (state.doc.kind === "contest") updateDocIndicator();
    /*
      Indicador mudou de concurso: resposta/resultado do concurso anterior
      são limpos e renomeados. Se o documento ativo é o texto colado ou o
      de exemplo, as caixas são dele (carimbadas) e ficam como estão.
    */
    clearStaleBoxes();
    renderDetail();
    renderPlan();
    renderFaq();
    if (scroll) scrollToEl($(".detail-section"));
  }

  function renderDetail() {
    const contest = currentContest();
    $("#detailKicker").textContent = `${contest.notice} · ${contest.board}`;
    $("#detailTitle").textContent = `${contest.title} — ${contest.role}`;
    $("#detailSummary").textContent = contest.summary;

    const fs = contest.fieldSources || {};
    const stats = [
      ["Vagas", contest.vacancies, contest.vacanciesNote, fs.vacancies],
      ["Remuneração", contest.salary, contest.salaryNote, fs.salary],
      ["Taxa", contest.fee, "confirme isenção e vencimento", fs.fee],
      ["Escolaridade", contest.education, contest.licenseRequirement === "b" ? "CNH B na posse" : contest.licenseRequirement === "none" ? "Sem exigência de CNH no edital de abertura" : "CNH: lacuna dos dados locais", fs.education],
    ];
    $("#statGrid").innerHTML = stats
      .map(
        ([label, value, note, source]) => `
          <div class="stat"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong><small>${escapeHtml(note)}</small>${source ? `<small class="field-source">Fonte: ${escapeHtml(source)}</small>` : ""}</div>`
      )
      .join("");

    $("#timeline").innerHTML = contest.dates
      .map(
        (date) => `
          <li><time>${escapeHtml(date.display)}</time><div><strong>${escapeHtml(date.label)}</strong><p>${escapeHtml(date.detail)}</p>${date.sourceRef ? `<small class="field-source">Fonte: ${escapeHtml(date.sourceRef)}</small>` : ""}</div></li>`
      )
      .join("");

    $("#requirements").innerHTML = contest.requirements
      .map((item) => `<li>${escapeHtml(item)}</li>`)
      .join("");

    $("#gapBox").innerHTML = `<strong>Não vou inventar:</strong><ul>${contest.gaps
      .map((gap) => `<li>${escapeHtml(gap)}</li>`)
      .join("")}</ul>`;

    $("#sourceNote").textContent =
      `Dados conferidos em ${contest.verifiedAt || contest.updatedAt || "data não registrada"} contra o edital de abertura. Use os links oficiais para confirmar retificações, documentos e prazos antes de qualquer decisão.`;
    $("#sourceLinks").innerHTML = contest.sources
      .map((source) => extLink(source.url, source.label))
      .join("");

    /* Trechos literais conferidos + sourceRef, de forma discreta (details). */
    let excerptsBox = $("#sourceExcerpts");
    if (!excerptsBox) {
      excerptsBox = document.createElement("div");
      excerptsBox.id = "sourceExcerpts";
      excerptsBox.className = "source-excerpts";
      $(".source-panel").appendChild(excerptsBox);
    }
    const excerpts = contest.exampleExcerpts || [];
    excerptsBox.innerHTML = excerpts.length
      ? `<details>
          <summary>Trechos conferidos do edital oficial (${excerpts.length})</summary>
          <ul>${excerpts
            .map(
              (item) =>
                `<li><q>${escapeHtml(item.excerpt || item.text || "")}</q>${item.sourceRef ? ` <small class="field-source">Fonte: ${escapeHtml(item.sourceRef)}</small>` : ""}</li>`
            )
            .join("")}</ul>
        </details>`
      : "";
  }

  /* ---------- plano / checklist (sem reconstruir o item focado) ---------- */
  function updateProgress(items, keyPrefix, announce) {
    const done = items.filter((item) => state.checked[keyPrefix + item.id]).length;
    const percent = items.length ? Math.round((done / items.length) * 100) : 0;
    $("#progressText").textContent = `${percent}%`;
    $("#progressBar").style.width = `${percent}%`;
    const wrap = $("#progressBarWrap");
    wrap.setAttribute("aria-valuenow", String(percent));
    wrap.setAttribute("aria-valuetext", `${done} de ${items.length} itens concluídos (${percent}%)`);
    if (announce) {
      $("#progressAnnounce").textContent =
        done === items.length && items.length
          ? `Checklist completo: ${done} de ${items.length} itens. Próximo passo: revisar retificações na fonte oficial.`
          : `${done} de ${items.length} itens concluídos (${percent}%).`;
    }
  }

  function renderPlan() {
    const contest = currentContest();
    const profile = { education: state.education, license: state.license };
    const verdict = logic.evaluateProfile(contest, profile);
    const verdictBox = $("#verdict");
    verdictBox.className = `verdict ${verdict.status === "ok" ? "" : verdict.status}`;
    verdictBox.innerHTML = `<strong>${escapeHtml(verdict.title)}</strong><p>${escapeHtml(verdict.message)}</p>`;

    const items = logic.buildChecklist(contest, profile);
    const keyPrefix = `${contest.id}:${state.education}:${state.license}:`;
    $("#checklist").innerHTML = items
      .map((item) => {
        const key = keyPrefix + item.id;
        const checked = Boolean(state.checked[key]);
        return `
          <label class="check-item ${checked ? "done" : ""}">
            <input type="checkbox" data-check="${escapeHtml(key)}" ${checked ? "checked" : ""}>
            <span>
              <strong>${escapeHtml(item.title)}<span class="tag ${item.urgent ? "urgent" : ""}">${escapeHtml(item.tag)}</span></strong>
              <small>${escapeHtml(item.detail)}</small>
            </span>
          </label>`;
      })
      .join("");

    $("#checklist").querySelectorAll("[data-check]").forEach((checkbox) => {
      checkbox.addEventListener("change", () => {
        state.checked[checkbox.dataset.check] = checkbox.checked;
        storageSet("edital-vivo-checked", state.checked);
        /* Atualização no lugar: foco e DOM do item permanecem. */
        checkbox.closest(".check-item")?.classList.toggle("done", checkbox.checked);
        updateProgress(items, keyPrefix, true);
      });
    });

    updateProgress(items, keyPrefix, false);
  }

  function renderFaq() {
    const contest = currentContest();
    $("#faqList").innerHTML = contest.faq
      .map(
        (item, index) => `
          <div class="faq-item">
            <button type="button" id="faq-button-${escapeHtml(contest.id)}-${index}"
              aria-expanded="${index === 0}" aria-controls="faq-panel-${escapeHtml(contest.id)}-${index}" data-faq="${index}">
              <span>${escapeHtml(item.question)}</span><span aria-hidden="true">${index === 0 ? "−" : "+"}</span>
            </button>
            <div class="faq-answer" id="faq-panel-${escapeHtml(contest.id)}-${index}"
              role="region" aria-labelledby="faq-button-${escapeHtml(contest.id)}-${index}" ${index === 0 ? "" : "hidden"}>
              <p>${escapeHtml(item.answer)}</p>
              <p class="fine-print">Resposta a partir dos dados locais registrados em ${escapeHtml(contest.verifiedAt || "31/12/2026")}.</p>
              ${extLink(contest.sources[0].url, "Conferir na fonte oficial")}
            </div>
          </div>`
      )
      .join("");

    $("#faqList").querySelectorAll("[data-faq]").forEach((button) => {
      button.addEventListener("click", () => {
        const answer = button.nextElementSibling;
        const open = button.getAttribute("aria-expanded") === "true";
        button.setAttribute("aria-expanded", String(!open));
        button.lastElementChild.textContent = open ? "+" : "−";
        answer.hidden = open;
      });
    });
  }

  /* ---------- contadores ---------- */
  function fmt(n) {
    return n.toLocaleString("pt-BR");
  }
  function updateCounters() {
    $("#questionCount").textContent = `${fmt(questionInput.value.length)} de ${fmt(MAX_QUESTION)} caracteres`;
    $("#noticeCount").textContent = `${fmt(noticeInput.value.length)} de ${fmt(MAX_NOTICE)} caracteres`;
  }
  questionInput.addEventListener("input", updateCounters);
  noticeInput.addEventListener("input", () => {
    updateCounters();
    syncNoticeDirty();
  });

  /* ---------- exemplo / voltar ---------- */
  function useExample({ scroll = true } = {}) {
    if (state.busy) return;
    stashUnanalyzedDraft();
    noticeInput.value = EXAMPLE_TEXT;
    state.pendingSourceUrl = null;
    setDoc({ kind: "example", text: EXAMPLE_TEXT, sourceUrl: null });
    updateCounters();
    /* Resposta de outro documento não fica sob o indicador do exemplo. */
    clearStaleBoxes({ restore: false });
    const captured = currentCapturedDoc();
    setBox(
      "analysis",
      `
      <strong>Texto de exemplo carregado — GMI Imperatriz (identificado)</strong>
      ${stampHtml(captured, "deste resultado")}
      <p>Ele foi montado só com dados registrados da GMI Imperatriz e não é cópia integral do edital. Clique em “Analisar” para ver o resultado preparado, ou vá às perguntas sugeridas.</p>`,
      captured
    );
    attachRestoreDraft($("#analysisResult"));
    if (scroll) {
      scrollToEl($("#analisar"));
      $("#analyzeButton").focus({ preventScroll: true });
    }
  }
  document.querySelectorAll("[data-use-example]").forEach((button) => {
    button.addEventListener("click", () => useExample());
  });

  $("#backToExample").addEventListener("click", () => {
    if (state.busy) return;
    stashUnanalyzedDraft();
    noticeInput.value = "";
    state.pendingSourceUrl = null;
    setDoc({ kind: "contest" });
    updateCounters();
    /* Resultado do texto colado/exemplo não fica visível ao voltar. */
    clearStaleBoxes({ restore: false });
    const captured = currentCapturedDoc();
    setBox(
      "answer",
      `
      <strong>Voltamos ao edital de exemplo — ${escapeHtml(currentContest().shortName)}</strong>
      ${stampHtml(captured, "desta resposta")}
      <p>Perguntando sobre: ${escapeHtml(docName())}. O documento das perguntas voltou ao exemplo local e o link pareado foi limpo.${state.preservedDraft ? " Seu texto digitado e não analisado foi guardado e pode ser restaurado abaixo." : ""}</p>`,
      captured
    );
    attachRestoreDraft($("#answer"));
    const indicator = $("#docIndicator");
    indicator.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "center" });
    /* O botão some ao voltar: foco vai ao indicador, nunca ao body. */
    indicator.focus({ preventScroll: true });
  });

  /* ---------- perguntas sugeridas (cache rotulado) ---------- */
  function renderPreparedAnswer(question, prepared) {
    const captured = capturedDoc("example");
    const answerBox = setBox(
      "answer",
      `
      <p class="prepared-note"><strong>Resultado preparado/local (cache da demonstração)</strong> — resposta pronta sobre o texto de exemplo identificado. Não é Gemini ao vivo e não consumiu cota.</p>
      <strong>${prepared.found ? "Resposta" : "Não encontrei"} — texto de exemplo identificado (GMI Imperatriz)</strong>
      ${stampHtml(captured, "desta resposta")}
      <p>${escapeHtml(prepared.answer)}</p>
      ${prepared.excerpt ? `<span class="source-excerpt">Trecho do texto de exemplo: <q>${escapeHtml(prepared.excerpt)}</q></span>` : `<span class="source-excerpt">Fonte: nenhum trecho do texto de exemplo responde a isso — lacuna declarada.</span>`}
      <p><strong>Próximo passo:</strong> ${escapeHtml(prepared.next)}</p>`,
      captured
    );
    if (API_URL) {
      attachRetry(answerBox, "Perguntar ao Gemini ao vivo sobre este texto", () => {
        if (!questionInput.value.trim() || questionInput.value.trim() === question) {
          questionInput.value = question;
          updateCounters();
        }
        askLive(question);
      });
    }
  }

  document.querySelectorAll("[data-suggested]").forEach((button) => {
    button.addEventListener("click", () => {
      if (state.busy) return;
      const question = button.dataset.suggested;
      /* Não apagar pergunta digitada: só preenche o campo se estiver vazio/igual. */
      const typedQuestion = questionInput.value.trim();
      const preservedQuestion = Boolean(typedQuestion) && typedQuestion !== question;
      if (!preservedQuestion) questionInput.value = question;
      updateCounters();
      const finishChip = () => {
        if (preservedQuestion) {
          const note = document.createElement("p");
          note.className = "fine-print";
          note.textContent =
            "Sua pergunta digitada foi mantida no campo acima; esta resposta é da pergunta sugerida que você tocou.";
          $("#answer").appendChild(note);
        }
        attachRestoreDraft($("#answer"));
      };
      if (state.doc.kind === "pasted" && !state.doc.dirty) {
        /* Documento do usuário: nunca responder com o cache do exemplo. */
        askLive(question);
        return;
      }
      if (state.doc.dirty) {
        const captured = currentCapturedDoc();
        setBox(
          "answer",
          `
          <strong>Você alterou o texto e ainda não analisou a nova versão — ${escapeHtml(captured.titleLabel)}</strong>
          ${stampHtml(captured, "desta resposta")}
          <p>Para não responder pelo documento errado, clique em “Analisar” com o texto novo ou em “Voltar ao edital de exemplo”. Nenhuma chamada foi feita.</p>`,
          captured
        );
        finishChip();
        return;
      }
      /* Garante que o documento é o texto de exemplo identificado
         (useExample guarda antes qualquer rascunho não analisado). */
      if (state.doc.kind !== "example") useExample({ scroll: false });
      const prepared = PREPARED_ANSWERS.get(logic.normalize(question).trim());
      if (prepared) {
        renderPreparedAnswer(question, prepared);
        finishChip();
      } else askLive(question);
    });
  });

  /* ---------- perguntar (ao vivo / fallback honesto) ---------- */
  async function askLive(question) {
    if (state.busy) return;
    const answerBox = $("#answer");
    const button = $("#askButton");
    /* Snapshot capturado: a resposta é deste documento, mesmo se algo mudar. */
    const contest = currentContest();
    const kind = state.doc.kind;
    const docText = state.doc.text;
    const input = kind === "contest" ? contestContext(contest) : docText;
    const sourceUrl =
      kind === "contest" ? contest.sources[0].url : state.doc.sourceUrl;
    /* Título e carimbo nomeiam ESTE documento capturado, não o atual. */
    const captured = capturedDoc(kind, contest, docText);

    const renderLocalFallback = (message) => {
      if (kind === "contest") {
        const answer = logic.answerQuestion(contest, question);
        setBox(
          "answer",
          `
          <p class="fallback-note"><strong>Fallback local:</strong> ${escapeHtml(message)}</p>
          <strong>Resposta com dados locais registrados — ${escapeHtml(captured.titleLabel)}</strong>
          ${stampHtml(captured, "desta resposta")}
          <p>${escapeHtml(answer)}</p>
          <p>${extLink(contest.sources[0].url, "Conferir na fonte oficial")}</p>`,
          captured
        );
      } else {
        /* Texto colado/exemplo: jamais responder com FAQ de outro edital. */
        setBox(
          "answer",
          `
          <strong>Sem resposta agora — ${escapeHtml(captured.titleLabel)}</strong>
          ${stampHtml(captured, "desta resposta")}
          <p class="fallback-note"><strong>Não consegui responder sobre ${escapeHtml(captured.titleLabel)} agora.</strong> ${escapeHtml(message)}</p>
          <p>Não vou usar dados de outro edital para fingir resposta. Tente de novo ou use as perguntas sugeridas do exemplo.</p>`,
          captured
        );
      }
      attachRetry(answerBox, "Tentar de novo", () => askLive(question));
    };

    if (!API_URL || isLocalMode()) {
      renderLocalFallback(
        state.health === "degraded"
          ? state.healthDetail || "o servidor está no ar, mas o Gemini não está confirmado."
          : "nenhum servidor está configurado nesta versão."
      );
      return;
    }

    const token = beginOperation({ kind, contestId: contest.id, text: docText, sourceUrl, question });
    markBox("answer", captured);
    try {
      const payload = await runWithWait({
        box: answerBox,
        button,
        token,
        title: `Perguntando ao Gemini sobre ${captured.titleLabel}…`,
        stages: ["Enviando pergunta e documento", "Gemini lendo o texto", "Conferindo trecho-fonte ou lacuna"],
        run: (controller) =>
          postJson("/api/ask", { input, question, sourceUrl }, controller.signal),
      });
      const result = payload.result || {};
      const heading = result.encontrado
        ? `Resposta do Gemini — ${captured.titleLabel}`
        : `Não encontrei — ${captured.titleLabel}`;
      setBox(
        "answer",
        `
        <strong>${escapeHtml(heading)}</strong>
        ${stampHtml(captured, "desta resposta")}
        ${kind === "contest" ? `<p class="fine-print">Atenção: o Gemini leu os dados locais registrados em ${escapeHtml(contest.verifiedAt || "31/12/2026")}, não o edital integral. O trecho abaixo é desses dados, não citação oficial.</p>` : ""}
        <p>${escapeHtml(result.resposta || "O Gemini não trouxe uma resposta utilizável.")}</p>
        ${sourceExcerpt(result, kind)}
        ${resultList("Lacunas", result.lacunas, (item) => escapeHtml(item))}
        ${result.proximo_passo ? `<p><strong>Próximo passo:</strong> ${escapeHtml(result.proximo_passo)}</p>` : ""}
        ${sourceUrl ? `<p>${extLink(sourceUrl, kind === "pasted" ? "Abrir link que você informou" : "Conferir na fonte oficial")}</p>` : ""}`,
        captured
      );
    } catch (error) {
      if (error?.obsolete) {
        discardObsolete(answerBox);
        return;
      }
      renderLocalFallback(friendlyError(error));
    }
  }

  $("#askForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const question = questionInput.value.trim();
    const answerBox = $("#answer");
    if (!question) {
      /* Pergunta vazia: zero chamada à API. */
      const captured = currentCapturedDoc();
      setBox(
        "answer",
        `
        <strong>Escreva uma pergunta primeiro — ${escapeHtml(captured.titleLabel)}</strong>
        ${stampHtml(captured, "desta resposta")}
        <p>Ex.: “Quanto custa?” ou toque numa pergunta sugerida. Nenhuma chamada foi feita.</p>`,
        captured
      );
      questionInput.focus();
      return;
    }
    if (state.busy) return;
    if (state.doc.dirty || hasUnanalyzedNotice()) {
      const captured = currentCapturedDoc();
      setBox(
        "answer",
        `
        <strong>Há texto digitado ainda não analisado — ${escapeHtml(captured.titleLabel)}</strong>
        ${stampHtml(captured, "desta resposta")}
        <p>Para não responder pelo documento errado, clique em “Analisar” com o texto novo ou em “Voltar ao edital de exemplo” (seu rascunho é guardado para restaurar). Nenhuma chamada foi feita.</p>`,
        captured
      );
      return;
    }
    /* Repetir pergunta sugerida do exemplo usa o cache: zero chamada nova. */
    if (state.doc.kind === "example") {
      const prepared = PREPARED_ANSWERS.get(logic.normalize(question).trim());
      if (prepared) {
        renderPreparedAnswer(question, prepared);
        return;
      }
    }
    askLive(question);
  });

  /* ---------- analisar ---------- */
  async function analyze() {
    if (state.busy) return;
    const input = noticeInput.value.trim();
    const resultBox = $("#analysisResult");
    const button = $("#analyzeButton");

    /*
      Validações/link não trocam o documento: a caixa de resultado é
      carimbada com o documento atual e a resposta anterior (dele) fica.
    */
    if (!input) {
      const captured = currentCapturedDoc();
      setBox(
        "analysis",
        `
        <strong>Cole um texto ou use o exemplo — ${escapeHtml(captured.titleLabel)}</strong>
        ${stampHtml(captured, "deste resultado")}
        <p>Nenhuma chamada foi feita. O botão “Usar texto de exemplo” carrega um trecho identificado da GMI Imperatriz.</p>`,
        captured
      );
      noticeInput.focus();
      return;
    }

    if (/^https?:\/\/\S+$/i.test(input)) {
      /* Link fica pareado só com o próximo texto analisado. */
      state.pendingSourceUrl = input;
      const captured = currentCapturedDoc();
      setBox(
        "analysis",
        `
        <strong>Link recebido, mas ainda não baixado — ${escapeHtml(captured.titleLabel)}</strong>
        ${stampHtml(captured, "deste resultado")}
        <p>Por segurança, esta versão não busca URL automaticamente. Abra a fonte oficial, copie o texto do edital e cole aqui: o link fica pareado apenas com esse próximo texto. As perguntas continuam sobre: ${escapeHtml(docName())}.</p>
        <p>${extLink(input, "Abrir link informado")}</p>`,
        captured
      );
      return;
    }

    if (input === EXAMPLE_TEXT) {
      state.pendingSourceUrl = null;
      setDoc({ kind: "example", text: EXAMPLE_TEXT, sourceUrl: null });
      /* Resposta de outro documento não fica sob o indicador do exemplo. */
      clearStaleBoxes({ restore: false });
      setBox("analysis", renderPreparedAnalysis(), capturedDoc("example"));
      attachRestoreDraft(resultBox);
      return;
    }

    if (input.length < MIN_NOTICE) {
      const captured = currentCapturedDoc();
      setBox(
        "analysis",
        `
        <strong>Texto curto demais para analisar — ${escapeHtml(captured.titleLabel)}</strong>
        ${stampHtml(captured, "deste resultado")}
        <p>Cole um trecho maior (pelo menos ${MIN_NOTICE} caracteres), com prazos e requisitos. Nenhuma chamada foi feita.</p>`,
        captured
      );
      noticeInput.focus();
      return;
    }

    const previousDoc = { ...state.doc };
    const pairedSourceUrl = state.pendingSourceUrl;
    state.pendingSourceUrl = null;
    const captured = capturedDoc("pasted", null, input);
    setDoc({
      kind: "pasted",
      text: input,
      sourceUrl: pairedSourceUrl,
      note: "análise em andamento",
    });
    /*
      O documento das perguntas já é o texto novo: a resposta anterior
      (de outro documento) sai agora, não só quando a análise termina.
      Reanalisar o mesmo texto mantém a resposta dele, carimbada.
    */
    clearStaleBoxes();

    if (!API_URL || isLocalMode()) {
      setDoc({ kind: "pasted", text: input, sourceUrl: pairedSourceUrl, note: "extração local" });
      setBox(
        "analysis",
        renderLocalAnalysis(
          input,
          state.health === "degraded"
            ? state.healthDetail || "o servidor está no ar, mas o Gemini não está confirmado."
            : "nenhum servidor está configurado nesta versão.",
          captured
        ),
        captured
      );
      return;
    }

    const profile = { education: state.education, license: state.license };
    const token = beginOperation({ kind: "pasted", text: input, sourceUrl: pairedSourceUrl });
    markBox("analysis", captured);
    try {
      const payload = await runWithWait({
        box: resultBox,
        button,
        token,
        title: `Analisando ${captured.titleLabel} com Gemini…`,
        stages: ["Enviando o texto", "Gemini lendo o edital", "Montando prazos, requisitos e checklist com fonte"],
        run: (controller) =>
          postJson(
            "/api/analyze",
            { input, sourceUrl: pairedSourceUrl, profile },
            controller.signal
          ),
      });
      setDoc({ kind: "pasted", text: input, sourceUrl: pairedSourceUrl });
      setBox("analysis", renderGeminiAnalysis(payload, "pasted", captured), captured);
    } catch (error) {
      if (error?.obsolete) {
        discardObsolete(resultBox);
        return;
      }
      if (error?.userCancelled) {
        /* Cancelou: volta ao documento anterior, sem assumir o texto novo. */
        setDoc(previousDoc);
        const previousCaptured = capturedDoc(
          previousDoc.kind,
          currentContest(),
          previousDoc.text
        );
        setBox(
          "analysis",
          `
          <strong>Análise cancelada — ${escapeHtml(previousCaptured.titleLabel)}</strong>
          ${stampHtml(previousCaptured, "deste resultado")}
          <p>${escapeHtml(friendlyError(error))} As perguntas continuam sobre: ${escapeHtml(docName())}.</p>`,
          previousCaptured
        );
        /* A resposta limpa na ida é renomeada para o documento que voltou. */
        clearStaleBoxes();
        attachRetry(resultBox, "Tentar analisar de novo", analyze);
        return;
      }
      setDoc({
        kind: "pasted",
        text: input,
        sourceUrl: pairedSourceUrl,
        note: "Gemini falhou; extração local",
      });
      setBox(
        "analysis",
        renderLocalAnalysis(input, friendlyError(error), captured),
        captured
      );
      attachRetry(resultBox, "Tentar com Gemini de novo", analyze);
    }
  }

  $("#analyzeForm").addEventListener("submit", (event) => {
    event.preventDefault();
    analyze();
  });

  education.addEventListener("change", () => {
    state.education = education.value;
    renderPlan();
  });
  license.addEventListener("change", () => {
    state.license = license.value;
    renderPlan();
  });

  /* Barra inferior: marca a seção visível (mobile). */
  const bottomLinks = [...document.querySelectorAll(".bottom-nav a")];
  if ("IntersectionObserver" in window && bottomLinks.length) {
    const byId = new Map(bottomLinks.map((a) => [a.getAttribute("href").slice(1), a]));
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          bottomLinks.forEach((a) => a.removeAttribute("aria-current"));
          byId.get(entry.target.id)?.setAttribute("aria-current", "true");
        });
      },
      { rootMargin: "-40% 0px -55% 0px" }
    );
    byId.forEach((_, id) => {
      const section = document.getElementById(id);
      if (section) observer.observe(section);
    });
  }

  renderContestCards();
  renderDetail();
  renderPlan();
  renderFaq();
  /* Placeholders iniciais já nomeiam o exemplo local GMI no HTML. */
  markBox("answer", currentCapturedDoc());
  markBox("analysis", currentCapturedDoc());
  updateDocIndicator();
  updateCounters();
  checkHealth();
})();
