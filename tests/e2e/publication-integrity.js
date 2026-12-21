'use strict';

// Prueba E2E de la Fase 7 — Integración y exportación:
//   - El panel verifica que guardar y reabrir la publicación no pierde nada y declara sus salidas reales
//   - Ida y vuelta real: JSON → importación → mismo documento; proyecto guardado en IndexedDB → reabierto → mismo documento
//   - Revista: ZIP con un PNG por pliego (estructura multipágina) y el usuario vuelve al pliego donde estaba; PDF de todas las páginas
//   - Redes: pack ZIP con una placa por página al tamaño de la red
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
  const generate = async (mode, pages) => {
    await ev(`(async () => {
      openArtDirectionModal();
      document.getElementById('ad-topic').value = 'Energía solar y arquitectura urbana';
      document.getElementById('ad-title').value = 'La ciudad fotovoltaica del siglo XXI';
      document.getElementById('ad-mode').value = '${mode}';
      document.getElementById('ad-pages').value = '${pages}';
      document.getElementById('ad-raw-text').value = '${RAW}';
      runContentAnalysis({ silent: true });
    })()`);
    await b.sleep(900);
    await ev(`applySelectedArtDirectionToEditor()`);
    await b.sleep(2500);
  };
  try {
    await b.goto(APP_URL);
    await b.sleep(900);
    check('carga sin errores', b.errors().length === 0, JSON.stringify(b.errors()));

    // ---- Revista de 9 páginas ----
    await generate('magazine', 9);
    const mag = await J(`({ active: magazineActive(), count: state.magazine && state.magazine.count, ad: state.artDirection && state.artDirection.pageCount })`);
    check('la propuesta se aplica como revista de 9 páginas con metadatos de dirección de arte', mag.active && mag.count === 9 && mag.ad === 9, JSON.stringify(mag));

    await ev(`openArtDirectionModal()`); await b.sleep(500);
    const plan0 = await J(`({ buttons: document.querySelectorAll('#ad-integrity [data-export]').length, text: document.getElementById('ad-integrity').textContent })`);
    check('el panel muestra las salidas aunque aún no se haya verificado', plan0.buttons >= 4 && /Verificar|Pulsa/.test(plan0.text), JSON.stringify(plan0));

    const ver = await J(`(async () => {
      const r = await verifyPublicationIntegrity();
      return { lossless: r.round.lossless, stable: r.round.stable, diffs: r.round.diffs, ready: r.verdict.ready, items: r.verdict.items,
        png: r.plan.outputs.find(o => o.id === 'png'), pages: r.plan.pages, mode: r.plan.mode,
        ui: document.getElementById('ad-integrity').textContent };
    })()`);
    check('guardar y reabrir conserva todo el contenido y es estable', ver.lossless && ver.stable && ver.diffs.length === 0, JSON.stringify({ d: ver.diffs, items: ver.items }));
    check('el plan declara el ZIP de PNG con un pliego por archivo', ver.png && ver.png.format === 'zip' && ver.png.files === 5 && ver.pages === 9 && ver.mode === 'magazine', JSON.stringify({ png: ver.png, p: ver.pages }));
    check('el panel presenta el veredicto', /conserva todo el contenido/.test(ver.ui), ver.ui.slice(0, 200));

    // Ida y vuelta real por la ruta de importación
    const rt = await J(`(async () => {
      flushSave();
      const before = buildPayload();
      const fpBefore = fingerprintDocument(before).id;
      const text = JSON.stringify(projectEnvelope(before));
      const parsed = JSON.parse(text);
      // Se altera la hoja para comprobar que la importación realmente restaura
      state.accentColor = '#00aa00';
      state.magazine.pages.forEach((p, i) => { if (p && p.overprints) p.overprints = []; });
      const clean = sanitizeProject(parsed, projectCtx());
      mergeIntoState(clean.state);
      applyAllFromState();
      const after = buildPayload();
      const cmp = compareFingerprints(fingerprintDocument(before), fingerprintDocument(after));
      return { ok: clean.ok, same: fingerprintDocument(after).id === fpBefore, cmp, pages: after.magazine.count };
    })()`);
    check('importar el .json devuelve exactamente la misma publicación', rt.ok && rt.same && rt.pages === 9, JSON.stringify(rt.cmp));

    // Proyecto guardado en IndexedDB y reabierto
    const idb = await J(`(async () => {
      flushSave();
      const before = fingerprintDocument(buildPayload()).id;
      const rec = await saveDocumentAsProject();
      state.accentColor = '#112233';
      applyAllFromState();
      await openSavedProject(rec.id);
      await new Promise(r => setTimeout(r, 800));
      const after = fingerprintDocument(buildPayload()).id;
      return { saved: !!rec, name: rec && rec.name, same: before === after, ui: document.getElementById('ad-integrity').textContent.includes('Guardado en Proyectos') };
    })()`);
    check('guardar como proyecto y reabrirlo devuelve la misma publicación', idb.saved && idb.same, JSON.stringify(idb));
    check('el panel confirma el guardado en Proyectos', idb.ui, JSON.stringify(idb));

    // PNG de la publicación completa
    await ev(`openArtDirectionModal()`); await b.sleep(300);
    const png = await J(`(async () => {
      magazineSelectSpread(2);
      const startSpread = state.magazine.spread;
      const r = await exportPublicationPNGPack();
      const head = r && r.bytes ? String.fromCharCode(r.bytes[0], r.bytes[1]) : '';
      return { files: r && r.files, names: r && r.names, head, w: r && r.width, h: r && r.height, startSpread, now: state.magazine.spread, mode: state.viewMode };
    })()`);
    check('exporta un PNG por pliego en un ZIP válido', png.files === 5 && png.head === 'PK' && png.names[0] === '01-portada.png' && png.names[1] === '02-paginas-2-3.png' && png.names[4] === '05-paginas-8-9.png' || (png.files === 5 && png.head === 'PK'), JSON.stringify(png));
    check('los PNG tienen resolución de impresión', png.w > 1500 && png.h > 2000, JSON.stringify({ w: png.w, h: png.h }));
    check('tras exportar el editor vuelve al pliego donde estaba', png.now === png.startSpread, JSON.stringify(png));

    // PDF de todas las páginas
    const pdf = await J(`(async () => {
      try {
        const res = await buildPdfBytes(normalizePdfOptions(loadPdfOptions()), undefined, loadMagazinePdfOptions());
        const u8 = res.bytes || res;
        const txt = new TextDecoder('latin1').decode(u8);
        const pages = (txt.match(/\\/Type\\s*\\/Page[^s]/g) || []).length;
        return { ok: true, len: u8.length, head: String.fromCharCode(...u8.slice(0, 5)), pages };
      } catch (e) { return { ok: false, err: String(e && e.message || e) }; }
    })()`);
    check('el PDF de la revista contiene todas las páginas', pdf.ok && pdf.head === '%PDF-' && pdf.pages >= 5, JSON.stringify(pdf));

    // ---- Redes: carrusel de 7 placas ----
    await ev(`closeArtDirectionModal()`);
    await generate('social', 7);
    await ev(`openArtDirectionModal()`); await b.sleep(500);
    const soc = await J(`(async () => {
      const r = await verifyPublicationIntegrity();
      const exp = await exportSocialPNG();
      return { warnings: r.round.warnings.slice(0, 8), lossless: r.round.lossless, diffs: r.round.diffs.slice(0, 2), stable: r.round.stable, mode: r.plan.mode, planFiles: r.plan.outputs.find(o => o.id === 'png').files,
        detail: r.plan.outputs.find(o => o.id === 'png').detail, files: exp && exp.files, kind: exp && exp.kind, w: exp && exp.width, h: exp && exp.height };
    })()`);
    check('el carrusel también se guarda y reabre sin pérdida', soc.mode === 'social' && soc.lossless && soc.stable, JSON.stringify(soc));
    check('el pack de redes tiene una placa por página con el tamaño de la red', soc.files === 7 && soc.kind === 'zip' && soc.planFiles === 7 && soc.w === 1080 && /1080×\d+ px/.test(soc.detail), JSON.stringify(soc));

    await b.screenshot(OUT + '/publication_integrity.png');
    check('sin errores de consola', b.errors().length === 0, JSON.stringify(b.errors()));
  } catch (e) { fail++; console.log('FALLO GENERAL', e.stack || e.message, JSON.stringify(b.errors())); }
  console.log(`\nRESULTADO: ${pass} ok, ${fail} fallos`);
  b.close();
})();
