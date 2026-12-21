const { launch, APP_URL, OUT } = require('./cdp.js');
let pass = 0, fail = 0;
const check = (n, c, x = '') => { (c ? pass++ : fail++); console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  → ' + x)); };
(async () => {
  const b = await launch({ width: 1600, height: 900 });
  const ev = (x) => b.evaluate(x);
  try {
    await b.goto(APP_URL);
    await b.sleep(800);
    check('carga sin errores', b.errors().length === 0, JSON.stringify(b.errors()));

    // 1) Colores de la barra de formato inline: se aplican, se guardan y no los borra el blur del campo viejo
    const inl = JSON.parse(await ev(`(async () => {
      selectModule('right', 'deck', { field: null });
      // La carga puede volver a pintar la página (fuentes, ajuste de texto) y soltar la selección: se reintenta.
      const selectDeck = async () => {
        const f = document.querySelector('.module-cell[data-mod-key="deck"] [data-field="text"]');
        f.focus();
        const tn = document.createTreeWalker(f, NodeFilter.SHOW_TEXT).nextNode();
        const r = document.createRange(); r.setStart(tn, 0); r.setEnd(tn, 12);
        const s = getSelection(); s.removeAllRanges(); s.addRange(r);
        await new Promise(r => setTimeout(r, 250));
      };
      for (let i = 0; i < 6 && !(ui.inlineSel && ui.inlineSel.end > ui.inlineSel.start); i++) await selectDeck();
      const barVisible = !document.getElementById('inline-format-toolbar').classList.contains('hidden');
      const ok = applyInlineSelectionFormat({ fg: '#e11d48' });
      await new Promise(r => setTimeout(r, 300));
      const span = document.querySelector('.module-cell[data-mod-key="deck"] .ed-rt[data-rt-fg]');
      return JSON.stringify({ barVisible, ok, rich: pageData('right').modules.deck.rich, color: span && getComputedStyle(span).color });
    })()`));
    check('la barra aparece al seleccionar texto', inl.barVisible, JSON.stringify(inl));
    check('el color elegido se guarda en el texto y se pinta', inl.ok && inl.rich && inl.rich.text[0].fg === '#e11d48' && inl.color === 'rgb(225, 29, 72)', JSON.stringify(inl));
    const pick = JSON.parse(await ev(`(async () => {
      const f = document.querySelector('.module-cell[data-mod-key="deck"] [data-field="text"]');
      f.focus();
      const tn = document.createTreeWalker(f, NodeFilter.SHOW_TEXT).nextNode();
      const r = document.createRange(); r.setStart(tn, 0); r.setEnd(tn, 5);
      getSelection().removeAllRanges(); getSelection().addRange(r);
      await new Promise(r => setTimeout(r, 150));
      inlinePickerStart();
      getSelection().removeAllRanges(); // el selector nativo colapsa la selección
      await new Promise(r => setTimeout(r, 150));
      const stillShown = ui.inlinePickerSel && ui.inlinePickerSel.end > ui.inlinePickerSel.start;
      inlinePickerApply('bg', '#fef08a');
      await new Promise(r => setTimeout(r, 300));
      return JSON.stringify({ stillShown, rich: pageData('right').modules.deck.rich.text });
    })()`));
    check('el selector de color personalizado conserva la selección', pick.stillShown && pick.rich.some(x => x.bg === '#fef08a'), JSON.stringify(pick));

    // 2) Columnas del cuerpo de texto
    const cols = JSON.parse(await ev(`(async () => {
      selectModule('right', 'body1', { field: null });
      await new Promise(r => setTimeout(r, 250));
      const body = () => document.querySelector('[data-fit-role="body-copy"]');
      const shown = !document.getElementById('block-columns-controls').classList.contains('hidden');
      const out = { shown, auto: body().style.columnCount };
      for (const n of [1, 3, 2]) { setBlockTextStyle({ columns: n }); await new Promise(r => setTimeout(r, 250)); out['c' + n] = body().style.columnCount; }
      setBlockTextStyle({ columns: null }); await new Promise(r => setTimeout(r, 250));
      out.reset = body().style.columnCount; out.hasStyle = !!pageData('right').modules.body1.style;
      return JSON.stringify(out);
    })()`));
    check('el panel de columnas aparece al elegir el Cuerpo', cols.shown, JSON.stringify(cols));
    check('se puede forzar 1, 2 o 3 columnas y volver a automático', cols.c1 === '1' && cols.c3 === '3' && cols.c2 === '2' && cols.reset === cols.auto && !cols.hasStyle, JSON.stringify(cols));

    // 3) Escudos de legibilidad para texto sobre foto
    const sh = JSON.parse(await ev(`(async () => {
      const cell = () => document.querySelector('.module-cell[data-mod-key="body1"]');
      // El cuerpo se coloca sobre la foto principal para que el escudo automático tenga algo que proteger.
      const d = pageData('right'); d.currentSlots.body1 = Object.assign({}, d.currentSlots.heroImg, { cs: Math.max(2, d.currentSlots.heroImg.cs) });
      renderA4Page(); await new Promise(r => setTimeout(r, 300));
      const out = { auto: cell().getAttribute('data-shield'), docDefault: state.photoTextShield };
      setPhotoTextShield('scrim'); await new Promise(r => setTimeout(r, 250));
      out.doc = cell().getAttribute('data-shield'); out.docBg = getComputedStyle(cell()).backgroundColor;
      selectModule('right', 'body1', { field: null });
      setBlockTextStyle({ backdrop: 'highlight' }); await new Promise(r => setTimeout(r, 250));
      out.block = cell().getAttribute('data-shield');
      setBlockTextStyle({ backdrop: 'none' }); await new Promise(r => setTimeout(r, 250));
      out.none = cell().getAttribute('data-shield');
      setBlockTextStyle({ backdrop: null }); setPhotoTextShield('frosted'); await new Promise(r => setTimeout(r, 250));
      out.blur = getComputedStyle(cell()).backdropFilter;
      return JSON.stringify(out);
    })()`));
    check('un texto sobre foto recibe el escudo del documento', sh.auto === 'frosted' && sh.doc === 'scrim' && /rgba\(10, 10, 12/.test(sh.docBg), JSON.stringify(sh));
    check('el bloque puede tener su propio escudo o ninguno', sh.block === 'highlight' && sh.none === null, JSON.stringify(sh));
    check('el cristal esmerilado desenfoca lo que hay detrás', /blur/.test(sh.blur), JSON.stringify(sh));

    // 4) Fotos libres: soltar un archivo, mover, redimensionar, capa trasera, editar y deshacer
    const free = JSON.parse(await ev(`(async () => {
      const cv = document.createElement('canvas'); cv.width = 800; cv.height = 500;
      const x = cv.getContext('2d'); x.fillStyle = '#1d4ed8'; x.fillRect(0, 0, 800, 500);
      const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
      const dt = new DataTransfer(); dt.items.add(new File([blob], 'prueba.png', { type: 'image/png' }));
      const sheet = document.getElementById('a4-sheet'); const rc = sheet.getBoundingClientRect();
      const at = { clientX: rc.left + rc.width * 0.5, clientY: rc.top + rc.height * 0.4 };
      sheet.dispatchEvent(new DragEvent('dragover', Object.assign({ dataTransfer: dt, bubbles: true, cancelable: true }, at)));
      sheet.dispatchEvent(new DragEvent('drop', Object.assign({ dataTransfer: dt, bubbles: true, cancelable: true }, at)));
      await new Promise(r => setTimeout(r, 1500));
      const it = getPageOverprints('right').find(i => i.kind === 'image');
      const out = { added: !!it, x: it && it.x, y: it && it.y, w: it && it.w, listed: document.querySelectorAll('#free-photo-list button').length, panel: !document.getElementById('free-photo-inspector').classList.contains('hidden') };
      updateSelectedOverprint({ w: 60, radius: 20, rot: 5, filter: 'bw', fit: 'contain', shadow: true });
      await new Promise(r => setTimeout(r, 200));
      const img = document.querySelector('#overprint-layer-right .overprint-image img');
      out.attrs = img && { fit: img.dataset.fit, filter: img.dataset.filter, radius: img.dataset.radius };
      out.wrapW = Math.round(document.querySelector('#overprint-layer-right .overprint-image').getBoundingClientRect().width / rc.width * 100);
      updateSelectedOverprint({ layer: 'back' }); await new Promise(r => setTimeout(r, 200));
      out.back = document.querySelectorAll('#overprint-back-right .overprint-image').length;
      out.geo = document.querySelectorAll('#editorial-grid .module-cell[data-shield-geo]').length;
      updateSelectedOverprint({ w: 6, h: 6, x: 1, y: 1 }); await new Promise(r => setTimeout(r, 300));
      out.geoAfterShrink = document.querySelectorAll('#editorial-grid .module-cell[data-shield-geo]').length;
      updateSelectedOverprint({ w: 60, h: 30, x: 50, y: 40 }); await new Promise(r => setTimeout(r, 300));
      out.exportHidden = document.querySelectorAll('#overprint-layer-right .overprint-handle').length;
      out.stored = JSON.stringify(pageData('right').overprints.find(i => i.kind === 'image')).length > 100;
      return JSON.stringify(out);
    })()`));
    check('soltar un archivo sobre la hoja crea una foto libre en ese punto', free.added && Math.abs(free.x - 50) < 2 && Math.abs(free.y - 40) < 2 && free.listed === 1 && free.panel, JSON.stringify(free));
    check('la foto libre se edita: tamaño, ajuste, filtro y esquinas', free.wrapW >= 55 && free.attrs && free.attrs.fit === 'contain' && free.attrs.filter === 'bw' && free.attrs.radius === '20', JSON.stringify(free));
    check('la foto puede ir detrás del texto', free.back === 1, JSON.stringify(free));
    check('el texto que toca visualmente una foto recibe escudo aunque la rejilla no lo detecte (y lo pierde al apartarla)', free.geo > 0 && free.geoAfterShrink === 0, JSON.stringify(free));

    // 5) Persistencia y validación al recargar
    await ev(`flushSave && flushSave()`); await b.sleep(600);
    await b.goto(APP_URL); await b.sleep(900);
    const re = JSON.parse(await ev(`JSON.stringify({ n: getPageOverprints('right').filter(i => i.kind === 'image').length, back: document.querySelectorAll('#overprint-back-right .overprint-image').length })`));
    check('las fotos libres sobreviven a recargar', re.n === 1 && re.back === 1, JSON.stringify(re));
    await ev(`updateSelectedOverprint && selectOverprint(getPageOverprints('right').find(i => i.kind === 'image').id, 'right'); updateSelectedOverprint({ layer: 'front', radius: 25 })`); await b.sleep(300);

    // 6) Exportación: el PDF se genera con la foto libre (con esquinas redondeadas) sin fallos
    const pdf = JSON.parse(await ev(`(async () => {
      try {
        const bytes = await buildPdfBytes(normalizePdfOptions ? normalizePdfOptions(loadPdfOptions()) : undefined);
        const u8 = bytes && (bytes.bytes || bytes);
        return JSON.stringify({ ok: true, len: u8 && u8.length, head: u8 && String.fromCharCode(...u8.slice(0, 5)) });
      } catch (e) { return JSON.stringify({ ok: false, err: String(e && e.message || e) }); }
    })()`));
    check('el PDF se genera con foto libre y escudos', pdf.ok && pdf.head === '%PDF-' && pdf.len > 5000, JSON.stringify(pdf));
    await b.screenshot(OUT + '/fotos_libres.png');
    check('sin errores de consola durante la prueba', b.errors().length === 0, JSON.stringify(b.errors()));
  } catch (e) { fail++; console.log('FALLO GENERAL', e.stack || e.message, JSON.stringify(b.errors())); }
  console.log(`\nRESULTADO: ${pass} ok, ${fail} fallos`);
  b.close();
})();
