// Fase C de Müller-Brockmann: consejos de composición y sugerencias de medida en el informe de calidad, y estilo tipográfico suizo.
const { launch, APP_URL, OUT } = require('./cdp.js');
const path = require('node:path');

let pass = 0, fail = 0;
const check = (n, c, x = '') => { (c ? pass++ : fail++); console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  → ' + x)); };

(async () => {
    const b = await launch({ width: 1500, height: 950 });
    const ev = (x) => b.evaluate(x);
    const J = async (x) => JSON.parse(await ev(`JSON.stringify(${x})`));
    const panel = () => ev("document.getElementById('quality-report').innerText.replace(/\\s+/g, ' ')");
    const waitMeasured = async (since) => { for (let i = 0; i < 60; i++) { if ((await ev('qualityReport && qualityReport.at')) > since) return true; await b.sleep(100); } return false; };
    const remeasure = async () => { const t = await ev('Date.now()'); await ev('runQualityMeasure()'); await waitMeasured(t - 1); await b.sleep(250); };

    try {
        await b.goto(APP_URL);
        check('carga sin errores', b.errors().length === 0, JSON.stringify(b.errors()));
        await ev("switchPanelTab('typo'); setGridFamily('brockmann')"); await b.sleep(1500);
        await remeasure();

        // ---- Consejos de composición en el informe ----
        const p0 = await panel();
        check('el informe de calidad incluye la sección Müller-Brockmann con la puntuación de la composición', /Müller-Brockmann/i.test(p0) && /\d+\/100/.test(p0) && /Generar composición/.test(p0), p0.slice(0, 400));

        // composición mala a propósito: titular en el último rincón, módulos dispersos
        await ev(`(() => { const s = pageData('right').currentSlots; s.headline = { c: 4, cs: 1, r: 6, rs: 1 }; s.masthead = { c: 1, cs: 1, r: 6, rs: 1 }; s.body1 = { c: 2, cs: 2, r: 2, rs: 2 }; s.heroImg = { c: 4, cs: 1, r: 1, rs: 1 }; delete s.deck; delete s.quote; delete s.secondaryImg; delete s.colophon; renderA4Page(); })()`);
        await b.sleep(700); await remeasure();
        const bad = await J("({ score: evaluateBrockmannPage('right').score, weak: evaluateBrockmannPage('right').criteria.filter(c => c.value < 0.6).map(c => c.id) })");
        const p1 = await panel();
        check('una composición floja muestra sus criterios más bajos con el consejo para mejorarlos', bad.weak.length >= 2 && /Alineación|Jerarquía|Equilibrio|Orden de lectura|Cohesión|Proporciones|Blanco/.test(p1) && /(llévalos|agranda|reparte|cabecera y titular|junta|ajusta el blanco|busca 1:1)/i.test(p1), JSON.stringify(bad) + ' ' + p1.slice(0, 500));
        await b.screenshot(path.join(OUT, 'brockmann_consejos.png'));

        // el botón del informe genera y mejora
        await ev("[...document.querySelectorAll('#quality-report button')].find(x => /Generar composición/.test(x.textContent)).click()"); await b.sleep(1200);
        const better = await J("evaluateBrockmannPage('right').score");
        check('«Generar composición» desde el informe mejora la puntuación', better > bad.score + 10, JSON.stringify([bad.score, better]));

        // ---- Sugerencias de medida de línea ----
        await ev("setGridMatrix(4, 6)"); await b.sleep(500);
        await ev(`(() => { const s = pageData('right').currentSlots; Object.keys(s).forEach(k => delete s[k]); s.headline = { c: 1, cs: 4, r: 1, rs: 1 }; s.body1 = { c: 1, cs: 4, r: 2, rs: 3 }; renderA4Page(); const el = document.querySelector('#editorial-grid [data-fit-role="body-copy"]'); el.style.columnCount = '1'; el.style.fontSize = '7px'; })()`);
        await b.sleep(500); await remeasure();
        const wide = await J("({ measure: (qualityReport.blocks.find(b => b.key === 'body1') || {}).measure, text: document.getElementById('quality-report').innerText.replace(/\\s+/g, ' ') })");
        check('un cuerpo a cuatro columnas da líneas largas y se sugiere estrechar o poner dos columnas', wide.measure && wide.measure.median > 80 && /líneas de ~\d+ caracteres \(lo cómodo es 45–75\): estrecha el módulo/.test(wide.text), JSON.stringify(wide.measure) + ' ' + wide.text.slice(-300));
        await ev(`(() => { const s = pageData('right').currentSlots; s.body1 = { c: 1, cs: 1, r: 2, rs: 5 }; renderA4Page(); const el = document.querySelector('#editorial-grid [data-fit-role="body-copy"]'); el.style.fontSize = '11px'; })()`);
        await b.sleep(500); await remeasure();
        const narrow = await J("({ measure: (qualityReport.blocks.find(b => b.key === 'body1') || {}).measure, text: document.getElementById('quality-report').innerText.replace(/\\s+/g, ' ') })");
        check('una columna muy estrecha da líneas cortas y se sugiere ensanchar', narrow.measure && narrow.measure.median < 30 && /muy cortas/.test(narrow.text), JSON.stringify(narrow.measure) + ' ' + narrow.text.slice(-300));
        const chips = await ev("document.getElementById('quality-inspector-bar').innerText.replace(/\\s+/g, ' ')");
        check('las sugerencias no cuentan como problemas (la barra de la cabecera no cambia) ni activan la corrección automática', !/Cortes/.test(chips) && (await ev("!!document.getElementById('btn-autofix')")) === (await J("qualityReport.blocks.flatMap(blockIssueList).length > 0")), chips);

        // ---- Demasiados cuerpos distintos ----
        await ev(`(() => { document.querySelectorAll('#editorial-grid [data-fit-role]').forEach((el, i) => { if (el.getAttribute('data-fit-role') !== 'deck-kicker') el.style.fontSize = [36, 20, 14, 9, 7.5, 11][i % 6] + 'px'; }); paintQuality(); })()`);
        await b.sleep(400);
        const sizesText = await panel();
        // con dos módulos solo hay 2 cuerpos: se añaden módulos para pasar de 4
        await ev(`(() => { const s = pageData('right').currentSlots; s.deck = { c: 1, cs: 2, r: 5, rs: 1 }; s.quote = { c: 3, cs: 2, r: 5, rs: 1 }; s.colophon = { c: 1, cs: 2, r: 6, rs: 1 }; s.masthead = { c: 3, cs: 2, r: 6, rs: 1 }; renderA4Page(); })()`);
        await b.sleep(900);
        await ev(`(() => { const sizes = { headline: 36, 'deck-copy': 20, 'body-copy': 14, 'quote-copy': 9, 'colophon-copy': 7.5 }; document.querySelectorAll('#editorial-grid [data-fit-role]').forEach(el => { const v = sizes[el.getAttribute('data-fit-role')]; if (v) el.style.fontSize = v + 'px'; }); paintQuality(); })()`);
        await b.sleep(400);
        const many = await panel();
        check('con más de 4 cuerpos distintos en la página se sugiere reducirlos', /5 cuerpos distintos en la página/.test(many) && /conviene no pasar de 4/.test(many), many.slice(-400) + ' | previo: ' + sizesText.slice(-100));

        // ---- Se pueden ocultar (preferencia de la persona) ----
        await ev("document.querySelector('#quality-report input[type=checkbox]').click()"); await b.sleep(400);
        const off = await J("({ stored: localStorage.getItem(SUGGESTIONS_KEY), text: document.getElementById('quality-report').innerText })");
        check('desmarcar las sugerencias las oculta y lo recuerda', off.stored === 'off' && !/lo cómodo es 45–75|cuerpos distintos/.test(off.text), JSON.stringify(off).slice(0, 300));
        await b.goto(APP_URL); await b.sleep(800);
        check('al recargar siguen ocultas', (await ev("suggestionsEnabled()")) === false);
        await ev("toggleQualitySuggestions(true)"); await b.sleep(300);
        check('y se pueden volver a mostrar', (await ev("suggestionsEnabled()")) === true && (await ev('localStorage.getItem(SUGGESTIONS_KEY)')) === 'on');

        // ---- En otras familias: sugerencias sí, consejos de Brockmann no ----
        await ev("setGridFamily('modular')"); await b.sleep(1000); await remeasure();
        const mod = await panel();
        check('en las otras familias no aparecen los consejos de Müller-Brockmann', !/Müller-Brockmann/i.test(mod) && !/Composición equilibrada según las reglas/.test(mod), mod.slice(0, 300));

        // ---- Estilo suizo ----
        await ev("setGridFamily('brockmann')"); await b.sleep(1200);
        await ev("selectModule('right', 'body1'); setTypoScope('block')");
        await ev("document.getElementById('rng-tracking').value = '0.05'; applyTypographySettings();"); await b.sleep(400);
        const pre = await J("({ pair: state.fontPair, align: state.bodyAlign, hyph: state.hyphens, drop: state.dropCap, own: state.modules.body1.style })");
        await ev('flushSave(); applySwissStyle()'); await b.sleep(1200);
        const sw = await J("({ pair: state.fontPair, align: state.bodyAlign, hyph: state.hyphens, drop: state.dropCap, bal: state.balance, tr: state.tracking, ws: state.wordSpacing, select: document.getElementById('select-font-pair').value, chkH: document.getElementById('chk-hyphens').checked, chkD: document.getElementById('chk-dropcap').checked, own: state.modules.body1.style, family: getComputedStyle(document.querySelector('#editorial-grid [data-fit-role=\"headline\"]')).fontFamily, bodyFam: getComputedStyle(document.querySelector('#editorial-grid [data-fit-role=\"body-copy\"]')).fontFamily })");
        check('el estilo suizo pone Inter, bandera izquierda, sin silabeo ni capitular y sin ajustes de espaciado', sw.pair === 'swiss' && sw.align === 'left' && sw.hyph === false && sw.drop === false && sw.bal === true && sw.tr === 0 && sw.ws === 0 && /Inter/.test(sw.family) && /Inter/.test(sw.bodyFam), JSON.stringify(sw));
        check('los controles del panel reflejan el estilo', sw.select === 'swiss' && sw.chkH === false && sw.chkD === false, JSON.stringify(sw));
        check('los ajustes propios de un bloque se conservan', sw.own && sw.own.tracking === 0.05, JSON.stringify(sw.own));
        await ev('flushSave(); undo()'); await b.sleep(1000);
        const un = await J("({ pair: state.fontPair, hyph: state.hyphens, drop: state.dropCap })");
        check('se puede deshacer', un.pair === pre.pair && un.hyph === pre.hyph && un.drop === pre.drop, JSON.stringify([pre, un]));

        const errs = b.errors().filter(e => !e.includes('blob:null'));
        check('sin errores de consola', errs.length === 0, JSON.stringify(errs));
    } catch (e) { fail++; console.log('FALLO GENERAL', e.stack || e.message, JSON.stringify(b.errors())); }
    console.log(`\nRESULTADO: ${pass} ok, ${fail} fallos`);
    b.close();
})();
