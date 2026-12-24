const { launch, APP_URL, OUT } = require('./cdp.js');
const SP = OUT;
const URL = APP_URL;
let pass = 0, fail = 0;
const check = (n, c, x = '') => { (c ? pass++ : fail++); console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  → ' + x)); };
(async () => {
  const b = await launch({ width: 1600, height: 900 });
  const ev = (x) => b.evaluate(x);
  const key = (init) => ev(`(() => { const e = new KeyboardEvent('keydown', Object.assign({ bubbles: true, cancelable: true }, ${JSON.stringify(init)})); window.dispatchEvent(e); return e.defaultPrevented; })()`);
  try {
    await b.goto(URL);
    check('carga sin errores', b.errors().length === 0, JSON.stringify(b.errors()));

    // 1) Guardar el diseño actual, con miniatura
    await ev(`switchPanelTab('content')`);
    await ev(`applyPaletteByIndex(3); setGridFamily('asymmetric_column');`); await b.sleep(700);
    const sig0 = await ev(`stableStringify(currentDesign())`);
    const r1 = JSON.parse(await ev(`(async () => { const r = await saveFavorite(); return JSON.stringify({ isNew: r.isNew, name: r.favorite.name, n: favorites.length }); })()`));
    check('guardar crea un favorito con nombre automático', r1.isNew && r1.n === 1 && r1.name.includes('·'), JSON.stringify(r1));
    // La miniatura se genera aparte (descarga las fuentes la primera vez): se espera a que exista.
    for (let i = 0; i < 120 && !(await ev(`favorites[0] && favorites[0].thumb !== null`)); i++) await b.sleep(250);
    const th = JSON.parse(await ev(`JSON.stringify({ thumb: favorites[0].thumb && favorites[0].thumb.slice(0, 22), len: favorites[0].thumb ? favorites[0].thumb.length : 0, img: !!document.querySelector('#favorites-list img'), stored: JSON.parse(localStorage.getItem(FAVORITES_KEY))[0].thumb !== null })`));
    check('la miniatura se genera y se guarda', th.thumb === 'data:image/jpeg;base64' && th.len > 1500 && th.len < 100000 && th.img && th.stored, JSON.stringify(th));
    await b.screenshot(SP + '/fav_panel.png');
    const dup = JSON.parse(await ev(`(async () => { const r = await saveFavorite(); return JSON.stringify({ isNew: r.isNew, n: favorites.length }); })()`));
    check('guardar el mismo diseño no duplica', !dup.isNew && dup.n === 1, JSON.stringify(dup));

    // 2) Cambiar diseño y contenido; aplicar el favorito: vuelve el diseño, no el contenido
    await ev(`applyPaletteByIndex(7); setGridFamily('brutalist'); state.fontPair = 'swiss'; document.getElementById('select-font-pair').value = 'swiss'; applyTypographySettings(); state.modules.headline.text = 'Titular que no debe cambiar'; renderA4Page();`); await b.sleep(500);
    const r2 = JSON.parse(await ev(`(() => { applyFavorite(favorites[0].id); return JSON.stringify({ sig: stableStringify(currentDesign()), head: state.modules.headline.text, family: state.gridFamily, paper: state.paperTheme, cells: document.querySelectorAll('#editorial-grid .module-cell').length, sel: document.getElementById('grid-family-badge').innerText }); })()`));
    check('aplicar restaura el diseño exacto', r2.sig === sig0, r2.sig.slice(0, 200));
    check('aplicar no toca los textos', r2.head === 'Titular que no debe cambiar', r2.head);
    check('la interfaz refleja el diseño aplicado', r2.family === 'asymmetric_column' && r2.paper === 'cream' && r2.cells === 8, JSON.stringify(r2));
    const undo = JSON.parse(await ev(`(async () => { await new Promise(r => setTimeout(r, 600)); flushSave(); undo(); return JSON.stringify({ family: state.gridFamily }); })()`));
    check('aplicar un favorito se puede deshacer', undo.family === 'brutalist', JSON.stringify(undo));
    await ev(`redo()`);

    // 3) Presentación: S guarda, flechas navegan
    await key({ key: 'm', code: 'KeyM' }); await b.sleep(900);
    await key({ key: ' ', code: 'Space' }); await b.sleep(900);
    const before = await ev(`favorites.length`);
    await key({ key: 's', code: 'KeyS' }); await b.sleep(700);
    let cap = JSON.parse(await ev(`JSON.stringify({ n: favorites.length, label: document.getElementById('present-caption-label').textContent, text: document.getElementById('present-caption-text').textContent, op: getComputedStyle(document.getElementById('present-caption')).opacity, spread: state.viewMode })`));
    check('S guarda el diseño de la presentación', cap.n === before + 1 && cap.label.includes('Guardado') && cap.op === '1', JSON.stringify(cap));
    check('S no cambia el modo de página (no es el atajo de pliego)', cap.spread === 'single', JSON.stringify(cap));
    await key({ key: 's', code: 'KeyS' }); await b.sleep(500);
    cap = JSON.parse(await ev(`JSON.stringify({ n: favorites.length, label: document.getElementById('present-caption-label').textContent })`));
    check('S repetido avisa de que ya estaba', cap.n === before + 1 && cap.label.includes('Ya estaba'), JSON.stringify(cap));
    await key({ key: ' ', code: 'Space' }); await b.sleep(800);
    const sigChanged = await ev(`stableStringify(currentDesign())`);
    await key({ key: 'ArrowLeft', code: 'ArrowLeft' }); await b.sleep(700);
    cap = JSON.parse(await ev(`JSON.stringify({ sig: stableStringify(currentDesign()), label: document.getElementById('present-caption-label').textContent, text: document.getElementById('present-caption-text').textContent, names: favorites.map(f => f.name), sigs: favorites.map(f => stableStringify(f.design)) })`));
    check('← aplica un favorito y lo nombra', cap.sigs.includes(cap.sig) && cap.label.includes('Favorito') && cap.names.includes(cap.text), JSON.stringify({ label: cap.label, text: cap.text }));
    await b.screenshot(SP + '/fav_pres.png');
    await key({ key: 'Escape', code: 'Escape' }); await b.sleep(700);

    // 4) Persisten tras recargar; renombrar y borrar
    await ev(`flushSave()`);
    await b.goto(URL);
    const rl = JSON.parse(await ev(`JSON.stringify({ n: favorites.length, listed: document.querySelectorAll('#favorites-list > div').length, count: document.getElementById('fav-count').textContent })`));
    check('los favoritos sobreviven a la recarga', rl.n === 2 && rl.listed === 2 && rl.count === '2', JSON.stringify(rl));
    const rn = JSON.parse(await ev(`(() => { window.prompt = () => '  Mi favorito <b>x</b> '; renameFavorite(favorites[0].id); return JSON.stringify({ name: favorites[0].name, html: document.querySelector('#favorites-list').innerHTML.includes('<b>x') }); })()`));
    check('renombrar escapa el HTML', rn.name.includes('<b>x</b>') && !rn.html, JSON.stringify(rn));
    const del = JSON.parse(await ev(`(() => { deleteFavorite(favorites[0].id); return JSON.stringify({ n: favorites.length, stored: JSON.parse(localStorage.getItem(FAVORITES_KEY)).length }); })()`));
    check('borrar actualiza lista y almacenamiento', del.n === 1 && del.stored === 1, JSON.stringify(del));

    // 5) Datos corruptos en el almacenamiento no rompen la app
    await ev(`localStorage.setItem(FAVORITES_KEY, JSON.stringify([{ id: '<script>', name: 'x', design: {} }, { id: 'ok1', name: 'Bueno', design: ${JSON.stringify({ fontPair: 'swiss', gridFamily: 'brutalist', gap: 8 })}, thumb: 'javascript:alert(1)' }, 7, null]))`);
    await b.goto(URL);
    const cr = JSON.parse(await ev(`JSON.stringify({ ids: favorites.map(f => f.id), thumb: favorites[0] && favorites[0].thumb, xss: document.querySelectorAll('#favorites-list script').length })`));
    check('favoritos corruptos: se descartan los malos y se limpia la miniatura', JSON.stringify(cr.ids) === '["ok1"]' && cr.thumb === null && cr.xss === 0, JSON.stringify(cr));
    // JSON ilegible en localStorage: la app arranca sin errores y recupera la copia de IndexedDB si existe; sin copia, lista vacía.
    await ev(`localStorage.setItem(FAVORITES_KEY, '{no es json')`);
    await b.goto(URL);
    await b.sleep(600);
    const rec = JSON.parse(await ev(`(async () => { const row = await idbGetKv('favorites'); return JSON.stringify({ n: favorites.length, backup: row && row.items ? row.items.length : 0 }); })()`));
    check('JSON ilegible: la app arranca sin errores y recupera los favoritos de la copia de IndexedDB', rec.backup >= 1 && rec.n === rec.backup && b.errors().length === 0, JSON.stringify(rec) + JSON.stringify(b.errors()));
    await ev(`(async () => { await idbSetKv('favorites', { items: [], updatedAt: Date.now() }); localStorage.setItem(FAVORITES_KEY, '{no es json'); })()`);
    await b.goto(URL);
    await b.sleep(600);
    check('JSON ilegible y sin copia: lista vacía y sin errores', (await ev(`favorites.length`)) === 0 && b.errors().length === 0, JSON.stringify(b.errors()));
  } catch (e) { fail++; console.log('FALLO GENERAL', e.stack || e.message, JSON.stringify(b.errors())); }
  console.log(`\nRESULTADO: ${pass} ok, ${fail} fallos`);
  b.close();
})();
