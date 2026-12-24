'use strict';

// Prueba E2E: si el artículo no cabe, Dirección de Arte calcula con el motor real qué tamaño lo admite y un clic lo aplica.
const { launch, APP_URL } = require('./cdp.js');

let pass = 0, fail = 0;
const check = (n, c, x = '') => { (c ? pass++ : fail++); console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  → ' + x)); };

const PARA = 'El fenómeno de El Niño altera la circulación atmosférica del Pacífico y modifica los patrones de lluvia en toda Sudamérica, con efectos que se sienten durante meses en la agricultura y la pesca. Los registros históricos muestran que los episodios intensos duplican el riesgo de inundaciones en la costa norte. Los especialistas recomiendan combinar sistemas de alerta temprana, obras de drenaje y planificación del uso del suelo.';
const RAW = Array.from({ length: 5 }, (_, i) => PARA.replace('Niño', 'Niño ' + (i + 1))).join('\n\n');

(async () => {
  const b = await launch({ width: 1600, height: 1000 });
  const J = async (x) => JSON.parse(await b.evaluate(`(async () => JSON.stringify(await (${x})))()`));
  try {
    await b.goto(APP_URL);
    await b.sleep(900);
    const open = (mode, pages) => J(`(async () => {
      const wait = (ms) => new Promise(r => setTimeout(r, ms));
      openArtDirectionModal();
      document.getElementById('ad-title').value = 'El Niño';
      document.getElementById('ad-raw-text').value = ${JSON.stringify(RAW)};
      document.getElementById('ad-mode').value = '${mode}'; onAdModeChange('${mode}');
      document.getElementById('ad-pages').value = '${pages}';
      runContentAnalysis({ silent: true }); await wait(900);
      const q = document.getElementById('ad-quality');
      return { text: q.textContent, buttons: [...q.querySelectorAll('button')].filter(x => /applyAdSizeSuggestion/.test(x.getAttribute('onclick') || '')).map(x => x.textContent), flow: adState.textFlow && { l: adState.textFlow.leftoverChars } };
    })()`);

    const z = await open('zine', 9);
    check('fanzine A7: avisa de que no cabe y ofrece un tamaño que sí', z.flow.l > 500 && z.buttons.length >= 1 && /cabe entero/.test(z.buttons.join(' ')), JSON.stringify(z));
    const applied = await J(`(async () => {
      const wait = (ms) => new Promise(r => setTimeout(r, ms));
      [...document.getElementById('ad-quality').querySelectorAll('button')].filter(x => /applyAdSizeSuggestion/.test(x.getAttribute('onclick') || '')).find(x => /cabe entero/.test(x.textContent)).click();
      await wait(1200);
      return { fmt: document.getElementById('ad-format').value, l: adState.textFlow && adState.textFlow.leftoverChars, hint: adState.sizeHint };
    })()`);
    check('un clic cambia el formato y el texto cabe entero', applied.fmt !== 'a7' && applied.l === 0 && !applied.hint, JSON.stringify(applied));

    const m = await open('magazine', 4);
    check('revista de 4 páginas: ofrece más páginas', m.buttons.length >= 1 && /páginas/.test(m.buttons.join(' ')), JSON.stringify(m));
    const am = await J(`(async () => {
      const wait = (ms) => new Promise(r => setTimeout(r, ms));
      [...document.getElementById('ad-quality').querySelectorAll('button')].filter(x => /applyAdSizeSuggestion/.test(x.getAttribute('onclick') || '')).find(x => /cabe entero/.test(x.textContent)).click();
      await wait(1200);
      return { pages: +document.getElementById('ad-pages').value, l: adState.textFlow && adState.textFlow.leftoverChars };
    })()`);
    check('un clic sube las páginas y el texto cabe', am.pages > 4 && am.l === 0, JSON.stringify(am));

    const ok = await open('magazine', 8);
    check('con tamaño suficiente no ofrece nada', ok.buttons.length === 0 && /cabe entero/.test(ok.text), JSON.stringify(ok));
    check('sin errores de consola', b.errors().length === 0, JSON.stringify(b.errors()));
  } catch (e) {
    check('la prueba terminó sin excepción', false, e.stack || e.message);
  } finally {
    b.close();
  }
  console.log(`RESULTADO: ${pass} ok, ${fail} fallos`);
  process.exit(fail ? 1 : 0);
})();
