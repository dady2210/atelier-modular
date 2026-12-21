'use strict';

// Prueba E2E de la Fase 4 — Visual Researcher:
//   - Biblioteca base (14 principios) y fuentes de investigación en el modal Art Direction
//   - «Investigar según mi contenido»: selecciona patrones y las 3 propuestas los citan
//   - Referencia propia: se analiza una imagen real (3 columnas), se guarda en IndexedDB v2 y sobrevive a recargar
//   - Procedencia y licencia visibles; importación que descarta entradas peligrosas; borrado
//   - Aplicar al editor conserva los ids de las referencias en la dirección artística del proyecto
const { launch, APP_URL, OUT } = require('./cdp.js');

let pass = 0, fail = 0;
const check = (n, c, x = '') => { (c ? pass++ : fail++); console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  → ' + x)); };

(async () => {
  const b = await launch({ width: 1500, height: 950 });
  const ev = (x) => b.evaluate(x);
  const J = async (x) => JSON.parse(await ev(`(async () => JSON.stringify(await (${x})))()`));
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
      document.getElementById('ad-raw-text').value = [
        'Las fachadas solares reducen el 42 % del consumo eléctrico y la adopción creció un 68 % en cuatro años.',
        'Residencial: 48%', 'Comercial: 31%', 'Industrial: 21%',
        '2018 — Piloto modular escolar.', '2021 — Vidrio fotovoltaico en fachadas.', '2025 — Estándar municipal de balance neto.'
      ].join('\\n\\n');
      runContentAnalysis({ silent: true });
    })()`);
    await b.sleep(1200);

    const lib = await J(`({
      catalog: document.querySelectorAll('#ad-ref-list [data-ad-ref^="cat_"]').length,
      sources: [...document.querySelectorAll('#ad-ref-sources a')].map(a => a.textContent.trim() + '|' + a.getAttribute('href') + '|' + a.getAttribute('rel')),
      active: document.getElementById('ad-ref-selected').textContent
    })`);
    check('el modal muestra la biblioteca base de principios', lib.catalog >= 12, JSON.stringify(lib));
    check('las fuentes de investigación enlazan con rel seguro', lib.sources.length >= 6 && lib.sources.every(s => /^https:\/\//.test(s.split('|')[1]) && /noopener/.test(s.split('|')[2])), JSON.stringify(lib.sources));
    check('sin selección, el Director decide solo por el contenido', /Ninguna referencia activa/.test(lib.active), lib.active);

    // Investigar: 3 patrones según el contenido (datos) y las propuestas los citan
    await ev(`investigateAdReferences()`);
    await b.sleep(700);
    const inv = await J(`({
      selected: [...adResearch.selected],
      cards: [...document.querySelectorAll('#ad-proposals-grid [data-ad-proposal]')].map(c => /Inspirado en/.test(c.textContent)),
      ids: adState.lastSpec && adState.lastSpec.document.referenceIds,
      summary: document.getElementById('ad-ref-selected').textContent
    })`);
    check('investigar elige 3 patrones adecuados a un contenido con datos', inv.selected.length === 3 && inv.selected.some(i => ['cat_data_atlas', 'cat_news_design', 'cat_scientific_journal'].includes(i)), JSON.stringify(inv));
    check('las 3 propuestas citan los patrones que las inspiran', inv.cards.length === 3 && inv.cards.every(Boolean), JSON.stringify(inv.cards));
    check('el DesignSpec recoge los ids de referencia', Array.isArray(inv.ids) && inv.ids.length === 3, JSON.stringify(inv.ids));
    check('se resume el sesgo de composición activo', /favorece/.test(inv.summary), inv.summary);

    // Referencia propia: imagen con titular y 3 columnas de texto
    const added = await J(`(async () => {
      const cv = document.createElement('canvas'); cv.width = 480; cv.height = 640;
      const x = cv.getContext('2d'); x.fillStyle = '#faf7f2'; x.fillRect(0, 0, 480, 640);
      x.fillStyle = '#111'; x.fillRect(40, 50, 400, 60);
      for (const cx of [40, 185, 330]) for (let y = 200; y < 600; y += 14) x.fillRect(cx, y, 110, 3);
      const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
      const dt = new DataTransfer(); dt.items.add(new File([blob], 'portada-tres-columnas.png', { type: 'image/png' }));
      document.getElementById('ad-ref-file').files = dt.files;
      document.getElementById('ad-ref-author').value = 'Estudio de prueba';
      document.getElementById('ad-ref-source').value = 'Archivo propio';
      document.getElementById('ad-ref-license').value = 'own';
      document.getElementById('ad-ref-url').value = 'javascript:alert(1)';
      await addAdReferenceFromForm();
      await new Promise(r => setTimeout(r, 600));
      const rec = adResearch.user[0];
      return { n: adResearch.user.length, cols: rec && rec.analysis.columns, grid: rec && rec.pattern.gridFamily, prov: rec && rec.provenance.complete,
        url: rec && rec.url, thumb: !!(rec && rec.thumb), size: rec ? JSON.stringify(rec).length : 0, active: rec && adResearch.selected.has(rec.id),
        rendered: !!document.querySelector('#ad-ref-list [data-ad-ref^="ref_"]'), stored: (await idbListReferences()).length };
    })()`);
    check('se analiza la imagen propia: 3 columnas', added.n === 1 && added.cols === 3, JSON.stringify(added));
    check('queda con procedencia completa, miniatura y activa', added.prov && added.thumb && added.active && added.rendered, JSON.stringify(added));
    check('la URL peligrosa se descarta', added.url === '', JSON.stringify(added));
    check('solo se guardan números y miniatura (nunca la imagen)', added.size < 20000 && added.stored === 1, JSON.stringify(added));

    // Persistencia en IndexedDB v2
    await b.goto(APP_URL); await b.sleep(1100);
    await ev(`openArtDirectionModal()`); await b.sleep(1200);
    const re = await J(`(async () => ({
      user: document.querySelectorAll('#ad-ref-list [data-ad-ref^="ref_"]').length,
      db: await new Promise(r => { const q = indexedDB.open('atelier_modular_db'); q.onsuccess = () => { r(q.result.version + ':' + [...q.result.objectStoreNames].sort().join(',')); q.result.close(); }; })
    }))()`);
    check('la biblioteca propia sobrevive a recargar', re.user === 1, JSON.stringify(re));
    check('IndexedDB v2 añade el almacén references sin tocar kv ni projects', re.db === '2:kv,projects,references', re.db);

    // Importación: se descartan entradas inválidas o peligrosas
    const imp = await J(`(async () => {
      const payload = { kind: 'atelier-references', references: [
        { id: 'imp_ok', title: 'Importada', source: 'Fuente', license: 'cc', url: 'https://example.com', analysis: { columns: 2, density: 'airy', whitespace: 0.6 } },
        { id: 'imp_bad', title: '' },
        { id: 'imp_xss', title: '<img src=x onerror=alert(1)>', license: 'own', thumb: 'javascript:alert(1)', url: 'javascript:alert(1)' }
      ] };
      const f = new File([JSON.stringify(payload)], 'refs.json', { type: 'application/json' });
      await importAdReferences([f]);
      await new Promise(r => setTimeout(r, 500));
      return { ids: adResearch.user.map(r => r.id), xss: document.querySelectorAll('#ad-ref-list img[onerror], #ad-ref-list script').length, thumbBad: adResearch.user.some(r => r.thumb && !/^data:image/.test(r.thumb)), urlBad: adResearch.user.some(r => r.url && !/^https?:/.test(r.url)) };
    })()`);
    check('importar valida cada referencia y descarta las inválidas', imp.ids.includes('imp_ok') && !imp.ids.includes('imp_bad'), JSON.stringify(imp));
    check('lo importado no inyecta HTML ni URLs peligrosas', imp.xss === 0 && !imp.thumbBad && !imp.urlBad, JSON.stringify(imp));

    // Aplicar al editor con una referencia propia activa
    const own = await J(`adResearch.user.find(r => r.title.startsWith('portada')) && adResearch.user.find(r => r.title.startsWith('portada')).id`);
    await ev(`(() => { adResearch.selected = new Set([${JSON.stringify(own)}, 'cat_swiss_grid']); onAdReferenceSelectionChanged(); })()`);
    await b.sleep(600);
    await ev(`applySelectedArtDirectionToEditor()`);
    await b.sleep(2200);
    const applied = await J(`({ mag: magazineActive(), ids: state.artDirection && state.artDirection.referenceIds })`);
    check('al aplicar, el proyecto conserva los ids de las referencias', applied.mag && Array.isArray(applied.ids) && applied.ids.includes('cat_swiss_grid') && applied.ids.length === 2, JSON.stringify(applied));

    // Borrado
    const del = await J(`(async () => { await deleteAdReference(${JSON.stringify(own)}); await new Promise(r => setTimeout(r, 400)); return { left: adResearch.user.map(r => r.id), stored: (await idbListReferences()).map(r => r.id) }; })()`);
    check('borrar quita la referencia de la biblioteca y de IndexedDB', !del.left.includes(own) && !del.stored.includes(own), JSON.stringify(del));

    await ev(`openArtDirectionModal()`); await b.sleep(400);
    await b.screenshot(OUT + '/visual_research.png');
    check('sin errores de consola', b.errors().length === 0, JSON.stringify(b.errors()));
  } catch (e) { fail++; console.log('FALLO GENERAL', e.stack || e.message, JSON.stringify(b.errors())); }
  console.log(`\nRESULTADO: ${pass} ok, ${fail} fallos`);
  b.close();
})();
