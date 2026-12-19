// Pruebas integrales de las correcciones (bugs, optimizaciones), mejoras UX, compare A/B,
// encuadre/colores/visibilidad por bloque, marcas de sangrado y modo revista multipágina.
const { launch, APP_URL } = require('./cdp.js');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

let pass = 0, fail = 0;
const check = (name, cond, extra = '') => { (cond ? pass++ : fail++); console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  → ' + extra)); };

(async () => {
    const b = await launch({ width: 1500, height: 950 });
    const ev = (x) => b.evaluate(x);
    const J = async (x) => JSON.parse(await ev(`JSON.stringify(${x})`));
    const JA = async (x) => JSON.parse(await ev(`(async () => JSON.stringify(await (${x})))()`));
    const clickAt = async (x, y) => {
        await b.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
        await b.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    };
    try {
        await b.goto(APP_URL);
        check('arranque sin errores', b.errors().length === 0, JSON.stringify(b.errors()));

        // 1. Medición de línea base con caracteres iniciales 'a', 'd', '0' (regresión del regex /[^\s\u00a000ad]/)
        const baseCheck = await J(`(() => {
            state.modules.body1.text = 'da0 ad00 dado abre con contenido suficiente para medir.';
            state.snapToBaseline = true; state.showBaselineSubgrid = true;
            renderA4Page();
            const q = measureQuality(['right']);
            const b = q.blocks.find(x => x.key === 'body1');
            const node = document.querySelector('#editorial-grid [data-mod-key="body1"] [data-fit-role="body-copy"]').lastChild;
            const rect = node && node.nodeType === 3 ? node.parentElement.getBoundingClientRect() : null;
            return { lines: b ? b.lines : 0, baselineTotal: b && b.baseline ? b.baseline.total : 0, rectOk: !!rect };
        })()`);
        check('medición de calidad detecta líneas que empiezan por d/a/0', baseCheck.lines > 0 && baseCheck.baselineTotal > 0, JSON.stringify(baseCheck));

        // 2. Edición en línea de todos los campos de texto restantes
        const edited = await J(`(() => {
            const blur = (sel, val) => { const el = document.querySelector(sel); el.innerText = val; el.onblur(); };
            blur('#editorial-grid [data-mod-key="masthead"] h2', 'NUEVA CABECERA');
            blur('#editorial-grid [data-mod-key="deck"] [data-fit-role="deck-kicker"]', 'CRÓNICA');
            blur('#editorial-grid [data-mod-key="quote"] cite', 'AUTORA TEST');
            blur('#editorial-grid [data-mod-key="colophon"] div[contenteditable]', 'COLOFÓN TEST');
            blur('#editorial-grid [data-mod-key="heroImg"] div[contenteditable]', 'PIE DE FOTO TEST');
            return {
                pub: state.modules.masthead.pub, kicker: state.modules.deck.kicker,
                author: state.modules.quote.author, ctitle: state.modules.colophon.title,
                cap: state.modules.heroImg.caption
            };
        })()`);
        check('edición en línea actualiza masthead, kicker, author, colophon y caption',
            edited.pub === 'NUEVA CABECERA' && edited.kicker === 'CRÓNICA' && edited.author === 'AUTORA TEST'
            && edited.ctitle === 'COLOFÓN TEST' && edited.cap === 'PIE DE FOTO TEST', JSON.stringify(edited));

        // 3. Un clic selecciona foto sin disparar el selector de archivos; encuadre (crop) + colores + papel personalizado + visibilidad
        const heroBox = await J(`(() => { const r = document.querySelector('#editorial-grid [data-mod-key="heroImg"] .img-frame').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
        await ev('window.__uploads = 0; document.getElementById("global-image-input").click = () => { window.__uploads++; };');
        await clickAt(heroBox.x, heroBox.y);
        await b.sleep(150);
        const selPhoto = await J(`({ uploads: window.__uploads, sel: selectedTarget() && selectedTarget().key, cropShown: !document.getElementById('photo-crop-controls').classList.contains('hidden') })`);
        check('un clic en la foto la selecciona y muestra encuadre sin abrir subida', selPhoto.uploads === 0 && selPhoto.sel === 'heroImg' && selPhoto.cropShown, JSON.stringify(selPhoto));

        await ev(`setBlockCrop('x', 20); setBlockCrop('y', 80); setBlockCrop('zoom', 1.6);`);
        await b.sleep(150);
        const cropDom = await J(`(() => {
            const img = document.querySelector('#editorial-grid [data-mod-key="heroImg"] img');
            return { x: state.modules.heroImg.crop.x, zoom: state.modules.heroImg.crop.zoom, fx: img.dataset.focalX, dz: img.dataset.zoom, st: img.getAttribute('style') };
        })()`);
        check('encuadre actualiza modelo, atributos de horneado y CSS transform', cropDom.x === 20 && cropDom.zoom === 1.6 && cropDom.fx === '0.2' && cropDom.dz === '1.6' && /scale\(1\.6\)/.test(cropDom.st), JSON.stringify(cropDom));

        // Color de bloque y papel personalizado
        await ev(`selectModule('right', 'headline'); applyBlockColorPreset('invert'); setCustomPaperColor('#eae3d2');`);
        await b.sleep(150);
        const colors = await J(`(() => {
            const hCell = document.querySelector('#editorial-grid [data-mod-key="headline"]');
            return { customPaper: state.customPaperBg, sheetBg: getComputedStyle(document.getElementById('a4-sheet')).backgroundColor, modBg: hCell.style.getPropertyValue('--mod-bg'), cellBg: getComputedStyle(hCell).backgroundColor, hTag: hCell.getAttribute('data-custom') };
        })()`);
        check('color de bloque invertido y papel personalizado aplicados', colors.customPaper === '#eae3d2' && colors.modBg === '#18181b' && colors.cellBg === 'rgb(24, 24, 27)' && colors.hTag === '1', JSON.stringify(colors));

        // Ocultar / mostrar módulo y vista de sangrado
        const visBefore = await ev(`document.querySelectorAll('#editorial-grid .module-cell').length`);
        await ev(`toggleModuleVisibility('quote', 'right');`);
        await b.sleep(150);
        const visAfterHide = await ev(`document.querySelectorAll('#editorial-grid .module-cell').length`);
        await ev(`toggleModuleVisibility('quote', 'right');`);
        await b.sleep(150);
        const visAfterShow = await ev(`document.querySelectorAll('#editorial-grid .module-cell').length`);
        check('ocultar y volver a mostrar un módulo opcional funciona', visBefore === 8 && visAfterHide === 7 && visAfterShow === 8, JSON.stringify({ visBefore, visAfterHide, visAfterShow }));

        await ev(`setBleedPreview(3)`);
        const bleedOn = await J(`({ cls: !document.getElementById('bleed-marks-overlay').classList.contains('hidden'), txt: document.getElementById('bleed-marks-overlay').textContent })`);
        check('vista previa de sangrado muestra marcas y texto de 3 mm', bleedOn.cls && /SANGRADO 3 MM/.test(bleedOn.txt), JSON.stringify(bleedOn));

        // Exportaciones con crop, color de bloque y marcas de sangrado excluidas
        const expCheck = await JA(`(async () => {
            const png = await captureStageCanvas(1);
            const pdf = await buildPdfBytes({ bleedMm: 3, marks: true, color: 'rgb' });
            return { pw: png.canvas.width, ph: png.canvas.height, pdfPages: pdf.pages, failed: pdf.ctx.failedImages };
        })()`);
        check('PNG y PDF con encuadre y bloque coloreado exportan sin fallos', expCheck.pw > 0 && expCheck.pdfPages === 1 && expCheck.failed === 0, JSON.stringify(expCheck));
        await ev(`setBleedPreview(0)`);

        // 4. Comparación A/B
        const abRes = await J(`(() => {
            const origHead = state.modules.headline.text;
            abToggleOrCapture();
            state.modules.headline.text = 'VERSION B TITULAR';
            renderA4Page();
            const inB = state.modules.headline.text;
            abToggleOrCapture();
            const backToA = state.modules.headline.text;
            abToggleOrCapture();
            const backToB = state.modules.headline.text;
            abClear();
            return { origHead, inB, backToA, backToB };
        })()`);
        check('comparación A/B alterna entre versión A y versión B', abRes.backToA === abRes.origHead && abRes.backToB === 'VERSION B TITULAR', JSON.stringify(abRes));

        // 5. Optimización localStorage: fotos del banco se guardan sin data: URL
        await ev(`flushSave()`);
        const storageInfo = await J(`(() => {
            const raw = JSON.parse(localStorage.getItem(STORAGE_KEY));
            return { heroBank: raw.modules.heroImg.bankId, heroUrl: raw.modules.heroImg.url, leftUrl: raw.left.modules.heroImg.url, bytes: localStorage.getItem(STORAGE_KEY).length };
        })()`);
        check('localStorage omite URL base64 redundante en fotos del banco', !!storageInfo.heroBank && storageInfo.heroUrl === undefined && storageInfo.leftUrl === undefined && storageInfo.bytes < 60000, JSON.stringify(storageInfo));

        // 6. Doble pliego: informe tipográfico sin duplicación y @media print = 2 páginas
        await ev(`toggleSpreadView();`);
        await b.sleep(600);
        const rep = await JA(`(async () => {
            const sheets = await collectReportSheets();
            const qAll = measureQuality();
            const sumLines = sheets.reduce((s, x) => s + (x.quality.totals ? x.quality.totals.lines : 0), 0);
            return { sheets: sheets.length, sumLines, totalLines: qAll.totals.lines };
        })()`);
        check('informe de doble pliego no duplica líneas entre hojas', rep.sheets === 2 && rep.sumLines === rep.totalLines && rep.totalLines > 0, JSON.stringify(rep));

        await b.send('Emulation.setEmulatedMedia', { media: 'print' });
        await b.sleep(300);
        const spreadPrint = await b.send('Page.printToPDF', { preferCSSPageSize: true, printBackground: true });
        const spreadPages = (Buffer.from(spreadPrint.data, 'base64').toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
        await b.send('Emulation.setEmulatedMedia', { media: 'screen' });
        check('@media print en doble pliego imprime exactamente 2 páginas', spreadPages === 2, 'páginas: ' + spreadPages);

        // 7. Persistencia del acabado en presentación al recargar
        await ev(`setPresentationUI(true); cyclePresentTexture(); setPresentationUI(false);`);
        await b.goto(APP_URL);
        const texAfter = await ev(`present.textureMode`);
        check('acabado de presentación persiste tras recargar', texAfter === 'newsprint', texAfter);
        await ev(`localStorage.removeItem(PRESENT_TEXTURE_KEY)`);

        // 8. Modo revista multipágina: entrar (4p) -> ampliar (8p) -> editar interior -> recargar -> PDF lectura & caballete -> salir
        await ev(`enterMagazine(4);`);
        await b.sleep(600);
        await ev(`setMagazinePageCount(8);`);
        await b.sleep(800);
        await ev(`magazineSelectSpread(2);`); // páginas 4-5 (índices 3 y 4)
        await b.sleep(400);
        await ev(`state.left.modules.headline.text = 'TITULAR PÁG 4 REVISTA'; renderA4Page(); saveStateToLocalStorage(); flushSave();`);
        const magBefore = await J(`({ on: magazineActive(), count: state.magazine.count, spread: state.magazine.spread, leftHead: state.left.modules.headline.text, keys: Object.keys(state.magazine.pages).length })`);
        await b.goto(APP_URL);
        const magAfter = await J(`({ on: magazineActive(), count: state.magazine && state.magazine.count, spread: state.magazine && state.magazine.spread, leftHead: state.left.modules.headline.text, hasImg: (state.modules.heroImg.url || '').length > 1000 })`);
        check('revista 8 pág. conserva pliego y ediciones tras recargar', magBefore.count === 8 && magAfter.on && magAfter.count === 8 && magAfter.spread === 2 && magAfter.leftHead === 'TITULAR PÁG 4 REVISTA' && magAfter.hasImg, JSON.stringify({ magBefore, magAfter }));

        const magPdfs = await JA(`(async () => {
            const readRes = await buildPdfBytes({ bleedMm: 0, marks: false, color: 'rgb' }, null, { order: 'reading', foldMarks: true });
            const readDoc = await PDFLib.PDFDocument.load(readRes.bytes);
            const bookRes = await buildPdfBytes({ bleedMm: 3, marks: true, color: 'cmyk' }, null, { order: 'booklet', foldMarks: true });
            const bookDoc = await PDFLib.PDFDocument.load(bookRes.bytes);
            const p0 = bookDoc.getPages()[0].getTrimBox();
            return { readPages: readDoc.getPageCount(), bookPages: bookDoc.getPageCount(), bookTrimW: Math.round(p0.width), bookTrimH: Math.round(p0.height), curSpread: state.magazine.spread, fail: readRes.ctx.failedImages + bookRes.ctx.failedImages };
        })()`);
        check('revista PDF lectura (8 pág.) y caballete (4 pliegos × 2 ancho) sin fallos',
            magPdfs.readPages === 8 && magPdfs.bookPages === 4 && Math.abs(magPdfs.bookTrimW - 1191) <= 2 && magPdfs.curSpread === 2 && magPdfs.fail === 0, JSON.stringify(magPdfs));

        await ev(`exitMagazine()`);
        const postExit = await J(`({ mag: magazineActive(), customPaper: state.customPaperBg })`);
        check('salir de modo revista restaura documento normal', !postExit.mag && postExit.customPaper === '#eae3d2', JSON.stringify(postExit));

        // 9. Carteles y botones en hoja A7 (fanzine) escalan al tamaño de pantalla y pies de foto/metadatos escalan al formato
        await ev(`zineEnter();`);
        await b.sleep(600);
        const a7Ui = await J(`(() => {
            const hero = document.querySelector('#editorial-grid [data-mod-key="heroImg"]');
            hero.classList.add('is-editing', 'is-selected');
            const h = (sel) => Math.round(hero.querySelector(sel).getBoundingClientRect().height * 10) / 10;
            const capFs = parseFloat(getComputedStyle(hero.querySelector('div[contenteditable]')).fontSize);
            const pubFs = parseFloat(getComputedStyle(document.querySelector('#editorial-grid [data-mod-key="masthead"] h2')).fontSize);
            return { scale: view.scale, tag: h('.module-tag'), grip: h('.module-grip'), lock: h('.lock-btn-overlay'), cam: h('.img-upload-btn'), capFs, pubFs };
        })()`);
        check('carteles y controles en A7 mantienen tamaño compacto en pantalla',
            a7Ui.scale > 1.8 && a7Ui.tag <= 26 && a7Ui.grip <= 26 && a7Ui.lock <= 26 && a7Ui.cam <= 26, JSON.stringify(a7Ui));
        check('pies de foto y cabecera reducen cuerpo en formato A7',
            a7Ui.capFs <= 6 && a7Ui.pubFs <= 11, JSON.stringify(a7Ui));
        await ev(`zineExit();`);
        await b.sleep(400);
        const a4Meta = await J(`({ capFs: parseFloat(getComputedStyle(document.querySelector('#editorial-grid [data-mod-key="heroImg"] div[contenteditable]')).fontSize), pubFs: parseFloat(getComputedStyle(document.querySelector('#editorial-grid [data-mod-key="masthead"] h2')).fontSize) })`);
        check('pies de foto y cabecera recuperan 7.5pt / 16pt en A4',
            Math.abs(a4Meta.capFs - 7.5) < 0.05 && Math.abs(a4Meta.pubFs - 16) < 0.05, JSON.stringify(a4Meta));

        // 10. Las 7 opciones de alineación y justificado (global, por bloque y persistencia)
        const expectedCss = {
            left: ['left', 'left'],
            center: ['center', 'center'],
            right: ['right', 'right'],
            justify: ['justify', 'left'],
            'justify-center': ['justify', 'center'],
            'justify-right': ['justify', 'right'],
            'justify-all': ['justify', 'justify']
        };
        const alignRes = await J(`(() => {
            clearSelection();
            const out = {};
            for (const mode of TEXT_ALIGNS) {
                setBodyAlignment(mode);
                const el = document.querySelector('#editorial-grid [data-fit-role="body-copy"]');
                const cs = getComputedStyle(el);
                out[mode] = [cs.textAlign, cs.textAlignLast];
            }
            setBodyAlignment('left');
            selectModule('right', 'body1');
            setBodyAlignment('justify-center');
            const blockCs = getComputedStyle(document.querySelector('#editorial-grid [data-fit-role="body-copy"]'));
            const blockAlign = [state.bodyAlign, state.modules.body1.style.align, blockCs.textAlign, blockCs.textAlignLast];
            flushSave();
            return { out, blockAlign };
        })()`);
        const allOk = Object.keys(expectedCss).every(k => JSON.stringify(alignRes.out[k]) === JSON.stringify(expectedCss[k]));
        check('las 7 alineaciones editoriales aplican text-align y text-align-last exactos',
            allOk && JSON.stringify(alignRes.blockAlign) === JSON.stringify(['left', 'justify-center', 'justify', 'center']), JSON.stringify(alignRes));
        await b.goto(APP_URL);
        const reloadedAlign = await ev(`state.modules.body1.style && state.modules.body1.style.align`);
        check('justificado por bloque persiste tras recargar', reloadedAlign === 'justify-center', reloadedAlign);

        const errs = b.errors().filter(e => !e.includes('blob:null'));
        check('sin errores de consola en todo el recorrido', errs.length === 0, JSON.stringify(errs));
    } catch (e) { fail++; console.log('FALLO GENERAL', e.stack || e.message, JSON.stringify(b.errors())); }
    console.log(`\nRESULTADO: ${pass} ok, ${fail} fallos`);
    b.close();
})();
