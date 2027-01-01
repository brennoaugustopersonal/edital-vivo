/*
  Interface do Edital Vivo.

  Integração real com Gemini:
  - Este arquivo roda no navegador e NÃO deve conter chave de API.
  - assets/config.js define somente a URL pública do Cloudflare Worker.
  - O navegador chama GET /health, POST /api/analyze e POST /api/ask.
  - O Worker lê a chave do secret do servidor e chama o Gemini.
  - Se o Worker/Gemini falhar, a interface avisa e usa fallback rotulado —
    nunca responde sobre um documento diferente do que está indicado.
  - A análise do texto de exemplo vem preparada (assets/exemplo.js), sempre
    rotulada, com botão para rodar ao vivo. As perguntas sugeridas chamam o
    Gemini; a resposta preparada só entra, rotulada, se a chamada falhar.
*/
(function () {
  "use strict";

  const API_URL = String(window.EDITAL_VIVO_API_URL || "").trim().replace(/\/$/, "");
  const { contests } = window.EDITAL_VIVO_DATA;
  const logic = window.EDITAL_VIVO_LOGIC;
  const MAX_QUESTION = 1000;
  const MAX_NOTICE = 120000;
  const MIN_NOTICE = 40;

  const EXAMPLE = window.EDITAL_VIVO_EXEMPLO;
  const EXAMPLE_TEXT = EXAMPLE.text;
  const preparedAnswer = (question) =>
    EXAMPLE.answers[logic.normalize(question).trim()] || null;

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
      .replaceAll("'", "&#039;")
      .replaceAll(/R\$ (?=\d)/g, "R$\u00a0");
  }

  function prefersReducedMotion() {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }
  function scrollToEl(el) {
    el.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
  }

  /* No celular o resultado fica abaixo do formulário: leva a pessoa até ele. */
  function revealBox(box) {
    const { top } = box.getBoundingClientRect();
    if (top < 60 || top > window.innerHeight * 0.45) scrollToEl(box);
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
      ok: "O servidor respondeu e tem o Gemini configurado. A chamada ao Gemini só acontece quando você pergunta ou analisa.",
      degraded: "Servidor no ar, mas o Gemini não está confirmado: modo local.",
      down: "O servidor não respondeu agora. Você ainda pode tentar; se falhar, o app avisa.",
      local: "Modo local: nenhum servidor configurado.",
    };
    const short = { checking: "Verificando…", ok: "Servidor no ar", degraded: "Modo local", down: "Sem resposta", local: "Modo local" };
    status.textContent = short[state.health] || short.down;
    $("#apiDetail").textContent = state.healthDetail || labels[state.health] || labels.down;
    status.dataset.health = state.health;
    if (isLocalMode()) {
      analyzeButton.textContent = "Analisar (extração local)";
      askButton.textContent = "Responder com os dados locais";
    } else {
      analyzeButton.textContent = "Analisar com Gemini";
      askButton.textContent = "Perguntar ao Gemini";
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
          "Servidor no ar, mas o modelo configurado não está na lista gratuita permitida: modo local.";
      } else if (response.ok && data?.ok && data.geminiConfigured) {
        /* modelAllowed ausente: não dá para confirmar, não exagerar. */
        state.health = "degraded";
        state.healthDetail =
          "Servidor respondeu, mas não confirmou o modelo permitido: modo local.";
      } else if (response.ok && data?.ok) {
        state.health = "degraded";
        state.healthDetail = "Servidor no ar, Gemini não configurado: modo local.";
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
    if (error?.unchecked) return "O Gemini respondeu, mas não consegui conferir as frases agora. Por isso nada da resposta é mostrado. Tente de novo.";
    if (error?.status === 429) return "Limite de uso do nível gratuito atingido agora. Espere um pouco e tente de novo; o exemplo preparado continua funcionando.";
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

  /* ---------- conferência no aparelho ---------- */
  /*
    O Worker grátis tem 10 ms de CPU por pedido: não cabe conferir um edital
    inteiro lá. A conferência roda aqui, num Web Worker, com o mesmo código.
    Sem suporte a módulo, o pedido vai sem `conferencia` e o servidor confere.
  */
  const CHECK_TIMEOUT = 45_000;
  let checker = null;
  function loadChecker() {
    if (checker) return checker.ready;
    const entry = { worker: null, waiting: new Map(), seq: 0 };
    checker = entry;
    entry.ready = new Promise((resolve) => {
      const giveUp = () => {
        entry.worker?.terminate();
        entry.waiting.forEach(({ reject }) => reject());
        if (checker === entry) checker = null;
        resolve(false);
      };
      const timer = setTimeout(giveUp, 8_000);
      try {
        entry.worker = new Worker("assets/validador/tarefa.js", { type: "module" });
      } catch {
        clearTimeout(timer);
        giveUp();
        return;
      }
      entry.worker.onerror = () => { clearTimeout(timer); giveUp(); };
      entry.worker.onmessage = ({ data }) => {
        if (data.pronto) { clearTimeout(timer); resolve(true); return; }
        const pending = entry.waiting.get(data.id);
        entry.waiting.delete(data.id);
        if (data.falhou) pending?.reject();
        else pending?.resolve(data.result);
      };
    });
    return entry.ready;
  }
  for (const type of ["pointerdown", "focusin"]) {
    document.addEventListener(type, () => { if (API_URL) loadChecker(); }, { once: true, passive: true });
  }

  function uncheckedError() {
    const error = new Error("unchecked");
    error.unchecked = true;
    return error;
  }
  async function checkHere(message) {
    if (!(await loadChecker())) throw uncheckedError();
    const entry = checker;
    const id = ++entry.seq;
    let timer;
    try {
      return await new Promise((resolve, reject) => {
        entry.waiting.set(id, { resolve, reject });
        timer = setTimeout(reject, CHECK_TIMEOUT);
        entry.worker.postMessage({ id, ...message });
      });
    } catch {
      entry.waiting.delete(id);
      throw uncheckedError();
    } finally {
      clearTimeout(timer);
    }
  }
  /* A saída crua (`bruto`) morre aqui: quem chama só recebe `result`. */
  async function askGemini(path, payload, signal) {
    const here = await loadChecker();
    const data = await postJson(path, here ? { ...payload, conferencia: "navegador" } : payload, signal);
    if (data.bruto === undefined) return data;
    const result = await checkHere({ bruto: data.bruto, input: payload.input, question: payload.question });
    return { ok: true, provider: data.provider, model: data.model, result };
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
    "#askButton,#analyzeButton,#question,#noticeInput,#backToExample,#education,#license,[data-suggested],[data-contest],[data-use-example],[data-ask-contest],[data-run-live]";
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
      <h3>${escapeHtml(title)}</h3>
      <ol class="wait-stages">${stages.map((stage, i) => `<li data-stage="${i}" class="${i === 0 ? "active" : ""}">${escapeHtml(stage)}</li>`).join("")}</ol>
      <p class="wait-meta">Tempo decorrido: <span data-elapsed aria-hidden="true">0s</span>
        <button class="button small ghost" type="button" data-cancel>Cancelar</button></p>`;
    revealBox(box);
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
        <h3>Resultado descartado</h3>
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
        text: EXAMPLE_TEXT,
        titleLabel: "texto de exemplo",
        stampLabel: "exemplo da GMI Imperatriz, resumido do edital",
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
        text: value,
        titleLabel: "texto que você colou",
        stampLabel: "texto que você colou",
      };
    }
    const current = contest || currentContest();
    return {
      key: `contest:${current.id}`,
      text: contestContext(current),
      titleLabel: current.shortName,
      stampLabel: `${current.shortName} (dados conferidos, não o texto integral do edital)`,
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
    return `<p class="doc-stamp" data-noun="${escapeHtml(noun)}">Documento: <strong>${escapeHtml(captured.stampLabel)}</strong></p>`;
  }
  function markBox(boxName, captured) {
    state.boxDoc[boxName] = captured.key;
    const box = boxName === "answer" ? $("#answer") : $("#analysisResult");
    if (box) box.dataset.docKey = captured.key;
  }
  /* Texto de cada documento já exibido: alimenta "Ver no texto". */
  const sourceTexts = new Map();
  /* Escreve numa caixa já registrando a qual documento ela se refere. */
  function setBox(boxName, html, captured) {
    const box = boxName === "answer" ? $("#answer") : $("#analysisResult");
    box.innerHTML = html;
    markBox(boxName, captured);
    sourceTexts.set(captured.key, captured.text);
    $("#announcer").textContent = box.querySelector("h3")?.textContent || "";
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
        title: "Nenhuma resposta ainda",
        body: "Toque numa pergunta ou escreva a sua. Resposta de outro documento não fica aqui.",
        noun: "desta resposta",
      },
      {
        name: "analysis",
        selector: "#analysisResult",
        title: "Nenhuma análise ainda",
        body: "Cole um texto e analise, ou use o exemplo. Resultado de outro documento não fica aqui.",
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
        <h3>${escapeHtml(title)}</h3>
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
      ? ". Você alterou o texto e ainda não analisou a nova versão."
      : hasUnanalyzedNotice()
        ? ". Há texto digitado ainda não analisado; as perguntas continuam sobre o documento indicado."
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
        <h3>Texto restaurado, ainda não analisado</h3>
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

  /* ---------- fonte por afirmação ---------- */
  const SOURCE_NAMES = {
    contest: "Fonte: dados conferidos, não é citação oficial",
    example: "Fonte: texto de exemplo",
    pasted: "Fonte: seu texto",
  };
  const VALUE_PATTERN =
    /R\$\s?\d[\d.]*(?:,\d{2})?|\d{1,2}\/\d{1,2}\/\d{2,4}|\d{1,2}º? de [a-zç]+ de \d{4}|\d+(?:\s*\([^)]{3,40}\))?\s+(?:vagas?|anos|dias|horas)/gi;

  /* Passa o marca-texto na parte da frase que sustenta o valor mostrado. */
  function markEvidence(quote, value) {
    const text = String(quote);
    const exact = value ? logic.findQuoteSpan(text, value) : null;
    const spans = exact
      ? [exact]
      : [...text.matchAll(VALUE_PATTERN)].map((match) => ({ start: match.index, end: match.index + match[0].length }));
    if (!spans.length) return `<mark>${escapeHtml(text)}</mark>`;
    let html = "";
    let cursor = 0;
    for (const { start, end } of spans) {
      html += `${escapeHtml(text.slice(cursor, start))}<mark>${escapeHtml(text.slice(start, end))}</mark>`;
      cursor = end;
    }
    return html + escapeHtml(text.slice(cursor));
  }

  /*
    A frase do texto enviado, sempre do lado da afirmação. O rótulo segue a
    origem CAPTURADA na operação, nunca o documento que estiver atual.
  */
  function sourceBlock(quote, { kind, page, value } = {}) {
    if (!quote) {
      return `<p class="source is-missing">Sem frase de fonte: confira no edital oficial.</p>`;
    }
    return `
      <figure class="source">
        <blockquote>${markEvidence(quote, value)}</blockquote>
        <figcaption>
          <span>${escapeHtml(SOURCE_NAMES[kind] || SOURCE_NAMES.pasted)}${page ? `, página ${escapeHtml(page)}` : ""}</span>
          <button class="link-button" type="button" data-show-source="${escapeHtml(quote)}" aria-label="Ver no texto: ${escapeHtml(String(quote).slice(0, 80))}">Ver no texto</button>
        </figcaption>
      </figure>`;
  }

  /* Abre o documento daquela caixa com a frase marcada e em vista. */
  function showSource(button) {
    const dialog = $("#sourceDialog");
    const key = button.closest("[data-doc-key]")?.dataset.docKey;
    const text = sourceTexts.get(key) || "";
    const span = logic.findQuoteSpan(text, button.dataset.showSource);
    $("#sourceDialogNote").textContent = span
      ? "É esta a frase que sustenta a resposta. Leia o que vem antes e depois."
      : "Não consegui marcar a posição exata; o texto completo está abaixo.";
    $("#sourceDialogText").innerHTML = span
      ? `${escapeHtml(text.slice(0, span.start))}<mark>${escapeHtml(text.slice(span.start, span.end))}</mark>${escapeHtml(text.slice(span.end))}`
      : escapeHtml(text);
    dialog.showModal();
    const mark = dialog.querySelector("mark");
    if (mark) mark.scrollIntoView({ block: "center" });
    else $("#sourceDialogText").scrollTop = 0;
    /* <dialog> devolve o foco ao botão que abriu. */
  }
  document.addEventListener("click", (event) => {
    const opener = event.target.closest("[data-show-source]");
    if (opener) showSource(opener);
    if (event.target.closest("#sourceDialogClose") || event.target.id === "sourceDialog") {
      $("#sourceDialog").close();
    }
  });

  function gapList(items, title = "O texto não diz") {
    if (!Array.isArray(items) || !items.length) return "";
    return `
      <div class="gaps">
        <h4>${escapeHtml(title)}</h4>
        <ul>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>
      </div>`;
  }

  const FIELDS = [
    ["orgao", "Órgão"], ["cargo", "Cargo"], ["vagas", "Vagas"],
    ["remuneracao", "Remuneração"], ["taxa_inscricao", "Taxa"],
    ["escolaridade", "Escolaridade"], ["cnh", "CNH"],
  ];

  /* Seção com itens resumidos e, quando o resumo não passou, a frase inteira. */
  function claimSection(title, key, result, kind, renderClaim, valueOf) {
    const claims = Array.isArray(result[key]) ? result[key] : [];
    const literals = (result.trechos_literais || []).filter((item) => item.secao === key);
    if (!claims.length && !literals.length) return "";
    return `
      <section class="result-section">
        <h4>${escapeHtml(title)}</h4>
        <ul class="claims">
          ${claims.map((item) => `
            <li class="claim">
              <p class="claim-text">${renderClaim(item)}</p>
              ${sourceBlock(item.fonte_trecho, { kind, page: item.pagina, value: valueOf(item) })}
            </li>`).join("")}
          ${literals.map((item) => `
            <li class="claim is-literal">
              <p class="claim-text">${escapeHtml(item.tema)} <span class="tag">frase do edital, sem resumo</span></p>
              ${sourceBlock(item.texto, { kind, page: item.pagina })}
            </li>`).join("")}
        </ul>
      </section>`;
  }

  /* Conta só o que está na tela: afirmações, quantas têm frase, lacunas. */
  function receipt(result) {
    const heads = FIELDS.filter(([field]) => result[field] || result.manchetes?.[field]?.texto_literal);
    const items = ["prazos", "requisitos", "documentos", "checklist"].flatMap((key) => result[key] || []);
    const literals = result.trechos_literais || [];
    const total = heads.length + items.length + literals.length;
    const sourced = heads.filter(([field]) => result.manchetes?.[field]?.fonte_trecho).length +
      items.filter((item) => item.fonte_trecho).length + literals.length;
    const gaps = (result.lacunas || []).length;
    return `<p class="receipt"><strong>${sourced} de ${total}</strong> informações com a frase do texto ao lado${gaps ? `, <strong>${gaps}</strong> ${gaps === 1 ? "aviso ou lacuna" : "avisos ou lacunas"}` : ""}.
      <span class="en" lang="en">${sourced} of ${total} items show their source sentence.</span></p>`;
  }

  function renderGeminiAnalysis(payload, kind, captured, { prepared = false, seconds = null } = {}) {
    const result = payload.result || {};
    const provenance = prepared
      ? `<p class="prepared-note"><strong>Resultado preparado</strong> do texto de exemplo, para você ver na hora. Não é chamada ao vivo.<span class="en" lang="en">Prepared result so you can look right away. Run it live below.</span></p>`
      : `<p class="live-note">Gemini ao vivo${seconds ? `, ${seconds} s` : ""}. Modelo: ${escapeHtml(payload.model || "Gemini")}.</p>`;
    if (result.encontrado === false) {
      return `
        <h3>Não achei um edital aqui</h3>
        ${stampHtml(captured, "deste resultado")}
        ${provenance}
        <p>${escapeHtml(result.resumo_simples || "O Gemini não localizou prazos nem requisitos com fonte nesse texto.")}</p>
        ${gapList(result.lacunas)}`;
    }
    const facts = FIELDS.map(([field, label]) => {
      const head = result.manchetes?.[field];
      const value = result[field];
      if (!value && !head?.texto_literal) return "";
      return `
        <li class="fact ${value ? "" : "is-literal"}">
          <p class="fact-label">${escapeHtml(label)}${value ? "" : ` <span class="tag">${head.quadro ? "quadro do edital, na ordem do texto" : "frase do edital, sem resumo"}</span>`}</p>
          ${value ? `<p class="fact-value">${escapeHtml(value)}</p>` : ""}
          ${sourceBlock(head?.fonte_trecho, { kind, value })}
        </li>`;
    }).join("");

    return `
      <h3>O que este texto diz</h3>
      ${stampHtml(captured, "deste resultado")}
      ${provenance}
      ${result.resumo_simples && result.resumo_conferido !== false ? `<p class="result-summary">${escapeHtml(result.resumo_simples)}</p>` : ""}
      ${receipt(result)}
      ${facts ? `<ul class="facts">${facts}</ul>` : ""}
      ${claimSection("Prazos", "prazos", result, kind, (item) =>
        `${escapeHtml(item.rotulo)}: <strong>${escapeHtml(item.data || "data não localizada")}</strong>`, (item) => item.data)}
      ${claimSection("Requisitos", "requisitos", result, kind, (item) => escapeHtml(item.texto), (item) => item.texto)}
      ${claimSection("Documentos", "documentos", result, kind, (item) => escapeHtml(item.texto), (item) => item.texto)}
      ${claimSection("O que fazer", "checklist", result, kind, (item) =>
        `<strong>${escapeHtml(item.titulo)}</strong>. ${escapeHtml(item.detalhe)}`, () => null)}
      ${gapList(result.alertas, "Atenção")}
      ${gapList(result.lacunas, "Lacunas e avisos")}
      <div class="button-row">
        <button class="button primary" type="button" data-go-ask>Perguntar sobre este texto</button>
        ${prepared && API_URL && !isLocalMode() ? `<button class="button ghost" type="button" data-run-live>Rodar ao vivo no Gemini</button>` : ""}
        <button class="button ghost" type="button" data-print-result>Imprimir análise</button>
      </div>
      <p class="fine-print">Confira prazos e requisitos no edital oficial antes de pagar ou viajar.</p>`;
  }

  $("#analysisResult").addEventListener("click", (event) => {
    if (event.target.closest("[data-go-ask]")) {
      scrollToEl($("#perguntas"));
      $("[data-suggested]").focus({ preventScroll: true });
    }
    if (event.target.closest("[data-run-live]")) analyze({ live: true });
    if (event.target.closest("[data-print-result]")) printSheet("analysis");
  });

  function resultList(title, items, renderItem) {
    if (!Array.isArray(items) || !items.length) return "";
    return `
      <div class="result-section">
        <h4>${escapeHtml(title)}</h4>
        <ul>${items.map((item) => `<li>${renderItem(item)}</li>`).join("")}</ul>
      </div>`;
  }

  /* Frases de reserva do Worker: não acrescentam nada ao título da lacuna. */
  const GENERIC_NOTES = new Set([
    "O trecho enviado não traz essa informação; confira no edital oficial.",
    "Confira o edital oficial ou cole a parte do texto que trata do assunto.",
  ]);

  /* Uma pergunta respondida: afirmação, frase, e o que fazer depois. */
  function renderAnswer(result, { kind, captured, note, sourceUrl, contest }) {
    const related = !result.encontrado && result.trecho_relacionado?.texto;
    const notes = (result.lacunas || []).filter((item) => !GENERIC_NOTES.has(item));
    const nextStep = GENERIC_NOTES.has(result.proximo_passo) ? "" : result.proximo_passo;
    return `
      <h3>${result.encontrado ? "Resposta" : "Sem resposta confirmada no texto"}</h3>
      ${stampHtml(captured, "desta resposta")}
      ${note}
      ${result.encontrado
        ? `<p class="answer-text">${escapeHtml(result.resposta)}</p>`
        : `<p>Nenhuma frase enviada sustenta uma resposta, então o app não chuta. Confira o edital oficial ou cole a parte que trata do assunto.<span class="en" lang="en">No sentence in this text confirms an answer, so the app does not guess.</span></p>`}
      ${result.encontrado ? sourceBlock(result.fonte_trecho, { kind, page: result.pagina }) : ""}
      ${related ? `
        <div class="related">
          <p><strong>Frase que o Gemini apontou.</strong> Ela não sustenta uma resposta pronta; leia e decida.</p>
          ${sourceBlock(related, { kind })}
        </div>` : ""}
      ${gapList(notes, "Lacunas e avisos")}
      ${kind === "contest" ? `<p class="fine-print">O Gemini leu os dados conferidos em ${escapeHtml(contest.verifiedAt || "31/12/2026")}, não o edital integral.</p>` : ""}
      ${nextStep ? `<p><strong>Próximo passo:</strong> ${escapeHtml(nextStep)}</p>` : ""}
      ${sourceUrl ? `<p>${extLink(sourceUrl, kind === "pasted" ? "Abrir link que você informou" : "Conferir na fonte oficial")}</p>` : ""}`;
  }

  function renderLocalAnalysis(input, fallbackMessage = "", captured) {
    const result = logic.analyzeLocally(input);
    return `
      ${fallbackMessage ? `<p class="fallback-note"><strong>Fallback local (não é Gemini):</strong> ${escapeHtml(fallbackMessage)}</p>` : ""}
      <h3>${result.ok ? "Extração local, sem Gemini" : "Falta o edital"}</h3>
      ${stampHtml(captured, "deste resultado")}
      <p>${escapeHtml(result.message)}</p>
      ${result.findings ? `<ul>${result.findings.map((finding) => `<li>${escapeHtml(finding)}</li>`).join("")}</ul>` : ""}`;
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
            aria-label="Selecionar exemplo ${escapeHtml(contest.shortName)}, ${escapeHtml(contest.role)}, ${escapeHtml(contest.location)}">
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
            <span class="selected-mark" ${selected ? "" : "hidden"}>Selecionado</span>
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
      if (scroll) scrollToEl($("#detail"));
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
    if (scroll) scrollToEl($("#detail"));
  }

  function renderDetail() {
    const contest = currentContest();
    $("#detailKicker").textContent = `${contest.notice} · ${contest.board}`;
    $("#detailTitle").textContent = `${contest.title}: ${contest.role}`;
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
          <div class="stat"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong><small>${escapeHtml(note)}</small>${source ? `<cite class="field-source">${escapeHtml(source)}</cite>` : ""}</div>`
      )
      .join("");

    $("#timeline").innerHTML = contest.dates
      .map(
        (date) => `
          <li><time>${escapeHtml(date.display)}</time><div><strong>${escapeHtml(date.label)}</strong><p>${escapeHtml(date.detail)}</p>${date.sourceRef ? `<cite class="field-source">${escapeHtml(date.sourceRef)}</cite>` : ""}</div></li>`
      )
      .join("");

    $("#requirements").innerHTML = contest.requirements
      .map((item) => `<li>${escapeHtml(item)}</li>`)
      .join("");

    $("#gapBox").innerHTML = `<strong>O edital não diz, e o app não inventa:</strong><ul>${contest.gaps
      .map((gap) => `<li>${escapeHtml(gap)}</li>`)
      .join("")}</ul>`;

    $("#sourceNote").textContent =
      `Dados conferidos em ${contest.verifiedAt || contest.updatedAt || "data não registrada"} contra o edital de abertura. Use os links oficiais para confirmar retificações, documentos e prazos antes de qualquer decisão.`;
    $("#sourceLinks").innerHTML = contest.sources
      .map((source) => extLink(source.url, source.label))
      .join("") + `<button class="button primary" type="button" data-ask-contest>Perguntar sobre este edital</button>`;

    /* Trechos literais conferidos, com página/item. */
    const excerptsBox = $("#sourceExcerpts");
    const excerpts = contest.exampleExcerpts || [];
    excerptsBox.innerHTML = excerpts.length
      ? `<ul class="excerpts">${excerpts
            .map((item) => `
              <li><blockquote><mark>${escapeHtml(item.excerpt || item.text || "")}</mark></blockquote>${item.sourceRef ? `<cite class="field-source">${escapeHtml(item.sourceRef)}</cite>` : ""}</li>`)
            .join("")}</ul>`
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
    renderPlanDone(items, Boolean(items.length) && done === items.length);
    if (announce) {
      $("#progressAnnounce").textContent =
        done === items.length && items.length
          ? `Checklist completo: ${done} de ${items.length} itens. Próximo passo: revisar retificações na fonte oficial.`
          : `${done} de ${items.length} itens concluídos (${percent}%).`;
    }
  }

  /* 100%: o plano muda de "o que falta" para "o que vem agora". */
  function renderPlanDone(items, complete) {
    const contest = currentContest();
    const panel = $("#planDone");
    $("#checklistCard").classList.toggle("is-complete", complete);
    panel.hidden = !complete;
    if (!complete) {
      panel.innerHTML = "";
      return;
    }
    const prova = logic.findDateByType(contest, "prova");
    panel.innerHTML = `
      <p class="plan-done-title">Plano completo</p>
      <p>Você marcou os ${items.length} itens. ${prova ? `Agora é estudar para a prova de ${escapeHtml(prova.display)} e` : "Agora é"} rever a fonte oficial toda semana: uma retificação pode mudar prazo ou regra.</p>
      <p>${extLink(contest.sources[0].url, "Ver retificações na fonte oficial")}</p>`;
  }

  /* ---------- imprimir e compartilhar ---------- */
  function currentPlan() {
    const contest = currentContest();
    const profile = { education: state.education, license: state.license };
    const keyPrefix = `${contest.id}:${state.education}:${state.license}:`;
    return {
      contest,
      verdict: logic.evaluateProfile(contest, profile),
      items: logic.buildChecklist(contest, profile),
      isDone: (item) => Boolean(state.checked[keyPrefix + item.id]),
    };
  }

  function planSheetHtml() {
    const { contest, verdict, items, isDone } = currentPlan();
    return `
      <h1>${escapeHtml(contest.title)}</h1>
      <p>${escapeHtml(contest.role)}. ${escapeHtml(contest.notice)}, ${escapeHtml(contest.board)}.</p>
      <p><strong>${escapeHtml(verdict.title)}</strong> ${escapeHtml(verdict.message)}</p>
      <h2>Prazos</h2>
      <ul>${contest.dates.map((date) => `<li><strong>${escapeHtml(date.label)}: ${escapeHtml(date.display)}</strong><br>${escapeHtml(date.sourceRef || "")}</li>`).join("")}</ul>
      <h2>Checklist</h2>
      <ul class="print-checks">${items.map((item) => `<li>${isDone(item) ? "☑" : "☐"} <strong>${escapeHtml(item.title)}</strong><br>${escapeHtml(item.detail)}</li>`).join("")}</ul>
      <h2>O edital não diz</h2>
      <ul>${contest.gaps.map((gap) => `<li>${escapeHtml(gap)}</li>`).join("")}</ul>
      <p>Fonte oficial: ${escapeHtml(contest.sources[0].url)}</p>
      <p>Dados conferidos em ${escapeHtml(contest.verifiedAt)}. Retificações podem mudar tudo: o edital oficial prevalece. Feito no Edital Vivo.</p>`;
  }

  /* Ctrl+P também sai certo: a folha é montada no beforeprint. */
  let printTarget = "plan";
  function fillPrintSheet() {
    if (printTarget === "analysis") {
      const clone = $("#analysisResult").cloneNode(true);
      clone.querySelectorAll("button, .en").forEach((el) => el.remove());
      $("#printSheet").innerHTML = `<h1>Análise do edital</h1>${clone.innerHTML}`;
    } else $("#printSheet").innerHTML = planSheetHtml();
  }
  function printSheet(target) {
    printTarget = target;
    fillPrintSheet();
    window.print();
  }
  window.addEventListener("beforeprint", fillPrintSheet);
  window.addEventListener("afterprint", () => {
    printTarget = "plan";
    $("#printSheet").innerHTML = "";
  });
  $("#printPlan").addEventListener("click", () => printSheet("plan"));

  $("#sharePlan").addEventListener("click", async () => {
    const { contest, items, isDone } = currentPlan();
    const appUrl = /^https:/.test(window.location.origin) ? `${window.location.origin}/` : "";
    const text = logic.planText(contest, items, isDone, appUrl);
    const status = $("#shareStatus");
    if (navigator.share) {
      try {
        await navigator.share({ title: `Plano: ${contest.title}`, text });
        status.textContent = "Plano compartilhado.";
        return;
      } catch (error) {
        if (error?.name === "AbortError") {
          status.textContent = "Compartilhamento cancelado.";
          return;
        }
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      status.textContent = "Plano copiado. Cole no WhatsApp, no e-mail ou nas suas notas.";
    } catch {
      status.textContent = "O navegador não deixou copiar. Use “Imprimir plano” e salve em PDF.";
    }
  });

  function renderPlan() {
    const contest = currentContest();
    const profile = { education: state.education, license: state.license };
    const verdict = logic.evaluateProfile(contest, profile);
    $("#planContest").textContent = contest.shortName;
    $("#shareStatus").textContent = "";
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
  function loadExample() {
    stashUnanalyzedDraft();
    noticeInput.value = EXAMPLE_TEXT;
    state.pendingSourceUrl = null;
    setDoc({ kind: "example", text: EXAMPLE_TEXT, sourceUrl: EXAMPLE.sourceUrl });
    updateCounters();
    /* Resposta de outro documento não fica sob o indicador do exemplo. */
    clearStaleBoxes({ restore: false });
  }
  /* Um toque: carrega o texto identificado e já mostra a análise preparada. */
  function useExample() {
    if (state.busy) return;
    loadExample();
    showPreparedAnalysis();
    const box = $("#analysisResult");
    scrollToEl(box);
    box.focus({ preventScroll: true });
  }
  function showPreparedAnalysis() {
    const captured = capturedDoc("example");
    const box = setBox(
      "analysis",
      renderGeminiAnalysis({ result: EXAMPLE.analysis }, "example", captured, { prepared: true }),
      captured
    );
    attachRestoreDraft(box);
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
      <h3>Voltamos ao edital de exemplo</h3>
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

  /* ---------- perguntas sugeridas (ao vivo, com reserva rotulada) ---------- */
  document.querySelectorAll("[data-suggested]").forEach((button) => {
    button.addEventListener("click", async () => {
      if (state.busy) return;
      const question = button.dataset.suggested;
      /* Não apagar pergunta digitada: só preenche o campo se estiver vazio/igual. */
      const typedQuestion = questionInput.value.trim();
      const isSuggestion = [...document.querySelectorAll("[data-suggested]")]
        .some((chip) => chip.dataset.suggested === typedQuestion);
      const preservedQuestion = Boolean(typedQuestion) && !isSuggestion;
      if (!preservedQuestion) questionInput.value = question;
      updateCounters();
      if (state.doc.dirty || (state.doc.kind === "pasted" && hasUnanalyzedNotice())) {
        showUnanalyzedWarning();
        return;
      }
      /* O exemplo da GMI tem um texto identificado: é sobre ele que se pergunta. */
      if (state.doc.kind === "contest" && state.contestId === "gmi") loadExample();
      await askLive(question);
      if (preservedQuestion) {
        const note = document.createElement("p");
        note.className = "fine-print";
        note.textContent =
          "Sua pergunta digitada continua no campo; esta resposta é da pergunta sugerida que você tocou.";
        $("#answer").appendChild(note);
      }
      attachRestoreDraft($("#answer"));
    });
  });

  function showUnanalyzedWarning() {
    const captured = currentCapturedDoc();
    setBox(
      "answer",
      `
      <h3>Há texto ainda não analisado</h3>
      ${stampHtml(captured, "desta resposta")}
      <p>Para não responder pelo documento errado, clique em “Analisar” com o texto novo ou em “Voltar ao edital de exemplo” (seu rascunho fica guardado). Nenhuma chamada foi feita.</p>`,
      captured
    );
  }

  /* Repetir a mesma pergunta no mesmo documento não gasta cota de novo. */
  const answeredLive = new Map();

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
    const cacheKey = `${captured.key}|${logic.normalize(question).trim()}`;
    const show = (payload, note) =>
      setBox("answer", renderAnswer(payload.result || {}, { kind, captured, note, sourceUrl, contest }), captured);

    const renderLocalFallback = (message) => {
      const prepared = kind === "example" ? preparedAnswer(question) : null;
      if (prepared) {
        show({ result: prepared }, `<p class="prepared-note"><strong>Resposta preparada</strong>, não é Gemini ao vivo. ${escapeHtml(message)}</p>`);
      } else if (kind === "contest") {
        const answer = logic.answerQuestion(contest, question);
        setBox(
          "answer",
          `
          <p class="fallback-note"><strong>Fallback local:</strong> ${escapeHtml(message)}</p>
          <h3>Resposta com dados locais registrados</h3>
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
          <h3>Sem resposta agora</h3>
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

    if (answeredLive.has(cacheKey)) {
      show(answeredLive.get(cacheKey), `<p class="live-note">Resposta do Gemini já obtida nesta visita. Nenhuma chamada nova.</p>`);
      revealBox(answerBox);
      return;
    }

    const started = performance.now();
    const token = beginOperation({ kind, contestId: contest.id, text: docText, sourceUrl, question });
    markBox("answer", captured);
    try {
      const payload = await runWithWait({
        box: answerBox,
        button,
        token,
        title: "Perguntando ao Gemini…",
        stages: ["Enviando pergunta e documento", "Gemini lendo o texto", "Conferindo a frase citada"],
        run: (controller) =>
          askGemini("/api/ask", { input, question, sourceUrl }, controller.signal),
      });
      answeredLive.set(cacheKey, payload);
      const seconds = ((performance.now() - started) / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 });
      show(payload, `<p class="live-note">Gemini ao vivo, ${seconds} s.</p>`);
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
        <h3>Escreva uma pergunta primeiro</h3>
        ${stampHtml(captured, "desta resposta")}
        <p>Ex.: “Quanto custa?” ou toque numa pergunta sugerida. Nenhuma chamada foi feita.</p>`,
        captured
      );
      questionInput.focus();
      return;
    }
    if (state.busy) return;
    if (state.doc.dirty || hasUnanalyzedNotice()) {
      showUnanalyzedWarning();
      return;
    }
    askLive(question);
  });

  /* ---------- analisar ---------- */
  async function analyze({ live = false } = {}) {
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
        <h3>Cole um texto ou use o exemplo</h3>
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
        <h3>Link recebido, mas ainda não baixado</h3>
        ${stampHtml(captured, "deste resultado")}
        <p>Por segurança, esta versão não busca URL automaticamente. Abra a fonte oficial, copie o texto do edital e cole aqui: o link fica pareado apenas com esse próximo texto. As perguntas continuam sobre: ${escapeHtml(docName())}.</p>
        <p>${extLink(input, "Abrir link informado")}</p>`,
        captured
      );
      return;
    }

    /* O exemplo mostra o resultado preparado; "Rodar ao vivo" chama o Gemini. */
    const kind = input === EXAMPLE_TEXT ? "example" : "pasted";
    if (kind === "example" && !live) {
      loadExample();
      showPreparedAnalysis();
      revealBox(resultBox);
      return;
    }

    if (input.length < MIN_NOTICE) {
      const captured = currentCapturedDoc();
      setBox(
        "analysis",
        `
        <h3>Texto curto demais para analisar</h3>
        ${stampHtml(captured, "deste resultado")}
        <p>Cole um trecho maior (pelo menos ${MIN_NOTICE} caracteres), com prazos e requisitos. Nenhuma chamada foi feita.</p>`,
        captured
      );
      noticeInput.focus();
      return;
    }

    const previousDoc = { ...state.doc };
    const pairedSourceUrl = kind === "example" ? EXAMPLE.sourceUrl : state.pendingSourceUrl;
    state.pendingSourceUrl = null;
    const captured = capturedDoc(kind, null, input);
    setDoc({
      kind,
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
      setDoc({ kind, text: input, sourceUrl: pairedSourceUrl, note: "extração local" });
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

    const started = performance.now();
    const profile = { education: state.education, license: state.license };
    const token = beginOperation({ kind, text: input, sourceUrl: pairedSourceUrl });
    markBox("analysis", captured);
    try {
      const payload = await runWithWait({
        box: resultBox,
        button,
        token,
        title: "Gemini lendo o edital…",
        stages: ["Enviando o texto", "Gemini lendo o edital", "Conferindo cada frase citada"],
        run: (controller) =>
          askGemini(
            "/api/analyze",
            { input, sourceUrl: pairedSourceUrl, profile },
            controller.signal
          ),
      });
      setDoc({ kind, text: input, sourceUrl: pairedSourceUrl });
      setBox("analysis", renderGeminiAnalysis(payload, kind, captured, {
        seconds: ((performance.now() - started) / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 }),
      }), captured);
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
          <h3>Análise cancelada</h3>
          ${stampHtml(previousCaptured, "deste resultado")}
          <p>${escapeHtml(friendlyError(error))} As perguntas continuam sobre: ${escapeHtml(docName())}.</p>`,
          previousCaptured
        );
        /* A resposta limpa na ida é renomeada para o documento que voltou. */
        clearStaleBoxes();
        attachRetry(resultBox, "Tentar analisar de novo", () => analyze({ live: true }));
        return;
      }
      if (kind === "example") {
        setDoc({ kind, text: input, sourceUrl: pairedSourceUrl });
        showPreparedAnalysis();
        resultBox.insertAdjacentHTML("afterbegin",
          `<p class="fallback-note"><strong>A chamada ao vivo falhou.</strong> ${escapeHtml(friendlyError(error))} Abaixo está o resultado preparado.</p>`);
        return;
      }
      setDoc({
        kind,
        text: input,
        sourceUrl: pairedSourceUrl,
        note: "Gemini falhou; extração local",
      });
      setBox(
        "analysis",
        renderLocalAnalysis(input, friendlyError(error), captured),
        captured
      );
      attachRetry(resultBox, "Tentar com Gemini de novo", () => analyze({ live: true }));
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

  /*
    Tab até um campo alto: o navegador rola só até o cursor de texto e a barra
    inferior cobre o resto do campo. Completa a rolagem quando cabe na tela.
  */
  document.addEventListener("focusin", (event) => {
    const bar = document.querySelector(".bottom-nav");
    if (!event.target.matches("textarea, select") || getComputedStyle(bar).position !== "fixed") return;
    requestAnimationFrame(() => {
      const box = event.target.getBoundingClientRect();
      const hidden = box.bottom + 12 - bar.getBoundingClientRect().top;
      const room = box.top - document.querySelector(".topbar").offsetHeight - 12;
      if (hidden > 0 && room > 0) window.scrollBy({ top: Math.min(hidden, room), behavior: "auto" });
    });
  });

  /* No celular, o detalhe abre só com prazos; o resto fica a um toque. */
  if (window.matchMedia("(max-width: 60rem)").matches) {
    document.querySelectorAll("[data-fold]").forEach((panel) => panel.removeAttribute("open"));
  }

  /* "Perguntar sobre este edital": o documento volta a ser o edital escolhido. */
  $("#sourceLinks").addEventListener("click", (event) => {
    if (!event.target.closest("[data-ask-contest]") || state.busy) return;
    if (state.doc.kind !== "contest") {
      stashUnanalyzedDraft();
      noticeInput.value = "";
      state.pendingSourceUrl = null;
      setDoc({ kind: "contest" });
      updateCounters();
    }
    clearStaleBoxes();
    updateDocIndicator();
    scrollToEl($("#perguntas"));
    $("#docIndicator").focus({ preventScroll: true });
  });

  /* Dicas em inglês: ligadas para quem não navega em português; sempre opcionais. */
  const enToggles = [...document.querySelectorAll("[data-en-toggle]")];
  function setEnglishHints(on) {
    document.documentElement.dataset.en = on ? "on" : "off";
    enToggles.forEach((button) => {
      button.setAttribute("aria-pressed", String(on));
      if (button.classList.contains("link-button")) {
        button.textContent = on ? "Hide English hints" : "Show English hints";
      }
    });
  }
  enToggles.forEach((button) => button.addEventListener("click", () => {
    const on = document.documentElement.dataset.en !== "on";
    setEnglishHints(on);
    storageSet("edital-vivo-en", { on });
  }));
  const savedEnglish = storageGet("edital-vivo-en").on;
  setEnglishHints(typeof savedEnglish === "boolean"
    ? savedEnglish
    : !/^pt/i.test(navigator.language || "pt"));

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
