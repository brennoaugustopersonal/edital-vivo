import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { handleRequest } from "../worker/worker.js";

const require = createRequire(import.meta.url);
const exemplo = require("../assets/exemplo.js");

const env = {
  GEMINI_API_KEY: "fake-test-key-not-real",
  GEMINI_MODEL: "gemini-3.5-flash-lite",
  ALLOWED_ORIGINS: "http://localhost:4173",
  ANALYZE_RATE_LIMIT_PER_MINUTE: "20",
  ASK_RATE_LIMIT_PER_MINUTE: "20",
};

let ip = 200;
function request(path, body) {
  ip += 1;
  return new Request(`https://edital-vivo-api.example${path}`, {
    method: "POST",
    headers: {
      Origin: "http://localhost:4173",
      "CF-Connecting-IP": `203.0.113.${ip}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

function geminiResponse(result) {
  return new Response(
    JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify(result) }] } }],
    }),
    { status: 200, headers: { "Content-Type": "application/json" } }
  );
}

async function throughWorker(path, body, result) {
  const response = await handleRequest(request(path, body), env, async () => geminiResponse(result));
  const payload = await response.json();
  assert.equal(response.status, 200, JSON.stringify(payload));
  assert.equal(payload.ok, true);
  return payload.result;
}

// O exemplo é rotulado como preparado e não como cópia integral do edital.
assert.match(exemplo.text, /não é cópia integral do edital oficial/i);

// Cada afirmação preparada precisa sobreviver ao validador real do Worker.
const analysis = await throughWorker(
  "/api/analyze",
  { input: exemplo.text, profile: { education: "medio", license: "nenhuma" } },
  exemplo.analysis
);
// Manchetes preparadas só podem citar trechos literais do próprio exemplo.
for (const [field, head] of Object.entries(exemplo.analysis.manchetes)) {
  assert.ok(exemplo.text.includes(head.fonte_trecho), `${field}: fonte fora do exemplo`);
  if (head.texto_literal) assert.equal(head.texto_literal, head.fonte_trecho, field);
}
assert.equal(analysis.taxa_inscricao, "R$ 110,00");
assert.equal(analysis.escolaridade, "Ensino médio completo");
assert.equal(analysis.prazos.length, exemplo.analysis.prazos.length);
assert.equal(analysis.requisitos.length, exemplo.analysis.requisitos.length);
for (const item of [...analysis.prazos, ...analysis.requisitos]) {
  assert.ok(exemplo.text.includes(item.fonte_trecho), `fonte fora do exemplo: ${item.fonte_trecho}`);
}

for (const [question, prepared] of Object.entries(exemplo.answers)) {
  const answer = await throughWorker(
    "/api/ask",
    { input: exemplo.text, question },
    prepared
  );
  assert.equal(answer.encontrado, prepared.encontrado, question);
  if (prepared.encontrado) {
    assert.equal(answer.resposta, prepared.resposta, question);
    assert.ok(exemplo.text.includes(answer.fonte_trecho), question);
  } else {
    assert.equal(answer.fonte_trecho, null, question);
    assert.match(answer.resposta, /não encontrei|não vou inventar/i, question);
  }
}

console.log("OK: exemplo preparado sustentado pelo validador real do Worker.");
