'use strict';

// Prueba E2E: estirar módulos hasta el borde de la hoja, avisos de tope y candado en lo editado a mano.
// Usa el proyecto real donde la Cabecera 8 del fanzine (retícula Brockmann) no se dejaba estirar hacia abajo.
const fs = require('node:fs');
const path = require('node:path');
const { launch, APP_URL } = require('./cdp.js');

let pass = 0, fail = 0;
const check = (n, c, x = '') => { (c ? pass++ : fail++); console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  → ' + x)); };
const FIXTURE = fs.readFileSync(path.join(__dirname, 'fixtures', 'fanzine-cabecera-brockmann.json'), 'utf8');

(async () => {
  const b = await launch({ width: 1600, height: 1000 });
  const ev = (x) => b.evaluate(x);
  const J = async (x) => JSON.parse(await ev(`(async () => JSON.stringify(await (${x})))()`));
  const mouse = (type, x, y, extra = {}) => b.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...extra });
  const ghost = () => ev(`(() => { const g = document.querySelector('.module-ghost'); return g ? JSON.stringify({ label: g.getAttribute('data-label'), margin: g.classList.contains('is-margin') }) : null; })()`).then(v => v && JSON.parse(v));
  // Arrastra desde un punto y devuelve el aviso del fantasma en el último punto.
  const drag = async (from, path, { esc = false } = {}) => {
    await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from.x, y: from.y, button: 'none', buttons: 0 });
    await mouse('mousePressed', from.x, from.y);
    const seen = [];
    for (const p of path) { await mouse('mouseMoved', p.x, p.y); await b.sleep(60); seen.push(await ghost()); }
    const last = path[path.length - 1];
    if (esc) {
      await b.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    }
    await mouse('mouseReleased', last.x, last.y);
    await b.sleep(700);
    return seen;
  };
  const handlePos = (key, h) => ev(`(() => { const r = pageEl('right', 'grid').querySelector('.module-cell[data-mod-key="${key}"] .module-handle[data-handle="${h}"]').getBoundingClientRect(); return JSON.stringify({ x: r.left + r.width / 2, y: r.top + r.height / 2 }); })()`).then(JSON.parse);
  const gripPos = (key) => ev(`(() => { const r = pageEl('right', 'grid').querySelector('.module-cell[data-mod-key="${key}"] .module-grip').getBoundingClientRect(); return JSON.stringify({ x: r.left + r.width / 2, y: r.top + r.height / 2 }); })()`).then(JSON.parse);
  const sheetRect = () => J(`(() => { const r = pageEl('right', 'sheet').getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, scale: view.scale }; })()`);
  const mast = () => J(`({ slot: state.currentSlots.masthead, overhang: state.modules.masthead.overhang || null, locked: !!state.modules.masthead.locked })`);
  const cellBox = () => J(`(() => { const c = pageEl('right', 'grid').querySelector('.module-cell[data-mod-key="masthead"]').getBoundingClientRect(); const s = pageEl('right', 'sheet').getBoundingClientRect(); return { top: (c.top - s.top) / view.scale, bottom: (s.bottom - c.bottom) / view.scale, h: c.height / view.scale, hasAttr: pageEl('right', 'grid').querySelector('.module-cell[data-mod-key="masthead"]').hasAttribute('data-overhang') }; })()`);

  try {
    await b.goto(APP_URL);
    await b.sleep(900);
    check('carga sin errores', b.errors().length === 0, JSON.stringify(b.errors()));

    const loaded = await J(`(async () => {
      const clean = sanitizeProject(${FIXTURE}, projectCtx());
      mergeIntoState(clean.state); applyAllFromState();
      await new Promise(r => setTimeout(r, 1200));
      return { ok: clean.ok, warnings: clean.warnings.length, fam: state.gridFamily, cur: state.zine && state.zine.cur };
    })()`);
    check('se abre el proyecto real: fanzine, retícula Brockmann, página 8', loaded.ok && loaded.warnings === 0 && loaded.fam === 'brockmann' && loaded.cur === 7, JSON.stringify(loaded));
    const m0 = await mast();
    check('la Cabecera está en la última fila, sin candado y sin invadir el margen', m0.slot.r === 6 && m0.slot.rs === 1 && !m0.locked && !m0.overhang, JSON.stringify(m0));
    const box0 = await cellBox();
    const sh = await sheetRect();
    check('hay una banda libre bajo la última fila (el margen inferior)', box0.bottom > 30, JSON.stringify(box0));

    // ---- Estirar hacia abajo hasta el borde de la hoja ----
    const h = await handlePos('masthead', 's');
    const seen = await drag(h, [{ x: h.x, y: h.y + 12 }, { x: h.x, y: sh.bottom - 4 }]);
    const m1 = await mast();
    const box1 = await cellBox();
    check('el fantasma avisa de que invade el margen inferior', seen.some(s => s && s.margin && /invade el margen inferior \+\d+ px/.test(s.label)), JSON.stringify(seen));
    check('al soltar, el módulo invade el margen y queda pegado al borde de la hoja', m1.overhang && m1.overhang.b >= 40 && box1.bottom < 6, JSON.stringify({ m1, box1 }));
    check('la fila no cambia: solo se estira dentro del margen', m1.slot.r === 6 && m1.slot.rs === 1 && box1.hasAttr, JSON.stringify(m1));
    check('lo editado a mano queda con el candado', m1.locked === true, JSON.stringify(m1));
    const toast = await ev(`document.getElementById('toast-msg').innerText`);
    check('el aviso dice que invade el margen y que quedó fijado con candado', /invade el margen inferior/.test(toast) && /candado/.test(toast), toast);

    // Un solo paso de historial
    await ev(`flushSave(); undo()`); await b.sleep(600);
    const mu = await mast();
    check('Ctrl+Z deshace el estirado y el candado en un solo paso', !mu.overhang && !mu.locked, JSON.stringify(mu));
    await ev(`redo()`); await b.sleep(600);
    check('Rehacer lo restaura', (await mast()).overhang.b >= 40);

    // ---- Tope de la hoja ----
    const h2 = await handlePos('masthead', 's');
    const seen2 = await drag(h2, [{ x: h2.x, y: sh.bottom + 40 }], { esc: true });
    check('pasado el borde de la hoja avisa «borde de la hoja»', seen2.some(s => s && /borde de la hoja/.test(s.label)), JSON.stringify(seen2));

    // ---- Tope de la retícula al mover ----
    const g = await gripPos('masthead');
    const seen3 = await drag(g, [{ x: g.x, y: sh.bottom - 5 }], { esc: true });
    check('al mover más allá de la retícula avisa «límite de la retícula»', seen3.some(s => s && /límite de la retícula/.test(s.label)), JSON.stringify(seen3));

    // ---- Aleatorio respeta lo fijado a mano ----
    const before = await mast();
    await ev(`randomizeEditorialLayout()`); await b.sleep(1500);
    const after = await mast();
    check('«Aleatorio» no mueve ni encoge el módulo fijado', JSON.stringify(after.slot) === JSON.stringify(before.slot) && JSON.stringify(after.overhang) === JSON.stringify(before.overhang), JSON.stringify({ before, after }));
    await ev(`randomizeEditorialLayout()`); await b.sleep(1200);
    check('tampoco en una segunda tirada', JSON.stringify((await mast()).slot) === JSON.stringify(before.slot));

    // ---- Con candado se puede seguir editando a mano ----
    const hn = await handlePos('masthead', 'n');
    const sh2 = await sheetRect();
    const cell5 = await ev(`(() => { const m = readGridMetrics('right'); const box = slotBox(m, { c: 1, cs: 4, r: 5, rs: 1 }); return JSON.stringify({ y: m.rect.top + (box.top + box.height / 2) * view.scale }); })()`).then(JSON.parse);
    await drag(hn, [{ x: hn.x, y: cell5.y }]);
    const m2 = await mast();
    check('un módulo con candado se puede estirar por el borde superior a mano', m2.slot.rs === 2 && m2.slot.r === 5 && m2.overhang && m2.overhang.b >= 40 && m2.locked, JSON.stringify(m2));

    // ---- Persistencia ----
    await ev(`flushSave()`); await b.sleep(700);
    const rt = await J(`(() => {
      const doc = buildPayload();
      const r = sanitizeProject(JSON.parse(JSON.stringify(doc)), projectCtx());
      return { ok: r.ok, kept: !!(r.state.modules.masthead && r.state.modules.masthead.overhang), same: JSON.stringify(r.state.modules.masthead.overhang) === JSON.stringify(doc.modules.masthead.overhang), warns: r.warnings.length };
    })()`);
    check('el estirado se guarda en el .json y sobrevive a reabrirlo', rt.ok && rt.kept && rt.same, JSON.stringify(rt));
    await b.goto(APP_URL); await b.sleep(1300);
    const re = await J(`({ ov: state.modules.masthead.overhang || null, locked: !!state.modules.masthead.locked, slot: state.currentSlots.masthead })`);
    check('y sobrevive a recargar la página', re.ov && re.ov.b >= 40 && re.locked, JSON.stringify(re));
    const box2 = await cellBox();
    check('tras recargar sigue ocupando hasta el borde', box2.bottom < 6 && box2.hasAttr, JSON.stringify(box2));

    // ---- Exportación ----
    const exp = await J(`(async () => {
      const out = {};
      try { const res = await buildPdfBytes(normalizePdfOptions(loadPdfOptions()), loadZineOptions && loadZineOptions()); const u8 = res.bytes || res; out.pdf = String.fromCharCode(...u8.slice(0, 5)); } catch (e) { out.pdfErr = String(e && e.message || e); }
      try { const c = await captureStageCanvas(1); out.png = [c.canvas.width, c.canvas.height]; } catch (e) { out.pngErr = String(e && e.message || e); }
      try { const checks = await collectExportChecks(); out.checks = checks.map(c => c.kind || c.type).slice(0, 10); } catch (e) { out.checkErr = String(e && e.message || e); }
      return out;
    })()`);
    check('el PDF se genera con el módulo estirado', exp.pdf === '%PDF-', JSON.stringify(exp));
    check('el PNG se captura con el módulo estirado', exp.png && exp.png[0] > 100, JSON.stringify(exp));
    check('la comprobación de exportación sigue funcionando', !exp.checkErr, JSON.stringify(exp));

    check('sin errores de consola', b.errors().length === 0, JSON.stringify(b.errors()));
  } catch (e) { fail++; console.log('FALLO GENERAL', e.stack || e.message, JSON.stringify(b.errors())); }
  console.log(`\nRESULTADO: ${pass} ok, ${fail} fallos`);
  b.close();
})();
