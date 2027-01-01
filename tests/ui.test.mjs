/* Tela de verdade: celular 375 px, teclado, zoom, foco, CSP e o caminho do juiz. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { launch, openApp } from "./browser.mjs";
import { A, B } from "./fixtures/editais.mjs";
import { GMI } from "./fixtures/oficiais.mjs";
import { alongar } from "./fixtures/longo.mjs";

const cases = [];
/* Sem Playwright o teste é pulado e isso aparece no relatório. */
const ui = (name, options, run) => cases.push([name, async (t, env) => {
  if (!env) return t.skip("playwright não instalado");
  const app = await openApp(env, options);
  try {
    await run(app);
    if (options.api !== "down" && options.api !== "quota") {
      assert.deepEqual(app.problems, [], "erro de console ou bloqueio de CSP");
    }
  } finally {
    await app.ctx.close();
  }
}]);
const overflow = (page) => page.evaluate(() =>
  document.documentElement.scrollWidth - document.documentElement.clientWidth);
const settled = (page, box) => page.waitForFunction((selector) => {
  const el = document.querySelector(selector);
  return !el.hasAttribute("aria-busy") && !el.querySelector("[data-cancel]");
}, box);
async function analyzeText(page, text) {
  await page.fill("#noticeInput", text);
  await page.click("#analyzeButton");
  await page.waitForSelector("#analysisResult .receipt");
}

ui("375 px: abertura curta, ação principal na primeira tela, nada vaza", {}, async ({ page }) => {
  const box = await page.locator("#heroStart").boundingBox();
  assert.ok(box.y + box.height < 812 - 58, "botão principal acima da barra inferior");
  const height = await page.evaluate(() => document.querySelector(".hero").offsetHeight);
  assert.ok(height <= 812 * 1.5, `abertura com ${height}px`);
  assert.equal(await overflow(page), 0);
  await page.click("#heroStart");
  assert.equal(await overflow(page), 0);
});

ui("375 px: todo alvo de toque visível tem pelo menos 44 px", {}, async ({ page }) => {
  await page.click("#heroStart");
  await page.evaluate(() => document.querySelectorAll("details").forEach((d) => { d.open = true; }));
  const small = await page.evaluate(() =>
    [...document.querySelectorAll("a[href], button, select, textarea, summary, .check-item")]
      .filter((el) => el.checkVisibility() && !el.matches(".skip-link"))
      .map((el) => ({ el: el.outerHTML.slice(0, 90), box: el.getBoundingClientRect() }))
      .filter(({ box }) => box.height < 43.5 || box.width < 43.5)
      .map(({ el, box }) => `${Math.round(box.width)}x${Math.round(box.height)} ${el}`));
  assert.deepEqual(small, []);
});

ui("375 px: texto legível, com contraste AA, inclusive a fonte", {}, async ({ page }) => {
  await page.click("#heroStart");
  await page.click("[data-suggested]");
  await settled(page, "#answer");
  await page.evaluate(() => document.querySelectorAll("details").forEach((d) => { d.open = true; }));
  await page.waitForTimeout(1600);
  const bad = await page.evaluate(() => {
    const canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    const rgba = (color) => {
      canvas.clearRect(0, 0, 1, 1); canvas.fillStyle = color; canvas.fillRect(0, 0, 1, 1);
      return [...canvas.getImageData(0, 0, 1, 1).data];
    };
    const lum = ([r, g, b]) => [r, g, b].map((v) => v / 255)
      .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
      .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
    const background = (el) => {
      for (let node = el; node; node = node.parentElement) {
        if (node.tagName === "MARK") return rgba("#d3f36b");
        const color = rgba(getComputedStyle(node).backgroundColor);
        if (color[3] > 250) return color;
      }
      return [255, 255, 255];
    };
    const out = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const el = walker.currentNode.parentElement;
      if (!walker.currentNode.data.trim() || !el.checkVisibility() || el.closest("script, .sr-only, .print-sheet, :disabled")) continue;
      const style = getComputedStyle(el);
      const [a, b] = [lum(rgba(style.color)), lum(background(el))].sort((x, y) => y - x);
      const ratio = (a + 0.05) / (b + 0.05);
      if (ratio < 4.5 || parseFloat(style.fontSize) < 14) {
        out.push(`${ratio.toFixed(2)} ${style.fontSize} ${el.className || el.tagName}: ${walker.currentNode.data.trim().slice(0, 40)}`);
      }
    }
    return out;
  });
  assert.deepEqual(bad, []);
});

ui("juiz: exemplo, pergunta ao vivo e frase da fonte em poucos toques", {}, async ({ page, calls }) => {
  await page.click("#heroStart");
  assert.match(await page.textContent("#analysisResult"), /Resultado preparado/);
  const claims = await page.locator("#analysisResult .fact, #analysisResult .claim").count();
  assert.ok(claims >= 10);
  assert.equal(await page.locator("#analysisResult .fact .source mark, #analysisResult .claim .source mark").count() >= claims, true,
    "toda afirmação tem a frase com marca-texto");
  assert.deepEqual(calls, [], "exemplo preparado não gasta cota");

  await page.click("[data-go-ask]");
  await page.click("text=Quanto custa a inscrição?");
  await settled(page, "#answer");
  const answer = await page.textContent("#answer");
  assert.match(answer, /Gemini ao vivo/);
  assert.match(answer, /R\$\u00a0110,00/);
  assert.equal(await page.textContent("#answer .source mark"), "R$\u00a0110,00");
  assert.equal(await page.locator("#answer").getByRole("link", { name: /Conferir na fonte oficial/ }).getAttribute("href"),
    "https://1394.sousandrade.org.br/publicacoes/1/arquivo");
  assert.deepEqual(calls, ["/api/ask"]);

  await page.click("text=Quanto custa a inscrição?");
  assert.match(await page.textContent("#answer"), /já obtida nesta visita/);
  assert.equal(calls.length, 1, "repetir não gasta cota");

  await page.click("#answer [data-show-source]");
  assert.match(await page.textContent("#sourceDialogText mark"), /^Taxa de inscrição: R\$\u00a0110,00\.$/);
  await page.keyboard.press("Escape");
  assert.equal(await page.evaluate(() => document.activeElement.matches("[data-show-source]")), true, "foco volta");

  await page.click("text=Qual é a cor do uniforme?");
  await settled(page, "#answer");
  const gap = await page.textContent("#answer");
  assert.equal((gap.match(/não encontrei|não traz|sem resposta/gi) || []).length, 1, "a lacuna é dita uma vez só");
  assert.equal(await page.locator("#answer .source").count(), 0);
});

ui("exemplo também roda ao vivo", {}, async ({ page, calls }) => {
  await page.click("#heroStart");
  await page.click("[data-run-live]");
  await page.waitForSelector("#analysisResult .live-note");
  assert.deepEqual(calls, ["/api/analyze"]);
  assert.match(await page.textContent("#analysisResult .receipt"), /(\d+) de \1/);
});

for (const [name, text] of [["edital digitado", A], ["PDF com linha quebrada", B]]) {
  ui(`análise de ${name}: cada dado com a frase, e a frase abre marcada no texto`, {}, async ({ page }) => {
    await analyzeText(page, text);
    const buttons = page.locator("#analysisResult [data-show-source]");
    const claims = await page.locator("#analysisResult .fact, #analysisResult .claim").count();
    assert.equal(await buttons.count(), claims);
    assert.ok(claims >= 9, String(claims));
    assert.doesNotMatch(await page.textContent("#analysisResult .result-summary, #analysisResult .receipt"), /não passou/,
      "resultado bom não abre com aviso de falha");
    for (let i = 0; i < claims; i += 1) {
      await buttons.nth(i).click();
      assert.equal(await page.locator("#sourceDialogText mark").count(), 1, `afirmação ${i} sem posição no texto`);
      await page.click("#sourceDialogClose");
    }
    assert.equal(await overflow(page), 0);
  });
}

ui("texto colado não vira HTML", {}, async ({ page }) => {
  await analyzeText(page, `${A}\n<img src=x onerror="window.pwned=1"><script>window.pwned=1</script>`);
  await page.locator("[data-show-source]").first().click();
  assert.equal(await page.locator("#sourceDialogText img, #sourceDialogText script").count(), 0);
  assert.equal(await page.evaluate(() => window.pwned), undefined);
});

ui("frase apontada que não sustenta resposta aparece como leitura, não como resposta", {}, async ({ page }) => {
  await page.click("#heroStart");
  await page.fill("#question", "O TAF é gratuito?");
  await page.click("#askButton");
  await settled(page, "#answer");
  assert.match(await page.textContent("#answer h3"), /Sem resposta confirmada/);
  assert.match(await page.textContent("#answer .related"), /não sustenta uma resposta pronta/);
  assert.equal(await page.locator("#answer .answer-text").count(), 0);
  assert.doesNotMatch(await page.textContent("#answer"), /TAF é gratuito/);
});

for (const mode of ["quota", "down"]) {
  ui(`Gemini indisponível (${mode}): reserva rotulada, sem fingir`, { api: mode }, async ({ page }) => {
    await page.click("#heroStart");
    await page.click("text=Quando é a prova objetiva?");
    await settled(page, "#answer");
    assert.match(await page.textContent("#answer"), /Resposta preparada, não é Gemini ao vivo/);
    await page.fill("#question", "Qual é o salário do prefeito?");
    await page.click("#askButton");
    await settled(page, "#answer");
    assert.match(await page.textContent("#answer"), /Não vou usar dados de outro edital/);
  });
}

ui("espera: cancelar funciona e o foco não se perde", { delay: 4000 }, async ({ page }) => {
  await page.click("#heroStart");
  await page.click("text=Quanto custa a inscrição?");
  await page.waitForSelector("#answer[aria-busy] [data-cancel]");
  assert.equal(await page.evaluate(() => document.activeElement.matches("[data-cancel]")), true);
  await page.keyboard.press("Enter");
  await page.waitForSelector("#answer .prepared-note, #answer .fallback-note");
  assert.notEqual(await page.evaluate(() => document.activeElement.tagName), "BODY");
});

for (const viewport of [{ width: 375, height: 812 }, { width: 1280, height: 800 }]) {
  ui(`teclado em ${viewport.width} px: foco sempre visível e nunca atrás das barras`, { viewport, reducedMotion: "reduce" }, async ({ page }) => {
    await page.click("#heroStart");
    await page.evaluate(() => { document.activeElement.blur(); window.scrollTo(0, 0); });
    const seen = [];
    for (let i = 0; i < 140; i += 1) {
      await page.keyboard.press("Tab");
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      const state = await page.evaluate(() => {
        const el = document.activeElement;
        if (!el || el === document.body) return null;
        const box = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        const fixed = el.closest(".topbar, .bottom-nav, .skip-link");
        const points = [[box.left + box.width / 2, box.top + Math.min(8, box.height / 2)], [box.left + box.width / 2, box.bottom - Math.min(8, box.height / 2)]];
        const covered = !fixed && box.height < window.innerHeight * 0.7 && points.some(([x, y]) => {
          const top = document.elementFromPoint(x, y);
          return !top || top.closest(".topbar, .bottom-nav");
        });
        return { id: el.outerHTML.slice(0, 80), covered, outline: parseFloat(style.outlineWidth) >= 2 && style.outlineStyle !== "none" };
      });
      if (!state) break;
      seen.push(state);
    }
    assert.ok(seen.length > 40, `só ${seen.length} paradas`);
    assert.deepEqual(seen.filter((s) => s.covered || !s.outline), []);
  });
}

for (const [name, options, zoom] of [
  ["zoom de 400% (320 px)", { viewport: { width: 320, height: 256 } }, "100%"],
  ["zoom de 200% (640 px)", { viewport: { width: 640, height: 400 } }, "100%"],
  ["texto em 200% no celular", {}, "200%"],
]) {
  ui(`${name}: sem rolagem lateral nem texto cortado`, options, async ({ page }) => {
    await page.evaluate((size) => { document.documentElement.style.fontSize = size; }, zoom);
    await page.click("#heroStart");
    await page.evaluate(() => document.querySelectorAll("details").forEach((d) => { d.open = true; }));
    assert.equal(await overflow(page), 0);
    const cut = await page.evaluate(() => [...document.querySelectorAll("main *, .topbar *, .bottom-nav *")]
      .filter((el) => el.checkVisibility() && el.childElementCount === 0 && el.textContent.trim() && !el.closest(".sr-only, .skip-link"))
      .filter((el) => { const b = el.getBoundingClientRect(); return b.width && (b.right > window.innerWidth + 1 || b.left < -1); })
      .map((el) => el.outerHTML.slice(0, 100)));
    assert.deepEqual(cut, []);
  });
}

ui("checklist em 100%: estado próprio, próximo passo e volta atrás", {}, async ({ page }) => {
  const boxes = page.locator("#checklist input");
  const total = await boxes.count();
  for (let i = 0; i < total; i += 1) await boxes.nth(i).check();
  assert.equal(await page.textContent("#progressText"), "100%");
  assert.match(await page.textContent("#planDone"), /Plano completo.*prova de 04\/04\/2027/s);
  assert.equal(await page.locator("#planDone a[href^='https://']").count(), 1);
  assert.match(await page.textContent("#progressAnnounce"), /Checklist completo/);
  await page.reload();
  assert.equal(await page.locator("#planDone").isVisible(), true, "estado persiste");
  await page.locator("#checklist input").first().uncheck();
  assert.equal(await page.locator("#planDone").isVisible(), false);
});

ui("imprimir: a folha traz só o plano", { viewport: { width: 1280, height: 800 }, init: "window.print = () => { window.printed = document.getElementById('printSheet').innerText || document.getElementById('printSheet').textContent; }" }, async ({ page }) => {
  await page.click("#printPlan");
  const text = await page.evaluate(() => window.printed);
  assert.match(text, /Guarda Municipal de Imperatriz/);
  assert.match(text, /Pagar a taxa de R\$\u00a0110,00/);
  assert.match(text, /1394\.sousandrade\.org\.br/);
  await page.emulateMedia({ media: "print" });
  assert.deepEqual(await page.evaluate(() => [...document.body.children]
    .filter((el) => el.checkVisibility()).map((el) => el.id)), ["printSheet"]);
  await page.emulateMedia({ media: "screen" });
  await page.click("#heroStart");
  await page.click("[data-print-result]");
  assert.match(await page.evaluate(() => window.printed), /Análise do edital[\s\S]*Guarda Municipal/);
});

ui("compartilhar: copia o plano quando não há menu do sistema", { viewport: { width: 1280, height: 800 }, permissions: ["clipboard-read", "clipboard-write"], init: "delete Navigator.prototype.share;" }, async ({ page }) => {
  await page.locator("#checklist input").first().check();
  await page.click("#sharePlan");
  await page.waitForFunction(() => document.querySelector("#shareStatus").textContent);
  assert.match(await page.textContent("#shareStatus"), /copiado/);
  const text = await page.evaluate(() => navigator.clipboard.readText());
  assert.match(text, /\[x\] Abrir a fonte oficial/);
  assert.match(text, /\[ \] Pagar a taxa de R\$ 110,00/);
  assert.match(text, /o edital oficial prevalece/);
});

ui("compartilhar: usa o menu do sistema no celular", { init: "navigator.share = async (data) => { window.shared = data; };" }, async ({ page }) => {
  await page.click("#sharePlan");
  await page.waitForFunction(() => window.shared);
  assert.match(await page.evaluate(() => window.shared.text), /Prova objetiva: 04\/04\/2027/);
});

ui("dicas em inglês: ligadas fora do Brasil, desligáveis", { locale: "en-US" }, async ({ page }) => {
  assert.equal(await page.locator("#analisar .en").first().isVisible(), true);
  await page.click(".en-toggle");
  assert.equal(await page.locator("#analisar .en").first().isVisible(), false);
  await page.reload();
  assert.equal(await page.locator("#analisar .en").first().isVisible(), false, "escolha persiste");
});
ui("dicas em inglês: desligadas em português; recado ao juiz sempre à vista", {}, async ({ page }) => {
  assert.equal(await page.locator("#analisar .en").first().isVisible(), false);
  assert.equal(await page.locator(".judge-note").isVisible(), true);
});

ui("PC-TO: perguntar sobre o edital escolhido não usa o exemplo da GMI", {}, async ({ page }) => {
  await page.click("[data-contest='pcto']");
  await page.click("[data-ask-contest]");
  assert.match(await page.textContent("#docIndicatorName"), /PC-TO/);
  await page.click("text=Quanto custa a inscrição?");
  await settled(page, "#answer");
  assert.match(await page.textContent("#answer .doc-stamp"), /PC-TO/);
  assert.doesNotMatch(await page.textContent("#answer"), /110,00/);
});

/* Quatro telas por vez: cada caso tem o seu contexto de navegador. */
ui("conferência no aparelho: o Worker manda o bruto e a tela só mostra o conferido", {}, async ({ page, sent }) => {
  await page.click("#heroStart");
  await analyzeText(page, B);
  assert.equal(sent[0].conferencia, "navegador");
  const text = await page.innerText("#analysisResult");
  assert.match(text, /Ensino fundamental completo/);
  /* "120 vagas" seco veio do modelo e é barrado: tem distribuição por cota. */
  assert.match(text, /90 para ampla concorrência/);
  assert.doesNotMatch(text, /^120 vagas$/m);
});

ui("edital inteiro (118 mil caracteres) é analisado sem travar a página", {}, async ({ page }) => {
  await page.click("#heroStart");
  const text = alongar(B, 116_000);
  assert.ok(text.length > 115_000 && text.length < 120_000, String(text.length));
  await page.fill("#noticeInput", text);
  await page.evaluate(() => { let last = performance.now(); window.longest = 0;
    setInterval(() => { const now = performance.now(); window.longest = Math.max(window.longest, now - last); last = now; }, 20); });
  await page.click("#analyzeButton");
  await page.waitForSelector("#analysisResult .receipt");
  assert.match(await page.innerText("#analysisResult"), /Condutor de Ambulância/);
  assert.ok(await page.evaluate(() => window.longest) < 500, "página travada durante a conferência");
});

ui("edital oficial em tabela: quadro identificado, prazo certo, fonte localizável", {}, async ({ page }) => {
  await page.click("#heroStart");
  await analyzeText(page, GMI);
  const text = await page.innerText("#analysisResult");
  assert.match(text, /quadro do edital, na ordem do texto/i);
  assert.match(text, /Prova Objetiva:\s*04\/04\/2027/);
  assert.equal(await overflow(page), 0);
  for (const fact of ["R$ 2.833,21", "Prova Objetiva"]) {
    const item = page.locator("#analysisResult li", { hasText: fact.replace("R$ ", "") }).first();
    await item.getByText("Ver no texto").first().click();
    await page.waitForTimeout(300);
    const marked = await page.innerText("#sourceDialogText mark");
    assert.ok(marked.replace(/\s+/g, " ").includes(fact), `${fact}: ${marked}`);
    await page.keyboard.press("Escape");
  }
});

ui("navegador sem o módulo de conferência: quem confere é o Worker", { api: "ok", block: "**/validador/tarefa.js" }, async (app) => {
  await app.page.click("#heroStart");
  await analyzeText(app.page, B);
  assert.equal(app.sent[0].conferencia, undefined);
  assert.match(await app.page.innerText("#analysisResult"), /Ensino fundamental completo/);
  app.problems.length = 0; // o bloqueio do arquivo aparece no console
});

ui("bruto adulterado no caminho: nada dele aparece", {
  tamper: (body) => body.includes('"bruto"') ? JSON.stringify({ ok: true, bruto: { cargo: "INVENTADO", taxa_inscricao: "R$ 1,00" } }) : body,
}, async ({ page }) => {
  await page.click("#heroStart");
  await page.fill("#noticeInput", B);
  await page.click("#analyzeButton");
  await settled(page, "#analysisResult");
  const text = await page.innerText("#analysisResult");
  assert.doesNotMatch(text, /INVENTADO|R\$\s*1,00/);
  assert.match(text, /não consegui conferir/i);
});

test("tela", { concurrency: 4 }, async (t) => {
  const env = await launch();
  await Promise.all(cases.map(([name, run]) => t.test(name, (inner) => run(inner, env))));
  await env?.close();
});
