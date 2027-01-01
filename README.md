# Edital Vivo

**Turn a dense Brazilian public-exam notice (*edital*) into a clear action plan — with every important claim tied to the official source text.**

Built for the **2027 Build the Future with Gemini API** hackathon (Google DeepMind / Cerebral Valley).

## Live demo

- **App:** https://edital-vivo.pages.dev/
- **API health check:** https://edital-vivo-api.brennoaugusto-11.workers.dev/health
- **Model in production:** `gemini-3.5-flash-lite` (Gemini API free tier, no billing attached)

### Try it in 60 seconds

1. Open the live demo.
2. Click **“Usar texto de exemplo”** (use the sample text).
3. Read the prepared, clearly labelled sample analysis — or request a live analysis.
4. Tap a suggested question, including the one the notice does not answer, and check the quoted source passage or the honest “not found” gap.
5. Paste text from another official notice and ask your own question for a live Gemini answer.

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

- A claim only gets a “source verified” badge when its quoted passage actually exists in the submitted text **and** supports the claim. A deterministic validator in the Worker checks this — including truncated quotes, inverted negations, and omitted qualifiers, conditions, limits or alternatives.
- Items whose quote does not support them are removed or nulled, never displayed as fact.
- When the notice does not answer a question, the app says so instead of guessing.
- The two built-in examples (Guarda Municipal de Imperatriz-MA and Polícia Civil do Tocantins) were audited against the official opening notices on 2026-12-31, with literal passages and page/item references. Amendments can change rules; the official notice always prevails.
- The prepared sample analysis and suggested answers are labelled as prepared/local cache — never passed off as live Gemini output. Fallback for pasted text never answers from a different notice's FAQ.

## Architecture

```text
Browser (Cloudflare Pages, free tier)
  index.html + assets/{config,data,logic,app}.js + assets/styles.css
  - config.js: only the public Worker URL
  - data.js: audited examples with literal source passages
  - logic.js: eligibility triage, checklist, local fallback
        |
        | POST /api/analyze   { input, sourceUrl?, profile? }
        | POST /api/ask       { input, question, sourceUrl? }
        v
Cloudflare Worker (free tier)
  - exact-origin CORS for the production front end
  - input validation before any quota is consumed
  - per-IP rate limits (analyze 4/min, ask 8/min)
  - GEMINI_API_KEY only as an encrypted Worker secret
  - model allowlist: gemini-3.5-flash-lite only
  - deterministic source-quote verification (fail-closed)
        |
        v
Gemini API — gemini-3.5-flash-lite, free tier, no billing
```

No login, no product analytics. The checklist lives in the browser (`localStorage`). Pasted text, question and triage profile are sent to the Worker and Gemini only when the user requests a live analysis or answer. The UI warns users not to paste personal documents or ID numbers.

## Run and test locally

```bash
python3 -m http.server 4173
# open http://localhost:4173
npm test
```

`npm test` runs the smoke test, Worker tests with a mocked Gemini fetch, a 36-question structural golden set, and `node --check` on the main JavaScript files. No test uses a real API key.

To run your own Worker, copy `worker/wrangler.toml.example` to `worker/wrangler.toml`, set your exact front-end origin in `ALLOWED_ORIGINS`, and store your Gemini key as an encrypted Worker secret named `GEMINI_API_KEY` through Wrangler's secret prompt. Never put the key in code, config files, or the front end.

## Honest limitations

- The Worker accepts pasted text. It does **not** download URLs or PDFs automatically yet; a source URL is validated HTTPS metadata only. PDF ingestion is a post-freeze candidate, gated on SSRF, size and extraction safeguards.
- Live analysis is deliberately fail-closed: it sometimes discards information the model extracted when the supporting quote is incomplete. Improving recall without weakening verification is the top priority.
- Rate limiting is local per Worker isolate, not a durable global quota.
- Built-in examples reflect the opening notices audited on 2026-12-31; later amendments must be re-checked before relying on them.
- This is guidance, not legal advice. The official notice is the only authoritative source.

## Repository layout

```text
edital-vivo/
  index.html            front end
  assets/               UI, audited example data, logic, styles
  worker/               secure Gemini proxy (Cloudflare Worker)
  tests/                smoke, Worker mock tests, golden set
  README.md
  LICENSE               MIT
```

## License

MIT — see [LICENSE](LICENSE).
