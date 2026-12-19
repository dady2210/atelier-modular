// Acabado de imprenta de la pantalla completa (textura, sombras, descalce): solo se ve en pantalla, no entra en lo que se exporta.
const { launch, APP_URL, OUT } = require('./cdp.js');
const path = require('node:path');

let pass = 0, fail = 0;
const check = (n, c, x = '') => { (c ? pass++ : fail++); console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  → ' + x)); };

(async () => {
    const b = await launch({ width: 1500, height: 950 });
    const ev = (x) => b.evaluate(x);
    const J = async (x) => JSON.parse(await ev(`JSON.stringify(${x})`));
    try {
        await b.goto(APP_URL);
        check('carga sin errores', b.errors().length === 0, JSON.stringify(b.errors()));

        await ev('setPresentationUI(true)'); await b.sleep(500);
        const st = () => J("({ mode: present.textureMode, cls: [...document.body.classList].filter(c => c.startsWith('print-finish-')) })");
        const s0 = await st();
        check('al entrar en pantalla completa se aplica el acabado satinado', s0.mode === 'glossy' && s0.cls.join() === 'print-finish-glossy', JSON.stringify(s0));
        const tex = await J("(() => { const cs = getComputedStyle(document.getElementById('a4-sheet'), '::before'); return { content: cs.content, blend: cs.mixBlendMode, h1: getComputedStyle(document.querySelector('#editorial-grid [data-fit-role=\"headline\"]')).textShadow }; })()");
        check('la hoja lleva la capa de textura y el descalce de color en el titular', tex.content === '""' && tex.blend === 'multiply' && /rgba\(0, 205, 245/.test(tex.h1), JSON.stringify(tex));
        await b.screenshot(path.join(OUT, 'acabado_satinado.png'));
        for (const expected of ['newsprint', 'off', 'glossy']) {
            await b.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 't', code: 'KeyT', text: 't' });
            await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 't', code: 'KeyT' });
            await b.sleep(250);
            const s = await st();
            check(`la tecla T pasa al acabado «${expected}»`, s.mode === expected && s.cls.join() === 'print-finish-' + expected, JSON.stringify(s));
        }
        check('en pantalla completa T no dispara «Renovar textos»', (await ev('document.getElementById("toast-msg").innerText')).indexOf('Textos editoriales renovados') === -1);

        // Capturas limpias: durante la captura el acabado se retira y después se restaura
        await ev(`window.__seen = []; const o = modernScreenshot.domToCanvas; modernScreenshot.domToCanvas = async (...a) => { window.__seen.push([...document.body.classList].filter(c => c.startsWith('print-finish-')).join()); return o.apply(modernScreenshot, a); };`);
        await ev('captureStageCanvas(1)'); await b.sleep(300);
        await ev('captureStageCanvas(1, { keepFinish: true })'); await b.sleep(300);
        const seen = await J('window.__seen');
        const after = await st();
        check('una captura (PNG, miniatura de favorito) se hace sin el acabado de pantalla completa', seen[0] === 'print-finish-off', JSON.stringify(seen));
        check('…salvo que se pida conservarlo (vista de la hoja del fanzine)', seen[1] === 'print-finish-glossy', JSON.stringify(seen));
        check('después de capturar el acabado vuelve a como estaba', after.cls.join() === 'print-finish-glossy', JSON.stringify(after));
        await ev('setPresentationUI(false)'); await b.sleep(300);
        check('al salir de pantalla completa no queda ninguna clase de acabado', (await st()).cls.length === 0);

        // Fanzine: la hoja de 8 páginas se vuelve a dibujar al cambiar de acabado
        await ev('toggleZineMode()'); await b.sleep(2500);
        await ev('setPresentationUI(true)');
        for (let i = 0; i < 80 && (await ev('zineSheetView.busy || !document.getElementById("zine-sheet-canvas")')); i++) await b.sleep(250);
        await ev('window.__refreshed = 0; const r = zineRefreshSheetView; zineRefreshSheetView = function () { window.__refreshed++; return r.apply(this, arguments); };');
        await b.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 't', code: 'KeyT', text: 't' });
        await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 't', code: 'KeyT' });
        await b.sleep(400);
        check('en el fanzine, T vuelve a dibujar la hoja con el nuevo acabado', (await ev('window.__refreshed')) >= 1);
        for (let i = 0; i < 100 && (await ev('zineSheetView.busy')); i++) await b.sleep(250);
        await ev('setPresentationUI(false)'); await b.sleep(300);

        const errs = b.errors().filter(e => !e.includes('blob:null'));
        check('sin errores de consola', errs.length === 0, JSON.stringify(errs));
    } catch (e) { fail++; console.log('FALLO GENERAL', e.stack || e.message, JSON.stringify(b.errors())); }
    console.log(`\nRESULTADO: ${pass} ok, ${fail} fallos`);
    b.close();
})();
