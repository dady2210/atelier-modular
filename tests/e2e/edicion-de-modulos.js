const { launch, APP_URL, OUT } = require('./cdp.js');
const SP = OUT;
const URL = APP_URL;
let pass = 0, fail = 0;
const check = (n, c, x = '') => { (c ? pass++ : fail++); console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  → ' + x)); };
(async () => {
  const b = await launch({ width: 1600, height: 900 });
  const ev = (x) => b.evaluate(x);
  const mouse = (type, x, y, extra = {}) => b.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...extra });
  const drag = async (from, to, { modifiers = 0, steps = 6 } = {}) => {
    await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from.x, y: from.y, button: 'none', buttons: 0 });
    await mouse('mousePressed', from.x, from.y, { modifiers });
    for (let i = 1; i <= steps; i++) await mouse('mouseMoved', from.x + (to.x - from.x) * i / steps, from.y + (to.y - from.y) * i / steps, { modifiers });
    await b.sleep(120);
    const mid = await ev(`(() => { const g = document.querySelector('.module-ghost'); return g ? JSON.stringify({ label: g.getAttribute('data-label'), overlap: g.classList.contains('is-overlap') }) : null; })()`);
    await mouse('mouseReleased', to.x, to.y, { modifiers });
    await b.sleep(900);
    return mid ? JSON.parse(mid) : null;
  };
  // centro (pantalla) de una celda de la retícula
  const cellCenter = (page, col, row) => ev(`(() => { const m = readGridMetrics('${page}'); const box = slotBox(m, { c: ${col}, cs: 1, r: ${row}, rs: 1 }); return JSON.stringify({ x: m.rect.left + (box.left + box.width / 2) * view.scale, y: m.rect.top + (box.top + box.height / 2) * view.scale }); })()`).then(JSON.parse);
  const gripPos = (page, key) => ev(`(() => { const r = pageEl('${page}', 'grid').querySelector('.module-cell[data-mod-key="${key}"] .module-grip').getBoundingClientRect(); return JSON.stringify({ x: r.left + r.width / 2, y: r.top + r.height / 2 }); })()`).then(JSON.parse);
  const handlePos = (page, key, h) => ev(`(() => { const r = pageEl('${page}', 'grid').querySelector('.module-cell[data-mod-key="${key}"] .module-handle[data-handle="${h}"]').getBoundingClientRect(); return JSON.stringify({ x: r.left + r.width / 2, y: r.top + r.height / 2 }); })()`).then(JSON.parse);
  const slot = (page, key) => ev(`JSON.stringify(pageData('${page}').currentSlots.${key})`).then(JSON.parse);
  try {
    await b.goto(URL);
    check('carga sin errores', b.errors().length === 0, JSON.stringify(b.errors()));
    check('cada módulo tiene asa y 8 tiradores', JSON.stringify(await ev(`JSON.stringify([document.querySelectorAll('#editorial-grid .module-grip').length, document.querySelectorAll('#editorial-grid .module-handle').length])`)) === '"[8,64]"');

    // Diseño de prueba: zona libre en columnas 3-4, filas 4-6 (sin superposiciones)
    const LAYOUT = '{ masthead:{c:1,cs:4,r:1,rs:1}, headline:{c:1,cs:4,r:2,rs:1}, heroImg:{c:1,cs:2,r:3,rs:2}, deck:{c:1,cs:1,r:5,rs:1}, quote:{c:2,cs:1,r:5,rs:1}, body1:{c:1,cs:2,r:6,rs:1}, secondaryImg:{c:3,cs:1,r:3,rs:1}, colophon:{c:4,cs:1,r:3,rs:1} }';
    await ev('state.currentSlots = ' + LAYOUT + '; renderA4Page();'); await b.sleep(900);

    // ---- Mover con el asa ----
    const s0 = await slot('right', 'secondaryImg');
    const mid = await drag(await gripPos('right', 'secondaryImg'), await cellCenter('right', 3, 5));
    const s1 = await slot('right', 'secondaryImg');
    check('el fantasma informa del tamaño y la posición mientras se arrastra', mid && mid.label.includes('1×1') && mid.label.includes('col 3') && !mid.overlap, JSON.stringify(mid));
    check('mover con el asa ajusta a la celda bajo el puntero', s1.c === 3 && s1.r === 5 && s1.cs === 1 && s1.rs === 1, JSON.stringify({ s0, s1 }));
    const real = JSON.parse(await ev("(() => { const m = readGridMetrics('right'); const box = slotBox(m, pageData('right').currentSlots.secondaryImg); const cell = pageEl('right', 'grid').querySelector('.module-cell[data-mod-key=\"secondaryImg\"]'); const r = cell.getBoundingClientRect(); const sr = pageEl('right', 'sheet').getBoundingClientRect(); return JSON.stringify({ left: box.left, top: box.top, cl: (r.left - sr.left) / view.scale, ct: (r.top - sr.top) / view.scale, w: box.width, cw: r.width / view.scale }); })()"));
    check('el módulo queda exactamente sobre la celda (el fantasma no miente)', Math.abs(real.left - real.cl) < 1 && Math.abs(real.top - real.ct) < 1 && Math.abs(real.w - real.cw) < 1, JSON.stringify(real));
    check('no queda fantasma ni estado de arrastre', (await ev("document.querySelectorAll('.module-ghost').length + (document.body.classList.contains('layout-dragging') ? 1 : 0)")) === 0);

    // ---- Redimensionar: esquina sureste ----
    await drag(await handlePos('right', 'secondaryImg', 'se'), await cellCenter('right', 4, 6));
    const s2 = await slot('right', 'secondaryImg');
    check('esquina sureste: ajusta a columnas y filas', s2.c === 3 && s2.r === 5 && s2.cs === 2 && s2.rs === 2, JSON.stringify(s2));
    await drag(await handlePos('right', 'secondaryImg', 'w'), await cellCenter('right', 4, 5));
    const s3 = await slot('right', 'secondaryImg');
    check('borde oeste: el origen se mueve y el borde este se queda', s3.c === 4 && s3.cs === 1 && s3.r === 5 && s3.rs === 2, JSON.stringify(s3));
    await drag(await handlePos('right', 'secondaryImg', 'n'), await cellCenter('right', 4, 4));
    const s3b = await slot('right', 'secondaryImg');
    check('borde norte: crece hacia arriba', s3b.r === 4 && s3b.rs === 3 && s3b.c === 4, JSON.stringify(s3b));
    await drag(await handlePos('right', 'secondaryImg', 'se'), await cellCenter('right', 1, 1));
    const s4 = await slot('right', 'secondaryImg');
    check('no se puede invertir ni pasar de 1×1', s4.cs === 1 && s4.rs === 1 && s4.c === 4 && s4.r === 4, JSON.stringify(s4));

    await ev('flushSave(); undo()'); await b.sleep(500);
    const su = await slot('right', 'secondaryImg');
    check('cada gesto es un paso del historial (deshacer)', JSON.stringify(su) === JSON.stringify(s3b), JSON.stringify({ su, s3b }));
    await ev('redo()'); await b.sleep(300);

    const hero = await slot('right', 'heroImg');
    const over = await drag(await gripPos('right', 'secondaryImg'), await cellCenter('right', hero.c, hero.r));
    check('el fantasma avisa cuando se superpone a otro módulo', over && over.overlap && over.label.includes('se superpone'), JSON.stringify(over));
    await ev('undo()'); await b.sleep(300);

    const qa = await slot('right', 'quote'), da = await slot('right', 'deck');
    await drag(await gripPos('right', 'quote'), await cellCenter('right', da.c, da.r), { modifiers: 8 });
    const qb = await slot('right', 'quote'), db = await slot('right', 'deck');
    check('Mayús al soltar sobre otro módulo los intercambia', JSON.stringify(qb) === JSON.stringify(da) && JSON.stringify(db) === JSON.stringify(qa), JSON.stringify({ qa, da, qb, db }));

    const before = await slot('right', 'body1');
    await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 10, y: 10, button: 'none', buttons: 0 });
    const gb = await gripPos('right', 'body1');
    await mouse('mousePressed', gb.x, gb.y);
    await mouse('mouseMoved', gb.x + 60, gb.y - 60);
    const ghostBefore = await ev("document.querySelectorAll('.module-ghost').length");
    await b.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await mouse('mouseReleased', gb.x + 60, gb.y - 60);
    await b.sleep(500);
    check('Esc cancela el gesto sin cambiar nada', ghostBefore === 1 && JSON.stringify(await slot('right', 'body1')) === JSON.stringify(before) && (await ev("document.querySelectorAll('.module-ghost').length")) === 0, JSON.stringify({ ghostBefore }));

    await ev("toggleModuleLock('heroImg', 'right')"); await b.sleep(300);
    const hb = await slot('right', 'heroImg');
    await drag(await gripPos('right', 'heroImg'), await cellCenter('right', 4, 5));
    const hm = await slot('right', 'heroImg');
    check('un módulo con candado se puede mover a mano (el candado solo frena lo automático)', JSON.stringify(hm) !== JSON.stringify(hb) && hm.c === 3 && hm.r === 5, JSON.stringify({ hb, hm }));
    await drag(await handlePos('right', 'heroImg', 'w'), await cellCenter('right', 2, 5));
    const hr = await slot('right', 'heroImg');
    check('y se puede redimensionar a mano', hr.c === 2 && hr.cs === hm.cs + 1, JSON.stringify({ hm, hr }));
    check('sigue con el candado puesto', (await ev("state.modules.heroImg.locked === true")) === true);
    await ev("toggleModuleLock('heroImg', 'right')");

    const bodySlot = await slot('right', 'body1');
    const textPt = await ev("(() => { const r = document.querySelector('#editorial-grid [data-fit-role=body-copy]').getBoundingClientRect(); return JSON.stringify({ x: r.left + r.width / 4, y: r.top + r.height / 2 }); })()").then(JSON.parse);
    await drag(textPt, await cellCenter('right', 4, 6), { modifiers: 1 });
    const bodyAfter = await slot('right', 'body1');
    check('Alt+arrastrar mueve un bloque de texto', JSON.stringify(bodyAfter) !== JSON.stringify(bodySlot) && bodyAfter.cs === bodySlot.cs, JSON.stringify({ bodySlot, bodyAfter }));
    await ev('undo()'); await b.sleep(300);

    const txt = await ev("(() => { const r = document.querySelector('#editorial-grid [data-fit-role=body-copy]').getBoundingClientRect(); return JSON.stringify({ x: r.left + r.width / 2, y: r.top + r.height / 2 }); })()").then(JSON.parse);
    await mouse('mousePressed', txt.x, txt.y); await mouse('mouseReleased', txt.x, txt.y); await b.sleep(200);
    check('clic en el texto lo enfoca para editar (sin iniciar arrastre)', (await ev("document.activeElement && document.activeElement.getAttribute('data-fit-role')")) === 'body-copy' && (await ev("document.querySelectorAll('.module-ghost').length")) === 0);
    await ev('document.activeElement.blur()');

    await ev("pageEl('right', 'grid').querySelector('.module-cell[data-mod-key=\"colophon\"] .module-grip').focus()");
    const k0 = await slot('right', 'colophon');
    const key = async (k, code, vk, modifiers = 0) => { await b.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk, modifiers }); await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk, modifiers }); await b.sleep(500); };
    await key('ArrowLeft', 'ArrowLeft', 37);
    const k1 = await slot('right', 'colophon');
    check('flecha izquierda sobre el asa mueve una columna', k1.c === k0.c - 1 && k1.cs === k0.cs, JSON.stringify({ k0, k1 }));
    check('el foco vuelve al asa del mismo módulo tras repintar', (await ev("document.activeElement && document.activeElement.classList.contains('module-grip') && document.activeElement.closest('.module-cell').getAttribute('data-mod-key')")) === 'colophon');
    await key('ArrowDown', 'ArrowDown', 40, 8);
    const k2 = await slot('right', 'colophon');
    check('Mayús+flecha abajo redimensiona una fila', k2.rs === k1.rs + 1 && k2.r === k1.r, JSON.stringify({ k1, k2 }));
    await ev('undo(); undo();');

    // ---- Doble pliego: la hoja izquierda también ----
    await ev(`toggleSpreadView()`); await b.sleep(900);
    await ev('state.left.currentSlots = ' + LAYOUT + '; renderA4Page();'); await b.sleep(900);
    const l0 = await slot('left', 'quote');
    await drag(await gripPos('left', 'quote'), await cellCenter('left', 3, 5));
    const l1 = await slot('left', 'quote');
    check('hoja izquierda: se mueve por su propia retícula', l1.c === 3 && l1.r === 5 && JSON.stringify(await slot('right', 'quote')) === JSON.stringify(qb), JSON.stringify({ l0, l1 }));
    const lse = await handlePos('left', 'quote', 'se');
    await drag(lse, await cellCenter('left', 4, 6));
    const l2 = await slot('left', 'quote');
    check('hoja izquierda: se redimensiona', l2.cs === 2 && l2.rs === 2, JSON.stringify(l2));
    await b.screenshot(SP + '/ledit.png');
    await ev(`toggleSpreadView()`); await b.sleep(500);

    // ---- Otras familias: canon (márgenes asimétricos) y marginalia (columnas desiguales) ----
    for (const fam of ['vandegraaf', 'asymmetric_column', 'brutalist']) {
      await ev(`setGridFamily('${fam}')`); await b.sleep(900);
      const key = 'secondaryImg';
      const t = await cellCenter('right', 2, 3);
      const sPre = await slot('right', key);
      const gpf = await gripPos('right', key);
      await drag(gpf, t);
      const sPost = await slot('right', key);
      const ok = await ev(`(() => { const m = readGridMetrics('right'); const box = slotBox(m, pageData('right').currentSlots.${key}); const cell = pageEl('right', 'grid').querySelector('.module-cell[data-mod-key="${key}"]'); const r = cell.getBoundingClientRect(); const sr = pageEl('right', 'sheet').getBoundingClientRect(); return Math.abs(box.left - (r.left - sr.left) / view.scale) < 1 && Math.abs(box.top - (r.top - sr.top) / view.scale) < 1; })()`);
      check('familia ' + fam + ': el ajuste coincide con la retícula real', ok && sPost.c === 2 + (sPre.cs > 1 ? 0 : 0) - ((await ev(`pageData('right').currentSlots.${key}.c`)) - sPost.c) && sPost.r === 3, JSON.stringify({ sPre, sPost, ok }));
    }

    // ---- Presentación: sin asas ----
    await ev(`setGridFamily('modular')`); await b.sleep(500);
    await ev(`present.active = true; document.body.classList.add('presenting')`);
    const hidden = await ev(`getComputedStyle(document.querySelector('.module-grip')).display`);
    await ev(`present.active = false; document.body.classList.remove('presenting')`);
    check('en presentación las asas no se ven', hidden === 'none', hidden);

    check('sin errores', b.errors().length === 0, JSON.stringify(b.errors()));
  } catch (e) { fail++; console.log('FALLO GENERAL', e.stack || e.message, JSON.stringify(b.errors())); }
  console.log(`\nRESULTADO: ${pass} ok, ${fail} fallos`);
  b.close();
})();
