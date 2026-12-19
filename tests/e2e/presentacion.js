const { launch, APP_URL, OUT } = require('./cdp.js');
const SP = OUT;
let pass = 0, fail = 0;
const check = (n, c, x = '') => { (c ? pass++ : fail++); console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  → ' + x)); };
(async () => {
  const b = await launch({ width: 1600, height: 900 });
  const ev = (x) => b.evaluate(x);
  const key = (init) => ev(`(() => { const e = new KeyboardEvent('keydown', Object.assign({ bubbles: true, cancelable: true }, ${JSON.stringify(init)})); window.dispatchEvent(e); return e.defaultPrevented; })()`);
  const cap = () => ev(`JSON.stringify({ op: getComputedStyle(document.getElementById('present-caption')).opacity, label: document.getElementById('present-caption-label').textContent, text: document.getElementById('present-caption-text').textContent, cursorIdle: document.body.classList.contains('idle-cursor') })`).then(JSON.parse);
  try {
    await b.goto(APP_URL);
    const normal = JSON.parse(await ev(`JSON.stringify({ scale: view.scale, header: document.querySelector('header').offsetHeight })`));
    check('Space fuera de presentación no hace nada', (await key({ key: ' ', code: 'Space' })) === false);

    const pressedM = await key({ key: 'm', code: 'KeyM' });
    await b.sleep(900);
    const p0 = JSON.parse(await ev(`JSON.stringify({ presenting: present.active, body: document.body.classList.contains('presenting'), header: document.querySelector('header').offsetHeight, aside: document.getElementById('settings-drawer').getBoundingClientRect().width, bar: document.querySelector('.floating-action-bar').offsetHeight, scale: view.scale, fs: !!document.fullscreenElement, vp: [innerWidth, innerHeight], sheet: document.getElementById('a4-sheet').getBoundingClientRect().toJSON() })`));
    check('M entra en modo presentación', pressedM && p0.presenting && p0.body, JSON.stringify(p0));
    check('interfaz oculta (cabecera, panel y barra)', p0.header === 0 && p0.aside === 0 && p0.bar === 0, JSON.stringify(p0));
    check('la hoja crece al ocultar la interfaz', p0.scale > normal.scale * 1.2, JSON.stringify({ normal, p0 }));
    check('la hoja cabe entera en pantalla', p0.sheet.top >= -1 && p0.sheet.bottom <= p0.vp[1] + 1, JSON.stringify(p0.sheet));
    console.log('  (pantalla completa del navegador: ' + p0.fs + ')');
    let c = await cap();
    check('texto inicial visible con instrucciones', c.op === '1' && c.text.includes('Espacio'), JSON.stringify(c));
    await b.screenshot(SP + '/pres0.png');

    // Espacio: cambia estilo + retícula
    const seen = new Set(); let changedBoth = 0;
    for (let i = 0; i < 6; i++) {
      const before = JSON.parse(await ev(`JSON.stringify({ f: state.fontPair, g: state.gridFamily, t: state.currentTemplateIndex })`));
      const prevented = await key({ key: ' ', code: 'Space' });
      await b.sleep(900);
      const after = JSON.parse(await ev(`JSON.stringify({ f: state.fontPair, g: state.gridFamily, t: state.currentTemplateIndex, sel: document.getElementById('select-font-pair').value, cells: document.querySelectorAll('#editorial-grid .module-cell').length, badge: document.getElementById('grid-family-badge').innerText })`));
      if (!prevented) check('Espacio es interceptado', false);
      if (after.f !== before.f && after.g !== before.g) changedBoth++;
      seen.add(after.f + '|' + after.g);
      if ((after.g === 'brockmann' ? (after.cells < 4 || after.cells > 8) : after.cells !== 8) || after.sel !== after.f) check('estado coherente tras cambiar ' + i, false, JSON.stringify(after));
      if (i === 1) await b.screenshot(SP + '/pres1.png');
      if (i === 3) await b.screenshot(SP + '/pres3.png');
    }
    check('cada Espacio cambia estilo y retícula', changedBoth === 6, 'cambios: ' + changedBoth);
    check('hay variedad de combinaciones', seen.size >= 4, [...seen].join(' ; '));

    c = await cap();
    check('descripción de la elección (estilo + retícula + plantilla)', c.label.length > 3 && c.text.includes('·') && c.op === '1', JSON.stringify(c));
    console.log('  texto:', c.label, '/', c.text);

    // Fade out tras unos segundos, reaparece con el ratón
    await b.sleep(4500);
    c = await cap();
    check('se desvanece tras unos segundos', c.op === '0' && c.cursorIdle, JSON.stringify(c));
    await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 300, y: 300 });
    await b.sleep(1000);
    c = await cap();
    check('reaparece al mover el ratón con el mismo texto', c.op === '1' && c.text.includes('·') && !c.cursorIdle, JSON.stringify(c));
    await b.sleep(4500);
    c = await cap();
    check('vuelve a desvanecerse', c.op === '0', JSON.stringify(c));

    // Doble pliego en presentación
    await ev(`exitPresentation()`); await b.sleep(500);
    await ev(`toggleSpreadView()`); await b.sleep(800);
    await key({ key: 'm', code: 'KeyM' }); await b.sleep(900);
    await key({ key: ' ', code: 'Space' }); await b.sleep(1000);
    const sp = JSON.parse(await ev(`JSON.stringify({ left: document.querySelectorAll('#editorial-grid-left .module-cell').length, vp: [innerWidth, innerHeight], wrap: document.getElementById('spread-wrapper').getBoundingClientRect().toJSON() })`));
    check('pliego en presentación: dos hojas y cabe en pantalla', sp.left >= 4 && sp.left <= 8 && sp.wrap.right <= sp.vp[0] + 1 && sp.wrap.bottom <= sp.vp[1] + 1, JSON.stringify(sp));
    await b.screenshot(SP + '/pres_spread.png');

    // Salir con Escape y deshacer lo que cambió la presentación
    await key({ key: 'Escape', code: 'Escape' }); await b.sleep(900);
    const ex = JSON.parse(await ev(`JSON.stringify({ presenting: present.active, header: document.querySelector('header').offsetHeight, scale: view.scale })`));
    check('Esc sale del modo y vuelve la interfaz', !ex.presenting && ex.header > 40, JSON.stringify(ex));
    await ev(`flushSave()`);
    check('el historial permite deshacer los cambios de la presentación', await ev(`docHistory.canUndo()`));
    check('Espacio ya no cambia nada fuera de presentación', await (async () => { const f = await ev(`state.fontPair`); await key({ key: ' ', code: 'Space' }); await b.sleep(300); return f === await ev(`state.fontPair`); })());
    check('sin errores', b.errors().length === 0, JSON.stringify(b.errors()));
  } catch (e) { fail++; console.log('FALLO', e.stack || e.message, JSON.stringify(b.errors())); }
  console.log(`\nRESULTADO: ${pass} ok, ${fail} fallos`);
  b.close();
})();
