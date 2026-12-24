'use strict';

// Prueba E2E: sangrado a hoja completa en las propuestas de Dirección de Arte + zona de margen visible en la retícula.
const { launch, APP_URL } = require('./cdp.js');

let pass = 0, fail = 0;
const check = (n, c, x = '') => { (c ? pass++ : fail++); console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  → ' + x)); };

(async () => {
  const b = await launch({ width: 1600, height: 1000 });
  const J = async (x) => JSON.parse(await b.evaluate(`(async () => JSON.stringify(await (${x})))()`));
  try {
    await b.goto(APP_URL);
    await b.sleep(900);

    // 1. Una revista generada por Dirección de Arte con alguna página a sangre (se repite hasta que salga: la composición varía).
    const bleed = await J(`(async () => {
      const wait = (ms) => new Promise(r => setTimeout(r, ms));
      for (let attempt = 0; attempt < 8; attempt++) {
        openArtDirectionModal();
        document.getElementById('ad-title').value = 'El Niño';
        document.getElementById('ad-raw-text').value = 'El fenómeno altera el clima.\\n\\nLos especialistas recomiendan alertas tempranas.';
        document.getElementById('ad-mode').value = 'magazine'; onAdModeChange('magazine');
        document.getElementById('ad-pages').value = '8';
        runContentAnalysis({ silent: true }); await wait(600);
        selectArtDirectionProposal(attempt % 3); await wait(300);
        applySelectedArtDirectionToEditor(); await wait(1500);
        const pages = magazinePageKeys();
        for (let i = 0; i <= Math.ceil(pages.length / 2); i++) {
          magazineGotoSpread(i); await wait(350);
          const cell = [...document.querySelectorAll('.module-cell[data-overhang]')].find(c => c.querySelector('.img-frame'));
          if (cell) {
            const sheet = cell.closest('[id$="sheet"]') || cell.closest('#sheet') || document.getElementById('sheet');
            cell.style.rotate = 'none'; await wait(50); // la propuesta puede inclinar el módulo: se mide sin inclinar
            const sr = sheet.getBoundingClientRect(), cr = cell.getBoundingClientRect();
            return { found: true, attempt, spread: i, overhang: cell.getAttribute('data-overhang'), dl: Math.round(cr.left - sr.left), dt: Math.round(cr.top - sr.top), dr: Math.round(sr.right - cr.right), db: Math.round(sr.bottom - cr.bottom), sw: Math.round(sr.width) };
          }
        }
      }
      return { found: false };
    })()`);
    check('alguna página a sangre trae la foto con overhang', bleed.found === true, JSON.stringify(bleed));
    if (bleed.found) {
      const near = (n) => Math.abs(n) <= 2;
      const sides = bleed.overhang.split(',');
      check('y la foto llega de verdad al borde de la hoja por los lados con overhang', (bleed.overhang || '').length > 0 && [bleed.dl, bleed.dt, bleed.dr, bleed.db].some(near), JSON.stringify(bleed));
    }

    // 2. Zona de margen visible con las guías
    const zone = await J(`(async () => {
      const wait = (ms) => new Promise(r => setTimeout(r, ms));
      state.showGridGuides = true; renderGuidesOverlay(); applyGridMetricsToDom && applyGridMetricsToDom(); await wait(300);
      const el = document.querySelector('#sheet-guides .guide-margin-zone');
      const g = document.getElementById('sheet-guides');
      const on = el ? { clip: el.style.clipPath.slice(0, 40), op: getComputedStyle(g).opacity, w: el.getBoundingClientRect().width } : null;
      return { on, parts: document.querySelectorAll('.guide-margin-zone').length };
    })()`);
    check('con las guías visibles hay una banda de margen en la hoja', !!zone.on && /polygon/.test(zone.on.clip) && zone.on.w > 100, JSON.stringify(zone));
    check('la banda no captura el ratón', await b.evaluate(`getComputedStyle(document.querySelector('.guide-margin-zone')).pointerEvents === 'none'`));
    check('sin errores de consola', b.errors().length === 0, JSON.stringify(b.errors()));
  } catch (e) {
    check('la prueba terminó sin excepción', false, e.stack || e.message);
  } finally {
    b.close();
  }
  console.log(`RESULTADO: ${pass} ok, ${fail} fallos`);
  process.exit(fail ? 1 : 0);
})();
