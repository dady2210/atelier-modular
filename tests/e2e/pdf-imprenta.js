// Opciones de imprenta del PDF: sangrado, marcas de corte y CMYK. El PDF se analiza fuera del navegador (en Node):
// cajas de página, operadores de color de los flujos de contenido, rellenos y marcas dibujadas.
const { launch, APP_URL, OUT } = require('./cdp.js');
const fs = require('node:fs');
const path = require('node:path');

let pass = 0, fail = 0;
const check = (n, c, x = '') => { (c ? pass++ : fail++); console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  → ' + x)); };
const MM = 72 / 25.4;
const A4 = { w: 210 * MM, h: 297 * MM };
const near = (a, b, tol = 0.02) => Math.abs(a - b) <= tol;

/** Cajas de cada página: [llx, lly, urx, ury] → { x, y, w, h }. */
function boxes(buf) {
    const latin = buf.toString('latin1');
    const read = (name) => [...latin.matchAll(new RegExp('/' + name + '\\s*\\[([^\\]]+)\\]', 'g'))]
        .map(m => m[1].trim().split(/\s+/).map(Number))
        .map(([x0, y0, x1, y1]) => ({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 }));
    return { media: read('MediaBox'), trim: read('TrimBox'), bleed: read('BleedBox'), crop: read('CropBox') };
}

/** Rectángulos rellenos (pdf-lib los escribe como trayectos m/l/h/f): [{ w, h }] con el tamaño de cada relleno. */
function filledRects(ops) {
    return [...ops.matchAll(/0 0 m\s+0 ([\d.]+) l\s+([\d.]+) ([\d.]+) l\s+([\d.]+) 0 l\s+h\s+f/g)].map(m => ({ w: parseFloat(m[2]), h: parseFloat(m[1]) }));
}

/** Trazos de las marcas: tras "0.25 w" vienen dos "m" (pdf-lib repite el origen) y una "l". */
function markStrokes(ops) {
    return [...ops.matchAll(/0\.25 w\s+\[\] 0 d\s+(?:-?[\d.]+ -?[\d.]+ m\s+)+(-?[\d.]+) (-?[\d.]+) l/g)]
        .map(m => ({ x2: parseFloat(m[1]), y2: parseFloat(m[2]) }));
}

(async () => {
    const b = await launch({ width: 1600, height: 900 });
    const ev = (x) => b.evaluate(x);
    const getPdf = async (opts, setup = '') => {
        if (setup) { await ev(setup); await b.sleep(1200); }
        const size = await ev(`(async () => { const r = await buildPdfBytes(${JSON.stringify(opts)}); window.__pdf = r.bytes; window.__info = { pages: r.pages, warnings: [...r.ctx.warnings], failed: r.ctx.failedImages }; return r.bytes.length; })()`);
        const parts = [];
        for (let off = 0; off < size; off += 1500000) {
            parts.push(Buffer.from(await ev(`(() => { const a = window.__pdf.subarray(${off}, ${off + 1500000}); let s = ''; for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000)); return btoa(s); })()`), 'base64'));
        }
        const ops = await ev(`(async () => {
            const doc = await PDFLib.PDFDocument.load(window.__pdf);
            return doc.getPages().map(p => {
                const c = p.node.Contents();
                const refs = c instanceof PDFLib.PDFArray ? c.asArray() : [c];
                return refs.map(ref => new TextDecoder('latin1').decode(PDFLib.decodePDFRawStream(doc.context.lookup(ref)).decode())).join(String.fromCharCode(10));
            }).join(String.fromCharCode(10));
        })()`);
        return { buf: Buffer.concat(parts), ops, info: await ev('JSON.stringify(window.__info)').then(JSON.parse) };
    };

    try {
        await b.goto(APP_URL);
        check('carga sin errores', b.errors().length === 0, JSON.stringify(b.errors()));

        // ---- Por defecto: sin sangrado, sin marcas, RGB (comportamiento anterior) ----
        const plain = await getPdf({});
        let bx = boxes(plain.buf);
        check('por defecto: la página mide exactamente A4 (210 × 297 mm)', near(bx.media[0].w, A4.w) && near(bx.media[0].h, A4.h) && near(bx.trim[0].w, A4.w) && near(bx.trim[0].x, 0), JSON.stringify(bx));
        let ops = plain.ops;
        check('por defecto: color RGB (operadores rg) y sin CMYK', /\brg\b/.test(ops) && !/(?:[\d.]+ ){4}k\b/.test(ops));
        check('por defecto: sin trazos de marcas', markStrokes(ops).length === 0);
        check('por defecto: un único relleno a tamaño de hoja (el papel)', filledRects(ops).filter(r => near(r.w, A4.w, 1.5) && near(r.h, A4.h, 1.5)).length === 1);

        // ---- Sangrado 3 mm ----
        const bleed3 = await getPdf({ bleedMm: 3, marks: false, color: 'rgb' });
        bx = boxes(bleed3.buf);
        check('sangrado 3 mm: la página crece 3 mm por lado', near(bx.media[0].w, A4.w + 6 * MM) && near(bx.media[0].h, A4.h + 6 * MM), JSON.stringify(bx.media));
        check('sangrado 3 mm: TrimBox = tamaño final (A4) centrada', near(bx.trim[0].x, 3 * MM) && near(bx.trim[0].y, 3 * MM) && near(bx.trim[0].w, A4.w) && near(bx.trim[0].h, A4.h), JSON.stringify(bx.trim));
        check('sangrado 3 mm: BleedBox = la página completa', near(bx.bleed[0].x, 0) && near(bx.bleed[0].y, 0) && near(bx.bleed[0].w, A4.w + 6 * MM) && near(bx.bleed[0].h, A4.h + 6 * MM), JSON.stringify(bx.bleed));
        ops = bleed3.ops;
        check('sangrado 3 mm: sin marcas', markStrokes(ops).length === 0);
        const paperFill = filledRects(ops).filter(r => near(r.w, A4.w + 6 * MM, 1.5) && near(r.h, A4.h + 6 * MM, 1.5));
        check('sangrado 3 mm: el papel se extiende por el sangrado (relleno de la hoja + 3 mm por lado)', paperFill.length === 1, JSON.stringify(filledRects(ops).slice(0, 4)));

        // ---- Marcas de corte ----
        const marks = await getPdf({ bleedMm: 3, marks: true, color: 'rgb' });
        bx = boxes(marks.buf);
        const margin = 3 * MM + 5 * MM;
        check('marcas: la página deja sitio a las marcas (3 mm de separación + 5 mm de trazo por lado)', near(bx.media[0].w, A4.w + 2 * margin) && near(bx.media[0].h, A4.h + 2 * margin), JSON.stringify(bx.media));
        check('marcas: TrimBox y BleedBox desplazadas por el margen', near(bx.trim[0].x, margin) && near(bx.bleed[0].x, margin - 3 * MM) && near(bx.bleed[0].w, A4.w + 6 * MM), JSON.stringify({ trim: bx.trim, bleed: bx.bleed }));
        ops = marks.ops;
        const strokes = markStrokes(ops);
        check('marcas: 8 trazos (2 por esquina)', strokes.length === 8, String(strokes.length));
        const tb = bx.trim[0], bb = bx.bleed[0];
        const insideBleed = (x, y) => x > bb.x + 0.01 && x < bb.x + bb.w - 0.01 && y > bb.y + 0.01 && y < bb.y + bb.h - 0.01;
        const starts = [...ops.matchAll(/0\.25 w\s+\[\] 0 d\s+(-?[\d.]+) (-?[\d.]+) m/g)].map(m => ({ x: parseFloat(m[1]), y: parseFloat(m[2]) }));
        check('marcas: ningún trazo entra en el sangrado', starts.length === 8 && starts.every(p => !insideBleed(p.x, p.y)) && strokes.every(p => !insideBleed(p.x2, p.y2)), JSON.stringify({ starts: starts.slice(0, 3), strokes: strokes.slice(0, 3) }));
        check('marcas: cada trazo parte de una línea de corte', starts.every(p => [tb.x, tb.x + tb.w, tb.y, tb.y + tb.h].some(v => near(p.x, v, 0.01) || near(p.y, v, 0.01))), JSON.stringify(starts));
        check('marcas: línea de datos con las medidas', /Tj|TJ/.test(ops) && marks.buf.toString('latin1').includes('Helvetica'));

        // ---- Marcas sin sangrado: separadas 3 mm del corte ----
        const marksOnly = await getPdf({ bleedMm: 0, marks: true, color: 'rgb' });
        bx = boxes(marksOnly.buf);
        check('marcas sin sangrado: 3 mm de separación + 5 mm de trazo', near(bx.trim[0].x, 8 * MM) && near(bx.media[0].w, A4.w + 16 * MM), JSON.stringify({ trim: bx.trim, media: bx.media }));

        // ---- CMYK ----
        const cmyk = await getPdf({ bleedMm: 0, marks: false, color: 'cmyk' });
        ops = cmyk.ops;
        const raw = cmyk.buf.toString('latin1');
        check('CMYK: los colores se escriben con k/K y no con rg/RG', /(?:[\d.]+ ){4}k\b/.test(ops) && !/\brg\b/.test(ops) && !/\bRG\b/.test(ops));
        check('CMYK: el texto negro es K 100 % puro (0 0 0 1 k)', /\b0 0 0 1 k\b/.test(ops));
        check('CMYK: las fotos se incrustan como DeviceCMYK', (raw.match(/\/ColorSpace\s*\/DeviceCMYK/g) || []).length >= 2, String((raw.match(/\/ColorSpace\s*\/DeviceCMYK/g) || []).length));
        check('CMYK: ninguna imagen queda en RGB', !/\/Subtype\s*\/Image[^>]*DeviceRGB/.test(raw) && !/DeviceRGB/.test(raw));
        check('CMYK: sin tipografías sustituidas ni imágenes omitidas', cmyk.info.warnings.length === 0 && cmyk.info.failed === 0, JSON.stringify(cmyk.info));
        fs.writeFileSync(path.join(OUT, 'imprenta_cmyk.pdf'), cmyk.buf);

        // ---- Todo junto en doble pliego ----
        const full = await getPdf({ bleedMm: 5, marks: true, color: 'cmyk' }, 'toggleSpreadView()');
        bx = boxes(full.buf);
        const m5 = 5 * MM + 5 * MM;
        check('pliego completo: 2 páginas con las mismas cajas', full.info.pages === 2 && bx.media.length === 2 && bx.trim.length === 2 && bx.bleed.length === 2 && near(bx.media[1].w, A4.w + 2 * m5), JSON.stringify({ pages: full.info.pages, media: bx.media }));
        check('pliego completo: BleedBox = corte + 5 mm por lado', near(bx.bleed[1].w, A4.w + 10 * MM) && near(bx.bleed[1].x, m5 - 5 * MM), JSON.stringify(bx.bleed));
        ops = full.ops;
        check('pliego completo: CMYK y 16 trazos de marcas (8 por página)', !/\brg\b/.test(ops) && markStrokes(ops).length === 16, String(markStrokes(ops).length));
        await ev('toggleSpreadView()'); await b.sleep(600);

        // ---- Variantes difíciles con todo activado ----
        for (const [label, setup] of [['constructivista', "setGridFamily('constructivist')"], ['brutalista', "setGridFamily('brutalist'); applyPaletteByIndex(7)"], ['canon', "setGridFamily('vandegraaf')"]]) {
            const r = await getPdf({ bleedMm: 3, marks: true, color: 'cmyk' }, setup);
            check(label + ': PDF con sangrado, marcas y CMYK sin avisos', r.info.pages === 1 && r.info.warnings.length === 0 && r.info.failed === 0 && r.buf.length > 20000, JSON.stringify(r.info));
            if (label === 'brutalista') fs.writeFileSync(path.join(OUT, 'imprenta_brutalista.pdf'), r.buf);
        }

        // brutalismo: los fondos que tocan el borde (papel y tinta de la retícula) se extienden por el sangrado
        {
            await ev("setGridFamily('brutalist'); applyPaletteByIndex(7);"); await b.sleep(1000);
            const colors = JSON.parse(await ev("JSON.stringify({ grid: getComputedStyle(document.getElementById('editorial-grid')).backgroundColor, sheet: getComputedStyle(document.getElementById('a4-sheet')).backgroundColor })"));
            check('brutalismo: el separador contrasta con el papel tras cambiar de paleta', colors.grid !== colors.sheet, JSON.stringify(colors));
            const r = await getPdf({ bleedMm: 3, marks: false, color: 'rgb' });
            const fills = filledRects(r.ops).filter(f => near(f.w, A4.w + 6 * MM, 1.5) && near(f.h, A4.h + 6 * MM, 1.5));
            check('brutalismo: papel y tinta de la retícula llegan al sangrado (2 rellenos a hoja + sangrado)', fills.length === 2, String(fills.length));
            await ev('togglePaperColor()'); await b.sleep(500);
            const after = JSON.parse(await ev("JSON.stringify({ grid: getComputedStyle(document.getElementById('editorial-grid')).backgroundColor, sheet: getComputedStyle(document.getElementById('a4-sheet')).backgroundColor })"));
            check('brutalismo: cambiar de papel actualiza los separadores', after.grid !== after.sheet && after.grid !== colors.grid || after.sheet !== colors.sheet, JSON.stringify({ colors, after }));
        }

        // ---- Diálogo ----
        await ev("setGridFamily('modular'); applyPaletteByIndex(0);"); await b.sleep(800);
        await ev("localStorage.removeItem(PDF_OPTIONS_KEY); localStorage.removeItem(PDF_OUTPUTS_KEY)");
        await ev("document.getElementById('btn-pdf').click()"); await b.sleep(300);
        const outs = () => "Object.fromEntries(PDF_OUTPUT_DEFS.map(d => [d.id, document.getElementById('pdf-out-' + d.id).checked]))";
        const d0 = JSON.parse(await ev("JSON.stringify({ open: !document.getElementById('pdf-modal').classList.contains('hidden'), outs: " + outs() + ", bleedOff: document.getElementById('pdf-bleed').disabled, summary: document.getElementById('pdf-summary').innerText, note: !document.getElementById('pdf-cmyk-note').classList.contains('hidden') })"));
        check('el botón PDF abre el diálogo: solo la pieza final marcada por defecto', d0.open && d0.outs.final === true && !d0.outs.print && !d0.outs.grid && !d0.outs.modules && !d0.outs.report && d0.bleedOff && !d0.note, JSON.stringify(d0));
        check('el resumen indica el tamaño final exacto: 210 × 297 mm, RGB y sin marcas', /Pieza final.*210 × 297 mm.*RGB/.test(d0.summary.replace(/\s+/g, ' ')), d0.summary);
        await ev("document.getElementById('pdf-out-print').checked = true; document.getElementById('pdf-bleed').value = '3'; updatePdfSummary();");
        const d1 = JSON.parse(await ev("JSON.stringify({ summary: document.getElementById('pdf-summary').innerText.replace(/\\s+/g, ' '), note: !document.getElementById('pdf-cmyk-note').classList.contains('hidden'), bleedOff: document.getElementById('pdf-bleed').disabled })"));
        // 210 + 2 × (3 + 5) mm = 226 × 313 mm
        check('la pieza para imprenta: página de 226 × 313 mm con CMYK, marcas y sangrado de 3 mm, y avisa de la conversión', /Pieza para imprenta: 226 × 313 mm.*CMYK, marcas de corte, sangrado 3 mm/.test(d1.summary) && d1.note && !d1.bleedOff && /ZIP \(2 PDF\)/.test(d1.summary), d1.summary);
        await b.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
        await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
        await b.sleep(200);
        check('Esc cierra el diálogo sin exportar ni guardar', await ev("document.getElementById('pdf-modal').classList.contains('hidden') && localStorage.getItem(PDF_OPTIONS_KEY) === null && localStorage.getItem(PDF_OUTPUTS_KEY) === null"));

        await ev("openPdfDialog(); PDF_OUTPUT_DEFS.forEach(d => { document.getElementById('pdf-out-' + d.id).checked = d.id === 'print'; }); document.getElementById('pdf-bleed').value = '5';");
        const exp = JSON.parse(await ev(`(async () => { let cap = null, name = null; const o = downloadBlob; downloadBlob = (blob, n) => { cap = blob; name = n; }; confirmPdfExport(); for (let i = 0; i < 300 && !cap; i++) await new Promise(r => setTimeout(r, 100)); downloadBlob = o;
            return JSON.stringify({ size: cap && cap.size, type: cap && cap.type, name, closed: document.getElementById('pdf-modal').classList.contains('hidden'), saved: JSON.parse(localStorage.getItem(PDF_OPTIONS_KEY)), outputs: JSON.parse(localStorage.getItem(PDF_OUTPUTS_KEY)), toast: document.getElementById('toast-msg').innerText }); })()`));
        check('Exportar la pieza para imprenta: cierra el diálogo, descarga un PDF y recuerda sangrado y piezas', exp.closed && exp.size > 20000 && exp.type === 'application/pdf' && /pieza-imprenta\.pdf$/.test(exp.name) && exp.saved.bleedMm === 5 && exp.saved.marks === true && exp.saved.color === 'cmyk' && exp.outputs.print === true && exp.outputs.final === false, JSON.stringify(exp));
        check('el aviso confirma el PDF vectorial', /PDF vectorial/.test(exp.toast), exp.toast);
        await ev("openPdfDialog()");
        const d2 = JSON.parse(await ev("JSON.stringify({ bleed: document.getElementById('pdf-bleed').value, outs: " + outs() + " })"));
        check('al reabrir se recuerdan el sangrado y las piezas elegidas', d2.bleed === '5' && d2.outs.print && !d2.outs.final, JSON.stringify(d2));
        await ev("closePdfDialog()");

        await ev("localStorage.setItem(PDF_OPTIONS_KEY, JSON.stringify({ bleedMm: 'mucho', marks: 'sí', color: 'pantone' }))");
        const d3 = JSON.parse(await ev("JSON.stringify(loadPdfOptions())"));
        check('opciones guardadas inválidas: vuelven a los valores seguros', d3.bleedMm === 0 && d3.marks === false && d3.color === 'rgb', JSON.stringify(d3));
        await ev("localStorage.setItem(PDF_OPTIONS_KEY, '{no es json')");
        check('JSON ilegible: no rompe', (await ev("loadPdfOptions().color")) === 'rgb');
        await ev("localStorage.removeItem(PDF_OPTIONS_KEY)");

        // ---- Formatos: la página mide la medida exacta en mm ----
        for (const [fmt, wMm, hMm] of [['a3', 297, 420], ['letter', 215.9, 279.4], ['square', 210, 210]]) {
            await ev(`setPaperFormat('${fmt}')`); await b.sleep(900);
            const r = await getPdf({ bleedMm: 3, marks: false, color: 'rgb' });
            const t = boxes(r.buf).trim[0];
            check('formato ' + fmt + ': el corte mide ' + wMm + ' × ' + hMm + ' mm', near(t.w, wMm * MM, 0.02) && near(t.h, hMm * MM, 0.02), JSON.stringify(t));
        }
        await ev("setPaperFormat('a4')");

        const errs = b.errors().filter(e => !e.includes('blob:null'));
        check('sin errores de consola', errs.length === 0, JSON.stringify(errs));
    } catch (e) { fail++; console.log('FALLO GENERAL', e.stack || e.message, JSON.stringify(b.errors())); }
    console.log(`\nRESULTADO: ${pass} ok, ${fail} fallos`);
    b.close();
})();
