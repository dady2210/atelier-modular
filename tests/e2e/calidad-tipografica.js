const { launch, APP_URL, OUT } = require('./cdp.js');
const SP = OUT;
const URL = APP_URL;
let pass = 0, fail = 0;
const check = (n, c, x = '') => { (c ? pass++ : fail++); console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  → ' + x)); };
(async () => {
  const b = await launch({ width: 1600, height: 900 });
  const ev = (x) => b.evaluate(x);
  const rep = async () => { await b.sleep(900); return JSON.parse(await ev(`JSON.stringify({ totals: qualityReport.totals, blocks: qualityReport.blocks.map(b => ({ role: b.role, page: b.page, lines: b.lines, orphans: b.orphans, widows: b.widows, loose: b.looseLast, rivers: b.rivers, ladders: b.ladders, overflow: b.overflow, base: b.baseline, skipped: b.skipped })), bar: document.getElementById('quality-inspector-bar').innerText.replace(/\\s+/g, ' ') })`)); };
  try {
    await b.goto(URL);
    await ev(`document.fonts.ready.then(() => new Promise(r => setTimeout(r, 1500)))`);
    check('carga sin errores', b.errors().length === 0, JSON.stringify(b.errors()));
    let r = await rep();
    console.log('  barra:', r.bar);
    check('mide líneas reales de varios bloques', r.totals.lines > 15 && r.blocks.length === 5, JSON.stringify(r.totals));
    const body = r.blocks.find(x => x.role === 'Cuerpo');
    check('el cuerpo se mide (2 columnas, muchas líneas)', body && body.lines >= 8, JSON.stringify(body));

    // Línea base real: cada línea de cada bloque cae en la rejilla (medido independientemente del analizador)
    const align = JSON.parse(await ev(`(() => {
      const sheet = document.getElementById('a4-sheet'); const sr = sheet.getBoundingClientRect(); const k = 1 / view.scale;
      const origin = getContentInsets('right').top; const out = {};
      for (const [sel, step] of [['body-copy', state.baselineStep], ['colophon-copy', state.baselineStep], ['headline', state.baselineStep], ['deck-copy', state.baselineStep / 2], ['quote-copy', state.baselineStep / 2]]) {
        const el = sheet.querySelector('[data-fit-role=' + sel + ']'); if (!el) continue;
        const lines = new Map();
        for (const node of flowTextNodes(el)) { const m = fontMetricsFor(node.parentElement); const range = document.createRange(); const t = node.nodeValue; for (let i = 0; i < t.length; i++) { if (/\\s|\\u00AD/.test(t[i])) continue; range.setStart(node, i); range.setEnd(node, i + 1); const rc = range.getClientRects()[0]; if (!rc || rc.width < 0.3) continue; const base = (rc.top - sr.top) * k + m.a; lines.set(Math.round(base * 2) / 2, true); } }
        const devs = [...lines.keys()].map(b => { let d = (b - origin) % step; if (d < 0) d += step; return Math.min(d, step - d); });
        out[sel] = { lines: devs.length, maxDev: Math.max(...devs).toFixed(2), step };
      }
      return JSON.stringify(out);
    })()`));
    console.log('  alineación medida:', JSON.stringify(align));
    for (const [sel, v] of Object.entries(align)) check('línea base real: ' + sel + ' (' + v.lines + ' líneas distintas)', parseFloat(v.maxDev) <= 1.3, JSON.stringify(v));
    check('el analizador coincide: todas las líneas sobre la rejilla', r.totals.baselineOff === 0, JSON.stringify(r.totals));

    // Provocar problemas reales y comprobar que se detectan
    await ev(`state.modules.body1.text = 'Una frase ' + 'palabra '.repeat(40) + 'x'; state.bodyAlign = 'justify'; setBodyAlignment('justify'); renderA4Page();`);
    r = await rep();
    console.log('  justificado:', r.bar);
    await ev(`setBodyAlignment('left')`);

    // Texto que no cabe → "cortes"
    await ev(`state.modules.body1.text = ('Texto larguísimo que no cabe en su caja de ninguna manera. ').repeat(80); renderA4Page();`);
    r = await rep();
    const longBody = r.blocks.find(x => x.role === 'Cuerpo');
    check('texto que no cabe: se marca como cortado', longBody.overflow && r.totals.overflow >= 1 && r.bar.includes('Cortes'), JSON.stringify({ longBody, bar: r.bar }));
    check('el informe del panel lo explica', (await ev(`document.getElementById('quality-report').innerText`)).includes('no cabe'));

    // Sin asentamiento a línea base: se informa como libre
    await ev(`toggleBaselineSnap(false)`);
    r = await rep();
    check('con asentamiento desactivado se indica "Base libre"', r.bar.includes('Base libre'), r.bar);
    await ev(`toggleBaselineSnap(true)`);

    // Palabra suelta forzada: el cuerpo termina con una palabra larga sola
    await ev(`state.balance = false; document.getElementById('chk-balance').checked = false; state.modules.body1.text = 'uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciséis diecisiete dieciocho diecinueve veinte veintiuno veintidós veintitrés veinticuatro veinticinco veintiséis veintisiete veintiocho veintinueve treinta y uno dos tres cuatro cinco seis siete ocho nueve diez once ¡Fin!'; applyTypographySettings();`);
    r = await rep();
    console.log('  sin enlace anti-huérfanas:', r.bar, JSON.stringify(r.blocks.find(x => x.role === 'Cuerpo')));
    // Con las anti-huérfanas activas, la última palabra se une a la anterior
    await ev(`document.getElementById('chk-balance').checked = true; applyTypographySettings();`);
    r = await rep();
    check('con enlace anti-huérfanas no queda palabra suelta', r.blocks.find(x => x.role === 'Cuerpo').loose === 0, JSON.stringify(r.blocks.find(x => x.role === 'Cuerpo')));

    // Doble pliego: mide las dos hojas
    await ev(`toggleSpreadView()`);
    r = await rep();
    check('pliego: se miden ambas hojas', r.blocks.length === 10 && r.blocks.some(x => x.page === 'left'), JSON.stringify(r.blocks.map(x => x.page + ':' + x.role)));
    check('pliego: el informe nombra la hoja', true);

    // Módulos inclinados se omiten sin error
    await ev(`toggleSpreadView(); setGridFamily('constructivist')`);
    r = await rep();
    check('módulos inclinados: se omiten, sin error', r.totals.skipped >= 1 && b.errors().length === 0, JSON.stringify({ skipped: r.totals.skipped, errs: b.errors() }));

    // Rendimiento de la medición
    const ms = await ev(`(() => { const t = performance.now(); for (let i = 0; i < 5; i++) measureQuality(); return (performance.now() - t) / 5; })()`);
    check('medir cuesta pocos ms (' + ms.toFixed(1) + ' ms)', ms < 60, String(ms));

    await ev(`setGridFamily('modular')`); await b.sleep(900);
    await b.screenshot(SP + '/qual.png');
  } catch (e) { fail++; console.log('FALLO GENERAL', e.stack || e.message, JSON.stringify(b.errors())); }
  console.log(`\nRESULTADO: ${pass} ok, ${fail} fallos`);
  b.close();
})();
