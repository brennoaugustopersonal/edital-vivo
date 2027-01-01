/*
  Edital Vivo — camada de evidência.

  O validador de worker.js decide se uma PARÁFRASE do modelo pode ser exibida.
  Sozinho, ele descarta muita informação verdadeira: basta uma palavra da
  cláusula não aparecer na paráfrase. Este módulo resolve isso sem afrouxar
  nada, com três peças:

  1. Cláusula literal — localiza a citação no texto enviado e devolve a
     cláusula COMPLETA como está lá (com a frase que governa a lista e o
     fragmento restritivo vizinho). Ela sustenta a si mesma.
  2. Via curta por lista POSITIVA — uma versão resumida ("50 vagas") só é
     aceita se toda palavra restante da cláusula for conhecida e inofensiva.
     Palavra desconhecida reprova. Não existe lista de palavras proibidas
     para ficar incompleta.
  3. Marcadores — recortes que o validador deixava passar (por cargo, a cada
     dois anos, resultado parcial, desde 2025, edital anterior...).

  Nada aqui chama rede e nada vem do modelo além da posição da citação.
*/

/* ---------- normalização com mapa para o texto original ---------- */

const SAME_CHAR = {
  "“": "\"", "”": "\"", "„": "\"", "«": "\"", "»": "\"", "‘": "'", "’": "'",
  "–": "-", "—": "-", "−": "-", "‐": "-", "‑": "-", "º": "o", "°": "o", "ª": "a", "\u00a0": " ",
};

/* Um caractere de saída por caractere de entrada: os índices continuam valendo. */
export function fold(text) {
  let out = "";
  const source = String(text ?? "");
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (SAME_CHAR[char]) { out += SAME_CHAR[char]; continue; }
    const code = char.charCodeAt(0);
    if (code < 128) { out += char.toLowerCase(); continue; }
    const base = char.normalize("NFD")[0].toLowerCase();
    out += base.length === 1 ? base : char;
  }
  return out;
}

/*
  Texto copiado de PDF quebra frase no meio da linha. Sem religar, a cláusula
  termina na quebra e a restrição da linha de baixo some. Só religa quando a
  linha de cima não fechou e a de baixo continua a frase.
*/
export function reflowNotice(text) {
  const lines = String(text ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/\u00ad/g, "")
    .split("\n");
  const out = [];
  for (const line of lines) {
    const current = line.trim();
    const previous = out.length ? out[out.length - 1] : "";
    if (!current || !previous || !continues(previous, current)) {
      out.push(line.trimEnd());
      continue;
    }
    out[out.length - 1] = /[a-zà-ÿ]-$/.test(previous) && /^[a-zà-ÿ]/.test(current)
      ? previous.slice(0, -1) + current
      : `${previous} ${current}`;
  }
  return pairCalendarRows(out).join("\n");
}

/*
  Calendário em tabela sai do PDF com o evento numa linha e a data em outra.
  Junta os dois (só espaço muda) quando o par é inequívoco: um evento, uma
  data, sem sobra antes. Dois eventos seguidos de duas datas, ou data antes do
  evento, ficam como estão: adivinhar o par trocaria a data de um prazo.
*/
const CELL_DATE = String.raw`\d{1,2}[/.]\d{1,2}[/.]\d{2,4}`;
const DATE_CELL = new RegExp(String.raw`^(?=.*\d{1,2}[/.]\d{1,2})(?:(?:${CELL_DATE}|\d{1,2}[/.]\d{1,2}|\d{1,2}\s*h(?:\d{2})?(?:min)?|\d{1,2}:\d{2}|\d{1,2}|de|das?|dos?|dias?|ate|as?|e|horas?|[,-])(?:\s+|(?=,)|$))+$`);
const isDateCell = (line) => line.length <= 90 && DATE_CELL.test(fold(line).replace(/\s+/g, " ").trim());
const LONE_EVENT = /^(?:inscric(?:ao|oes)|provas?|homologacao|matriculas?|resultados?|posse|sorteio|pagamento|isencao)$/;
const EVENT_CELL = /^(?:periodo|prazo|data|divulgac|resultado|recurso|convocac|aplicac|entrega|provas?|teste|homologac|publicac|inscric|disponibilizac|avaliac|exame|solicitac|pagamento|realizac|impugnac|interposic|requisic|consulta|gabarito|sorteio|investigac|curso|pericia|heteroidentificac|relac|edital de|termino|inicio|abertura|encerramento|validac|julgamento|vista|desempate|matricula|posse|analise|verificac|envio|classificac|nomeac|contratac|retificac|deferimento|procedimento)[a-z]*\b(?=.*[a-z]{4})/;
const isEventCell = (line) => line.length <= 190 && !/[.;:!?]$/.test(line) && /^[A-ZÀ-Ý]/.test(line) &&
  !ENUMERATOR.test(line) && (EVENT_CELL.test(fold(line)) || LONE_EVENT.test(fold(line))) &&
  !/\b(?:eventos|datas|atividades)\b/.test(fold(line)) &&
  !/^(?:data|periodo|evento|prazo)s?(?:\s*[/-]?\s*(?:data|periodo|evento|horario|prazo|previst[ao]|provavel)s?)*$/.test(fold(line));
const isCalendarHeader = (line) => ENUMERATOR.test(line) || /[.;]$/.test(line.trim()) && line.length > 60 ||
  /^(?:anexo|evento|atividade|etapa|fase)s?\b/.test(fold(line).trim());
function pairCalendarRows(lines) {
  const out = [];
  let owed = 0; // datas sem evento (+) ou eventos sem data (-) neste quadro
  for (let i = 0; i < lines.length;) {
    if (!lines[i].trim()) { out.push(lines[i]); i += 1; continue; }
    let end = i;
    let events = 0;
    while (end < lines.length && lines[end].trim() && !isDateCell(lines[end].trim())) {
      const line = lines[end].trim();
      if (isEventCell(line)) events += 1;
      else if (!events || !/^[a-zà-ÿ(]/.test(line)) { events = -1; break; }
      end += 1;
    }
    // Página, rodapé ou evento desconhecido não zeram uma data ainda sem dono.
    if (events === -1) { if (owed < 0 || isCalendarHeader(lines[i])) owed = 0; out.push(lines[i]); i += 1; continue; }
    let next = end;
    while (next < lines.length && !lines[next].trim()) next += 1;
    let values = 0;
    let stop = next;
    while (stop < lines.length && lines[stop].trim()) {
      const line = lines[stop].trim();
      if (isDateCell(line)) values += values && /^(?:às?|a)\s/i.test(line) ? 0 : 1;
      else if (!values || !/^(?:conforme|no horário|horário)\b/.test(line)) break;
      stop += 1;
    }
    const cellEnds = stop >= lines.length || !lines[stop].trim() || isEventCell(lines[stop].trim());
    if (events === 1 && values === 1 && owed === 0 && cellEnds) {
      out.push([...lines.slice(i, end), ...lines.slice(next, stop)].map((line) => line.trim()).join(" "));
    } else {
      owed += values - events;
      out.push(...lines.slice(i, Math.max(stop, i + 1)));
    }
    i = Math.max(stop, i + 1);
  }
  return out;
}
// Sem \b: em JavaScript ele vê "ã|o", e "inscrição" pareceria terminar em "o".
const OPEN_ENDING = /(?:,|-|(?<![\wÀ-ÿ])(?:a|à|o|as|às|os|ao|aos|de|da|do|das|dos|e|ou|em|no|na|nos|nas|por|para|com|sem|até|dia|entre|que|r\$))$/i;
function continues(previous, current) {
  if (previous.length < 45) return false; // rótulo/título curto não é linha quebrada
  if (/[.;:!?]$/.test(previous)) return false;
  if (ENUMERATOR.test(current)) return false;
  if (/^[a-zà-ÿ(]/.test(current)) return true;
  return OPEN_ENDING.test(previous) && /^[\dA-ZÀ-Ý]/.test(current);
}

const ENUMERATOR = /^\s*(?:\d+(?:\.\d+)+\.?|\d+[.)]|[a-zA-Z]\)|[ivxIVX]+\s*[.)–-]|[-•–*·])\s+/;

/* ---------- índice do texto enviado ---------- */

const WORD = /[a-z0-9]+/g;
/* "50 (cinquenta) vagas" e "50 vagas" são a mesma sequência para a busca. */
const hideSpelledNumbers = (folded) => folded.replace(/\(([a-z\s]+)\)/g, (whole, inner) =>
  inner.trim().split(/\s+/).every((word) => NUMBER_WORD.test(word)) ? " ".repeat(whole.length) : whole);
function wordsOf(source) {
  const folded = hideSpelledNumbers(source);
  const words = [];
  for (const match of folded.matchAll(WORD)) {
    words.push({ text: match[0], start: match.index, end: match.index + match[0].length });
  }
  return words;
}

const ABBREVIATIONS = new Set(("art arts n no num p pag pags pp dr dra drs dras sr sra srs sras etc ex cf inc incs " +
  "par pars cap caps sec secs subsec al als tit liv res dec port cod prof profa fl fls vol ed obs").split(" "));

/* Conteúdo de outro certame, minuta ou versão não oficial: não é o edital atual. */
const STALE = new RegExp([
  String.raw`\b(?:edital|edita[il]s|concursos?|certames?|processos? seletivos?|selec(?:ao|oes)|edic(?:ao|oes)|cronograma|calendario|versao)(?:\s+[a-z]+)?\s+(?:anterior(?:es)?|passad[oa]s?|antig[oa]s?|revogad[oa]s?|superad[oa]s?)\b`,
  String.raw`\bultim[oa]\s+(?:edital|concurso|certame|selecao|edicao)\b`,
  String.raw`\bversao\s+(?:preliminar|provisoria|nao\s+oficial)\b`,
  String.raw`\bnao[\s-]+oficial\b|\bextraoficial\b|\bminuta\b|\brascunho\b|\bsem valor oficial\b`,
].join("|"));
export const isStale = (text) => STALE.test(fold(text));

const TOPICS = [
  ["inscricao", "Inscrição", /\binscric\w*|\binscrev\w*/],
  ["isencao", "Isenção", /\bisenc\w*|\bisent\w*/],
  ["pagamento", "Taxa e pagamento", /\bpagamentos?\b|\bboletos?\b|\btaxas?\b|\bpag[oa]s?\b/],
  ["prova", "Prova", /\bprovas?\b|\bexames?\b|\btaf\b|\bteste de aptidao\b/],
  ["resultado", "Resultado", /\bresultados?\b|\bgabaritos?\b|\bclassificac\w*|\bhomologac\w*/],
  ["recurso", "Recurso", /\brecursos?\b|\bimpugnac\w*/],
  ["documentos", "Documentos", /\bdocument\w*|\bcertid\w*|\bcomprovantes?\b|\bdiplomas?\b|\bcpf\b|\brg\b/],
  ["escolaridade", "Escolaridade", /\bescolaridade\b|\bensino\b|\bgraduac\w*|\bnivel (?:medio|superior|fundamental|tecnico)\b/],
  ["cnh", "CNH", /\bcnh\b|\bhabilitac\w*/],
  ["posse", "Posse", /\bposse\b|\bnomeac\w*|\bconvoca\w*|\binvestidura\b/],
];
/* Assunto neutro, de lista fechada: organiza o trecho, não afirma nada. */
export function topicOf(clause) {
  const folded = fold(clause);
  let best = null;
  for (const [id, label, pattern] of TOPICS) {
    const index = folded.search(pattern);
    if (index >= 0 && (!best || index < best.index)) best = { id, label, index };
  }
  return best ? { id: best.id, label: best.label } : { id: "geral", label: "Regra do edital" };
}

const DATE = String.raw`\d{1,2}\s*[/.]\s*\d{1,2}(?:\s*[/.]\s*\d{2,4})?|\d{1,2}o?\s+(?:de\s+)?(?:janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)`;
const HAS_DATE = new RegExp(String.raw`\b(?:${DATE}|\d+\s+(?:\([a-z ]+\)\s+)?(?:dias?|meses|horas)|(?:janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\s+de\s+\d{4})\b`);
const SECTION_TOPIC = {
  prazos: HAS_DATE,
  requisitos: /\brequisit\w*|\bexig\w*|\bescolaridade\b|\bensino\b|\bgraduac\w*|\bdiploma|\bnivel\b|\bcnh\b|\bhabilitac\w*|\bidade\b|\banos\b|\bexperiencia\b|\bregistro\b|\bnacionalidade\b|\bbrasileir\w*|\bquite\b|\bquitacao\b|\baptidao\b|\bcurso\b|\bformac\w*|\bpossuir\b|\binvestidura\b|\bvedad\w*|\bnao poder\w*/,
  documentos: /\bdocument\w*|\bcertid\w*|\bcomprovantes?\b|\bidentidade\b|\bcpf\b|\brg\b|\bfotos?\b|\bdiplomas?\b|\blaudos?\b|\batestados?\b|\btitulo de eleitor\b|\bcertificados?\b|\bdeclarac\w*|\bcarteira\b|\bhistorico\b/,
  checklist: /\S/,
};
export const sectionAccepts = (section, clause) => SECTION_TOPIC[section].test(fold(clause));

const HEADLINE_TOPIC = {
  orgao: /\b(?:prefeitura|camara|secretaria|tribunal|universidade|instituto|ministerio|assembleia|governo|fundacao|autarquia|policia|defensoria|procuradoria|conselho|agencia|orgao|instituicao|guarda|corpo de bombeiros|empresa|companhia|banco)\b/,
  cargo: /\bcargos?\b|\bfunc(?:ao|oes)\b|\bempregos?\b/,
  vagas: /\bvagas?\b|\bcadastro (?:de )?reserva\b/,
  remuneracao: /\bremunerac\w*|\bvenciment\w*|\bsalari\w*|\bsubsidio\b|\bbolsa\b/,
  taxa_inscricao: /\btaxa\b|\bvalor d[ae] inscric\w*|\bisenc\w*|\bgratuit\w*/,
  escolaridade: /\bescolaridade\b|\bensino\b|\bgraduac\w*|\bnivel\b|\bformac\w*|\bdiploma\b|\bexperiencia\b/,
  cnh: /\bcnh\b|\bhabilitac\w*/,
};

/*
  Frase vizinha com fato próprio não governa a citada: "Data da prova:
  11/04/2027" (rótulo e valor) e "Não será exigida carteira..." (negação com o
  seu próprio objeto).
*/
const OWN_FACT = new RegExp([
  String.raw`^(?!(?:somente|apenas|so|exclusivamente|unicamente|para|exceto|salvo|situacao|status|estado)\b)[a-z][a-z ()-]{2,64}:\s*\S`,
  String.raw`^nao\s+(?:sera|serao|e|sao)\s+(?:exigid|cobrad|necessari|obrigatori|aceit|permitid)[a-z]+\s+(?:(?:a|o|as|os)\s+)?(?!para\b|em\b|de\b|por\b|nest|ness|ate\b)[a-z]{3,}`,
].join("|"));

export const EXECUTOR = /\b(?:banca|organizador\w*|executor\w*|executad[oa]|execucao|realizacao tecnica)\b/;
const issuerName = (value) => fold(value).replace(/\s*\([^)]*\)\s*$/, "").replace(/\s+/g, " ").replace(/[.,;\s]+$/, "").trim();

/*
  `adjacentFragment(textoNormalizado, direção)` vem do validador: diz se a
  frase vizinha ("Somente PcD.") governa a cláusula citada.
*/
export function createEvidence(input, adjacentFragment = () => false) {
  const text = String(input ?? "");
  const folded = fold(text);
  const words = wordsOf(folded);
  const byWord = new Map();
  words.forEach((word, index) => {
    if (!byWord.has(word.text)) byWord.set(word.text, []);
    byWord.get(word.text).push(index);
  });
  const cache = new Map();

  const boundaryAt = (index) => {
    const char = folded[index];
    if (char === "\n" || char === "!" || char === "?") return true;
    if (char !== ".") return false;
    const next = folded[index + 1] || "";
    if (/[a-z0-9.]/.test(next)) return false;
    const before = folded.slice(Math.max(0, index - 12), index).match(/([a-z]+)$/)?.[1];
    if (before && ABBREVIATIONS.has(before)) return false;
    return true;
  };
  const sentenceStart = (position) => {
    for (let i = position - 1; i >= 0; i -= 1) if (boundaryAt(i)) return i + 1;
    return 0;
  };
  const sentenceEnd = (position) => {
    for (let i = position; i < folded.length; i += 1) {
      if (boundaryAt(i)) return folded[i] === "\n" ? i : i + 1;
    }
    return folded.length;
  };
  const lineStart = (position) => folded.lastIndexOf("\n", position - 1) + 1;
  const previousLine = (start) => {
    let end = start - 1;
    while (end > 0) {
      const begin = lineStart(end);
      if (text.slice(begin, end).trim()) return { start: begin, text: text.slice(begin, end).trim() };
      end = begin - 1;
    }
    return null;
  };

  /* "Não poderá se inscrever quem:" governa o item "a) ..." logo abaixo. */
  const leadIn = (start) => {
    const own = lineStart(start);
    const enumerated = ENUMERATOR.test(text.slice(own, own + 24));
    let line = previousLine(own);
    for (let step = 0; enumerated && line && step < 40 && ENUMERATOR.test(line.text) && !line.text.endsWith(":"); step += 1) {
      line = previousLine(line.start);
    }
    return line?.text.endsWith(":") && line.text.length <= 300
      ? line.text.replace(ENUMERATOR, "") : "";
  };
  const isHeading = (line) => {
    const letters = line.replace(/[^A-Za-zÀ-ÿ]/g, "");
    return letters.length >= 4 && line.length <= 120 && !/[.;]$/.test(line) &&
      letters.replace(/[^A-ZÀ-Ý]/g, "").length / letters.length > 0.7;
  };
  const heading = (start) => {
    let line = previousLine(lineStart(start));
    for (let step = 0; line && step < 60; step += 1) {
      if (isHeading(line.text)) return line.text;
      line = previousLine(line.start);
    }
    return "";
  };

  const governs = (chunk, direction) =>
    !OWN_FACT.test(chunk) && adjacentFragment(chunk, direction);
  const clauseAt = (from, to, lookBack = true) => {
    let start = sentenceStart(from);
    let end = sentenceEnd(Math.max(from, to - 1));
    for (let step = 0; lookBack && step < 4 && start > 0; step += 1) {
      let stop = start;
      while (stop > 0 && " \t\n.!?;".includes(folded[stop - 1])) stop -= 1;
      if (!stop) break;
      const begin = sentenceStart(stop);
      // Data sozinha na linha de cima é do evento dela, não deste.
      if (folded[stop] === "\n" && isDateCell(text.slice(begin, stop).trim())) break;
      if (!governs(folded.slice(begin, stop).trim(), -1)) break;
      start = begin;
    }
    for (let step = 0; step < 4 && end < folded.length; step += 1) {
      let begin = end;
      while (begin < folded.length && " \t\n".includes(folded[begin])) begin += 1;
      if (begin >= folded.length) break;
      const stop = sentenceEnd(begin);
      // Evento de calendário na linha de baixo abre outra linha do quadro.
      if (folded[stop] === "\n" && isEventCell(text.slice(begin, stop).trim())) break;
      if (!governs(folded.slice(begin, stop).replace(/[.!?]\s*$/, "").trim(), 1)) break;
      end = stop;
    }
    const body = text.slice(start, end).replace(/\s+/g, " ").trim().replace(ENUMERATOR, "");
    const lead = leadIn(start);
    return {
      start,
      end,
      lead,
      text: lead && !body.startsWith(lead) ? `${lead} ${body}` : body,
      // Sem o fragmento de trás, que pode pertencer à frase anterior.
      core: text.slice(sentenceStart(from), end).replace(/\s+/g, " ").trim(),
      stale: isStale(`${lead} ${body}`) || isStale(heading(start)),
      // Evento e data que o PDF separou e não deu para parear com certeza.
      unpaired: text.slice(start, end).includes("\n") &&
        text.slice(start, end).split("\n").some((line) => isDateCell(line.trim())),
    };
  };

  /* Todas as ocorrências de uma sequência de palavras no texto enviado. */
  const occurrences = (quoteWords) => {
    if (!quoteWords.length) return [];
    const spans = [];
    for (const first of byWord.get(quoteWords[0]) || []) {
      if (quoteWords.every((word, offset) => words[first + offset]?.text === word)) {
        spans.push({ start: words[first].start, end: words[first + quoteWords.length - 1].end });
        if (spans.length >= 40) break;
      }
    }
    return spans;
  };
  const clausesFrom = (spans) => {
    const unique = new Map();
    for (const span of spans) {
      const clause = clauseAt(span.start, span.end);
      if (!unique.has(clause.start)) unique.set(clause.start, clause);
    }
    return [...unique.values()];
  };

  const headerLines = () => {
    const header = text.split("\n").slice(0, 12).map((line) => line.trim()).filter(Boolean);
    const first = header.findIndex((line) => /^edital\b/i.test(line));
    return header.slice(0, first < 0 ? 12 : first);
  };
  // Fundação ou instituto ao lado de outro órgão costuma ser a banca.
  const besideAgency = (name) => /^(?:fundacao|instituto(?! federal)|centro)\b/.test(name) &&
    headerLines().some((line) => issuerName(line) !== name && HEADLINE_TOPIC.orgao.test(fold(line)));
  return {
    text,
    /*
      Cláusulas em que a citação do modelo aparece. Pontuação, aspas, traços
      e quebras podem variar; as palavras, não. O que se exibe é sempre o
      texto enviado, nunca a citação do modelo.
    */
    locate(quote) {
      if (typeof quote !== "string" || !quote.trim()) return [];
      if (cache.has(quote)) return cache.get(quote);
      const parts = quote.split(/\.{3}|…|\[\s*\.\.\.\s*\]/)
        .map((part) => wordsOf(fold(reflowNotice(part))).map((word) => word.text))
        .sort((a, b) => b.length - a.length);
      const main = parts[0] || [];
      const usable = main.join("").length >= 6 && (parts.length === 1 || main.length >= 4);
      const found = usable ? clausesFrom(occurrences(main)) : [];
      cache.set(quote, found);
      return found;
    },
    /* Grafia do texto enviado para a citação (aspas/traços/quebras originais). */
    exact(quote) {
      const spans = occurrences(wordsOf(fold(reflowNotice(quote))).map((word) => word.text));
      return spans.length ? text.slice(spans[0].start, spans[0].end).replace(/\s+/g, " ") : null;
    },
    /* Cláusulas que trazem o valor de uma manchete, no assunto do campo. */
    clausesWithValue(field, value) {
      const key = `${field}\u0000${value}`;
      if (cache.has(key)) return cache.get(key);
      const found = clausesFrom(occurrences(wordsOf(fold(value)).map((word) => word.text)))
        .filter((clause) => HEADLINE_TOPIC[field].test(fold(clause.text)));
      cache.set(key, found);
      return found;
    },
    /*
      Frases do texto enviado que contêm todas as palavras de conteúdo dadas.
      Em "Isenção da taxa. Parcial. Taxa gratuita.", "Parcial" é da frase de
      trás: aqui só se olha para a frente.
    */
    clausesCovering(claim) {
      const needed = [...new Set(wordsOf(fold(claim)).map((word) => word.text)
        .filter((word) => word.length > 3 || /\d/.test(word)))];
      if (!needed.length) return [];
      const rarest = needed.reduce((best, word) =>
        (byWord.get(word)?.length ?? 0) < (byWord.get(best)?.length ?? 0) ? word : best);
      const spans = (byWord.get(rarest) || []).slice(0, 60).map((index) => words[index]);
      const found = [];
      const seen = new Set();
      for (const span of spans) {
        const start = sentenceStart(span.start);
        if (seen.has(start)) continue;
        seen.add(start);
        const sentence = folded.slice(start, sentenceEnd(span.start));
        const present = new Set(wordsOf(sentence).map((word) => word.text));
        if (needed.every((word) => present.has(word))) found.push(clauseAt(span.start, span.end, false));
      }
      return found;
    },
    /*
      Célula de quadro ("R$ 2.833,21", "22 2 36 4") não diz o que é. Devolve o
      quadro do cabeçalho até ela, literal, se o cabeçalho tem o assunto.
    */
    tableUntil(field, quote) {
      if (typeof quote !== "string" || !/\d/.test(quote)) return null;
      const isCell = (line) => line.length <= 60 && !/[.;:!?]$/.test(line);
      for (const span of occurrences(wordsOf(fold(reflowNotice(quote))).map((word) => word.text))) {
        let start = lineStart(span.start);
        let lineEnd = text.indexOf("\n", span.end);
        if (lineEnd < 0) lineEnd = text.length;
        if (!text.slice(start, lineEnd).split("\n").every((line) => isCell(line.trim()))) continue;
        for (let line = previousLine(start); line && isCell(line.text); line = previousLine(line.start)) start = line.start;
        // Nota logo abaixo da célula ("(valor anual)", "*sem reajuste") vai junto.
        const note = /^\s*([(*][^\n]{0,160})(?=\n|$)/.exec(text.slice(lineEnd));
        if (note) lineEnd += note[0].length;
        const table = text.slice(start, lineEnd).replace(/\s+/g, " ").trim();
        const header = text.slice(start, span.start);
        if (HEADLINE_TOPIC[field].test(fold(header)) && !isStale(table) && !isStale(heading(start))) return table;
      }
      return null;
    },
    besideAgency: (value) => besideAgency(issuerName(value)),
    /*
      Órgão por duas provas fechadas: é ele quem "torna público" o concurso,
      ou é uma linha inteira do cabeçalho. Quem o texto apresenta como
      executor ou banca não entra pelo cabeçalho.
    */
    issuer(value) {
      const name = issuerName(value);
      if (name.length < 6 || !HEADLINE_TOPIC.orgao.test(name)) return null;
      const clauses = clausesFrom(occurrences(wordsOf(name).map((word) => word.text)));
      const preamble = clauses.find((clause) => {
        const body = fold(clause.text);
        return !clause.stale && body.replace(/^(?:[ao]s?)\s+/, "").startsWith(name) &&
          /^\s*(?:[,(-]|torna|faz)/.test(body.replace(/^(?:[ao]s?)\s+/, "").slice(name.length)) &&
          /\b(?:tornam? public[oa]|faz(?:em)? saber)\b/.test(body) && !/\bnao\s+(?:tornam?|faz)/.test(body);
      });
      if (preamble) return preamble.text;
      if (clauses.some((clause) => EXECUTOR.test(fold(clause.text)))) return null;
      if (besideAgency(name)) return null;
      const lines = headerLines();
      const lineOf = (part) => lines.find((line) => issuerName(line) === issuerName(part) && !EXECUTOR.test(fold(line)));
      const whole = lineOf(value);
      if (whole) return whole;
      const parts = String(value).split(/\s*[,;]\s*|\s+e\s+(?=[A-ZÀ-Ý])/).filter(Boolean);
      const found = parts.map(lineOf);
      return parts.length > 1 && found.every(Boolean) ? found.join(" ") : null;
    },
    /*
      Recorte de um edital longo: as linhas das cláusulas dadas, com as
      vizinhas que podem governá-las, na ordem e com a grafia do texto. É só
      contra ele que as conferências caras rodam; o que não está nele não
      sustenta nada, então um recorte pequeno demais barra, nunca aprova.
    */
    excerpt(clauses, neighbours = 3) {
      const ranges = clauses.map((clause) => {
        let start = lineStart(clause.start);
        for (let step = 0; step < neighbours; step += 1) start = previousLine(start)?.start ?? start;
        let end = clause.end;
        for (let step = 0; step <= neighbours && end < text.length; step += 1) {
          while (end < text.length && /\s/.test(text[end])) end += 1;
          const stop = text.indexOf("\n", end);
          end = stop < 0 ? text.length : stop;
        }
        return [start, end];
      }).sort((a, b) => a[0] - b[0]);
      const merged = [];
      for (const range of ranges) {
        const last = merged.at(-1);
        if (last && range[0] <= last[1] + 1) last[1] = Math.max(last[1], range[1]);
        else merged.push([...range]);
      }
      return merged.map(([start, end]) => text.slice(start, end)).join("\n\n");
    },
    /* "versão não oficial"/"minuta" no cabeçalho vale para o texto inteiro. */
    unofficialHeader() {
      const head = text.slice(0, 400).split("\n").slice(0, 6)
        .find((line) => /\b(?:minuta|rascunho|versao (?:preliminar|provisoria)|nao[\s-]+oficial|extraoficial|sem valor oficial)\b/.test(fold(line)));
      return head ? head.trim().slice(0, 200) : null;
    },
  };
}

export const headlineAccepts = (field, clause) => HEADLINE_TOPIC[field].test(fold(clause));

/* ---------- marcadores que não podem ser recortados ---------- */

const ROMAN_LEVEL = String.raw`(?:i{1,3}|iv|v|vi{1,3}|ix|x|jr|junior|pleno|senior|master|[a-e]|\d{1,2}|(?:nivel|classe|padrao|referencia|categoria)\s+[a-z0-9]{1,4})`;
const DISTRIBUTIVE = String.raw`(?:cargos?|func(?:ao|oes)|polos?|municipios?|localidades?|especialidades?|areas?|unidades?|regi(?:ao|oes)|turmas?|cidades?|escolas?|lotes?|etapas?|semestres?|modalidades?|disciplinas?)`;
const REMOVED = String.raw`(?:exclui|excluem|excluid[oa]s?|suprimid[oa]s?|revogad[oa]s?|cancelad[oa]s?|extint[oa]s?)`;
const ROLE_WORD = String.raw`(?:cargos?|empregos?|func(?:ao|oes))`;
const MARKERS = [
  ["cargo excluído", new RegExp(String.raw`\b${REMOVED}\b[^.;]*\b${ROLE_WORD}\b|\b${ROLE_WORD}\b[^.;]*\b${REMOVED}\b`)],
  ["momento da dispensa", /\bnao\b[^.;]*\b(?:(?:no ato|por ocasiao|no momento)\s+d[ae]\s+(?:inscricao|matricula|prova)|(?:neste|nesse)\s+momento|nest[ae]\s+(?:fase|etapa))\b/],
  ["por unidade", new RegExp(String.raw`\b(?:por|(?:para|em|a)\s+cada|cada)\s+(?:cada\s+)?${DISTRIBUTIVE}\b`)],
  ["frequência", /\ba\s+cada\s+(?:\w+\s+)?(?:anos?|mes(?:es)?|dias?|semanas?|semestres?|horas?)\b|\b(?:bienal|trienal|bianual)(?:mente)?\b/],
  ["única vez", /\bunic[ao]s?\s+(?:vez|oportunidade|chance|tentativa|inscricao|chamada)\b/],
  ["parcial", /\bparcia(?:l|is)(?:mente)?\b|\bpreliminar(?:es|mente)?\b|\bprovisori[oa]s?\b/],
  ["desde", /\bdesde\b(?!\s+(?:que|logo))/],
  ["anual", /\banua(?:l|is|lmente)\b|\b(?:por|ao|cada)\s+ano\b/],
  ["hipótese de vaga", /\b(?:havendo|existindo|surgindo|sobrando)\b|\b(?:se|caso|quando)\s+(?:houver|haja|existir|existam?|surgir(?:em)?|surjam?)\b/],
  ["zero", /\bzero\b|(?<![\d.,/])0(?![\d.,/])(?=\s*(?:\(|vagas?|cargos?|postos?|$|[.;]))|\bnenhuma?\b(?=\s*(?:vagas?|cargos?|postos?|$|[.;]))/],
];

/* Marcadores presentes na cláusula e ausentes da afirmação. */
export function omittedMarkers(claim, clause) {
  const claimText = fold(claim);
  const clauseText = fold(clause).trim();
  const omitted = MARKERS
    .filter(([, pattern]) => pattern.test(clauseText) && !pattern.test(claimText))
    .map(([name]) => name);
  /* "desde 2023" afirmado como "desde 2020" já cai no conferidor de números. */
  if (truncatesLevel(claimText, clauseText)) omitted.push("nível do cargo");
  if (truncatesRange(claimText, clauseText)) omitted.push("intervalo de datas");
  if (truncatesDegree(claimText, clauseText)) omitted.push("formação além do nível");
  const claimed = licenceLetters(claimText);
  const written = licenceLetters(clauseText);
  if (claimed.size && [...written].some((letter) => !claimed.has(letter))) omitted.push("categorias de CNH");
  return omitted;
}

/* "Ensino médio completo" quando o texto pede também curso, registro ou experiência. */
const DEGREE = String.raw`\b(?:fundamental|medio|superior|graduacao|licenciatura|bacharelado)\b`;
const EXTRA_DEGREE = new RegExp(
  String.raw`${DEGREE}[^.;:]{0,60}?(?:\be\b|\bcom\b|\bmais\b|,)\s*(?:curso|formacao|registro|especializacao|pos-graduacao|experiencia|residencia|mestrado|doutorado)\b`);
function truncatesDegree(claimText, clauseText) {
  return new RegExp(DEGREE).test(claimText) && EXTRA_DEGREE.test(clauseText) && !EXTRA_DEGREE.test(claimText);
}

/* "18/01/2027 a 08/03/2027" lido como data única. Uma ponta só vale se a
   afirmação diz que é começo ou fim. */
const RANGE = /(\d{1,2}\/\d{1,2}\/\d{4})\s+(?:a|ate)\s+(\d{1,2}\/\d{1,2}\/\d{4})/g;
function truncatesRange(claimText, clauseText) {
  return [...clauseText.matchAll(RANGE)].some(([, first, last]) => {
    const hasFirst = claimText.includes(first);
    const hasLast = claimText.includes(last);
    if (hasFirst === hasLast) return false;
    return hasFirst
      ? !/\b(?:a partir|desde|inicio|inicia\w*|comec\w*|abre\w*|abertura)\b/.test(claimText)
      : !/\b(?:ate|fim|final|termin\w*|encerra\w*|limite|ultimo|acaba\w*)\b/.test(claimText);
  });
}

/* "Analista" quando o texto diz "Analista I". */
function truncatesLevel(claimText, clauseText) {
  const role = clauseText.match(new RegExp(
    String.raw`\b(?:cargos?|func(?:ao|oes)|empregos?)(?:\s+(?:efetivo|publico)s?)?\s*(?::|\bde\b|\be\b)\s*([a-z][a-z \-]*?)\s*[,-]?\s+(${ROMAN_LEVEL})(?=\s*(?:[.,;:()\n-]|$|\bpara\b|\bcom\b|\be\b|\bvagas?\b))`));
  if (!role) return false;
  const [, name, level] = role;
  const trimmed = name.trim();
  if (!trimmed) return false;
  const inClaim = new RegExp(String.raw`\b${trimmed.replace(/[^a-z0-9 ]/g, ".")}\b(?!\s*[,-]?\s+${level}\b)`);
  return inClaim.test(claimText);
}

/* Letras de categoria: "B e C/D" -> {b,c,d}; "AB" -> {a,b}. */
export function licenceLetters(foldedText) {
  const letters = new Set();
  const list = /\b(?:categorias?|cnh|habilitacao)\s*(?:\(cnh\)\s*)?[:,-]?\s*(?:na\s+|de\s+)?(?:categorias?\s+)?["']?((?:[a-e]{1,2}\b["']?(?:\s*(?:,|\/|-|\be\b(?=\s*["']?[a-e]{1,2}\b)|\bou\b|\be\/ou\b)\s*["']?)?)+)/g;
  for (const match of String(foldedText).matchAll(list)) {
    for (const token of match[1].split(/[^a-z]+/)) {
      if (!/^(?:a|b|c|d|e|ab|ac|ad|ae)$/.test(token)) continue;
      for (const letter of token) letters.add(letter);
    }
  }
  /* conjunção final solta ("categoria B e curso") não é categoria E */
  if (letters.has("e") && !/\b(?:categorias?\s+(?:[a-d]{1,2}\s*(?:,|\/|\be\b|\bou\b)\s*)*(?:a)?e\b(?!\s+[a-z]{2,}))/.test(String(foldedText))) {
    letters.delete("e");
  }
  return letters;
}

/* ---------- via curta: lista positiva ---------- */

const MONTHS = { janeiro: 1, fevereiro: 2, marco: 3, abril: 4, maio: 5, junho: 6, julho: 7, agosto: 8, setembro: 9, outubro: 10, novembro: 11, dezembro: 12 };
const NUMBER_WORD = /^(?:um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze|quatorze|catorze|quinze|dezesseis|dezessete|dezoito|dezenove|vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa|cem|cento|duzent[oa]s|trezent[oa]s|quatrocent[oa]s|quinhent[oa]s|seiscent[oa]s|setecent[oa]s|oitocent[oa]s|novecent[oa]s|mil|e|reais|real|centavos?|de)$/;
const pad = (value) => String(value).padStart(2, "0");

/* Tokens canônicos: data, dinheiro e CNH em forma única; o resto é palavra. */
export function canonicalTokens(value) {
  let text = fold(value).replace(/\s+/g, " ");
  text = text.replace(/\(([a-z ]+)\)/g, (whole, inner) =>
    inner.trim().split(" ").every((word) => NUMBER_WORD.test(word)) ? " " : whole);
  text = text.replace(/\b(\d{1,2})o?\s+de\s+([a-z]+)(?:\s+de\s+(\d{4}))?\b/g, (whole, day, month, year) =>
    MONTHS[month] ? ` @d${year || "?"}-${pad(MONTHS[month])}-${pad(day)} ` : whole);
  text = text.replace(/\b(\d{1,2})\s*[/.]\s*(\d{1,2})\s*[/.]\s*(\d{4})\b/g,
    (_whole, day, month, year) => ` @d${year}-${pad(month)}-${pad(day)} `);
  text = text.replace(/r\$\s*(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?/g,
    (_whole, integer, cents) => ` @m${integer.replace(/\./g, "")}.${(cents || "0").padEnd(2, "0")} `);
  text = text.replace(/\bcarteira nacional de habilitacao\b(?:\s*[-(]?\s*cnh\s*\)?)?/g, " cnh ");
  text = text.replace(/\b(categorias?|cnh)\s+["']?((?:a|b|c|d|e|ab|ac|ad|ae)\b["']?(?:\s*(?:,|\/|\be\b|\bou\b)\s*["']?(?:a|b|c|d|e|ab|ac|ad|ae)\b["']?)*)/g,
    (_whole, head, list) => ` ${head} ${list.replace(/\//g, " ou ").split(/[^a-z]+/).filter(Boolean)
      .map((token, index, all) => token === "ou" || (token === "e" && index > 0 && index < all.length - 1)
        ? token : [...token].map((letter) => `#${letter}`).join(" ")).join(" ")} `);
  return (text.replace(/\//g, " / ").match(/@[dm][\d?.-]*\d|#[a-e]|\d+(?:[.,]\d+)*|[a-z]+|[/%+]/g) || [])
    .map(singular);
}
/* inscrições = inscrição; provas = prova. Vale igual para texto e listas. */
const singular = (token) => /^[a-z]{5,}$/.test(token)
  ? token.replace(/oes$/, "ao").replace(/([aeiou])s$/, "$1") : token;

const set = (...lists) => new Set(lists.join(" ").split(" ").filter(Boolean).map(singular));
const GLUE = "a o as os um uma de da do das dos em no na nos nas para ao aos e sao sera serao";
/* Palavras que a cláusula pode ter a mais sem mudar o fato do campo. */
const FRAME = {
  orgao: set(GLUE, "orgao instituicao entidade responsavel promotor promotora pelo pela concurso certame publico"),
  cargo: set(GLUE, "cargo cargos funcao"),
  vagas: set(GLUE, "concurso certame processo seletivo edital presente publico publica torna realizacao abertura inscricoes destina se destinado destinada provimento preenchimento oferecidas ofertadas disponibilizadas oferece oferta total vaga vagas cargo"),
  remuneracao: set(GLUE, "remuneracao vencimento vencimentos salario subsidio inicial mensal valor cargo corresponde r"),
  taxa_inscricao: set(GLUE, "valor taxa inscricao corresponde concurso"),
  escolaridade: set(GLUE, "escolaridade requisito requisitos minima minimo exigida exigido exige se formacao nivel investidura cargo candidato devera deve possuir ter comprovar seguintes seguinte"),
  cnh: set(GLUE, "cnh categoria categorias requisito requisitos exigida exige se investidura cargo candidato devera deve possuir ter seguintes seguinte"),
  prazos: set(GLUE, "periodo prazo data dia realizada realizado realizadas aplicada devera deve ser efetuado efetuada valor"),
  requisitos: set(GLUE, "requisito requisitos escolaridade minima minimo exigida exigido exigidos exige se investidura cargo candidato devera deve possuir ter comprovar seguintes seguinte categoria"),
  documentos: set(GLUE, "documento documentos candidato devera deve apresentar entregar seguintes seguinte ato posse exigidos necessarios"),
};
/* Palavras que a versão curta pode acrescentar. */
const FILLER = {
  orgao: set("a o"),
  cargo: set("cargo de"),
  vagas: set("vaga vagas de para o a cargo sao"),
  remuneracao: set("r de a remuneracao"),
  taxa_inscricao: set("r de da a o e taxa inscricao valor custa"),
  escolaridade: set("ter de a o e escolaridade"),
  cnh: set("ter cnh categoria categorias de a e"),
  prazos: set("periodo prazo data dia da do das dos de a o e"),
  requisitos: set("ter possuir de a o e"),
  documentos: set("levar apresentar separar de a o e"),
};
/* Outros itens completos da mesma lista ("ensino médio e CNH AB"). */
const SIBLING = {
  escolaridade: set("cnh categoria categorias"),
  cnh: set("ensino medio fundamental superior completo nivel"),
  requisitos: set("cnh ensino medio fundamental superior completo nivel"),
  documentos: set("identidade cpf rg titulo eleitor comprovante residencia certidao nascimento casamento diploma certificado historico escolar foto fotos"),
};
const isNumeric = (token) => /\d/.test(token);
const isMaterial = (token) => /[\d#@]/.test(token) || token.length > 2;

const BENIGN_PHRASE = {
  prazos: /\b(?:exclusivamente|somente|apenas)?\s*(?:pela|via)\s+internet\b/g,
  remuneracao: /\bpara\s+(?:uma\s+)?jornada\s+(?:semanal\s+)?de\s+\d+\s+horas(?:\s+semanais)?\b/g,
};

/*
  true só se cada palavra da cláusula estiver na afirmação ou na moldura do
  campo, e cada palavra da afirmação estiver na cláusula, na mesma ordem.
*/
export function directlySupported(field, claim, clause, extraFiller = new Set()) {
  if (!FRAME[field] || typeof claim !== "string" || !claim.trim()) return false;
  // Duas frases coladas por adjacência: a via curta não decide como se unem.
  if (/[?!]|[a-z0-9)]{2,}\.\s+\S/i.test(clause)) return false;
  if (HEADLINE_TOPIC[field] && !headlineAccepts(field, clause)) return false;
  if (omittedMarkers(claim, clause).length) return false;
  // "é" (verbo) perde o acento na normalização e viraria "e" (conjunção).
  const withoutVerb = (value) => String(value).replace(/(^|\s)é(?=\s)/gi, "$1");
  let body = hideSpelledNumbers(fold(withoutVerb(clause))).replace(/\s+/g, " ");
  if (BENIGN_PHRASE[field]) body = body.replace(BENIGN_PHRASE[field], " ");
  const claimForField = field === "cnh" && !/categoria|cnh|habilita/.test(fold(claim)) ? `categoria ${claim}` : withoutVerb(claim);
  const wanted = canonicalTokens(claimForField).filter((token) => !FILLER[field].has(token) && !extraFiller.has(token));
  if (!wanted.some(isMaterial)) return false;

  const names = knownNames(field, clause);
  const segments = body.split(field === "prazos" || field === "vagas" ? /;/ : /;|,(?!\d)|\se\s(?!#|[a-e]{1,2}\b)/)
    .map(canonicalTokens).filter((tokens) => tokens.length);
  const allowedIn = (tokens, allowed) => tokens.every((token) => allowed.has(token) || names.has(token));

  if (field === "documentos" || segments.length === 1) {
    const all = segments.flat();
    const rest = restAfterMatch(wanted, all);
    if (!rest) return false;
    const allowed = new Set([...FRAME[field], ...(SIBLING[field] && field === "documentos" ? SIBLING[field] : [])]);
    return allowedIn(rest, allowed);
  }
  return segments.some((tokens, index) => {
    const rest = restAfterMatch(wanted, tokens);
    if (!rest || !allowedIn(rest, FRAME[field])) return false;
    const siblings = new Set([...FRAME[field], ...(SIBLING[field] || [])]);
    return segments.every((other, position) => position === index ||
      other.every((token) => siblings.has(token) || /^#[a-e]$/.test(token)));
  });
}

/*
  Resposta a "quando": "A prova será realizada em 04/04/2027." diante de
  "Prova objetiva: 04/04/2027.". Predicado neutro pode entrar; assunto, não.
  Resposta só com a data precisa que a cláusula fale do que foi perguntado.
*/
const WHEN = /\b(?:sera|e|em|dia)\s+(?:em\s+|dia\s+|no\s+dia\s+)?(?:\d{1,2}[/.]\d|\d{1,2} de|janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)|\b(?:quando|que dia|qual (?:e |sera )?(?:a |o )?(?:data|dia|prazo|periodo))\b/;
const WHEN_FILLER = set(GLUE, "periodo prazo data dia esta marcada marcado realizada realizado aplicada ocorre ocorrera acontece acontecera vai vao fica ficam pode podem ser feita feito voce");
const WHEN_ASKED = set(GLUE, "quando que qual data dia prazo periodo ate posso me fazer vai vao ser acontece ocorre termina acaba");
export function answersWhen(question, claim, clause) {
  if (!WHEN.test(fold(question)) || /[?!]|[a-z0-9)]{2,}\.\s+\S/i.test(clause)) return false;
  if (omittedMarkers(claim, clause).length) return false;
  const spoken = withoutRedundantMonth(samePayment(claim));
  if (spoken === null) return false;
  const wanted = canonicalTokens(spoken).filter((token) => !WHEN_FILLER.has(token));
  const dates = wanted.filter((token) => token.startsWith("@d"));
  if (!dates.length) return false;
  let source = canonicalTokens(clause);
  // O fim do intervalo "18/01 a 08/03" é o limite "até 08/03"; o começo, não.
  const range = source.findIndex((token, index) => token.startsWith("@d") &&
    source[index + 1] === "a" && source[index + 2] === dates[0]);
  if (range >= 0 && dates.length === 1 && wanted[wanted.indexOf(dates[0]) - 1] === "ate") {
    source = [...source.slice(0, range), "ate", dates[0], ...source.slice(range + 3)];
  }
  const rest = restAfterMatch(wanted, source);
  if (!rest) return false;
  const subject = canonicalTokens(samePayment(question)).filter((token) => !WHEN_ASKED.has(token));
  const onlyDates = wanted.every((token) => token === "ate" || token.startsWith("@d"));
  if (onlyDates && !(subject.length && subject.every((token) => source.includes(token)))) return false;
  const allowed = new Set([...FRAME.prazos, ...(onlyDates ? subject : [])]);
  return rest.every((token) => allowed.has(token));
}

const samePayment = (value) => fold(value).replace(/\b(?:pago|pagar|pague|paga)\b/g, "pagamento");

/* "em abril, no dia 04/04/2027": o mês repetido sai; mês diferente da data reprova. */
function withoutRedundantMonth(text) {
  const months = new Set(canonicalTokens(text).filter((token) => token.startsWith("@d")).map((token) => Number(token.slice(-5, -3))));
  let clash = false;
  const rest = text.replace(/\b(?:em\s+)?([a-z]+)\s*,(?=\s+(?:no\s+)?dia\s+\d)/g, (whole, word) => {
    if (!MONTHS[word]) return whole;
    if (!months.has(MONTHS[word])) clash = true;
    return " ";
  });
  return clash ? null : rest;
}

/* "Teste de Aptidão Física (TAF)" -> "TAF", só quando as iniciais conferem. */
function collapseAcronyms(text) {
  return String(text).replace(/\s+/g, " ").replace(/((?:[A-Za-zÀ-ÿ]+ ){2,8})\(([A-Z]{2,6})\)/g, (whole, words, acronym) => {
    const list = words.trim().split(" ");
    let at = list.length;
    for (let letter = acronym.length - 1; letter >= 0; letter -= 1) {
      do at -= 1; while (at >= 0 && /^(?:de|da|do|das|dos|e)$/i.test(list[at]));
      if (at < 0 || fold(list[at])[0] !== acronym[letter].toLowerCase()) return whole;
    }
    return `${list.slice(0, at).join(" ")} ${acronym}`;
  });
}

/* ---------- resposta em frase completa ----------
   O modelo repete a pergunta na resposta ("A escolaridade exigida é ...").
   Essas palavras de moldura podem sobrar na RESPOSTA; nada a mais pode
   sobrar na CLÁUSULA, que continua julgada pela via curta. */
const REQUIRED = "sim exigida exigido exige necessaria necessario preciso precisa voce deve possuir ter";
const ANSWER_FILLER = {
  vagas: set("existem existe ha oferecidas total"),
  remuneracao: set("o salario"),
  taxa_inscricao: set("custo"),
  escolaridade: set(REQUIRED, "nivel"),
  cnh: set(REQUIRED, "na"),
};
/* Momento da comprovação: a exigência continua a mesma. */
const PROOF_AT = /,?\s*(?:que\s+)?(?:a\s+ser(?:em)?|dev(?:e|em|era|erao)\s+ser)\s+comprovad[oa]s?\s+(?:por\s+ocasiao\s+da|no\s+ato\s+da|na)\s+posse\b/g;
const PROOF_TAIL = /\s+na\s+posse\b/g;
/* Grupo ou serviço citado na pergunta que a cláusula geral não resolve. */
const NARROW = /\b(?:pcd|deficien\w*|negr[oa]s?|indigenas?|quilombolas?|mulher(?:es)?|estrangeir\w*|doador\w*|isen\w*|segunda\s+via|boleto|recurso)\b/g;

/* "Sim,"/"Não," na frente afirma ou nega a PERGUNTA: só vale se combina com ela. */
function leadFits(lead, question, rest) {
  const asked = fold(question);
  const months = Object.keys(MONTHS).filter((name) => new RegExp(`\\b${name}\\b`).test(asked)).map((name) => MONTHS[name]);
  const askedDates = canonicalTokens(question).filter((token) => token.startsWith("@d"));
  if (months.length || askedDates.length) {
    if (/\b(?:nao|sem|nunca|antes|depois|apos)\b/.test(asked)) return false;
    const dates = canonicalTokens(rest).filter((token) => token.startsWith("@d"));
    if (!dates.length) return false;
    const same = askedDates.length
      ? askedDates.every((date) => dates.includes(date))
      : months.every((month) => dates.some((date) => Number(date.slice(-5, -3)) === month));
    const apart = askedDates.length
      ? askedDates.every((date) => !dates.includes(date))
      : months.every((month) => dates.every((date) => Number(date.slice(-5, -3)) !== month));
    return lead === "sim" ? same : apart;
  }
  const askedLetters = licenceLetters(asked);
  const given = licenceLetters(fold(rest));
  if ([...askedLetters].some((letter) => !given.has(letter))) return false;
  const requirement = /^(?:eu\s+)?(?:preciso|precisa|tenho que|tem que|exige|e (?:exigid[oa]|necessari[oa]|obrigatori[oa]|preciso))\b/.test(asked);
  const without = /\b(?:nao|sem|dispensad[oa]s?|menos)\b/.test(asked);
  if (lead === "sim") return requirement && !without;
  return /^(?:eu\s+)?(?:posso|pode|consigo|da para)\b[^,]*\bsem\b/.test(asked) && !/\bnao\b/.test(asked);
}

/*
  Valor que a pergunta propõe ("é R$ 90?", "são 50 vagas?", "exige superior?").
  "Sim" só vale se a frase do edital traz esse valor; "Não", se não traz. Vale
  para toda via que aceite a resposta: dado certo com "Sim" errado engana.
*/
const PROPOSED_LEVEL = [
  [/\bsuperior\b|\bgraduacao\b|\bfaculdade\b/, /\bsuperior\b|\bgraduacao\b|\bbacharel\w*|\blicenciatura\b/],
  [/\bensino medio\b|\bnivel medio\b/, /\bmedio\b/],
  [/\bfundamental\b/, /\bfundamental\b/],
  [/\bgratis\b|\bgratuit[oa]s?\b/, /\bgratis\b|\bgratuit\w*|\bisen\w*/],
];
const numbersOf = (value) => (value.match(/\d[\d.,]*/g) || [])
  .map((number) => number.replace(/[.,]$/, "").replace(/\.(?=\d{3}\b)/g, "").replace(/,00$/, ""));
export function polarityFits(question, claim, clause) {
  return polarityVerdict(question, claim, clause) !== false;
}
/* true: combina; false: contradiz; null: a pergunta não propõe valor. */
function polarityVerdict(question, claim, clause) {
  const [, lead, rest] = String(claim).trim().match(/^(sim|n[ãa]o)[,.;:]\s+([\s\S]+)$/i) || [];
  if (!lead) return null;
  const asked = fold(question);
  const text = fold(clause);
  const yes = fold(lead) === "sim";
  const dated = canonicalTokens(question).some((token) => token.startsWith("@d")) ||
    Object.keys(MONTHS).some((name) => new RegExp(`\\b${name}\\b`).test(asked));
  if (dated && canonicalTokens(rest).some((token) => token.startsWith("@d"))) return leadFits(fold(lead), question, rest);
  const given = numbersOf(text);
  const years = (text.match(/\b(?:19|20)\d{2}\b/g) || []);
  const letters = licenceLetters(text);
  const found = [
    ...numbersOf(asked).map((number) => given.includes(number) || years.includes(number)),
    ...[...licenceLetters(asked)].map((letter) => letters.has(letter)),
    ...PROPOSED_LEVEL.filter(([inQuestion]) => inQuestion.test(asked)).map(([, inClause]) => inClause.test(text)),
  ];
  if (!found.length || /\b(?:nao|sem|nunca|dispensad[oa]s?)\b/.test(`${asked} ${text}`)) return null;
  return yes ? found.every(Boolean) : !found.every(Boolean);
}

export function answersPlainly(question, claim, clause, field) {
  const [, lead, rest] = String(claim).trim().match(/^(?:(sim|n[ãa]o)[,.;:]\s+)?([\s\S]+)$/i) || [];
  // Correção ("São 50 vagas?" "Não, são 30"): só se a pergunta não recorta um cargo ou grupo.
  const corrects = () => fold(lead) !== "sim" && !/\b(?:para|cargo|quem)\b/.test(fold(question)) &&
    polarityVerdict(question, claim, clause) === true;
  if (!rest || (lead && !leadFits(fold(lead), question, rest) && !corrects())) return false;
  const text = fold(clause);
  if ((fold(question).match(NARROW) || []).some((word) => !text.includes(word))) return false;
  if (answersWhen(question, rest, clause) ||
      answersWhen(collapseAcronyms(question), collapseAcronyms(rest), collapseAcronyms(clause))) return true;
  if (!field) return false;
  // Expressão fechada: "para" solto juntaria "Taxa gratuita" ao "PcD" da linha de baixo.
  let spoken = rest.replace(/\s+para\s+o\s+cargo(?=\s+é\s)/i, "");
  let source = clause;
  if (field === "cnh" && text.match(PROOF_AT)) {
    source = text.replace(PROOF_AT, "");
    spoken = fold(spoken).replace(PROOF_AT, "").replace(PROOF_TAIL, "");
  }
  return directlySupported(field, spoken, source, ANSWER_FILLER[field]);
}

/*
  Nome próprio do órgão ou do cargo dentro da cláusula. Só palavra com inicial
  MAIÚSCULA entra: "cargo de Agente de Trânsito suspensas" não esconde
  "suspensas", e "A Prefeitura não torna pública" não esconde "não".
*/
const PROPER = String.raw`[A-ZÀ-Ý][A-Za-zÀ-ÿ]*(?:\s+(?:(?:de|da|do|das|dos|e)\s+)?[A-ZÀ-Ý][A-Za-zÀ-ÿ]*)*`;
function knownNames(field, clause) {
  const names = new Set();
  if (field !== "vagas") return names;
  const source = String(clause).replace(/\s+/g, " ").trim();
  const add = (name) => fold(name).split(" ").forEach((word) => names.add(singular(word)));
  const organ = source.match(new RegExp(String.raw`^[AO] (${PROPER}) torna públic[ao]\b`));
  if (organ) add(organ[1]);
  const role = source.match(new RegExp(String.raw`\bvagas? (?:para|de|do|no) (?:o )?cargo (efetivo )?de (${PROPER})\s*\.?$`));
  if (role) {
    add(role[2]);
    if (role[1]) names.add("efetivo");
  }
  return names;
}

/* Casa `wanted` em ordem dentro de `tokens`; devolve o que sobrou ou null. */
function restAfterMatch(wanted, tokens) {
  const rest = [];
  let next = 0;
  for (const token of tokens) {
    if (next < wanted.length && token === wanted[next]) next += 1;
    else rest.push(token);
  }
  if (next < wanted.length) return null;
  return rest.some(isNumeric) ? null : rest;
}

/* Cargo: o nome precisa ir do rótulo até o fim do sintagma. */
export function roleDirectlySupported(value, clause) {
  const name = fold(value).replace(/\s+/g, " ").trim();
  if (name.length < 3) return false;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(
    String.raw`\b(?:cargos?|func(?:ao|oes)|empregos?)(?:\s+(?:efetivo|publico)s?)?\s*(?::|\s+de)\s*${escaped}(?=\s*(?:[.;]|$|,\s*(?:sendo|conforme|com jornada|com lotacao)\b))`
  ).test(fold(clause).replace(/\s+/g, " ")) && !omittedMarkers(value, clause).length;
}

/* "Não." para "Há vagas para Motorista?" diante de "Há zero vagas para Motorista." */
export function zeroDenies(question, clause) {
  const zero = MARKERS.find(([name]) => name === "zero")[1];
  if (!zero.test(fold(clause).trim())) return false;
  const benign = new Set([...set(GLUE, "ha havera existe existem existirao tem oferecida oferecidas ofertadas disponivel disponiveis total numero quantidade"), "zero", "0", "nenhuma", "nenhum"]);
  const asked = new Set(canonicalTokens(question));
  return canonicalTokens(clause).every((token) => benign.has(token) || asked.has(token));
}
