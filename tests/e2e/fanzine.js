// Modo fanzine: 8 páginas A7 + reverso, edición, persistencia, deshacer, y exportación con la hoja ya impuesta.
const { launch, APP_URL, OUT } = require('./cdp.js');
const path = require('node:path');

let pass = 0, fail = 0;
const check = (n, c, x = '') => { (c ? pass++ : fail++); console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  → ' + x)); };

(async () => {
    const b = await launch({ width: 1600, height: 950 });
    const ev = (x) => b.evaluate(x);
    const J = async (x) => JSON.parse(await ev(`JSON.stringify(${x})`));
    const JA = async (x) => JSON.parse(await ev(`(async () => JSON.stringify(await (${x})))()`));

    try {
        await b.goto(APP_URL);
        check('carga sin errores', b.errors().length === 0, JSON.stringify(b.errors()));
        const a4Headline = await ev('state.modules.headline.text');
        const a4Left = await ev('state.left.modules.headline.text');

        // ---- Entrar al modo fanzine ----
        await ev('toggleZineMode()'); await b.sleep(1800);
        const s0 = await J(`({
            on: zineActive(), cur: state.zine.cur, fmt: state.paperFormat, view: state.viewMode,
            sheet: [document.getElementById('a4-sheet').offsetWidth, document.getElementById('a4-sheet').offsetHeight],
            mm: [PAPER_FORMATS.a7.wMm, PAPER_FORMATS.a7.hMm],
            cells: document.querySelectorAll('#editorial-grid .module-cell').length,
            strip: document.querySelectorAll('#zine-strip [data-zine-page]').length,
            stripVisible: !document.getElementById('zine-strip').classList.contains('hidden'),
            panels: state.zine.panels.map(p => p === null ? 'activo' : 'ok'),
            tpl: pageTemplate('right').name, baseline: state.baselineStep, margin: state.margin
        })`);
        check('el modo fanzine se activa en A7 (210×298 pt) y una sola página', s0.on && s0.fmt === 'a7' && s0.view === 'single' && s0.sheet[0] === 210 && s0.sheet[1] === 298, JSON.stringify(s0));
        check('la barra muestra las 8 páginas y el reverso', s0.strip === 9 && s0.stripVisible, JSON.stringify(s0));
        check('el panel activo vive en la raíz y los otros 8 en state.zine.panels', s0.panels.filter(p => p === 'ok').length === 8 && s0.panels[0] === 'activo', JSON.stringify(s0.panels));
        check('la portada usa la plantilla de portada con pocos módulos', /Portada/.test(s0.tpl) && s0.cells >= 3 && s0.cells <= 5, JSON.stringify(s0));
        check('ritmo y márgenes ajustados al tamaño A7', s0.baseline === 10 && s0.margin === 12, JSON.stringify(s0));
        await b.screenshot(path.join(OUT, 'fanzine_portada.png'));

        // ---- Cada panel tiene su propio texto, plantilla y fotos; el tema es uno solo ----
        const all = [];
        for (let i = 0; i < 9; i++) {
            await ev(`zineSelect(${i})`); await b.sleep(500);
            all.push(await J(`({
                i: state.zine.cur, fmt: state.paperFormat, w: document.getElementById('a4-sheet').offsetWidth,
                headline: state.modules.headline.text, tpl: pageTemplate('right').name,
                cells: document.querySelectorAll('#editorial-grid .module-cell').length,
                body: state.modules.body1.text.length, hero: state.modules.heroImg.bankId, sec: state.modules.secondaryImg.bankId,
                theme: bankImageOf(state.modules.heroImg) && bankImageOf(state.modules.heroImg).theme,
                overflow: [...document.querySelectorAll('#editorial-grid [data-fit-role]')].filter(el => { const box = el.parentElement; return el.scrollHeight > box.clientHeight + 2 && el.getAttribute('data-fit-role') === 'body-copy'; }).length
            })`));
        }
        check('9 paneles: 8 en A7 y el reverso en A4 apaisado (842 pt)', all.slice(0, 8).every(p => p.fmt === 'a7' && p.w === 210) && all[8].fmt === 'a4l' && all[8].w === 842, JSON.stringify(all.map(p => [p.fmt, p.w])));
        check('los 6 primeros titulares son distintos (un tema que se desarrolla)', new Set(all.slice(0, 6).map(p => p.headline)).size === 6, JSON.stringify(all.map(p => p.headline)));
        check('cada panel tiene su plantilla de rol (portada, interiores, contraportada)', /Portada/.test(all[0].tpl) && /Contraportada/.test(all[7].tpl) && /Cartel/.test(all[8].tpl) && new Set(all.slice(1, 7).map(p => p.tpl)).size === 2, JSON.stringify(all.map(p => p.tpl)));
        check('todos los paneles tienen módulos dibujados', all.every(p => p.cells >= 2), JSON.stringify(all.map(p => p.cells)));
        check('las fotos del banco acompañan al tema (la mayoría de la temática activa)', all.filter(p => p.theme === 'architecture').length >= 6, JSON.stringify(all.map(p => p.theme)));
        check('el texto de cuerpo cabe en su caja en todos los paneles', all.every(p => p.overflow === 0), JSON.stringify(all.map(p => p.overflow)));
        await ev('zineSelect(2)'); await b.sleep(500);
        await b.screenshot(path.join(OUT, 'fanzine_interior.png'));
        await ev('zineSelect(8)'); await b.sleep(700);
        await b.screenshot(path.join(OUT, 'fanzine_reverso.png'));
        await ev('zineSelect(0)'); await b.sleep(400);

        // ---- Edición: un cambio en un panel no toca a los demás ----
        await ev(`state.modules.headline.text = 'TITULAR EDITADO'; renderA4Page(); zineSelect(3)`); await b.sleep(400);
        check('editar la portada no cambia la página 4', (await ev('state.modules.headline.text')) !== 'TITULAR EDITADO');
        await ev('zineSelect(0)'); await b.sleep(400);
        check('la portada conserva su edición al volver', (await ev('state.modules.headline.text')) === 'TITULAR EDITADO');

        // ---- Familias de retícula: cada panel cambia a las plantillas de la familia ----
        for (const fam of ['vandegraaf', 'asymmetric_column', 'constructivist', 'brutalist', 'modular']) {
            await ev(`setGridFamily('${fam}')`); await b.sleep(500);
            const r = await J(`(() => { const out = []; for (const k of zinePageKeys()) { const t = pageTemplate(k); out.push([t.name, Object.keys(pageData(k).currentSlots).length, Object.keys(t.slots).length]); } return out; })()`);
            check(`familia ${fam}: los 9 paneles usan plantillas de fanzine con sus ranuras`, r.every(([n, a, c]) => n && a === c) && r.slice(0, 8).every(([n]) => !/Cartel|Manifiesto|Canon de Villard/.test(n)), JSON.stringify(r));
        }
        await ev('setGridFamily("constructivist")'); await b.sleep(600);
        await b.screenshot(path.join(OUT, 'fanzine_constructivista.png'));
        await ev('setGridFamily("modular")'); await b.sleep(400);

        // ---- Aleatorio y renovar textos afectan a todos los paneles ----
        const tpl0 = await J('zinePageKeys().map(k => pageData(k).currentTemplateIndex)');
        await ev('randomizeEditorialLayout()'); await b.sleep(500);
        const tpl1 = await J('zinePageKeys().map(k => pageData(k).currentTemplateIndex)');
        check('Aleatorio cambia la plantilla de (casi) todos los paneles', tpl0.filter((v, i) => v !== tpl1[i]).length >= 6, JSON.stringify([tpl0, tpl1]));
        const heads0 = await J('zinePageKeys().map(k => pageData(k).modules.headline.text)');
        await ev('shuffleLoremText()'); await b.sleep(1500);
        const heads1 = await J('zinePageKeys().map(k => pageData(k).modules.headline.text)');
        check('Renovar textos cambia el orden de titulares en los paneles', heads0.some((h, i) => h !== heads1[i]) && new Set(heads1.slice(0, 6)).size === 6, JSON.stringify([heads0, heads1]));
        await ev(`switchEditorialTheme('music', true)`); await b.sleep(2500);
        const music = await J(`({ heads: zinePageKeys().map(k => pageData(k).modules.headline.text), themes: zinePageKeys().flatMap(k => ['heroImg', 'secondaryImg'].map(p => bankImageOf(pageData(k).modules[p]) && bankImageOf(pageData(k).modules[p]).theme)) })`);
        check('cambiar de temática cambia los textos y las fotos de los 9 paneles', music.heads.every(h => h) && music.themes.filter(t => t === 'music').length >= 14, JSON.stringify(music.themes));

        // ---- Persistencia ----
        await ev('zineSelect(5)'); await b.sleep(400);
        await ev('flushSave()');
        const size = await ev('localStorage.getItem(STORAGE_KEY).length');
        check('el documento guardado cabe cómodamente en el almacenamiento local (< 2,5 MB)', size < 2.5 * 1024 * 1024, String(size));
        const before = await J(`({ cur: state.zine.cur, heads: zinePageKeys().map(k => pageData(k).modules.headline.text), heroes: zinePageKeys().map(k => pageData(k).modules.heroImg.bankId) })`);
        await b.goto(APP_URL); await b.sleep(2500);
        const after = await J(`({ on: zineActive(), cur: state.zine && state.zine.cur, fmt: state.paperFormat, heads: zineActive() ? zinePageKeys().map(k => pageData(k).modules.headline.text) : [], heroes: zineActive() ? zinePageKeys().map(k => pageData(k).modules.heroImg.bankId) : [], urls: zineActive() ? zinePageKeys().map(k => (pageData(k).modules.heroImg.url || '').length > 1000) : [] })`);
        check('al recargar vuelve el modo fanzine en la misma página', after.on && after.cur === 5 && after.fmt === 'a7', JSON.stringify(after));
        check('al recargar se conservan los textos y las fotos de todos los paneles', JSON.stringify(after.heads) === JSON.stringify(before.heads) && JSON.stringify(after.heroes) === JSON.stringify(before.heroes), JSON.stringify([before.heads, after.heads]));
        check('las fotos guardadas solo por identificador se recuperan con sus píxeles', after.urls.every(Boolean), JSON.stringify(after.urls));

        // ---- Deshacer / rehacer ----
        await ev('zineSelect(1)'); await b.sleep(300);
        await ev(`state.modules.headline.text = 'CAMBIO DESHACER'; renderA4Page(); saveStateToLocalStorage(); flushSave()`);
        await ev('undo()'); await b.sleep(900);
        check('deshacer revierte la edición de un panel', (await ev('state.modules.headline.text')) !== 'CAMBIO DESHACER');
        await ev('redo()'); await b.sleep(700);
        check('rehacer la recupera', (await ev('state.modules.headline.text')) === 'CAMBIO DESHACER');

        // ---- Exportación PDF: hoja impuesta ----
        const pdf = await JA(`(async () => {
            const keep = state.zine.cur;
            const r = await buildPdfBytes({ bleedMm: 3, marks: true, color: 'cmyk' }, { guides: true, poster: true, rotateBack: false });
            const doc = await PDFLib.PDFDocument.load(r.bytes);
            const pages = doc.getPages();
            const dec = (page) => { const refs = page.node.Contents(); const arr = refs.asArray ? refs.asArray() : [refs]; let out = ''; for (const ref of arr) { const stream = doc.context.lookup(ref); out += new TextDecoder('latin1').decode(PDFLib.decodePDFRawStream(stream).decode()); } return out; };
            const first = dec(pages[0]);
            const cms = [...first.matchAll(/(-?[\\d.]+) (-?[\\d.]+) (-?[\\d.]+) (-?[\\d.]+) (-?[\\d.]+) (-?[\\d.]+) cm/g)].map(m => m.slice(1, 7).map(Number));
            const k = (297 * 72 / 25.4) / 4 / 210; // escala de un panel A7 sobre la hoja
            const near = (v, t) => Math.abs(v - t) < 0.0006;
            const rotated = cms.filter(c => near(c[0], -k) && near(c[3], -(210 * 72 / 25.4) / 2 / 298) && c[1] === 0 && c[2] === 0).length;
            const upright = cms.filter(c => near(c[0], k) && near(c[3], (210 * 72 / 25.4) / 2 / 298) && c[1] === 0 && c[2] === 0).length;
            return {
                n: pages.length, sizes: pages.map(p => [Math.round(p.getWidth() * 25.4 / 72 * 10) / 10, Math.round(p.getHeight() * 25.4 / 72 * 10) / 10]),
                trim: pages[0].getTrimBox(), rotated, upright, failed: r.ctx.failedImages, warnings: [...r.ctx.warnings], back: keep === state.zine.cur,
                dashed: /\\[2 3\\] 0 d/.test(first) || /\\[2 3\\]/.test(first), cmykOps: /\\bk\\b/.test(first)
            };
        })()`);
        check('PDF del fanzine: 2 páginas (cara 1 y reverso) del mismo tamaño', pdf.n === 2 && pdf.sizes[0][0] === pdf.sizes[1][0] && pdf.sizes[0][1] === pdf.sizes[1][1], JSON.stringify(pdf));
        check('el tamaño de corte es la hoja A4 apaisada (297 × 210 mm)', Math.abs(pdf.trim.width - 297 * 72 / 25.4) < 0.5 && Math.abs(pdf.trim.height - 210 * 72 / 25.4) < 0.5, JSON.stringify(pdf.trim));
        check('cuatro paneles van girados 180° y cuatro del derecho', pdf.rotated === 4 && pdf.upright === 4, JSON.stringify({ r: pdf.rotated, u: pdf.upright }));
        check('el PDF no omite fotos ni sustituye tipografías, y el editor vuelve al panel que tenía abierto', pdf.failed === 0 && pdf.warnings.length === 0 && pdf.back, JSON.stringify(pdf));

        const pdf1 = await JA(`(async () => { const r = await buildPdfBytes({}, { guides: false, poster: false, rotateBack: false }); const doc = await PDFLib.PDFDocument.load(r.bytes); return { n: doc.getPageCount(), cur: state.zine.cur }; })()`);
        check('sin reverso el PDF tiene una sola página', pdf1.n === 1 && pdf1.cur === 1, JSON.stringify(pdf1));

        // ---- Exportación PNG: hoja de 3508×2480 (300 DPI) y reverso ----
        const png = JSON.parse(await ev(`(async () => {
            const files = []; const o = downloadBlob;
            downloadBlob = (blob, name) => { files.push([name, blob.size]); };
            await exportPageAsPNG();
            downloadBlob = o;
            return JSON.stringify({ files, cur: state.zine.cur });
        })()`));
        check('PNG del fanzine: cara 1 y reverso, el editor sigue en su panel', png.files.length === 2 && /cara1/.test(png.files[0][0]) && /reverso/.test(png.files[1][0]) && png.files.every(f => f[1] > 150000) && png.cur === 1, JSON.stringify(png));
        const dims = await ev(`(async () => { const W = Math.round(297 / 25.4 * EXPORT_DPI), H = Math.round(210 / 25.4 * EXPORT_DPI); return [W, H]; })()`);
        check('la hoja PNG mide 3508 × 2480 px', dims[0] === 3508 && dims[1] === 2480, JSON.stringify(dims));

        // ---- Vista de la hoja completa y modo presentación ----
        await ev('zineToggleSheetView()');
        for (let i = 0; i < 80 && (await ev('zineSheetView.busy || !document.getElementById("zine-sheet-canvas")')); i++) await b.sleep(250);
        const view = await J(`(() => { const c = document.getElementById('zine-sheet-canvas'); const g = c.getContext('2d'); const px = g.getImageData(0, 0, c.width, c.height).data; let ink = 0; for (let i = 0; i < px.length; i += 4 * 97) if (px[i] < 120) ink++; return { w: c.width, h: c.height, ink, open: zineSheetView.open, cur: state.zine.cur, label: document.getElementById('zine-sheet-label').textContent }; })()`);
        check('«Ver hoja» dibuja la hoja A4 apaisada con las 8 páginas (orden de lectura)', view.open && view.w === 1900 && view.h === 1343 && view.ink > 300 && /lectura/.test(view.label), JSON.stringify(view));
        check('dibujar la hoja no mueve el panel en edición', view.cur === 1);
        await ev('zineToggleSheetOrder()');
        for (let i = 0; i < 80 && (await ev('zineSheetView.busy')); i++) await b.sleep(250);
        check('se puede alternar al montaje de impresión', /imprime/.test(await ev("document.getElementById('zine-sheet-label').textContent")));
        await ev('zineCloseSheetView()');
        check('cerrar la vista la quita', (await ev("!document.getElementById('zine-sheet-view')")) === true);
        await ev('setPresentationUI(true)');
        for (let i = 0; i < 80 && (await ev('zineSheetView.busy || !document.getElementById("zine-sheet-canvas")')); i++) await b.sleep(250);
        check('en presentación el fanzine muestra la hoja completa', (await ev("zineSheetView.open && !!document.getElementById('zine-sheet-canvas') && present.active")) === true);
        await ev('changePresentDesign()');
        for (let i = 0; i < 80 && (await ev('zineSheetView.busy')); i++) await b.sleep(250);
        check('Espacio cambia el diseño y vuelve a dibujar la hoja', (await ev('zineSheetView.open')) === true && (await ev('state.zine.cur')) === 1);
        await ev('setPresentationUI(false)');
        check('al salir de la presentación se cierra la vista', (await ev("!document.getElementById('zine-sheet-view')")) === true);

        // ---- Diálogo PDF en modo fanzine ----
        await ev('openPdfDialog()'); await b.sleep(300);
        const dlg = await J(`({ zineBlock: !document.getElementById('pdf-zine-block').classList.contains('hidden'), summary: document.getElementById('pdf-summary').innerText })`);
        check('el diálogo de PDF muestra las opciones del fanzine y el resumen de la hoja', dlg.zineBlock && /297 × 210/.test(dlg.summary) && /girada 180/.test(dlg.summary), JSON.stringify(dlg));
        await b.screenshot(path.join(OUT, 'fanzine_dialogo_pdf.png'));
        await ev('closePdfDialog()');

        // ---- Controles incompatibles ----
        await ev(`setPaperFormat('a4')`); await b.sleep(200);
        check('en el modo fanzine no se puede cambiar el formato', (await ev('state.paperFormat')) !== 'a4');
        await ev(`toggleSpreadView()`); await b.sleep(200);
        check('ni pasar a doble pliego', (await ev('state.viewMode')) === 'single');

        // ---- Salir: el documento A4 se recupera tal como estaba ----
        await ev('toggleZineMode()'); await b.sleep(1500);
        const out = await J(`({ on: zineActive(), fmt: state.paperFormat, step: state.baselineStep, margin: state.margin, headline: state.modules.headline.text, left: state.left.modules.headline.text, sheet: document.getElementById('a4-sheet').offsetWidth, cells: document.querySelectorAll('#editorial-grid .module-cell').length })`);
        check('al salir vuelve el A4 con sus ajustes', !out.on && out.fmt === 'a4' && out.step === 18 && out.margin === 22 && out.sheet === 595, JSON.stringify(out));
        check('…y con su contenido original', out.headline === a4Headline && out.left === a4Left && out.cells === 8, JSON.stringify({ out, a4Headline }));
        await ev('undo()'); await b.sleep(1200);
        check('deshacer la salida vuelve al fanzine', (await ev('zineActive()')) === true && (await ev('state.paperFormat')) === 'a7');
        await ev('toggleZineMode()'); await b.sleep(800);

        const errs = b.errors().filter(e => !e.includes('blob:null'));
        check('sin errores de consola', errs.length === 0, JSON.stringify(errs));
    } catch (e) { fail++; console.log('FALLO GENERAL', e.stack || e.message, JSON.stringify(b.errors())); }
    console.log(`\nRESULTADO: ${pass} ok, ${fail} fallos`);
    b.close();
})();
