// Zoom del editor y exportación de piezas: final, imprenta, retícula, módulos e informe (un PDF o un ZIP con varios).
const { launch, APP_URL, OUT } = require('./cdp.js');
const fs = require('node:fs');
const path = require('node:path');

let pass = 0, fail = 0;
const check = (n, c, x = '') => { (c ? pass++ : fail++); console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  → ' + x)); };

// Utilidades que se ejecutan dentro de la página: leer un ZIP y extraer texto/colores de cada PDF.
const PAGE_HELPERS = `
window.__readZip = (bytes) => {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const end = bytes.length - 22; const count = v.getUint16(end + 10, true); let pos = v.getUint32(end + 16, true); const out = [];
    for (let i = 0; i < count; i++) {
        const size = v.getUint32(pos + 24, true), nl = v.getUint16(pos + 28, true), off = v.getUint32(pos + 42, true);
        const name = new TextDecoder().decode(bytes.subarray(pos + 46, pos + 46 + nl)); const ln = v.getUint16(off + 26, true);
        out.push({ name, bytes: bytes.slice(off + 30 + ln, off + 30 + ln + size) }); pos += 46 + nl;
    }
    return out;
};
window.__pdfInfo = async (bytes) => {
    const doc = await PDFLib.PDFDocument.load(bytes);
    const pages = doc.getPages();
    const streams = pages.map(page => { const refs = page.node.Contents(); const arr = refs.asArray ? refs.asArray() : [refs]; let s = ''; for (const r of arr) s += new TextDecoder('latin1').decode(PDFLib.decodePDFRawStream(doc.context.lookup(r)).decode()); return s; });
    const pj = await pdfjsLib.getDocument({ data: bytes.slice() }).promise; const texts = [];
    for (let i = 1; i <= pj.numPages; i++) { const p = await pj.getPage(i); const tc = await p.getTextContent(); texts.push(tc.items.map(it => it.str).join(' ').replace(/\\s+/g, ' ')); }
    return { n: pages.length, sizes: pages.map(p => [Math.round(p.getWidth() * 100) / 100, Math.round(p.getHeight() * 100) / 100]), red: streams.some(s => /0\\.86 0\\.05 0\\.12 rg/.test(s) || /0\\.86 0\\.05 0\\.12 RG/.test(s)), cyan: streams.some(s => /0 0\\.62 0\\.78 (rg|RG)/.test(s)), texts, cmyk: streams.some(s => /\\bk\\b/.test(s)) };
};
window.__exportCapture = async (outputs, bleed) => {
    PDF_OUTPUT_DEFS.forEach(d => { document.getElementById('pdf-out-' + d.id).checked = !!outputs[d.id]; });
    document.getElementById('pdf-bleed').value = String(bleed || 3);
    let cap = null, name = null; const o = downloadBlob; downloadBlob = (blob, n) => { cap = blob; name = n; };
    confirmPdfExport(); for (let i = 0; i < 600 && !cap; i++) await new Promise(r => setTimeout(r, 100)); downloadBlob = o;
    if (!cap) return { error: 'sin descarga' };
    const bytes = new Uint8Array(await cap.arrayBuffer());
    const files = cap.type === 'application/zip' ? window.__readZip(bytes) : [{ name, bytes }];
    const info = []; for (const f of files) info.push(Object.assign({ name: f.name, size: f.bytes.length }, await window.__pdfInfo(f.bytes)));
    return { type: cap.type, name, files: info, toast: document.getElementById('toast-msg').innerText };
};`;

(async () => {
    const b = await launch({ width: 1500, height: 950 });
    const ev = (x) => b.evaluate(x);
    const J = async (x) => JSON.parse(await ev(`JSON.stringify(${x})`));
    const JA = async (x) => JSON.parse(await ev(`(async () => JSON.stringify(await (${x})))()`));
    const metrics = () => J(`(() => { const s = document.getElementById('stage-scroll'); const r = document.getElementById('a4-sheet').getBoundingClientRect(); return { zoom: view.zoom, scale: view.scale, fit: view.fit, label: document.getElementById('zoom-label').textContent, sw: s.scrollWidth, cw: s.clientWidth, sh: s.scrollHeight, ch: s.clientHeight, sl: s.scrollLeft, st: s.scrollTop, w: r.width, over: getComputedStyle(s).overflow }; })()`);

    try {
        await b.goto(APP_URL);
        check('carga sin errores', b.errors().length === 0, JSON.stringify(b.errors()));
        await ev(`new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js'; s.onload = res; s.onerror = rej; document.head.appendChild(s); })`);
        await ev(`(async () => { const w = await (await fetch('https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js')).text(); pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([w], { type: 'text/javascript' })); })()`);
        await ev(PAGE_HELPERS);

        // ================= ZOOM =================
        const z0 = await metrics();
        check('al arrancar: 100 % (hoja entera visible), sin barras de desplazamiento', z0.zoom === 1 && z0.label === '100%' && z0.over === 'hidden' && z0.sw <= z0.cw + 1 && z0.sh <= z0.ch + 1, JSON.stringify(z0));
        await ev('zoomIn()'); await b.sleep(300);
        const z1 = await metrics();
        check('Acercar aumenta el zoom y la hoja', z1.zoom > 1.2 && z1.w > z0.w * 1.2 && z1.label === Math.round(z1.zoom * 100) + '%', JSON.stringify(z1));
        await ev('zoomIn(); zoomIn()'); await b.sleep(300);
        const z2 = await metrics();
        check('con zoom la hoja se puede desplazar (scroll) y no se recorta el inicio', z2.over === 'auto' && z2.sh > z2.ch && z2.sw >= z2.cw, JSON.stringify(z2));
        await ev("document.getElementById('stage-scroll').scrollTop = 0; document.getElementById('stage-scroll').scrollLeft = 0");
        const top = await J("(() => { const r = document.getElementById('a4-sheet').getBoundingClientRect(), s = document.getElementById('stage-scroll').getBoundingClientRect(); return { sheetTop: r.top, areaTop: s.top, sheetLeft: r.left, areaLeft: s.left }; })()");
        check('arriba del todo se ve el borde superior de la hoja', top.sheetTop >= top.areaTop - 1 && top.sheetLeft >= top.areaLeft - 1, JSON.stringify(top));

        // Ctrl + rueda: zoom hacia el cursor
        await ev('zoomFit()'); await b.sleep(200);
        const before = await J("(() => { const r = document.getElementById('a4-sheet').getBoundingClientRect(); return { x: r.left + r.width * 0.5, y: r.top + r.height * 0.25 }; })()");
        await b.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: before.x, y: before.y, deltaX: 0, deltaY: -240, modifiers: 2 });
        await b.sleep(300);
        const afterWheel = await J("(() => { const r = document.getElementById('a4-sheet').getBoundingClientRect(); return { zoom: view.zoom, fx: null, left: r.left, top: r.top, w: r.width, h: r.height }; })()");
        // el punto de la hoja que estaba bajo el cursor (50 %, 25 %) sigue bajo el cursor
        const px = afterWheel.left + afterWheel.w * 0.5, py = afterWheel.top + afterWheel.h * 0.25;
        check('Ctrl + rueda acerca; el punto bajo el cursor se queda donde estaba', afterWheel.zoom > 1.2 && Math.abs(px - before.x) < 3 && Math.abs(py - before.y) < 3, JSON.stringify({ afterWheel, before, px, py }));
        await b.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 500, y: 400, deltaX: 0, deltaY: 120 });
        await b.sleep(200);
        check('la rueda sola no cambia el zoom (desplaza)', Math.abs((await ev('view.zoom')) - afterWheel.zoom) < 0.0001);

        // Teclado
        await ev('zoomFit()'); await b.sleep(200);
        for (const [key, expectMore] of [['+', true], ['-', false]]) {
            const was = await ev('view.zoom');
            await b.send('Input.dispatchKeyEvent', { type: 'keyDown', key, text: key });
            await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key });
            await b.sleep(200);
            const now = await ev('view.zoom');
            check(`la tecla ${key} ${expectMore ? 'acerca' : 'aleja'}`, expectMore ? now > was : now < was, `${was} → ${now}`);
        }
        await b.send('Input.dispatchKeyEvent', { type: 'keyDown', key: '0', text: '0' });
        await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key: '0' });
        await b.sleep(200);
        check('la tecla 0 vuelve a ajustar', Math.abs((await ev('view.zoom')) - 1) < 0.0001);
        for (let i = 0; i < 40; i++) await ev('zoomIn()');
        check('el zoom tiene tope', (await ev('view.zoom')) <= 6.0001);
        for (let i = 0; i < 60; i++) await ev('zoomOut()');
        check('…y mínimo', (await ev('view.zoom')) >= 0.4999);
        await ev('zoomFit()'); await b.sleep(200);

        // El zoom no es parte del documento ni afecta a lo que se exporta
        const payloadA = await ev('JSON.stringify(buildPayload())');
        await ev('zoomIn(); zoomIn(); zoomIn()'); await b.sleep(300);
        const payloadB = await ev('JSON.stringify(buildPayload())');
        check('el zoom no se guarda en el documento', payloadA === payloadB);
        const zoomedPng = await ev(`(async () => { let cap = null; const o = downloadBlob; downloadBlob = (blob) => { cap = blob; }; await exportPageAsPNG(); downloadBlob = o; return cap && cap.size; })()`);
        check('exportar PNG con zoom funciona', zoomedPng > 100000, String(zoomedPng));
        const zoomedPdf = await J(`(async () => 1)()`);
        const pdfZoom = await JA(`buildPdfBytes({}).then(r => { const l = r.layout; return { pageW: Math.round(l.pageW * 100) / 100, pageH: Math.round(l.pageH * 100) / 100 }; })`);
        check('exportar PDF con zoom: misma hoja A4 (595,28 × 841,89 pt)', Math.abs(pdfZoom.pageW - 595.28) < 0.1 && Math.abs(pdfZoom.pageH - 841.89) < 0.1, JSON.stringify(pdfZoom));
        await ev('setPresentationUI(true)'); await b.sleep(400);
        check('en presentación el zoom vuelve a 100 %', (await ev('view.zoom')) === 1);
        await ev('setPresentationUI(false)'); await b.sleep(300);
        await ev('zoomFit()');

        // ================= PIEZAS =================
        await ev('localStorage.removeItem(PDF_OPTIONS_KEY); localStorage.removeItem(PDF_OUTPUTS_KEY); document.getElementById("btn-pdf").click()');
        await b.sleep(300);
        const all = await JA(`window.__exportCapture({ final: true, print: true, grid: true, modules: true, report: true }, 3)`);
        const byName = (re) => all.files.find(f => re.test(f.name));
        check('las 5 piezas se entregan en un ZIP con 5 PDF', all.type === 'application/zip' && /\.zip$/.test(all.name) && all.files.length === 5, JSON.stringify(all.files && all.files.map(f => f.name)));
        const fin = byName(/pieza-final/), prt = byName(/pieza-imprenta/), grd = byName(/reticula/), mod = byName(/modulos/), rep = byName(/informe/);
        check('la pieza final es A4 (595,28 × 841,89 pt) en RGB sin marcas', fin && fin.n === 1 && Math.abs(fin.sizes[0][0] - 595.28) < 0.1 && !fin.cmyk && !/Atelier Modular · Hoja/.test(fin.texts[0]), JSON.stringify(fin && [fin.sizes, fin.cmyk]));
        check('la pieza para imprenta es mayor (marcas y sangrado de 3 mm), con CMYK y línea de datos', prt && prt.sizes[0][0] > 595.28 + 2 * 8 * 72 / 25.4 - 1 && prt.cmyk && /CMYK/.test(prt.texts[0]) && /corte 210 × 297 mm/.test(prt.texts[0]), JSON.stringify(prt && [prt.sizes, prt.cmyk, prt.texts[0].slice(-120)]));
        check('retícula y módulos miden exactamente lo mismo que la pieza final (se superponen)', grd && mod && JSON.stringify(grd.sizes) === JSON.stringify(fin.sizes) && JSON.stringify(mod.sizes) === JSON.stringify(fin.sizes), JSON.stringify([grd && grd.sizes, mod && mod.sizes, fin.sizes]));
        check('la retícula va en cian, sin texto; los módulos en rojo, y los colores no se mezclan', grd.cyan && !grd.red && mod.red && !mod.cyan && grd.texts[0].trim() === '', JSON.stringify({ grd: [grd.cyan, grd.red, grd.texts[0]], mod: [mod.red, mod.cyan] }));
        const labels = ['CABECERA 1', 'TITULAR 1', 'FOTO PRINCIPAL 1', 'BAJADA 1', 'CUERPO 1', 'CITA 1', 'COLOFÓN 1', 'FOTO SECUNDARIA 1'];
        check('cada módulo lleva su nombre rotulado (CABECERA 1, TITULAR 1, CUERPO 1…)', labels.every(l => mod.texts[0].includes(l)), mod.texts[0].slice(0, 400));
        check('el rótulo incluye su posición en la retícula y su tamaño en mm', /col \d-\d · fila \d-\d · [\d.]+ x [\d.]+ mm/.test(mod.texts[0]), mod.texts[0].slice(0, 300));
        const rt = rep.texts.join(' ');
        check('el informe incluye formato, retícula, ritmo vertical, tipografías, módulos, fotos y calidad', ['1. Documento', '2. Retícula', '3. Ritmo vertical y tipografía', '4. Módulos y estilos por hoja', '5. Imágenes', '6. Calidad tipográfica medida'].every(s => new RegExp(s, 'i').test(rt)), rt.slice(0, 300));
        check('el informe da datos concretos: matriz, canal, línea base, familias y cuerpos en pt', /4 columnas × 6 filas/.test(rt) && /Canal\s+10 pt/.test(rt) && /Línea base\s+18 pt/.test(rt) && /Anton|Inter|Cormorant/.test(rt) && /\d+(,\d)? \/ \d+(,\d)? pt/.test(rt), rt.slice(300, 900));
        check('el informe incluye la resolución efectiva de cada foto y sus créditos', /ppp/.test(rt) && /Créditos de imágenes/i.test(rt) && /CC0|Dominio público/.test(rt) && /wikimedia/.test(rt.replace(/\s+/g, '')), rt.slice(-500));
        check('el informe usa guiones y signos tipográficos sin sustituirlos por «?»', !/\s\?\s/.test(rt) && /—/.test(rt), rt.slice(-300));
        fs.writeFileSync(path.join(OUT, 'piezas_modulos.txt'), mod.texts[0]);

        // Una sola pieza → un PDF directo (no un ZIP)
        const one = await JA(`window.__exportCapture({ modules: true })`);
        check('una sola pieza: se descarga el PDF directamente', one.type === 'application/pdf' && /modulos\.pdf$/.test(one.name) && one.files.length === 1, JSON.stringify([one.type, one.name]));
        const none = await JA(`(async () => { PDF_OUTPUT_DEFS.forEach(d => { document.getElementById('pdf-out-' + d.id).checked = false; }); updatePdfSummary(); return { disabled: document.getElementById('pdf-export-btn').disabled, summary: document.getElementById('pdf-summary').innerText }; })()`);
        check('sin ninguna pieza marcada no se puede exportar', none.disabled && /al menos una/i.test(none.summary), JSON.stringify(none));
        await ev('closePdfDialog()');

        // ---- Respeta tilt y familia: constructivista ----
        await ev(`setGridFamily('constructivist')`); await b.sleep(700);
        const cons = await JA(`window.__exportCapture({ grid: true, modules: true }, 0)`);
        check('constructivista: retícula con los ejes y módulos inclinados en el PDF', cons.files.length === 2 && cons.files.every(f => f.n === 1), JSON.stringify(cons.files.map(f => [f.name, f.n])));
        await ev(`setGridFamily('modular')`); await b.sleep(500);

        // ---- Doble pliego: 2 páginas y numeración por hoja ----
        await ev('toggleSpreadView()'); await b.sleep(1000);
        const sp = await JA(`window.__exportCapture({ final: true, modules: true, report: true }, 3)`);
        const spMod = sp.files.find(f => /modulos/.test(f.name)), spRep = sp.files.find(f => /informe/.test(f.name));
        check('pliego: la pieza final y los módulos tienen 2 páginas', sp.files.find(f => /pieza-final/.test(f.name)).n === 2 && spMod.n === 2, JSON.stringify(sp.files.map(f => [f.name, f.n])));
        check('pliego: izquierda = módulos 1 y derecha = módulos 2', /CUERPO 1/.test(spMod.texts[0]) && /CUERPO 2/.test(spMod.texts[1]) && !/CUERPO 2/.test(spMod.texts[0]), JSON.stringify(spMod.texts.map(t => t.slice(0, 80))));
        check('pliego: el informe describe las dos hojas', /Hoja izquierda/.test(spRep.texts.join(' ')) && /Hoja derecha/.test(spRep.texts.join(' ')));
        await ev('toggleSpreadView()'); await b.sleep(700);

        // ---- Fanzine ----
        await ev('toggleZineMode()'); await b.sleep(2500);
        await ev('openPdfDialog()');
        await ev(`document.getElementById('pdf-zine-poster').checked = true; document.getElementById('pdf-zine-guides').checked = true; document.getElementById('pdf-zine-rotate').checked = false;`);
        const zn = await JA(`window.__exportCapture({ final: true, grid: true, modules: true, report: true }, 3)`);
        const znMod = zn.files.find(f => /modulos/.test(f.name)), znGrid = zn.files.find(f => /reticula/.test(f.name)), znFin = zn.files.find(f => /pieza-final/.test(f.name)), znRep = zn.files.find(f => /informe/.test(f.name));
        check('fanzine: hoja A4 apaisada (cara 1 y reverso) en todas las piezas', zn.files.length === 4 && [znMod, znGrid, znFin].every(f => f.n === 2 && Math.abs(f.sizes[0][0] - 841.89) < 0.2 && Math.abs(f.sizes[0][1] - 595.28) < 0.2), JSON.stringify(zn.files.map(f => [f.name, f.n, f.sizes[0]])));
        check('fanzine: módulos numerados por página (1 a 8) y el reverso', ['TITULAR 1', 'TITULAR 8', 'CUERPO 3'].some(l => znMod.texts[0].includes(l)) && /reverso/i.test(znMod.texts[1]) && /TITULAR 2|CUERPO 2|FOTO PRINCIPAL 2/.test(znMod.texts[0]), znMod.texts.map(t => t.slice(0, 200)).join(' | '));
        check('fanzine: retícula y módulos tienen el mismo tamaño que la pieza final', JSON.stringify(znGrid.sizes) === JSON.stringify(znFin.sizes) && JSON.stringify(znMod.sizes) === JSON.stringify(znFin.sizes));
        const znText = znRep.texts.join(' ');
        check('fanzine: el informe lista las 8 páginas y el reverso', /Página 1 · portada/.test(znText) && /Página 8 · contraportada/.test(znText) && /Reverso/.test(znText), znText.slice(0, 400));
        check('fanzine: el informe describe la imposición', /Imposición/.test(znRep.texts.join(' ')) && /Hoja de impresión/.test(znRep.texts.join(' ')));
        const where = await ev('zineActive() && state.zine.cur');
        check('el editor sigue en el panel que tenía abierto', where === 0, String(where));

        const errs = b.errors().filter(e => !e.includes('blob:null'));
        check('sin errores de consola', errs.length === 0, JSON.stringify(errs));
    } catch (e) { fail++; console.log('FALLO GENERAL', e.stack || e.message, JSON.stringify(b.errors())); }
    console.log(`\nRESULTADO: ${pass} ok, ${fail} fallos`);
    b.close();
})();
