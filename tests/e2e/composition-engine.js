'use strict';

// Prueba E2E de la Fase 3 — Composition Engine:
//   - Publicación de 9 páginas generada desde Art Direction: variantes distintas, sin repetir páginas seguidas
//   - Primitivas overprint (filete, forma, banda, folio): añadir desde la paleta, mover, redimensionar, capa trasera
//   - Las páginas generadas se reabren sin pérdida y el PDF se construye con las primitivas
const { launch, APP_URL, OUT } = require('./cdp.js');

let pass = 0, fail = 0;
const check = (n, c, x = '') => { (c ? pass++ : fail++); console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  → ' + x)); };

(async () => {
  const b = await launch({ width: 1600, height: 950 });
  const ev = (x) => b.evaluate(x);
  const J = async (x) => JSON.parse(await ev(`(async () => JSON.stringify(await (${x})))()`));
  try {
    await b.goto(APP_URL);
    await b.sleep(900);
    check('carga sin errores', b.errors().length === 0, JSON.stringify(b.errors()));

    // 1) Publicación de 9 páginas con el motor de composición
    await ev(`(() => {
      openArtDirectionModal();
      document.getElementById('ad-topic').value = 'Energía solar y arquitectura urbana';
      document.getElementById('ad-title').value = 'La ciudad fotovoltaica del siglo XXI';
      document.getElementById('ad-mode').value = 'magazine';
      document.getElementById('ad-format').value = 'a4';
      document.getElementById('ad-pages').value = '9';
      document.getElementById('ad-raw-text').value = [
        'Las fachadas solares reducen el 42 % del consumo eléctrico y la adopción creció un 68 % en cuatro años.',
        '«El edificio del futuro cosecha energía como una hoja viva.» — ELENA VARGAS',
        'Residencial: 48%', 'Comercial: 31%', 'Industrial: 21%',
        '2018 — Piloto modular escolar.', '2021 — Vidrio fotovoltaico en fachadas.', '2025 — Estándar municipal de balance neto.'
      ].join('\\n\\n');
      runContentAnalysis();
    })()`);
    await b.sleep(400);
    const spec = await J(`(() => {
      const pages = adState.lastSpec.pages;
      const variants = pages.map(p => (p.continuityNote.split('· ')[1] || '?'));
      return { n: pages.length, variants, distinct: new Set(variants).size, repeats: variants.filter((v, i) => i && variants[i - 1] === v).length,
        graphics: pages.map(p => p.elements.filter(e => e.type === 'overprint').map(e => e.overprintKind)) };
    })()`);
    check('9 páginas con al menos 6 composiciones distintas y ninguna repetida seguida', spec.n === 9 && spec.distinct >= 6 && spec.repeats === 0, JSON.stringify(spec));
    check('el lenguaje gráfico usa primitivas geométricas', spec.graphics.flat().some(k => ['rule', 'shape', 'folio', 'band'].includes(k)), JSON.stringify(spec.graphics));

    await ev(`applySelectedArtDirectionToEditor()`);
    await b.sleep(2200);
    const applied = await J(`(() => ({ mag: magazineActive(), count: state.magazine && state.magazine.count, ov: (state.overprints || []).map(o => o.kind) }))()`);
    check('se aplica al editor como revista de 9 páginas', applied.mag && applied.count === 9, JSON.stringify(applied));

    // 2) Recorrido por todas las páginas: se pintan sin errores, las primitivas existen en el DOM
    const walk = await J(`(async () => {
      const out = [];
      for (let i = 0; i < 9; i++) {
        magazineGotoPage(i); await new Promise(r => setTimeout(r, 450));
        out.push({ cells: document.querySelectorAll('#editorial-grid .module-cell').length, ov: document.querySelectorAll('#a4-sheet .overprint-item').length });
      }
      return out;
    })()`);
    check('las 9 páginas se pintan con módulos', walk.length === 9 && walk.every(p => p.cells >= 2), JSON.stringify(walk));
    check('las primitivas se dibujan en las páginas', walk.some(p => p.ov > 0), JSON.stringify(walk));

    // 3) Primitivas desde la paleta: añadir, redimensionar, capa trasera, persistencia
    await ev(`magazineGotoPage(0)`); await b.sleep(500);
    const prim = await J(`(async () => {
      const out = { palette: ['rule', 'shape', 'band', 'folio'].map(k => !!document.querySelector('[data-overprint-add="' + k + '"]')) };
      const before = getPageOverprints('right').length;
      const shape = addOverprint('shape', { shape: 'circle', x: 50, y: 50, w: 20, h: 14 });
      const band = addOverprint('band', { text: 'PRUEBA', y: 95 });
      const rule = addOverprint('rule', { x: 50, y: 30 });
      const folio = addOverprint('folio', { text: '09', x: 90, y: 94 });
      await new Promise(r => setTimeout(r, 300));
      out.added = getPageOverprints('right').length - before;
      out.backShape = !!document.querySelector('#overprint-back-right [data-overprint-id="' + shape.id + '"]');
      out.frontRule = !!document.querySelector('#overprint-layer-right [data-overprint-id="' + rule.id + '"]');
      selectOverprint(shape.id, 'right'); await new Promise(r => setTimeout(r, 200));
      out.handles = document.querySelectorAll('#overprint-back-right .overprint-handle').length;
      out.inspector = !document.getElementById('overprint-inspector').classList.contains('hidden');
      updateSelectedOverprint({ w: 33, outline: true, layer: 'front' }); await new Promise(r => setTimeout(r, 250));
      const el = document.querySelector('#overprint-layer-right [data-overprint-id="' + shape.id + '"]');
      const sr = document.getElementById('a4-sheet').getBoundingClientRect();
      out.widthPct = el ? Math.round(el.getBoundingClientRect().width / sr.width * 100) : null;
      out.outline = el ? getComputedStyle(el.firstElementChild.nextElementSibling || el.lastElementChild).borderTopWidth : null;
      out.circle = el ? getComputedStyle(el.lastElementChild).borderTopLeftRadius : null;
      out.bandText = (document.querySelector('[data-overprint-id="' + band.id + '"]') || {}).textContent;
      return out;
    })()`);
    check('la paleta ofrece filete, forma, banda y folio', prim.palette.every(Boolean), JSON.stringify(prim));
    check('se añaden cuatro primitivas; la forma nace detrás y el filete delante', prim.added === 4 && prim.backShape && prim.frontRule, JSON.stringify(prim));
    check('una forma seleccionada muestra asas e inspector propio', prim.handles === 4 && prim.inspector, JSON.stringify(prim));
    check('editar ancho, contorno y capa se refleja en la hoja', prim.widthPct >= 30 && parseFloat(prim.outline) >= 1 && prim.circle !== '0px' && prim.bandText && prim.bandText.includes('PRUEBA'), JSON.stringify(prim));

    await ev(`flushSave && flushSave()`); await b.sleep(700);
    await b.goto(APP_URL); await b.sleep(1000);
    const re = await J(`(() => ({ ov: (getPageOverprints('right') || []).map(o => o.kind) }))()`);
    check('las primitivas sobreviven a recargar', ['shape', 'band', 'rule', 'folio'].every(k => re.ov.includes(k)), JSON.stringify(re));

    // 4) PDF con primitivas
    const pdf = await J(`(async () => {
      try {
        const bytes = await buildPdfBytes(normalizePdfOptions ? normalizePdfOptions(loadPdfOptions()) : undefined);
        const u8 = bytes && (bytes.bytes || bytes);
        return { ok: true, len: u8 && u8.length, head: u8 && String.fromCharCode(...u8.slice(0, 5)) };
      } catch (e) { return { ok: false, err: String(e && e.message || e) }; }
    })()`);
    check('el PDF se genera con primitivas geométricas', pdf.ok && pdf.head === '%PDF-' && pdf.len > 5000, JSON.stringify(pdf));
    await b.screenshot(OUT + '/composition_engine.png');
    check('sin errores de consola', b.errors().length === 0, JSON.stringify(b.errors()));
  } catch (e) { fail++; console.log('FALLO GENERAL', e.stack || e.message, JSON.stringify(b.errors())); }
  console.log(`\nRESULTADO: ${pass} ok, ${fail} fallos`);
  b.close();
})();
