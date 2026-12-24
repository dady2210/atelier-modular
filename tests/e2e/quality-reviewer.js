'use strict';

// Prueba E2E de la Fase 6 — Quality Reviewer:
//   - La propuesta de una revista de 9 páginas se audita en el modal (puntuación, 8 categorías)
//   - El documento del editor se revisa con mediciones reales; se inyectan defectos y se detectan todos
//   - «Corregir automáticamente» aplica las correcciones en un único cambio que Ctrl+Z deshace
//   - Una corrección suelta (botón «Corregir») solo toca lo suyo; sin errores de consola, el PDF se genera
const { launch, APP_URL, OUT } = require('./cdp.js');

let pass = 0, fail = 0;
const check = (n, c, x = '') => { (c ? pass++ : fail++); console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  → ' + x)); };

(async () => {
  const b = await launch({ width: 1600, height: 950 });
  const ev = (x) => b.evaluate(x);
  const J = async (x) => JSON.parse(await ev(`(async () => JSON.stringify(await (${x})))()`));
  const RAW = [
    'Las fachadas solares reducen el 42 % del consumo eléctrico y la adopción creció un 68 % en cuatro años.',
    '«El edificio del futuro cosecha energía como una hoja viva.» — ELENA VARGAS',
    'Residencial: 48%', 'Comercial: 31%', 'Industrial: 21%',
    '2018 — Piloto modular escolar.', '2021 — Vidrio fotovoltaico en fachadas.', '2025 — Estándar municipal de balance neto.'
  ].join('\\n\\n');
  try {
    await b.goto(APP_URL);
    await b.sleep(900);
    check('carga sin errores', b.errors().length === 0, JSON.stringify(b.errors()));

    await ev(`(async () => {
      openArtDirectionModal();
      document.getElementById('ad-topic').value = 'Energía solar y arquitectura urbana';
      document.getElementById('ad-title').value = 'La ciudad fotovoltaica del siglo XXI';
      document.getElementById('ad-mode').value = 'magazine';
      document.getElementById('ad-pages').value = '9';
      document.getElementById('ad-raw-text').value = '${RAW}';
      runContentAnalysis({ silent: true });
    })()`);
    await b.sleep(900);

    const prev = await J(`({
      source: adState.review && adState.review.source,
      score: adState.review && adState.review.score,
      errors: adState.review && adState.review.summary.errors,
      bars: document.querySelectorAll('#ad-quality .h-1').length,
      shown: document.getElementById('ad-quality').textContent.includes('Propuesta (vista previa)'),
      auto: document.getElementById('ad-autofix-on-apply').checked
    })`);
    check('la propuesta se audita en el modal con sus 8 categorías', prev.source === 'spec' && prev.bars === 8 && prev.shown, JSON.stringify(prev));
    check('la propuesta generada supera la revisión sin errores', prev.score >= 85 && prev.errors === 0, JSON.stringify(prev));
    check('«corregir al aplicar» viene activado', prev.auto === true);

    // Alternar la casilla no rompe nada y mantiene la revisión
    const toggled = await J(`(() => { setAdAutoFix(false); const off = adState.autoFix; setAdAutoFix(true); return { off, on: adState.autoFix, score: adState.review.score }; })()`);
    check('desactivar y reactivar la corrección automática recalcula la revisión', toggled.off === false && toggled.on === true && toggled.score >= 85, JSON.stringify(toggled));

    await ev(`applySelectedArtDirectionToEditor()`);
    await b.sleep(2500);

    // Defectos en la portada del documento vivo
    await ev(`(async () => {
      state.modules.headline.style = { backdrop: 'none' };
      state.currentSlots.headline = Object.assign({}, state.currentSlots.heroImg);
      state.modules.deck.style = { fg: '#e8e8e8' };
      state.currentSlots.colophon = Object.assign({}, state.currentSlots.deck);
      state.overprints.push({ id: 'ov_bad1', kind: 'band', x: 50, y: 40, w: 100, h: 30, layer: 'front', color: '#00ff00', scale: 1, rot: 0, text: '', url: '', opacity: 1 });
      state.overprints.push({ id: 'ov_bad2', kind: 'shape', x: 20, y: 90, w: 10, h: 7, layer: 'back', color: '#123456', shape: 'circle', scale: 1, rot: 0, text: '', url: '', opacity: 1 });
      renderA4Page();
    })()`);
    await b.sleep(600);
    await ev(`openArtDirectionModal()`); await b.sleep(500);
    const doc = await J(`(async () => {
      await reviewCurrentDocument();
      const rev = adState.review;
      return { source: rev.source, measured: rev.measuredCount, score: rev.score, errors: rev.summary.errors, auto: rev.autoFixes.length,
        msgs: rev.issues.map(i => i.message),
        label: document.getElementById('ad-quality').textContent.includes('Documento en el editor'),
        autoBtn: !!document.querySelector('#ad-quality button.bg-emerald-500') };
    })()`);
    check('la revisión del documento usa las mediciones reales de la pantalla', doc.source === 'doc' && doc.measured >= 1 && doc.label, JSON.stringify({ s: doc.source, m: doc.measured }));
    check('detecta el texto sin escudo sobre la foto', doc.msgs.some(m => /headline.*sin fondo de legibilidad/.test(m)), JSON.stringify(doc.msgs));
    check('detecta el contraste insuficiente y el módulo pisado', doc.msgs.some(m => /deck.*contraste/.test(m)) && doc.msgs.some(m => /pisa a/.test(m)), JSON.stringify(doc.msgs));
    check('detecta la banda delante del texto y los colores fuera del acento', doc.msgs.some(m => /delante cubre/.test(m)) && doc.msgs.filter(m => /distinto del acento/.test(m)).length === 2, JSON.stringify(doc.msgs));
    check('la puntuación refleja los errores y se ofrece corregir automáticamente', doc.errors >= 4 && doc.score < 85 && doc.auto >= 5 && doc.autoBtn, JSON.stringify({ e: doc.errors, s: doc.score, a: doc.auto }));

    // Corrección suelta: solo el escudo del titular
    const single = await J(`(async () => {
      const rev = adState.review;
      const fix = rev.fixes.find(f => f.type === 'style' && f.element === 'headline' && f.patch.backdrop);
      const before = { band: state.overprints.find(o => o.id === 'ov_bad1').layer, deck: JSON.stringify(state.modules.deck.style) };
      await applyDocumentQualityFixes(adFixSig(fix));
      return { headline: state.modules.headline.style, band: state.overprints.find(o => o.id === 'ov_bad1').layer, bandBefore: before.band, deckBefore: before.deck, deck: JSON.stringify(state.modules.deck.style) };
    })()`);
    check('una corrección suelta solo toca su elemento', single.headline && single.headline.backdrop === 'frosted' && single.band === 'front' && single.deck === single.deckBefore, JSON.stringify(single));

    // Corrección automática del resto y deshacer en un paso
    await ev(`flushSave && flushSave()`);
    const fixed = await J(`(async () => {
      const before = adState.review.score;
      const n = await applyDocumentQualityFixes();
      const rev = adState.review;
      return { n, before, after: rev.score, errors: rev.summary.errors, remaining: rev.issues.filter(i => i.severity !== 'info').map(i => 'p' + i.page + ' ' + i.message + (i.fixId ? ' [fix:' + JSON.stringify(rev.fixes.find(f => f.id === i.fixId).patch || null) + ']' : ' [sin fix]')),
        band: state.overprints.find(o => o.id === 'ov_bad1'), shape: state.overprints.find(o => o.id === 'ov_bad2'), accent: state.accentColor,
        deck: state.modules.deck.style, colophon: state.currentSlots.colophon, deckSlot: state.currentSlots.deck, log: !!adState.fixLog };
    })()`);
    check('las correcciones automáticas suben la puntuación', fixed.n >= 4 && fixed.after > fixed.before + 10, JSON.stringify({ n: fixed.n, b: fixed.before, a: fixed.after }));
    check('los errores desaparecen (solo pueden quedar avisos de baja resolución: una foto a sangre se amplía)', fixed.remaining.every(m => /ppp/.test(m)), JSON.stringify(fixed.remaining));
    check('la banda va detrás y los gráficos toman el color de acento', fixed.band.layer === 'back' && fixed.band.color === fixed.accent && fixed.shape.color === fixed.accent, JSON.stringify({ band: fixed.band, accent: fixed.accent }));
    check('el contraste y el solape quedan resueltos', fixed.deck && fixed.deck.fg !== '#e8e8e8' && JSON.stringify(fixed.colophon) !== JSON.stringify(fixed.deckSlot), JSON.stringify({ deck: fixed.deck, colophon: fixed.colophon }));
    check('el panel registra la corrección realizada', fixed.log);

    await ev(`flushSave && flushSave()`);
    await ev(`undo()`); await b.sleep(900);
    const undone = await J(`({ band: (state.overprints.find(o => o.id === 'ov_bad1') || {}).layer, deck: state.modules.deck.style, color: (state.overprints.find(o => o.id === 'ov_bad1') || {}).color })`);
    check('Ctrl+Z deshace las correcciones automáticas en un solo paso', undone.band === 'front' && undone.deck && undone.deck.fg === '#e8e8e8' && undone.color === '#00ff00', JSON.stringify(undone));
    await ev(`redo()`); await b.sleep(600);

    // Persistencia y PDF
    await ev(`flushSave && flushSave()`); await b.sleep(700);
    await b.goto(APP_URL); await b.sleep(1100);
    const re = await J(`({ band: (state.overprints.find(o => o.id === 'ov_bad1') || {}).layer, mag: magazineActive() })`);
    check('el documento corregido sobrevive a recargar', re.mag && re.band === 'back', JSON.stringify(re));
    const pdf = await J(`(async () => {
      try {
        const bytes = await buildPdfBytes(normalizePdfOptions ? normalizePdfOptions(loadPdfOptions()) : undefined);
        const u8 = bytes && (bytes.bytes || bytes);
        return { ok: true, len: u8 && u8.length, head: u8 && String.fromCharCode(...u8.slice(0, 5)) };
      } catch (e) { return { ok: false, err: String(e && e.message || e) }; }
    })()`);
    check('el PDF del documento corregido se genera', pdf.ok && pdf.head === '%PDF-' && pdf.len > 5000, JSON.stringify(pdf));
    await ev(`openArtDirectionModal(); reviewCurrentDocument()`); await b.sleep(2500);
    await b.screenshot(OUT + '/quality_reviewer.png');
    check('sin errores de consola', b.errors().length === 0, JSON.stringify(b.errors()));
  } catch (e) { fail++; console.log('FALLO GENERAL', e.stack || e.message, JSON.stringify(b.errors())); }
  console.log(`\nRESULTADO: ${pass} ok, ${fail} fallos`);
  b.close();
})();
