const { launch, APP_URL, OUT } = require('./cdp.js');
let pass = 0, fail = 0;
const check = (n, c, x = '') => { (c ? pass++ : fail++); console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  → ' + x)); };
(async () => {
  const b = await launch({ width: 1600, height: 900 });
  const ev = (x) => b.evaluate(x);
  try {
    await b.goto(APP_URL);
    await ev(`document.fonts.ready.then(() => new Promise(r => setTimeout(r, 1500)))`);
    check('carga sin errores', b.errors().length === 0, JSON.stringify(b.errors()));

    // pdf.js dentro de la página (para leer el PDF como lo haría un lector externo)
    await ev(`new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js'; s.onload = res; s.onerror = () => rej(new Error('pdf.js')); document.head.appendChild(s); })`);
    await ev(`(async () => { const w = await (await fetch('https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js')).text(); pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([w], { type: 'text/javascript' })); return 1; })()`);

    const inspect = async (label) => JSON.parse(await ev(`(async () => {
      const t0 = performance.now(); const r = await buildPdfBytes(); const ms = Math.round(performance.now() - t0);
      const doc = await pdfjsLib.getDocument({ data: r.bytes.slice() }).promise;
      const pages = [];
      for (let i = 1; i <= doc.numPages; i++) {
        const p = await doc.getPage(i); const vp = p.getViewport({ scale: 1 }); const tc = await p.getTextContent();
        const ops = await p.getOperatorList(); const imgOps = ops.fnArray.filter(f => f === pdfjsLib.OPS.paintImageXObject || f === pdfjsLib.OPS.paintJpegXObject).length;
        pages.push({ w: Math.round(vp.width), h: Math.round(vp.height), text: tc.items.map(it => it.str).join(' ').replace(/\\s+/g, ' '), items: tc.items.length, images: imgOps });
      }
      const fontSet = new Set();
      for (let i = 1; i <= doc.numPages; i++) {
        const p = await doc.getPage(i); const tc = await p.getTextContent(); await p.getOperatorList();
        for (const key of Object.keys(tc.styles)) { try { const f = p.commonObjs.get(key); if (f && f.name) fontSet.add(f.name.split('+').pop()); } catch (e) {} }
      }
      const fonts = [...fontSet];
      const meta = await doc.getMetadata();
      return JSON.stringify({ ms, size: r.bytes.length, n: doc.numPages, pages, fonts, title: meta.info.Title, warnings: [...r.ctx.warnings] });
    })()`));

    // ---- Página simple ----
    const s = await inspect('single');
    console.log('  fuentes:', s.fonts.join(', '), '| ' + s.size + ' bytes | ' + s.ms + ' ms');
    check('simple: 1 página A4 (595×842 pt)', s.n === 1 && s.pages[0].w === 595 && s.pages[0].h === 842, JSON.stringify(s.pages.map(p => [p.w, p.h])));
    check('texto real extraíble: titular, bajada y cuerpo', /arquitectura/i.test(s.pages[0].text) && /recorrido/i.test(s.pages[0].text) && /estructuración/.test(s.pages[0].text), s.pages[0].text.slice(0, 200));
    check('el texto conserva acentos y signos (ñ, ó, «»)', /diseño|diseñ/.test(s.pages[0].text.replace(/-\s/g, '')) && s.pages[0].text.includes('«'), s.pages[0].text.slice(0, 400));
    check('2 imágenes en la página', s.pages[0].images === 2, String(s.pages[0].images));
    check('tipografías incrustadas (no solo Helvetica)', s.fonts.some(f => /Cormorant/.test(f)) && s.fonts.some(f => /Inter/.test(f)) && s.fonts.some(f => /JetBrains/.test(f)), s.fonts.join(','));
    check('sin tipografías sustituidas', s.warnings.length === 0, s.warnings.join(','));
    check('metadatos con título', /Atelier Modular/.test(s.title || ''), s.title);
    check('fichero razonable (< 2 MB)', s.size < 2 * 1024 * 1024, String(s.size));

    // ---- Doble pliego ----
    await ev(`toggleSpreadView()`); await b.sleep(1200);
    const sp = await inspect('spread');
    check('pliego: 2 páginas A4, izquierda y derecha', sp.n === 2 && sp.pages.every(p => p.w === 595 && p.h === 842), JSON.stringify(sp.pages.map(p => [p.w, p.h])));
    check('pliego: cada página tiene su propio texto', sp.pages[0].text !== sp.pages[1].text && /geometr/i.test(sp.pages[0].text) && /arquitectura/i.test(sp.pages[1].text), sp.pages.map(p => p.text.slice(0, 60)).join(' || '));
    check('pliego: 4 imágenes en total', sp.pages[0].images + sp.pages[1].images === 4, JSON.stringify(sp.pages.map(p => p.images)));
    await ev(`toggleSpreadView()`);

    // ---- Estilos variados ----
    for (const [label, js] of [['híbrido', "document.getElementById('select-font-pair').value='hybrid_max'; applyTypographySettings();"], ['serif clásico', "document.getElementById('select-font-pair').value='classic'; applyTypographySettings();"], ['brutalismo', "document.getElementById('select-font-pair').value='brutalist'; applyTypographySettings();"], ['constructivista', "document.getElementById('select-font-pair').value='highcontrast'; applyTypographySettings(); setGridFamily('constructivist');"], ['alta costura', "setGridFamily('modular'); document.getElementById('select-font-pair').value='editorial'; applyTypographySettings();"]]) {
      await ev(js); await b.sleep(1300);
      const r = await inspect(label);
      check('estilo ' + label + ': genera PDF con texto y sin sustituciones', r.n === 1 && r.pages[0].items > 20 && r.warnings.length === 0 && /arquitectura|ARQUITECTURA/.test(r.pages[0].text), JSON.stringify({ items: r.pages[0].items, w: r.warnings, fonts: r.fonts }));
    }

    // ---- Formatos ----
    await ev(`setGridFamily('modular'); document.getElementById('select-font-pair').value='highcontrast'; applyTypographySettings();`);
    for (const [fmt, w, h] of [['a3', 842, 1191], ['square', 595, 595], ['letter', 612, 792]]) {
      await ev(`setPaperFormat('${fmt}')`); await b.sleep(900);
      const r = await inspect(fmt);
      check('formato ' + fmt + ': página ' + w + '×' + h, r.pages[0].w === w && r.pages[0].h === h, JSON.stringify(r.pages.map(p => [p.w, p.h])));
    }
    await ev(`setPaperFormat('a4')`); await b.sleep(600);

    // ---- Botón y descarga ----
    const dl = JSON.parse(await ev(`(async () => { let cap = null, name = null; const o = downloadBlob; downloadBlob = (blob, n) => { cap = blob; name = n; }; await exportPDF(); downloadBlob = o; return JSON.stringify({ type: cap && cap.type, size: cap && cap.size, name, toast: document.getElementById('toast-msg').innerText, exporting }); })()`));
    check('exportPDF descarga un .pdf con aviso', dl.type === 'application/pdf' && /\.pdf$/.test(dl.name) && dl.toast.includes('PDF vectorial') && dl.exporting === false, JSON.stringify(dl));

    // ---- Edición reflejada: texto cambiado aparece en el PDF; el estado no se altera ----
    const before = await ev(`JSON.stringify(buildPayload())`);
    await ev(`state.modules.headline.text = 'Texto único de prueba ñandú'; renderA4Page();`); await b.sleep(1200);
    const ed = await inspect('edit');
    check('el texto editado llega al PDF', /ñandú|ÑANDÚ/i.test(ed.pages[0].text), ed.pages[0].text.slice(0, 200));
    const after = await ev(`JSON.stringify(buildPayload())`);
    check('exportar no modifica el documento', (await ev(`(() => { const a = JSON.parse(${JSON.stringify(before)}); const b = JSON.parse(${JSON.stringify(after)}); return a.modules.body1.text === b.modules.body1.text && a.currentSlots.heroImg.c === b.currentSlots.heroImg.c; })()`)) === true);
    check('los giros de los módulos se restauran tras exportar', await ev(`(() => { setGridFamily('constructivist'); return true; })()`) && (await (async () => { await b.sleep(900); const r0 = await ev(`[...document.querySelectorAll('#editorial-grid .module-cell')].filter(c => c.style.rotate).length`); await inspect('c'); const r1 = await ev(`[...document.querySelectorAll('#editorial-grid .module-cell')].filter(c => c.style.rotate).length`); return r0 > 0 && r0 === r1; })()));

    const errs = b.errors().filter(e => !e.includes('blob:null')); // el worker de pdf.js del propio test
    check('sin errores de consola', errs.length === 0, JSON.stringify(errs));
  } catch (e) { fail++; console.log('FALLO GENERAL', e.stack || e.message, JSON.stringify(b.errors())); }
  console.log(`\nRESULTADO: ${pass} ok, ${fail} fallos`);
  b.close();
})();
