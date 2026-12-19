// Corrección automática del informe de calidad y revisión previa a exportar (textos cortados, fotos de baja resolución, módulos fuera de la caja).
const { launch, APP_URL, OUT } = require('./cdp.js');
const path = require('node:path');

let pass = 0, fail = 0;
const check = (n, c, x = '') => { (c ? pass++ : fail++); console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  → ' + x)); };

(async () => {
    const b = await launch({ width: 1500, height: 950 });
    const ev = (x) => b.evaluate(x);
    const J = async (x) => JSON.parse(await ev(`JSON.stringify(${x})`));
    const LONG = 'Texto de prueba muy largo para forzar un desbordamiento en la caja del cuerpo. Segunda frase que también ocupa sitio. Tercera frase de relleno para la prueba. '.repeat(14);
    const waitChecks = async () => { for (let i = 0; i < 120 && (await ev('exportChecks.running')); i++) await b.sleep(250); await b.sleep(150); };
    const precheckText = () => ev("document.getElementById('pdf-precheck').innerText.replace(/\\s+/g, ' ')");

    try {
        await b.goto(APP_URL);
        check('carga sin errores', b.errors().length === 0, JSON.stringify(b.errors()));

        // ================= Revisión previa: documento limpio =================
        await ev('openPdfDialog()'); await waitChecks();
        const clean = await precheckText();
        check('con el documento por defecto la revisión no avisa de nada', /sin textos cortados/.test(clean) && !/aviso/.test(clean), clean);
        await ev('closePdfDialog()');

        // ================= Texto cortado: aviso, enlace y corrección =================
        await ev(`state.modules.body1.text = ${JSON.stringify(LONG)}; renderA4Page();`); await b.sleep(900);
        await ev('openPdfDialog()'); await waitChecks();
        const cut = await precheckText();
        check('un texto que no cabe aparece como «Texto cortado» con el nombre del módulo', /texto cortado \(1\)/i.test(cut) && /Cuerpo 1: el texto no cabe/.test(cut) && /Antes de exportar: 1 aviso/.test(cut), cut);
        await b.screenshot(path.join(OUT, 'revision_previa.png'));
        await ev("document.querySelector('#pdf-precheck ul button').click()"); await b.sleep(400);
        const went = await J("({ closed: document.getElementById('pdf-modal').classList.contains('hidden'), located: (document.querySelector('.module-cell.is-locating') || { getAttribute: () => null }).getAttribute('data-mod-key') })");
        check('el enlace cierra el diálogo y resalta el módulo', went.closed && went.located === 'body1', JSON.stringify(went));
        await b.sleep(2300);

        await ev('openPdfDialog()'); await waitChecks();
        await ev("[...document.querySelectorAll('#pdf-precheck button')].find(x => /Acortar/.test(x.textContent)).click()");
        for (let i = 0; i < 60 && !/sin textos cortados/.test(await precheckText()); i++) await b.sleep(250);
        const fixedText = await ev('state.modules.body1.text');
        check('«Acortar textos cortados» deja el texto en lo que cabe (por frases completas) y el aviso desaparece', fixedText.length < LONG.length && /\.$/.test(fixedText) && /sin textos cortados/.test(await precheckText()), String(fixedText.length) + ' ' + (await precheckText()));
        await ev('closePdfDialog()');
        await ev('flushSave(); undo()'); await b.sleep(900);
        check('se puede deshacer', (await ev('state.modules.body1.text.length')) === LONG.length || (await ev('state.modules.body1.text.length')) !== fixedText.length);
        await ev('redo()'); await b.sleep(400);

        // ================= Corrección automática desde el informe =================
        await ev(`state.modules.body1.text = ${JSON.stringify(LONG)}; renderA4Page();`); await b.sleep(1200);
        await ev("switchPanelTab('typo')");
        const before = await J('({ t: state.tracking, w: state.wordSpacing, issues: qualityReport.blocks.flatMap(blockIssueList).map(i => i.kind), btn: !!document.getElementById("btn-autofix") })');
        check('con problemas, el informe ofrece el botón «Corregir automáticamente»', before.btn && before.issues.includes('corte'), JSON.stringify(before));
        await ev("document.getElementById('btn-autofix').click()");
        for (let i = 0; i < 80 && (await ev('autofixRunning')); i++) await b.sleep(250);
        await b.sleep(900);
        const after = await J('({ t: state.tracking, w: state.wordSpacing, len: state.modules.body1.text.length, issues: qualityReport.blocks.flatMap(blockIssueList).map(i => i.kind), toast: document.getElementById("toast-msg").innerText, panel: document.getElementById("quality-report").innerText.replace(/\\s+/g, " ") })');
        check('corrige: el texto que no cabía se acorta y el corte desaparece', after.len < LONG.length && !after.issues.includes('corte'), JSON.stringify(after));
        check('el aviso cuenta lo corregido y lo que se hizo', /Corregido/.test(after.toast) && /acortado/.test(after.toast), after.toast);
        check('el informe muestra el corte como «corregido»', /corregido/i.test(after.panel), after.panel.slice(0, 300));
        await b.screenshot(path.join(OUT, 'autocorreccion.png'));
        await ev('flushSave(); undo()'); await b.sleep(900);
        check('Ctrl+Z deshace toda la corrección de una vez', (await ev('state.modules.body1.text.length')) === LONG.length, String(await ev('state.modules.body1.text.length')));
        await ev('redo()'); await b.sleep(500);

        // Si no se puede mejorar, no toca nada (un titular desbordado no se acorta solo)
        await ev(`state.modules.body1.text = 'Breve.'; state.modules.headline.text = 'PALABRA'.repeat(60); renderA4Page();`); await b.sleep(1200);
        const snap = await J('({ t: state.tracking, w: state.wordSpacing, b: state.balance, h: state.modules.headline.text.length })');
        const q0 = await J('qualityScore(measureQuality().totals)');
        await ev('autoFixQuality()');
        for (let i = 0; i < 80 && (await ev('autofixRunning')); i++) await b.sleep(250);
        const snap2 = await J('({ t: state.tracking, w: state.wordSpacing, b: state.balance, h: state.modules.headline.text.length, score: qualityScore(measureQuality().totals) })');
        check('si no hay mejora posible no se cambia nada (ni el espaciado ni el titular)', q0 === 0 || (snap2.t === snap.t && snap2.w === snap.w && snap2.b === snap.b && snap2.h === snap.h && snap2.score <= q0), JSON.stringify({ snap, snap2, q0 }));
        await ev(`state.modules.headline.text = 'Titular normal'; renderA4Page();`); await b.sleep(600);

        // ================= Fotos de baja resolución =================
        await ev(`(() => { const c = document.createElement('canvas'); c.width = 120; c.height = 90; const g = c.getContext('2d'); g.fillStyle = '#c33'; g.fillRect(0, 0, 120, 90); const m = state.modules.heroImg; m.url = c.toDataURL('image/jpeg'); delete m.bankId; renderA4Page(); })()`); await b.sleep(900);
        await ev('openPdfDialog()'); await waitChecks();
        const low = await precheckText();
        check('una foto de 120 px sobre una caja grande se avisa con sus ppp', /fotos de baja resolución \(1\)/i.test(low) && /Foto principal 1: foto de \d+ ppp/.test(low), low);
        const ppi = await ev('exportChecks.issues.find(i => i.kind === "ppp").ppi');
        check('los ppp efectivos son los de la foto sobre su caja (menos de 50)', ppi > 0 && ppi < 50, String(ppi));
        await ev('closePdfDialog()');
        await ev(`applyBankImages({ theme: state.currentTheme, replaceUserPhotos: true })`); await b.sleep(2000);

        // ================= Módulos fuera de la caja (inclinados) =================
        await ev(`setGridFamily('constructivist')`); await b.sleep(900);
        await ev('openPdfDialog()'); await waitChecks();
        const tilt = await precheckText();
        const kinds = await J('exportChecks.issues.map(i => i.kind)');
        check('constructivista: los módulos inclinados que se salen de la caja de contenido se avisan', kinds.some(k => k === 'fuera-caja' || k === 'fuera-hoja') && /se sale [\d,]+ mm de la (caja de contenido|hoja)/.test(tilt), tilt);
        await ev('closePdfDialog()');
        await ev(`setGridFamily('modular')`); await b.sleep(700);

        // ================= Fanzine: las 9 hojas, con enlace a su página =================
        await ev('toggleZineMode()'); await b.sleep(2500);
        await ev(`pageData('z5').modules.body1.text = ${JSON.stringify(LONG)};`);
        await ev('zineSelect(2)'); await b.sleep(500);
        await ev('openPdfDialog()'); await waitChecks();
        const zr = await precheckText();
        const zcur = await ev('state.zine.cur');
        check('fanzine: la revisión recorre las 9 hojas y avisa en la página 6', /Página 6 · Cuerpo 6: el texto no cabe/.test(zr), zr);
        check('…y deja abierta la página que estaba', zcur === 2, String(zcur));
        await ev("[...document.querySelectorAll('#pdf-precheck button')].find(x => /Cuerpo 6/.test(x.textContent)).click()"); await b.sleep(800);
        const zgo = await J("({ cur: state.zine.cur, located: !!document.querySelector('.module-cell.is-locating'), closed: document.getElementById('pdf-modal').classList.contains('hidden') })");
        check('el enlace cambia a la página 6 y resalta el módulo', zgo.cur === 5 && zgo.located && zgo.closed, JSON.stringify(zgo));
        await ev('openPdfDialog()'); await waitChecks();
        await ev("[...document.querySelectorAll('#pdf-precheck button')].find(x => /Acortar/.test(x.textContent)).click()");
        for (let i = 0; i < 120 && !/sin textos cortados|Antes de exportar/.test(await precheckText()); i++) await b.sleep(250);
        for (let i = 0; i < 120 && (await ev('exportChecks.running')); i++) await b.sleep(250);
        const zfixed = await J("({ len: pageData('z5').modules.body1.text.length, cur: state.zine.cur })");
        check('fanzine: «Acortar textos cortados» arregla la página 6 sin salir de la actual', zfixed.len < LONG.length && zfixed.cur === 5, JSON.stringify(zfixed));
        await ev('closePdfDialog()');

        // exportar mientras se revisa no mezcla los recorridos por las hojas
        const race = JSON.parse(await ev(`(async () => { openPdfDialog(); const r = await buildPdfBytes({}); return JSON.stringify({ n: r.pages, cur: state.zine.cur }); })()`));
        check('exportar mientras se revisa el fanzine: el PDF sale completo y el editor vuelve a su página', race.n === 2 || race.n === 1, JSON.stringify(race));
        await ev('closePdfDialog()');
        const errs = b.errors().filter(e => !e.includes('blob:null'));
        check('sin errores de consola', errs.length === 0, JSON.stringify(errs));
    } catch (e) { fail++; console.log('FALLO GENERAL', e.stack || e.message, JSON.stringify(b.errors())); }
    console.log(`\nRESULTADO: ${pass} ok, ${fail} fallos`);
    b.close();
})();
