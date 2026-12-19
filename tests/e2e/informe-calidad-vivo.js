// El informe de calidad se actualiza solo con cada cambio, avisa de lo corregido y de lo nuevo, y localiza el módulo.
const { launch, APP_URL, OUT } = require('./cdp.js');
const path = require('node:path');

let pass = 0, fail = 0;
const check = (n, c, x = '') => { (c ? pass++ : fail++); console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  → ' + x)); };

(async () => {
    const b = await launch({ width: 1500, height: 950 });
    const ev = (x) => b.evaluate(x);
    const J = async (x) => JSON.parse(await ev(`JSON.stringify(${x})`));
    const panelText = () => ev("document.getElementById('quality-report').innerText.replace(/\\s+/g, ' ')");
    const waitMeasured = async (since) => { for (let i = 0; i < 60; i++) { if ((await ev('qualityReport && qualityReport.at')) > since) return true; await b.sleep(100); } return false; };
    const LONG = 'Texto de prueba muy largo para forzar un desbordamiento en la caja del cuerpo. '.repeat(40);

    try {
        await b.goto(APP_URL);
        check('carga sin errores', b.errors().length === 0, JSON.stringify(b.errors()));
        await ev("switchPanelTab('typo')");
        await b.sleep(600);

        const first = await panelText();
        check('el informe muestra la hora de la última medición y el botón «Medir ahora»', /Actualizado a las \d{1,2}:\d{2}:\d{2}/.test(first) && /Medir ahora/.test(first), first.slice(0, 200));

        // ---- Se actualiza solo con un cambio de contenido ----
        const t0 = await ev('Date.now()');
        await ev(`state.modules.body1.text = ${JSON.stringify(LONG)}; renderA4Page();`);
        check('tras cambiar el texto se vuelve a medir sin pulsar nada', await waitMeasured(t0));
        const broken = await panelText();
        check('un texto que no cabe aparece como problema del módulo, con su nombre numerado', /Cuerpo 1: el texto no cabe/.test(broken), broken.slice(0, 400));
        check('la barra de calidad de la cabecera refleja el corte', /\d+ Cortes/.test(await ev("document.getElementById('quality-inspector-bar').innerText")));

        // ---- Corregir: aparece como corregido ----
        const t1 = await ev('Date.now()');
        await ev(`state.modules.body1.text = 'Un párrafo breve que sí cabe.'; renderA4Page();`);
        await waitMeasured(t1);
        const fixed = await panelText();
        check('al corregirlo, el problema sale como «corregido» (tachado) y ya no está entre los pendientes', /corregido/i.test(fixed) && /Cuerpo 1: el texto no cabe/.test(fixed) && (await ev("document.querySelectorAll('#quality-report ul:first-of-type li').length")) >= 1, fixed.slice(0, 500));
        check('el informe de la cabecera vuelve a 0 cortes', !/Cortes/.test(await ev("document.getElementById('quality-inspector-bar').innerText")));

        // ---- Lo nuevo se marca ----
        const t2 = await ev('Date.now()');
        await ev(`state.modules.body1.text = ${JSON.stringify(LONG)}; renderA4Page();`);
        await waitMeasured(t2);
        check('un problema que reaparece se marca «nuevo» y sale de «corregido»', /nuevo/i.test(await panelText()) && !/corregido/.test(await panelText()), (await panelText()).slice(0, 400));
        await ev(`state.modules.body1.text = 'Texto breve otra vez.'; renderA4Page();`); await b.sleep(900);

        // ---- Mientras se escribe (sin salir del campo) ----
        const t3 = await ev('Date.now()');
        await ev(`(() => { const el = document.querySelector('#editorial-grid [data-fit-role="body-copy"]'); el.focus(); el.textContent = ${JSON.stringify(LONG)}; el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
        check('al escribir en un módulo el informe se actualiza sin esperar a salir del campo', await waitMeasured(t3));
        await ev('document.activeElement.blur()'); await b.sleep(900);
        await ev(`state.modules.body1.text = 'Texto breve.'; renderA4Page();`); await b.sleep(900);

        // ---- Medir ahora ----
        const t4 = await ev('Date.now()');
        await ev('runQualityMeasure()');
        check('«Medir ahora» mide al instante', (await ev('qualityReport.at')) >= t4);

        // ---- Localizar ----
        await ev(`state.modules.body1.text = ${JSON.stringify(LONG)}; renderA4Page();`); await b.sleep(900);
        await ev("document.querySelector('#quality-report ul button').click()"); await b.sleep(400);
        const loc = await J("({ located: !!document.querySelector('.module-cell.is-locating'), key: (document.querySelector('.module-cell.is-locating') || { getAttribute: () => null }).getAttribute('data-mod-key') })");
        check('pulsar un problema resalta el módulo en la hoja', loc.located && loc.key === 'body1', JSON.stringify(loc));
        await b.screenshot(path.join(OUT, 'informe_vivo.png'));
        await b.sleep(2200);
        check('el resalte se apaga solo', (await ev("document.querySelectorAll('.module-cell.is-locating').length")) === 0);

        // ---- Pliego: cada hoja con su número ----
        await ev(`state.modules.body1.text = 'Breve.'; toggleSpreadView()`); await b.sleep(1200);
        await ev(`state.left.modules.body1.text = ${JSON.stringify(LONG)}; renderA4Page();`); await b.sleep(1000);
        const spread = await panelText();
        check('en pliego el problema se atribuye a la hoja correcta (izquierda = 1)', /Cuerpo 1: el texto no cabe/.test(spread) && !/Cuerpo 2: el texto no cabe/.test(spread), spread.slice(0, 300));
        await ev('toggleSpreadView()'); await b.sleep(800);

        // ---- Fanzine: medir las 9 páginas ----
        await ev('toggleZineMode()'); await b.sleep(2500);
        await ev('zineSelect(3)'); await b.sleep(600);
        check('en el fanzine el informe dice que mide la página abierta y ofrece medir las 9', /mide la página abierta/.test(await panelText()) && /Medir las 9 páginas/.test(await panelText()));
        await ev(`pageData('z5').modules.body1.text = ${JSON.stringify(LONG)}`);
        await ev('measureZineQuality()');
        for (let i = 0; i < 80 && !(await ev('qualityZine && !qualityZineRunning')); i++) await b.sleep(250);
        await b.sleep(800);
        const zq = await J("({ rows: qualityZine.rows.map(r => [r.index, r.issues.length]), cur: state.zine.cur, text: document.getElementById('quality-report').innerText.replace(/\\s+/g, ' ') })");
        check('mide las 9 hojas y vuelve a la página que estaba abierta', zq.rows.length === 9 && zq.cur === 3, JSON.stringify(zq.rows));
        check('encuentra el problema en la página 6 (panel 5) y lo lista con botón para ir a ella', (zq.rows.find(r => r[0] === 5) || [0, 0])[1] >= 1 && /Fanzine completo/.test(zq.text) && /Página 6/.test(zq.text), zq.text.slice(-400));
        await ev(`pageData('z5').modules.body1.text = 'Breve.'; state.modules.body1.text += ' ';  renderA4Page()`); await b.sleep(900);
        check('tras otro cambio el resumen del fanzine se marca como desactualizado', /desactualizado/.test(await panelText()));

        const errs = b.errors().filter(e => !e.includes('blob:null'));
        check('sin errores de consola', errs.length === 0, JSON.stringify(errs));
    } catch (e) { fail++; console.log('FALLO GENERAL', e.stack || e.message, JSON.stringify(b.errors())); }
    console.log(`\nRESULTADO: ${pass} ok, ${fail} fallos`);
    b.close();
})();
