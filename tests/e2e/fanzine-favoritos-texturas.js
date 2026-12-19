// Pruebas E2E: Favoritos en Fanzine (guardado, aplicación, cruce A4<->Fanzine y Presentación)
// + menú y previsualización de Texturas de Papel en el editor (panel lateral y menú Vista).
const { launch, APP_URL } = require('./cdp.js');

let pass = 0, fail = 0;
const check = (n, c, x = '') => {
    (c ? pass++ : fail++);
    console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  → ' + x));
};

(async () => {
    const b = await launch({ width: 1550, height: 950 });
    const ev = (x) => b.evaluate(x);
    const J = async (x) => JSON.parse(await ev(`JSON.stringify(${x})`));
    const JA = async (x) => JSON.parse(await ev(`(async () => JSON.stringify(await (${x})))()`));
    const key = (init) => ev(`(() => { const e = new KeyboardEvent('keydown', Object.assign({ bubbles: true, cancelable: true }, ${JSON.stringify(init)})); window.dispatchEvent(e); return e.defaultPrevented; })()`);

    try {
        await b.goto(APP_URL);
        check('arranque sin errores', b.errors().length === 0, JSON.stringify(b.errors()));

        // ---- 1. Favorito normal + entrar a Fanzine ----
        await ev(`applyPaletteByIndex(2); setGridFamily('modular');`);
        await b.sleep(300);
        const normalFav = await JA(`saveFavorite()`);
        check('favorito normal guardado', !!(normalFav && normalFav.isNew && !normalFav.favorite.design.zine), JSON.stringify(normalFav));

        await ev(`zineEnter();`);
        await b.sleep(500);
        await ev(`setGridFamily('collage'); applyPaletteByIndex(1); randomizeEditorialLayout();`);
        await b.sleep(400);

        // Guardar Fanzine en favoritos
        const zFav = await JA(`saveFavorite()`);
        check('guardar favorito en fanzine crea entrada con design.zine',
            !!(zFav && zFav.isNew && zFav.favorite.design.zine && zFav.favorite.name.startsWith('Fanzine ·')),
            JSON.stringify(zFav));
        for (let i = 0; i < 100 && !(await ev(`favorites[0] && favorites[0].thumb !== null`)); i++) await b.sleep(200);
        const uiZineFav = await J(`({
            hasThumb: !!(favorites[0] && favorites[0].thumb && favorites[0].thumb.startsWith('data:image/jpeg')),
            hasBadge: document.getElementById('favorites-list').innerHTML.includes('Fanzine')
        })`);
        check('miniatura y etiqueta FANZINE generadas para favorito de fanzine',
            uiZineFav.hasThumb && uiZineFav.hasBadge, JSON.stringify(uiZineFav));

        const zDup = await JA(`saveFavorite()`);
        const zCount = await ev(`favorites.length`);
        check('guardar mismo fanzine no duplica', !!(zDup && !zDup.isNew && zCount === 2), JSON.stringify({ zDup, zCount }));

        // Editar texto + cambiar diseño de fanzine, y aplicar el favorito de fanzine
        await ev(`state.modules.headline.text = 'GAGA COLLAGE EDITADO'; renderA4Page(); setGridFamily('riot'); applyPaletteByIndex(5);`);
        await b.sleep(300);
        const afterZineApply = await J(`(() => {
            applyFavorite(favorites[0].id);
            return {
                zineActive: zineActive(),
                fmt: state.paperFormat,
                fam: state.gridFamily,
                paper: state.paperTheme,
                head: state.modules.headline.text
            };
        })()`);
        check('aplicar favorito de fanzine restaura retícula/paleta sin perder textos',
            afterZineApply.zineActive && afterZineApply.fmt === 'a7'
            && afterZineApply.fam === 'collage' && afterZineApply.paper === 'white'
            && afterZineApply.head === 'GAGA COLLAGE EDITADO',
            JSON.stringify(afterZineApply));

        // Cruce: aplicar favorito normal en modo fanzine mantiene A7
        const crossToZine = await J(`(() => {
            applyFavorite(favorites[1].id);
            return { zineActive: zineActive(), fmt: state.paperFormat, fam: state.gridFamily, accent: state.accentColor };
        })()`);
        check('aplicar favorito normal dentro del fanzine conserva formato A7',
            crossToZine.zineActive && crossToZine.fmt === 'a7' && crossToZine.fam === 'modular' && crossToZine.accent === '#2563eb',
            JSON.stringify(crossToZine));

        // Guardar favorito desde Presentación en fanzine (S)
        await ev(`setPresentationUI(true)`);
        await b.sleep(500);
        await key({ key: ' ', code: 'Space' });
        await b.sleep(700);
        const beforePresCount = await ev(`favorites.length`);
        await key({ key: 's', code: 'KeyS' });
        await b.sleep(600);
        const afterPresSave = await J(`({ count: favorites.length, label: document.getElementById('present-caption-label').textContent })`);
        check('tecla S guarda favorito desde presentación en modo fanzine',
            afterPresSave.count === beforePresCount + 1 && afterPresSave.label.includes('Guardado'),
            JSON.stringify(afterPresSave));
        await ev(`setPresentationUI(false)`);
        await b.sleep(400);

        // Cruce: salir a A4 normal y aplicar favorito de fanzine (no debe encoger a A7)
        await ev(`zineExit();`);
        await b.sleep(300);
        const crossToNormal = await J(`(() => {
            const zFavItem = favorites.find(f => f.design && f.design.zine && f.design.gridFamily === 'collage');
            applyFavorite(zFavItem.id);
            return { zineActive: zineActive(), fmt: state.paperFormat, fam: state.gridFamily, cells: document.querySelectorAll('#editorial-grid .module-cell').length };
        })()`);
        check('aplicar favorito de fanzine en hoja A4 adopta estilo sin encoger papel a A7',
            !crossToNormal.zineActive && crossToNormal.fmt === 'a4'
            && crossToNormal.fam === 'collage' && crossToNormal.cells === 8,
            JSON.stringify(crossToNormal));

        // ---- 2. Menú de Texturas visible fuera del modo Presentar ----
        const texDom = await J(`({
            panelOff: !!document.getElementById('btn-tex-off'),
            panelGlossy: !!document.getElementById('btn-tex-glossy'),
            panelNews: !!document.getElementById('btn-tex-newsprint'),
            panelChk: !!document.getElementById('chk-editor-texture'),
            hdrBtn: !!document.getElementById('btn-texture-menu'),
            hdrBadge: document.getElementById('hdr-texture-badge').textContent
        })`);
        check('controles de textura existen en panel lateral y menú Vista',
            texDom.panelOff && texDom.panelGlossy && texDom.panelNews && texDom.panelChk && texDom.hdrBtn && texDom.hdrBadge === 'OFF',
            JSON.stringify(texDom));

        // Seleccionar Satinada en el editor -> previsualiza textura en vivo
        await ev(`document.getElementById('btn-tex-glossy').click()`);
        await b.sleep(200);
        const texGlossy = await J(`(() => {
            const cs = getComputedStyle(document.getElementById('a4-sheet'), '::before');
            const h1 = getComputedStyle(document.querySelector('#editorial-grid [data-fit-role="headline"]')).textShadow;
            return {
                hasEditorOn: document.body.classList.contains('editor-tex-on'),
                hasPrintFinish: [...document.body.classList].some(c => c.startsWith('print-finish-')),
                chk: document.getElementById('chk-editor-texture').checked,
                badge: document.getElementById('hdr-texture-badge').textContent,
                content: cs.content,
                h1
            };
        })()`);
        check('elegir Satinada aplica textura live en el editor sin print-finish-*',
            texGlossy.hasEditorOn && !texGlossy.hasPrintFinish && texGlossy.chk
            && texGlossy.badge === 'Satinada' && texGlossy.content === '""'
            && /rgba\(0, 205, 245/.test(texGlossy.h1),
            JSON.stringify(texGlossy));

        // Captura de PNG retira editor-tex-on durante captura y luego la restaura
        await ev(`window.__capEditorTex = []; const o = modernScreenshot.domToCanvas; modernScreenshot.domToCanvas = async (...a) => { window.__capEditorTex.push(document.body.classList.contains('editor-tex-on')); return o.apply(modernScreenshot, a); };`);
        await ev(`captureStageCanvas(1)`);
        await b.sleep(200);
        const afterCap = await J(`({ seen: window.__capEditorTex, restored: document.body.classList.contains('editor-tex-on') })`);
        check('captura PNG en editor oculta textura temporalmente y la restaura después',
            afterCap.seen[0] === false && afterCap.restored === true,
            JSON.stringify(afterCap));

        // Cambiar a Prensa desde el menú Vista y verificar persistencia al recargar
        await ev(`cycleEditorTexture()`);
        await b.sleep(200);
        const beforeReload = await J(`({
            mode: present.textureMode,
            news: document.body.classList.contains('editor-tex-newsprint'),
            badge: document.getElementById('hdr-texture-badge').textContent
        })`);
        check('cycleEditorTexture pasa a Prensa en vivo',
            beforeReload.mode === 'newsprint' && beforeReload.news && beforeReload.badge === 'Prensa',
            JSON.stringify(beforeReload));

        await b.goto(APP_URL);
        await b.sleep(400);
        const afterReload = await J(`({
            on: document.body.classList.contains('editor-tex-on'),
            news: document.body.classList.contains('editor-tex-newsprint'),
            chk: document.getElementById('chk-editor-texture').checked,
            badge: document.getElementById('hdr-texture-badge').textContent
        })`);
        check('textura de papel en editor persiste tras recargar',
            afterReload.on && afterReload.news && afterReload.chk && afterReload.badge === 'Prensa',
            JSON.stringify(afterReload));

        // Desactivar de vuelta con Digital
        await ev(`document.getElementById('btn-tex-off').click()`);
        await b.sleep(150);
        const texOff = await J(`({
            on: document.body.classList.contains('editor-tex-on'),
            badge: document.getElementById('hdr-texture-badge').textContent
        })`);
        check('pulsar Digital desactiva textura en el editor', !texOff.on && texOff.badge === 'OFF', JSON.stringify(texOff));

        check('sin errores de consola en todo el recorrido', b.errors().length === 0, JSON.stringify(b.errors()));
    } catch (err) {
        fail++;
        console.log('FALLO GENERAL', err.stack || err.message);
    } finally {
        await b.close();
    }
    console.log(`\nResultado: ${pass} pasaron, ${fail} fallaron.`);
    if (fail) process.exit(1);
})();
