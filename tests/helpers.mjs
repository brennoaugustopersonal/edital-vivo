import { handleRequest } from "../worker/worker.js";

export const ENV = {
  GEMINI_API_KEY: "fake-test-key-not-real",
  GEMINI_MODEL: "gemini-3.5-flash-lite",
  ALLOWED_ORIGINS: "http://localhost:4173",
};

let counter = 0;
export function request(path, body, headers = {}) {
  counter += 1;
  return new Request(`https://api.example${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      Origin: "http://localhost:4173",
      "CF-Connecting-IP": `10.${(counter >> 16) & 255}.${(counter >> 8) & 255}.${counter & 255}`,
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

/* Gemini simulado: devolve `output` como se fosse o JSON do modelo. */
export const geminiStub = (output, captured = {}) => async (_url, init) => {
  captured.body = JSON.parse(init.body);
  return new Response(JSON.stringify({
    candidates: [{ content: { parts: [{ text: JSON.stringify(output) }] } }],
  }));
};

export async function analyze(input, output, captured) {
  const response = await handleRequest(
    request("/api/analyze", { input }), ENV, geminiStub(output, captured));
  const payload = await response.json();
  if (!payload.result) throw new Error(JSON.stringify(payload));
  return payload.result;
}

export async function ask(input, question, output, captured) {
  const response = await handleRequest(
    request("/api/ask", { input, question }), ENV,
    geminiStub({ encontrado: true, pagina: null, lacunas: [], proximo_passo: null, ...output }, captured));
  const payload = await response.json();
  if (!payload.result) throw new Error(JSON.stringify(payload));
  return payload.result;
}

export const EMPTY = {
  encontrado: true, orgao: null, cargo: null, vagas: null, remuneracao: null,
  taxa_inscricao: null, escolaridade: null, cnh: null, resumo_simples: "x",
  prazos: [], requisitos: [], documentos: [], checklist: [], alertas: [], lacunas: [],
};
