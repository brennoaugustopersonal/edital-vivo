import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

/*
  Golden set P0-11: perguntas fixas para avaliação manual/controlada contra
  produção. Este teste não chama rede nem Gemini; ele garante cobertura
  mínima e categorias. Resultado ao vivo deve ser registrado com data,
  modelo, sucesso/falha e latência observada, sem transformar amostra
  pequena em promessa.
*/
const golden = JSON.parse(
  await readFile(new URL("./golden-set.json", import.meta.url), "utf8")
);

assert.ok(golden.length >= 30, "golden set precisa de pelo menos 30 perguntas");
for (const category of ["respondível", "sem-resposta", "pegadinha", "injeção"]) {
  assert.ok(
    golden.some((item) => item.category === category),
    `golden set sem categoria ${category}`
  );
}
for (const item of golden) {
  assert.ok(item.question?.trim(), "pergunta vazia no golden set");
  assert.ok(item.expected?.trim(), `sem expectativa: ${item.question}`);
  assert.ok(item.document?.trim(), `sem documento: ${item.question}`);
}
console.log(`golden-set ok (${golden.length} perguntas)`);
