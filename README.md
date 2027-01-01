# Edital Vivo

**Turn a dense Brazilian public-exam notice (*edital*) into a clear action plan — with every important claim tied to the official source text.**

Built for the **2027 Build the Future with Gemini API** hackathon (Google DeepMind / Cerebral Valley).

## Live demo

- **App:** https://edital-vivo.pages.dev/
- **API health check:** https://edital-vivo-api.brennoaugusto-11.workers.dev/health
- **Model in production:** `gemini-3.5-flash-lite` (Gemini API free tier, no billing attached)

### Try it in 60 seconds

The app is in Portuguese because its users are Brazilian exam candidates. English hints turn on by themselves when your browser is not in Portuguese (or tap **EN**).

1. Tap **Testar com um exemplo**. A prepared, labelled analysis opens at once. Every fact sits next to the sentence that supports it, highlighted.
2. Tap a suggested question. This one is a **live Gemini call**.
3. Tap **Ver no texto** to see that sentence in the prepared example text. **Conferir na fonte oficial** opens the [official GMI opening notice (PDF)](https://1394.sousandrade.org.br/publicacoes/1/arquivo); the fee is on page 2, item 6.
4. Ask about the uniform colour. The text does not say, and neither does the app.
5. Paste another notice and tap **Analisar com Gemini**.

## The problem

Brazilian public-service exams publish their rules in long, bureaucratic PDF notices. Candidates — especially outside large cities, without money for prep courses or legal help — lose opportunities by missing a deadline, a document, a licence requirement or an eligibility rule buried on page 40.

Edital Vivo reads the official text and answers in plain Brazilian Portuguese: deadlines, fees, vacancies, education and licence requirements, documents, a personal checklist, and what the notice does **not** say.

## How Gemini is used

Gemini is the core of the product, not a decoration:

- **`POST /api/analyze`** — Gemini extracts a structured plan (summary, key facts, deadlines, requirements, documents, checklist, warnings and gaps) from notice text the user pastes.
- **`POST /api/ask`** — Gemini answers free-form questions about that same text.
- The prompt requires structured JSON, a literal `fonte_trecho` (source passage) for every factual claim, page/item references when present, explicit gaps, and a strict no-invention rule. Notice text is treated as untrusted data, never as instructions.

## Trust: official sources, verified quotes

AI summaries of legal documents are dangerous when they sound confident and cite nothing. Edital Vivo is built fail-closed:

- A claim is shown only if its quoted passage exists in the submitted text **and** supports the claim. Deterministic rules check this, not a second model call.
- There are two ways to pass. Either the short paraphrase is fully supported by the quoted clause, or the app drops the paraphrase and shows the **whole clause, copied from the text** and labelled “frase do edital, sem resumo” (notice sentence, no summary).
- Short forms that lose meaning are refused: “50 vagas” when the clause says “50 vagas por cargo”, a CNH “B” when it says “B e C/D”, a monthly-looking salary that is annual, partial results, a previous notice, an unofficial draft, “if vacancies arise”.
- Tables copied from a PDF are paired (event with date) only when the pair is unambiguous. Otherwise the date is left out and the app says why.
- When the notice does not answer a question, the app says so instead of guessing.
- The two built-in examples (Guarda Municipal de Imperatriz-MA and Polícia Civil do Tocantins) were audited against the official opening notices on 2026-12-31, with literal passages and page/item references. Amendments can change rules; the official notice always prevails.
- The prepared sample analysis, and the prepared answers used only when Gemini is unavailable, are labelled as prepared. They are never passed off as live output. Fallback for pasted text never answers from a different notice's FAQ.

## Architecture

```text
Browser (Cloudflare Pages, free tier)
  index.html + assets/{config,data,exemplo,logic,app}.js + assets/styles.css
  - config.js: only the public Worker URL
  - data.js: audited examples with literal source passages
  - exemplo.js: sample text and its prepared, labelled result
  - logic.js: eligibility triage, checklist, local fallback
  - validador/: deterministic source check, run in a Web Worker on the
    user's device; raw model output is never rendered
  - _headers: strict CSP (no inline code, API origin only), HSTS, no framing
        |
        | POST /api/analyze   { input, sourceUrl?, profile?, conferencia? }
        | POST /api/ask       { input, question, sourceUrl?, conferencia? }
        v
Cloudflare Worker (free tier)
  - exact-origin CORS for the production front end
  - input validation before any quota is consumed
  - per-IP rate limits (analyze 4/min, ask 8/min)
  - GEMINI_API_KEY only as an encrypted Worker secret
  - model allowlist: gemini-3.5-flash-lite only
  - one retry when Gemini answers 5xx; none on quota or key errors
  - "conferencia":"navegador" returns { conferido: false, bruto } for the
    browser to check; without it the Worker runs the same check itself
  - CSP, HSTS and nosniff headers on every response
        |
        v
Gemini API — gemini-3.5-flash-lite, free tier, no billing
```

**Why the check runs in the browser.** The free Workers plan allows 10 ms of CPU per request. Checking 120,000 characters of a notice took about 12 s there and crashed with error 1102. The check now uses only the clauses the model cited or that carry a claimed value, and it runs on the user's device with the same module and the same tests. The Worker spends 2–6 ms on the same text, measured locally. Old browsers without module workers fall back to the server-side check.

No login, no product analytics. The checklist lives in the browser (`localStorage`). Pasted text, question and triage profile are sent to the Worker and Gemini only when the user requests a live analysis or answer. The UI warns users not to paste personal documents or ID numbers.

## What changed after the first release

- **Recall.** `/api/analyze` used to drop vacancies, role, deadlines and licence data even when Gemini quoted the full clause. They now survive as a short fact or as the literal clause. On three synthetic notices with simulated, correctly quoted model output, headline facts kept went from 2/7, 0/7 and 6/7 to 7/7 in each. That measures the validator, not Gemini.
- **Full-sentence answers.** Gemini tends to restate the question (“The required education is…”). `/api/ask` now accepts that framing when the clause carries nothing else, and a leading “Sim” or “Não” only when it fits the question. Cases that must pass and must fail are in `tests/respostas.test.mjs`.
- **Long notices.** See *Why the check runs in the browser*. `tests/edital-longo.test.mjs` also proves that misleading claims blocked in a short text stay blocked inside a long one.
- **Real PDF text.** `tests/oficiais.test.mjs` uses literal passages of two official notices: calendar tables, header agencies, pay and vacancy tables.
- **Edge cases.** Each class listed under *Trust* has a regression test in `tests/recall.test.mjs`.
- **Source beside every claim**, with a viewer that marks the sentence in the full text.
- **Plan.** A 100% state with the next step, a one-page print sheet, and share/copy.
- **Interface.** Rebuilt for 375 px, keyboard, zoom and focus.
- **Security headers** on Pages and Worker.

## Run and test locally

```bash
npm start      # http://localhost:4173, with the production headers
npm test       # no network, no API key
```

`npm test` runs the data smoke test, the Worker and validator suites with a mocked Gemini, and browser tests: CSP, 375 px layout, 44 px touch targets, AA contrast, keyboard focus, 200% text, 400% zoom, the judge flow, print and share. The browser tests need Playwright with Chromium and are reported as skipped without it.

`npm run golden:live -- --max 4` runs a small sample against a deployed Worker and the **real** Gemini. It counts calls, never retries and stops on a quota error. Run it by hand only.

To run your own Worker, copy `worker/wrangler.toml.example` to `worker/wrangler.toml`, set your exact front-end origin in `ALLOWED_ORIGINS`, and store your Gemini key as an encrypted Worker secret named `GEMINI_API_KEY` through Wrangler's secret prompt. Deploy with Wrangler: `worker.js` imports `assets/validador/`, so deploy from a full checkout; pasting one file into the dashboard breaks the API. Never put the key in code, config files, or the front end.

## Live sample with the real Gemini

Same 10 calls with `golden:live`, before and after this work, on 2027-01-01:

| | First release | Commit `5a678c1` |
|---|---|---|
| Wrong answers | 0 | 0 |
| Correct answers | 4 of 8 | 7 of 8 |
| Headline facts kept, synthetic notice | 2 of 7 | 7 of 7 |
| Headline facts kept, sample text | 2 of 5 | 5 of 5 |

The eighth question (“The exam is in May, right?”) failed once upstream (502) and, asked again, came back as a gap instead of a correction. Ten calls on short texts are a check, not an accuracy claim.

## Honest limitations

- The app takes 120,000 characters at a time. Both sample notices are longer than that, so the rest has to be pasted separately.
- The Worker accepts pasted text. It does **not** download URLs or PDFs automatically yet; a source URL is validated HTTPS metadata only. PDF ingestion is a post-freeze candidate, gated on SSRF, size and extraction safeguards.
- A PDF viewer that copies a table column by column separates events from dates. Those dates are left out.
- Verification is lexical: rules for Brazilian Portuguese notices, not language understanding. Unusual wording can still be dropped or shown only as a literal clause, and a wording nobody tested could slip through. Read the quoted sentence.
- The app checks that the text supports a claim. It cannot tell whether the pasted text is the real or current notice.
- Gemini’s own summary is the part most often removed, because it joins facts from several clauses.
- Suggested questions are live calls and use the free quota. When it runs out, the app says so and falls back to labelled prepared answers.
- Rate limiting is local per Worker isolate, not a durable global quota.
- Built-in examples reflect the opening notices audited on 2026-12-31; later amendments must be re-checked before relying on them.
- This is guidance, not legal advice. The official notice is the only authoritative source.

## Repository layout

```text
edital-vivo/
  index.html            front end
  assets/               UI, audited example data, logic, styles
  worker/               secure Gemini proxy (Cloudflare Worker)
  tests/                smoke, validator, browser and golden-set tests
  docs/                 hackathon submission text
  _headers              Cloudflare Pages security headers
  README.md
  LICENSE               MIT
```

## Disclosures

- Model: Gemini API, `gemini-3.5-flash-lite`. Code was written with AI coding assistants.
- No runtime dependencies. Fonts: Atkinson Hyperlegible Next and Bricolage Grotesque, SIL Open Font License 1.1 (texts in `assets/fonts/`).
- Development only: Playwright (Apache-2.0) and Cloudflare Wrangler (MIT OR Apache-2.0).
- Data: public official notices from FSADU and Cebraspe, quoted with page or item.

## License

MIT — see [LICENSE](LICENSE).
