/*
  Confere a resposta do Gemini no navegador, fora da tela principal (Web
  Worker): a página não trava e o texto do edital não sai do aparelho de novo.
  Erro aqui nunca libera a saída crua: a tela recebe `falhou` e não mostra nada.
*/
import {
  reflowNotice, sanitizeAnalyzeResult, sanitizeAskResult, validateAnalyzeResult, validateAskResult,
} from "./validador.js";

self.onmessage = ({ data }) => {
  const { id, bruto, input, question } = data;
  try {
    const text = reflowNotice(String(input).trim());
    const ask = typeof question === "string";
    if (!(ask ? validateAskResult(bruto) : validateAnalyzeResult(bruto))) throw new Error("formato");
    const result = ask ? sanitizeAskResult(bruto, text, question.trim()) : sanitizeAnalyzeResult(bruto, text);
    self.postMessage({ id, result });
  } catch {
    self.postMessage({ id, falhou: true });
  }
};
self.postMessage({ pronto: true });
