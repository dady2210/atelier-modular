// Generación de composiciones con las reglas de Müller-Brockmann: puntuación visible, botón y Aleatorio, módulos bloqueados, pliego y exportación.
const { launch, APP_URL, OUT } = require('./cdp.js');
const path = require('node:path');

let pass = 0, fail = 0;
const check = (n, c, x = '') => { (c ? pass++ : fail++); console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  → ' + x)); };

(async () => {
    const b = await launch({ width: 1500, height: 950 });
    const ev = (x) => b.evaluate(x);
    const J = async (x) => JSON.parse(await ev(`JSON.stringify(${x})`));
    const slotsOf = (page = 'right') => J(`pageData('${page}').currentSlots`);
    const validity = (page = 'right') => J(`(() => { const s = pageData('${page}').currentSlots; const keys = Object.keys(s); const inside = keys.every(k => s[k].c >= 1 && s[k].c + s[k].cs - 1 <= state.cols && s[k].r >= 1 && s[k].r + s[k].rs - 1 <= state.rows); let overlap = false; for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) if (slotsOverlap(s[keys[i]], s[keys[j]])) overlap = true; return { inside, overlap, n: keys.length, hasText: !!s.headline && !!s.body1 }; })()`);

    try {
        await b.goto(APP_URL);
        check('carga sin errores', b.errors().length === 0, JSON.stringify(b.errors()));
        await ev("switchPanelTab('grid'); setGridFamily('brockmann')"); await b.sleep(1500);

        // ---- Puntuación visible ----
        const card = await J("({ n: document.querySelectorAll('#brockmann-score li').length, score: parseInt(document.querySelector('[data-brockmann-score]').textContent, 10), badge: document.getElementById('preset-badge').innerText, btn: !!document.getElementById('btn-brockmann-generate') })");
        check('la familia muestra la puntuación de la composición con sus 7 criterios y el botón «Generar composición»', card.n === 7 && card.score > 0 && card.score <= 100 && card.btn, JSON.stringify(card));
        check('la insignia de la cabecera lleva el nombre de la plantilla y la puntuación', /· \d+\/100$/.test(card.badge) && !/propia/.test(card.badge), card.badge);
        await b.screenshot(path.join(OUT, 'brockmann_puntuacion.png'));

        // ---- Generar ----
        const seen = new Set([JSON.stringify(await slotsOf())]);
        const scores = [];
        let allValid = true;
        for (let i = 0; i < 8; i++) {
            await ev('generateBrockmannLayout()'); await b.sleep(900);
            const v = await validity();
            if (v.overlap || !v.inside || !v.hasText) allValid = false;
            seen.add(JSON.stringify(await slotsOf()));
            scores.push(await ev("parseInt(document.querySelector('[data-brockmann-score]').textContent, 10)"));
        }
        check('8 generaciones: todas dentro de la retícula, sin solapes y con titular y texto', allValid);
        check('generar da composiciones distintas', seen.size >= 5, String(seen.size));
        check('las composiciones generadas puntúan alto (todas ≥ 60 y media ≥ 75)', Math.min(...scores) >= 60 && scores.reduce((a, c) => a + c, 0) / scores.length >= 75, JSON.stringify(scores));
        const after = await J("({ badge: document.getElementById('preset-badge').innerText, toast: document.getElementById('toast-msg').innerText, shown: parseInt(document.querySelector('[data-brockmann-score]').textContent, 10) })");
        check('la insignia pasa a «Composición propia» con su puntuación y el aviso la menciona', /composición propia · \d+\/100/i.test(after.badge) && /Composición generada: \d+\/100/.test(after.toast), JSON.stringify(after));
        check('la tarjeta, la insignia y el cálculo coinciden', after.shown === (await J("evaluateBrockmannPage('right').score")) && after.badge.endsWith(after.shown + '/100'), JSON.stringify(after));

        // ---- La retícula sigue siendo de líneas enteras con la composición generada ----
        const lines = await J(`(() => { const step = state.baselineStep; return [...document.querySelectorAll('#editorial-grid .module-cell')].every(c => { const v = c.getBoundingClientRect().height / view.scale / step; return Math.abs(v - Math.round(v)) < 0.06; }); })()`);
        check('con la composición generada, cada módulo sigue midiendo líneas enteras', lines === true);
        await b.screenshot(path.join(OUT, 'brockmann_generada.png'));

        // ---- Aleatorio (R) genera en esta familia ----
        await ev('randomizeEditorialLayout()'); await b.sleep(900);
        const rnd = await J("({ toast: document.getElementById('toast-msg').innerText, v: null })");
        check('el botón Aleatorio también genera con reglas en esta familia', /Composición generada: \d+\/100/.test(rnd.toast), rnd.toast);

        // ---- Deshacer ----
        const beforeUndo = await slotsOf();
        await ev('flushSave()');
        await ev('generateBrockmannLayout()'); await b.sleep(700);
        const generatedSlots = await slotsOf();
        await ev('flushSave(); undo()'); await b.sleep(900);
        const undone = await slotsOf();
        check('deshacer vuelve a la composición anterior', JSON.stringify(undone) === JSON.stringify(beforeUndo) && JSON.stringify(undone) !== JSON.stringify(generatedSlots), JSON.stringify([beforeUndo, undone]));
        await ev('redo()'); await b.sleep(500);

        // ---- Módulos bloqueados ----
        for (let i = 0; i < 12 && !(await ev("!!pageData('right').currentSlots.heroImg")); i++) { await ev('generateBrockmannLayout()'); await b.sleep(600); }
        const hero = await J("pageData('right').currentSlots.heroImg");
        await ev("toggleModuleLock('heroImg', 'right')"); await b.sleep(300);
        let kept = true;
        for (let i = 0; i < 6; i++) {
            await ev('generateBrockmannLayout()'); await b.sleep(700);
            const s = await slotsOf();
            const v = await validity();
            if (JSON.stringify(s.heroImg) !== JSON.stringify(hero) || v.overlap || !v.inside) kept = false;
        }
        check('un módulo bloqueado no se mueve y el resto se compone alrededor sin solapes', kept && !!hero, JSON.stringify(hero));
        await ev("toggleModuleLock('heroImg', 'right')"); await b.sleep(200);

        // ---- Imposible: bloqueados que ocupan toda la retícula ----
        await ev("pageData('right').currentSlots.headline = { c: 1, cs: 4, r: 1, rs: 6 }; toggleModuleLock('headline', 'right'); renderA4Page()"); await b.sleep(500);
        const stuck = await slotsOf();
        await ev('generateBrockmannLayout()'); await b.sleep(700);
        const toast = await ev('document.getElementById("toast-msg").innerText');
        check('si no hay sitio para lo obligatorio, avisa y no cambia nada', /No hay manera de componer/.test(toast) && JSON.stringify(await slotsOf()) === JSON.stringify(stuck), toast);
        await ev("toggleModuleLock('headline', 'right'); generateBrockmannLayout()"); await b.sleep(900);

        // ---- Matrices ----
        for (const [cols, rows] of [[4, 5], [4, 8], [4, 6]]) {
            await ev(`setGridMatrix(${cols}, ${rows})`); await b.sleep(700);
            let ok = true;
            for (let i = 0; i < 3; i++) { await ev('generateBrockmannLayout()'); await b.sleep(600); const v = await validity(); if (v.overlap || !v.inside || !v.hasText) ok = false; }
            check(`matriz ${cols}×${rows}: las composiciones generadas son válidas`, ok);
        }

        // ---- Una edición a mano cambia la puntuación en vivo ----
        await ev('generateBrockmannLayout()'); await b.sleep(700);
        const s0 = await J("parseInt(document.querySelector('[data-brockmann-score]').textContent, 10)");
        await ev(`(() => { const s = pageData('right').currentSlots; s.headline = { c: 4, cs: 1, r: state.rows, rs: 1 }; renderA4Page(); })()`); await b.sleep(900);
        const s1 = await J("({ shown: parseInt(document.querySelector('[data-brockmann-score]').textContent, 10), badge: document.getElementById('preset-badge').innerText })");
        check('mover el titular al último rincón baja la puntuación en vivo', s1.shown < s0 && s1.badge.endsWith(s1.shown + '/100'), JSON.stringify([s0, s1]));
        await ev('generateBrockmannLayout()'); await b.sleep(700);

        // ---- Doble pliego ----
        await ev('toggleSpreadView()'); await b.sleep(1200);
        await ev('generateBrockmannLayout()'); await b.sleep(1000);
        const sp = await J("({ cards: document.querySelectorAll('[data-brockmann-score]').length, l: Object.keys(pageData('left').currentSlots).length, r: Object.keys(pageData('right').currentSlots).length, toast: document.getElementById('toast-msg').innerText })");
        const vl = await validity('left'), vr = await validity('right');
        check('doble pliego: se componen las dos hojas (cada una con su puntuación) sin solapes', sp.cards === 2 && !vl.overlap && vl.inside && !vr.overlap && vr.inside && /\d+\/100 \+ \d+\/100/.test(sp.toast), JSON.stringify(sp));
        await ev('toggleSpreadView()'); await b.sleep(700);

        // ---- Presentación: el cambio de diseño aleatorio también genera ----
        const bad = [];
        let sawBrockmann = 0;
        for (let i = 0; i < 16; i++) {
            await ev('shuffleDesign()'); await b.sleep(150);
            const fam = await ev('state.gridFamily');
            if (fam === 'brockmann') { sawBrockmann++; const v = await validity(); if (v.overlap || !v.inside) bad.push(v); }
        }
        check('16 cambios de diseño en pantalla completa: ninguna composición generada es inválida', bad.length === 0, JSON.stringify(bad));
        if (!sawBrockmann) await ev("setGridFamily('brockmann')");
        await b.sleep(600);

        // ---- Guardado ----
        await ev("setGridFamily('brockmann'); setGridMatrix(4, 6); generateBrockmannLayout()"); await b.sleep(1000);
        const gen = await slotsOf();
        await ev('flushSave()');
        await b.goto(APP_URL); await b.sleep(900);
        const re = await slotsOf();
        const sortKeys = (o) => JSON.stringify(Object.keys(o).sort().map(k => [k, o[k]]));
        check('la composición generada se guarda y se recupera al recargar', sortKeys(re) === sortKeys(gen), JSON.stringify([gen, re]));

        // ---- Informe ----
        await ev(`new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js'; s.onload = res; s.onerror = rej; document.head.appendChild(s); })`);
        await ev(`(async () => { const w = await (await fetch('https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js')).text(); pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([w], { type: 'text/javascript' })); })()`);
        const rep = JSON.parse(await ev(`(async () => { const r = await buildReportPdfBytes(null); const d = await pdfjsLib.getDocument({ data: r.bytes.slice() }).promise; let text = ''; for (let i = 1; i <= d.numPages; i++) { const p = await d.getPage(i); text += (await p.getTextContent()).items.map(x => x.str).join(' ') + ' '; } return JSON.stringify(text.replace(/\\s+/g, ' ')); })()`));
        check('el informe tipográfico recoge la puntuación de la composición y sus criterios', /Composición\s+\d+\/100/.test(rep) && /Alineación \d+/.test(rep) && /Blanco activo \d+/.test(rep) && /Jerarquía \d+/.test(rep), rep.slice(rep.indexOf('Composición') - 20, rep.indexOf('Composición') + 300));

        // ---- Otras familias intactas ----
        await ev("setGridFamily('modular')"); await b.sleep(900);
        const mod = await J("({ badge: document.getElementById('preset-badge').innerText, score: document.getElementById('brockmann-score').innerHTML, n: document.querySelectorAll('#editorial-grid .module-cell').length })");
        check('al salir, la insignia vuelve a ser el nombre de la plantilla y la tarjeta desaparece', !/\/100/.test(mod.badge) && mod.score === '' && mod.n === 8, JSON.stringify(mod));
        await ev('randomizeEditorialLayout()'); await b.sleep(700);
        check('en las demás familias Aleatorio sigue eligiendo plantillas', !/Composición generada/.test(await ev('document.getElementById("toast-msg").innerText')));

        const errs = b.errors().filter(e => !e.includes('blob:null'));
        check('sin errores de consola', errs.length === 0, JSON.stringify(errs));
    } catch (e) { fail++; console.log('FALLO GENERAL', e.stack || e.message, JSON.stringify(b.errors())); }
    console.log(`\nRESULTADO: ${pass} ok, ${fail} fallos`);
    b.close();
})();
