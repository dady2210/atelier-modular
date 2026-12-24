// Familia Müller-Brockmann: retícula derivada de la tipografía (campos de líneas enteras), escala cerrada de cuerpos y matrices de 20/24/32 campos.
const { launch, APP_URL, OUT } = require('./cdp.js');
const path = require('node:path');

let pass = 0, fail = 0;
const check = (n, c, x = '') => { (c ? pass++ : fail++); console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  → ' + x)); };

(async () => {
    const b = await launch({ width: 1500, height: 950 });
    const ev = (x) => b.evaluate(x);
    const J = async (x) => JSON.parse(await ev(`JSON.stringify(${x})`));
    const gridState = () => J(`(() => {
        const grid = document.getElementById('editorial-grid'); const cs = getComputedStyle(grid);
        const rows = cs.gridTemplateRows.split(' ').map(parseFloat);
        const step = state.baselineStep;
        const cells = [...grid.querySelectorAll('.module-cell')].map(c => ({ key: c.getAttribute('data-mod-key'), h: c.getBoundingClientRect().height / view.scale }));
        return { rows, step, gap: parseFloat(cs.rowGap), padTop: parseFloat(cs.paddingTop), padBottom: parseFloat(cs.paddingBottom), sheetH: getSheetDesignSize().h, cells };
    })()`);
    const sizes = () => J(`[...document.querySelectorAll('#editorial-grid [data-fit-role]')].filter(e => !/kicker/.test(e.getAttribute('data-fit-role'))).map(e => parseFloat(getComputedStyle(e).fontSize))`);
    const near = (a, b, t = 0.05) => Math.abs(a - b) <= t;
    const SCALE = [6, 7, 8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 36, 48, 60, 72];
    const inScale = (v) => SCALE.includes(v);

    try {
        await b.goto(APP_URL);
        check('carga sin errores', b.errors().length === 0, JSON.stringify(b.errors()));
        await ev("switchPanelTab('grid')");

        // ---- Entrar en la familia ----
        const opts = await J("[...document.querySelectorAll('#select-grid-family option')].map(o => o.value)");
        check('el selector ofrece 9 familias, con Müller-Brockmann', opts.length === 9 && opts.includes('brockmann'), JSON.stringify(opts));
        await ev("setGridFamily('brockmann')"); await b.sleep(1500);
        const ui = await J(`({ fam: state.gridFamily, step: state.baselineStep, recommended: recommendedBaselineStep(getBodyFontBase()), modularHidden: document.getElementById('modular-controls-block').classList.contains('hidden'), brockHidden: document.getElementById('brockmann-controls-block').classList.contains('hidden'), gapDisabled: document.getElementById('rng-gap').disabled, info: document.getElementById('brockmann-info').innerText, tpl: pageTemplate('right').name, native: !!pageTemplate('right').native })`);
        check('al elegirla: la línea base se ajusta al cuerpo (~1,35×), aparecen sus matrices y el canal se bloquea', ui.fam === 'brockmann' && ui.step === ui.recommended && ui.modularHidden && !ui.brockHidden && ui.gapDisabled, JSON.stringify(ui));
        check('el panel explica la retícula derivada (campo en líneas, canal, medida)', /Campo: \d+ líneas/.test(ui.info) && /canal: 1 línea/.test(ui.info) && /Medida real/.test(ui.info), ui.info);
        check('usa plantillas nativas de su matriz', ui.native, ui.tpl);

        // ---- La retícula nace de la tipografía ----
        const g = await gridState();
        const lines = g.rows[0] / g.step;
        check('todas las filas miden lo mismo y un número entero de líneas', g.rows.every(r => near(r, g.rows[0])) && near(lines, Math.round(lines), 0.01), JSON.stringify(g));
        check('el canal entre campos es exactamente una línea', near(g.gap, g.step), JSON.stringify(g));
        check('el margen superior es múltiplo de la línea base y los márgenes suman la hoja', near(g.padTop / g.step, Math.round(g.padTop / g.step), 0.01) && near(g.padTop + g.padBottom + g.rows.reduce((a, c) => a + c, 0) + g.gap * (g.rows.length - 1), g.sheetH, 0.1), JSON.stringify(g));
        check('cada módulo mide un número entero de líneas (campos + canales)', g.cells.every(c => near(c.h / g.step, Math.round(c.h / g.step), 0.05)), JSON.stringify(g.cells.map(c => [c.key, +(c.h / g.step).toFixed(2)])));

        // ---- Escala cerrada de cuerpos ----
        const s1 = await sizes();
        check('todos los textos usan cuerpos de la serie cerrada', s1.length >= 4 && s1.every(inScale), JSON.stringify(s1));
        const rep = await J('qualityReport && qualityReport.totals');
        const pct = rep.baselineTotal ? (rep.baselineTotal - rep.baselineOff) / rep.baselineTotal : 1;
        check('el texto cae sobre la línea base (al menos el 90 % de las líneas)', pct >= 0.9, JSON.stringify(rep));

        // ---- Matrices de 20 y 32 campos ----
        for (const [cols, rows] of [[4, 5], [4, 8], [4, 6]]) {
            await ev(`setGridMatrix(${cols}, ${rows})`); await b.sleep(900);
            const gs = await gridState();
            const slotsOk = await J(`Object.values(state.currentSlots).every(s => s.c >= 1 && s.c + s.cs - 1 <= ${cols} && s.r >= 1 && s.r + s.rs - 1 <= ${rows})`);
            const l = gs.rows[0] / gs.step;
            check(`matriz ${cols}×${rows}: ${rows} filas de líneas enteras y plantillas dentro de la retícula`, gs.rows.length === rows && near(l, Math.round(l), 0.01) && slotsOk && (await ev('!!pageTemplate("right").native')), JSON.stringify(gs.rows));
            const sc = await sizes();
            check(`matriz ${cols}×${rows}: los cuerpos siguen en la serie`, sc.every(inScale), JSON.stringify(sc));
        }
        // la línea base manda: cambiarla recalcula los campos
        await ev('setBaselineStep(14)'); await b.sleep(900);
        const g14 = await gridState();
        check('al cambiar la línea base los campos se recalculan (canal = 14 pt, filas múltiplo de 14)', near(g14.gap, 14) && near(g14.rows[0] / 14, Math.round(g14.rows[0] / 14), 0.01), JSON.stringify(g14));

        // ---- Doble pliego ----
        await ev('toggleSpreadView()'); await b.sleep(1200);
        const sp = await J(`(() => { const r = (id) => { const cs = getComputedStyle(document.getElementById(id)); return { rows: cs.gridTemplateRows, pad: cs.paddingTop + '|' + cs.paddingBottom }; }; return { right: r('editorial-grid'), left: r('editorial-grid-left'), lt: pageTemplate('left').name, rt: pageTemplate('right').name }; })()`);
        check('doble pliego: las dos hojas comparten la misma retícula derivada y cada una su plantilla', sp.left.rows === sp.right.rows && sp.left.pad === sp.right.pad && sp.lt !== sp.rt, JSON.stringify(sp));
        await ev('toggleSpreadView()'); await b.sleep(700);

        // ---- Salir de la familia ----
        await ev("setGridMatrix(4, 8)"); await b.sleep(700);
        await ev("setGridFamily('modular')"); await b.sleep(1200);
        const out = await J(`({ cols: state.cols, rows: state.rows, ok: Object.values(state.currentSlots).every(s => s.c + s.cs - 1 <= state.cols && s.r + s.rs - 1 <= state.rows), brockHidden: document.getElementById('brockmann-controls-block').classList.contains('hidden'), gap: document.getElementById('rng-gap').disabled, modularHidden: document.getElementById('modular-controls-block').classList.contains('hidden'), native: !!pageTemplate('right').native })`);
        check('al volver a otra familia la matriz pasa a 4×6 válida, con todos los módulos dentro y los controles de la familia ocultos', out.cols === 4 && out.rows === 6 && out.ok && out.brockHidden && !out.gap && !out.modularHidden && !out.native, JSON.stringify(out));
        const gm = await gridState();
        check('la retícula modular de siempre no cambia: su canal es el que elige el usuario, no la línea base', gm.gap === 10 && gm.gap !== gm.step, JSON.stringify(gm));

        // ---- Guardado ----
        await ev("setGridFamily('brockmann'); setGridMatrix(4, 8)"); await b.sleep(900);
        await ev('flushSave()');
        await b.goto(APP_URL); await b.sleep(800);
        const re = await J("({ fam: state.gridFamily, cols: state.cols, rows: state.rows, rowsPx: getComputedStyle(document.getElementById('editorial-grid')).gridTemplateRows })");
        check('al recargar se conservan la familia, la matriz y la retícula derivada', re.fam === 'brockmann' && re.cols === 4 && re.rows === 8 && re.rowsPx.split(' ').length === 8, JSON.stringify(re));

        // ---- Un documento guardado con una matriz que no corresponde a su familia se corrige al cargar ----
        await ev("localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.assign(JSON.parse(localStorage.getItem(STORAGE_KEY)), { gridFamily: 'modular' })))");
        await b.goto(APP_URL); await b.sleep(800);
        const fixed = await J("({ cols: state.cols, rows: state.rows })");
        check('una matriz de 32 campos en una familia clásica se corrige a 4×6 al cargar', fixed.cols === 4 && fixed.rows === 6, JSON.stringify(fixed));

        // ---- Presentación: el sorteo nunca deja una matriz inválida ----
        await ev("setGridFamily('brockmann'); setGridMatrix(4, 8)"); await b.sleep(700);
        const bad = [];
        for (let i = 0; i < 14; i++) {
            await ev('shuffleDesign()'); await b.sleep(120);
            const st = await J("({ fam: state.gridFamily, cols: state.cols, rows: state.rows, ok: matrixAllowed(state.gridFamily, state.cols, state.rows), slots: Object.values(state.currentSlots).every(s => s.r + s.rs - 1 <= state.rows && s.c + s.cs - 1 <= state.cols) })");
            if (!st.ok || !st.slots) bad.push(st);
        }
        check('14 sorteos de diseño: ninguno deja una matriz o unos módulos fuera de la retícula', bad.length === 0, JSON.stringify(bad));

        // ---- Exportación ----
        await ev("setGridFamily('brockmann')"); await b.sleep(900);
        const exp = JSON.parse(await ev(`(async () => { const p = await buildPdfBytes({}); const q = await buildLayerPdfBytes('grid'); const m = await buildLayerPdfBytes('modules'); return JSON.stringify({ pdf: p.bytes.length, warnings: [...p.ctx.warnings], failed: p.ctx.failedImages, grid: q.pages, modules: m.pages }); })()`));
        check('PDF, retícula y módulos se exportan con la retícula Brockmann', exp.pdf > 20000 && exp.warnings.length === 0 && exp.grid === 1 && exp.modules === 1, JSON.stringify(exp));
        const report = JSON.parse(await ev(`(async () => { const r = await buildReportPdfBytes(null); return JSON.stringify({ n: r.pages }); })()`));
        check('el informe tipográfico se genera con la sección de la retícula derivada', report.n >= 2);

        // ---- Fanzine desde una matriz de 32 campos ----
        await ev("setGridMatrix(4, 8)"); await b.sleep(700);
        await ev('toggleZineMode()'); await b.sleep(2500);
        const z = await J("({ cols: state.cols, rows: state.rows, fam: state.gridFamily, ok: zinePageKeys().every(k => Object.values(pageData(k).currentSlots).every(s => s.r + s.rs - 1 <= state.rows && s.c + s.cs - 1 <= state.cols)) })");
        check('el fanzine usa matrices clásicas aunque vengas de 32 campos, con todos los paneles dentro de la retícula', z.cols === 4 && z.rows === 6 && z.ok && z.fam === 'brockmann', JSON.stringify(z));
        const zg = await J("(() => { const cs = getComputedStyle(document.getElementById('editorial-grid')); const rows = cs.gridTemplateRows.split(' ').map(parseFloat); return { r: rows[0] / state.baselineStep, gap: parseFloat(cs.rowGap), step: state.baselineStep }; })()");
        check('en el fanzine la retícula también se deriva de la línea base (A7)', Math.abs(zg.r - Math.round(zg.r)) < 0.01 && zg.gap === zg.step, JSON.stringify(zg));
        await ev('toggleZineMode()'); await b.sleep(1500);
        const back = await J("({ cols: state.cols, rows: state.rows })");
        check('al salir del fanzine vuelve la matriz de 32 campos', back.cols === 4 && back.rows === 8, JSON.stringify(back));

        const errs = b.errors().filter(e => !e.includes('blob:null'));
        check('sin errores de consola', errs.length === 0, JSON.stringify(errs));
    } catch (e) { fail++; console.log('FALLO GENERAL', e.stack || e.message, JSON.stringify(b.errors())); }
    console.log(`\nRESULTADO: ${pass} ok, ${fail} fallos`);
    b.close();
})();
