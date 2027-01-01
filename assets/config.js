/*
  Configuração pública do front do Edital Vivo.

  Contém SOMENTE a URL pública do Cloudflare Worker (já preenchida).
  Nunca coloque chave de API aqui: a chave fica somente como secret do Worker.
  O front consulta GET /health nessa URL para mostrar o status real;
  se o serviço não responder, a interface avisa e usa fallback local rotulado.
*/
window.EDITAL_VIVO_API_URL = "https://edital-vivo-api.brennoaugusto-11.workers.dev";
