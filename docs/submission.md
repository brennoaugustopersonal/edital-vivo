# Submission text

Draft for the *2027 Build the Future with Gemini API* form. Field names and limits were not published on 2027-01-01, so each block stands alone and can be pasted or cut.

## Tagline

Paste a Brazilian public-exam notice. Get a plan where every fact shows the sentence it came from.

## Short description

Brazilian public jobs are filled by exams, and the rules come in long PDF notices. One missed deadline or licence requirement ends the application. Edital Vivo uses the Gemini API to turn a notice into deadlines, fees, requirements and a checklist, and to answer questions about it in plain Portuguese. Each fact appears next to the official sentence that supports it. When the notice does not answer, the app says so.

## The problem

The two notices we used run to about 125,000 and 242,000 characters. Deadlines sit in tables, pay and vacancies in an annex, and in one of them the fee exemption closes in three days. People who study alone, often on a phone, have to find all of this themselves.

## What it does

- **Analyze.** Paste the text of a notice and get the key facts, deadlines, requirements, documents and next steps.
- **Ask.** Ask a question in your own words and get a short answer with its source.
- **See it in the text.** One tap opens the text the app read with the supporting sentence marked. In the prepared demo that text is a labelled summary, not the official PDF; the answer links separately to the official opening notice.
- **Plan.** Tick off the checklist, print it on one page or share it.

The interface is in Portuguese. English hints turn on when the browser is in another language.

## How Gemini is used

Gemini (`gemini-3.5-flash-lite`, free tier) does the reading. It receives the notice and returns structured JSON, with a literal source passage for every claim and an explicit list of gaps. It handles wording that no fixed template covers, and questions nobody prepared for. Without it, only the two prepared examples and their labelled answers would work.

Gemini does not have the last word. A deterministic checker, with no second model call, looks for each quoted passage in the submitted text and tests whether the passage supports the claim. A claim that fails is replaced by the full sentence from the notice, labelled as such, or removed and listed as a gap.

## Technical notes

- Static front end on Cloudflare Pages, plain JavaScript, no runtime dependencies.
- A Cloudflare Worker holds the API key and calls Gemini. The key never reaches the browser.
- The checker runs in a Web Worker on the user's device. The free Worker plan allows 10 ms of CPU per request, and checking 120,000 characters there crashed.
- The test suite covers the checker, the Worker and the interface. It includes attempts to pass off partial quotes, previous notices, exceptions and mismatched table dates.

## Honest limitations

- The user pastes text. The app does not open links or PDFs yet, and it takes 120,000 characters at a time. Our two sample notices are longer than that, so the end has to be pasted separately.
- The checker follows rules for Brazilian Portuguese notices. It does not understand language, so unusual wording can be dropped, and a wording we did not test could pass.
- It checks claims against the pasted text. It cannot tell whether that text is the current notice.
- Our live check was 10 calls on short texts: 0 wrong answers, 7 of 8 questions answered correctly. That is too small to claim an accuracy rate.
- The free Gemini quota can run out. The app then says so and offers only labelled, prepared answers.
- It is guidance. The official notice always prevails.

## Disclosures

- Built with AI coding assistants.
- Gemini API, Cloudflare Workers and Pages (free plans).
- Fonts: Atkinson Hyperlegible Next and Bricolage Grotesque, SIL Open Font License 1.1.
- Development only: Playwright (Apache-2.0), Wrangler (MIT OR Apache-2.0).
- Data: public notices from Prefeitura de Imperatriz (FSADU) and Polícia Civil do Tocantins (Cebraspe).
- Our code is MIT licensed.

## Links

- App: https://edital-vivo.pages.dev/
- Code: https://github.com/brennoaugustopersonal/edital-vivo
- Video: 76 seconds, recorded on the live app: https://youtu.be/OgBdY6HFpRE
