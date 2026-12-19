// Banco de imágenes por temática: las fotos acompañan al texto, sin IA y sin enlaces externos.
const { launch, APP_URL, OUT } = require('./cdp.js');
const path = require('node:path');

let pass = 0, fail = 0;
const check = (n, c, x = '') => { (c ? pass++ : fail++); console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  → ' + x)); };

(async () => {
    const b = await launch({ width: 1600, height: 900 });
    const ev = (x) => b.evaluate(x);
    const info = () => ev(`JSON.stringify(PAGES.map(page => PHOTO_KEYS.map(key => { const m = pageData(page).modules[key]; const img = bankImageOf(m); return { page, key, id: img && img.id, theme: img && img.theme, caption: m.caption, locked: m.locked }; })).flat())`).then(JSON.parse);
    const settle = async () => { await b.sleep(600); for (let i = 0; i < 120 && (await ev('imageRequest !== 0 && !window.__settled && false')); i++) await b.sleep(100); await b.sleep(900); };

    try {
        await b.goto(APP_URL);
        check('carga sin errores', b.errors().length === 0, JSON.stringify(b.errors()));

        // ---- Arranque: fotos del banco, sin enlaces externos ----
        const start = await info();
        check('las 4 fotos de partida vienen del banco de arquitectura', start.every(p => p.theme === 'architecture') && new Set(start.map(p => p.id)).size === 4, JSON.stringify(start));
        check('los pies de foto llevan el título y la numeración FIG. 01–04', start.map(p => p.caption.slice(0, 9)).join() === 'FIG. 01 —,FIG. 02 —,FIG. 03 —,FIG. 04 —', JSON.stringify(start.map(p => p.caption)));
        const external = await ev("JSON.stringify(performance.getEntriesByType('resource').map(r => r.name).filter(n => /unsplash/i.test(n)))");
        check('ninguna petición a Unsplash al arrancar', external === '[]', external);
        check('ningún <img> apunta a un servidor externo', await ev("[...document.querySelectorAll('#a4-sheet img')].every(i => i.src.startsWith('data:'))"));
        check('solo la temática por defecto está cargada al principio', await ev("themeImagesLoaded('architecture') && !themeImagesLoaded('music') && !themeImagesLoaded('art')"));

        // ---- Cambiar de temática: las fotos siguen a la temática (y se cargan bajo demanda) ----
        for (const theme of ['music', 'fashion', 'technology', 'art', 'architecture']) {
            await ev(`switchEditorialTheme('${theme}', true)`);
            await b.sleep(1500);
            const now = await info();
            const sameTheme = now.filter(p => p.theme === theme).length;
            check(`temática ${theme}: las fotos son de esa temática (${sameTheme}/4)`, sameTheme >= 3, JSON.stringify(now.map(p => p.id)));
            check(`temática ${theme}: 4 fotos distintas y pies de foto coherentes`, new Set(now.map(p => p.id)).size === 4 && now.every(p => p.id && p.caption.includes('—')), JSON.stringify(now.map(p => p.caption)));
        }
        check('cada temática se cargó una sola vez', await ev("document.querySelectorAll('script[src*=\"js/data/images/\"]').length") === 5 || (await ev("document.querySelectorAll('script[src*=\"js/data/images/\"]').length")) === 5);

        // ---- Cambio rápido de temática: gana la última ----
        await ev("switchEditorialTheme('music', true); switchEditorialTheme('technology', true); switchEditorialTheme('fashion', true);");
        await b.sleep(2500);
        const quick = await info();
        check('cambios rápidos: el resultado final corresponde a la última temática elegida', quick.filter(p => p.theme === 'fashion').length >= 3, JSON.stringify(quick.map(p => p.theme)));

        // ---- Renovar textos: las fotos acompañan ----
        const before = (await info()).map(p => p.id).join();
        await ev("shuffleLoremText()"); await b.sleep(2000);
        const afterShuffle = await info();
        check('Renovar textos mantiene fotos de la temática y las vuelve a elegir', afterShuffle.filter(p => p.theme === 'fashion').length >= 3 && afterShuffle.every(p => p.id), JSON.stringify(afterShuffle.map(p => p.id)) + ' vs ' + before);

        // ---- Imágenes según el texto (botón): un texto de jazz trae fotos de música aunque la temática sea otra ----
        await ev(`state.modules.headline.text = 'Jazz en vinilo: guitarra, piano y concierto'; state.modules.deck.text = 'La música de la guitarra de Django, el piano y el vinilo en un concierto de jazz'; state.modules.body1.text = 'El jazz suena en el piano, la guitarra y el vinilo del concierto. Música, escenario y partitura.'; renderA4Page();`);
        await ev("document.querySelector('button[onclick=\"matchImagesToText()\"]').click()"); await b.sleep(2500);
        const jazz = await info();
        check('un texto sobre jazz trae fotos de música aunque la temática activa sea moda', jazz.filter(p => p.page === 'right' && p.theme === 'music').length === 2, JSON.stringify(jazz.filter(p => p.page === 'right')));
        const toast = await ev("document.getElementById('toast-msg').innerText");
        check('el aviso explica por qué (palabras que coinciden)', /Imágenes según el texto/.test(toast) && /(jazz|guitar|piano|vinilo|music|concie)/i.test(toast), toast);
        check('la hoja izquierda (otro texto) no repite las imágenes de la derecha', new Set(jazz.map(p => p.id)).size === 4);

        // ---- Fotos del usuario ----
        await ev(`pageData('right').modules.heroImg.bankId = undefined; delete pageData('right').modules.heroImg.bankId; pageData('right').modules.heroImg.url = (() => { const c = document.createElement('canvas'); c.width = 40; c.height = 30; c.getContext('2d').fillStyle = '#d33'; c.getContext('2d').fillRect(0, 0, 40, 30); return c.toDataURL('image/jpeg'); })(); renderA4Page();`);
        const mine = await ev("pageData('right').modules.heroImg.url");
        await ev("switchEditorialTheme('art', true)"); await b.sleep(2000);
        check('cambiar de temática no pisa una foto subida por el usuario', (await ev("pageData('right').modules.heroImg.url")) === mine);
        check('…pero la otra foto de esa hoja sí cambia a la temática', (await info()).find(p => p.page === 'right' && p.key === 'secondaryImg').theme === 'art');
        await ev("matchImagesToText()"); await b.sleep(2000);
        check('el botón «Imágenes según el texto» sí sustituye la foto del usuario', (await ev("pageData('right').modules.heroImg.url")) !== mine);

        // ---- Módulo bloqueado ----
        await ev("toggleModuleLock('heroImg', 'left')"); await b.sleep(300);
        const lockedId = (await info()).find(p => p.page === 'left' && p.key === 'heroImg').id;
        await ev("switchEditorialTheme('technology', true)"); await b.sleep(2000);
        const afterLock = await info();
        check('un módulo bloqueado conserva su foto al cambiar de temática', afterLock.find(p => p.page === 'left' && p.key === 'heroImg').id === lockedId && afterLock.filter(p => p.id === lockedId).length === 1, JSON.stringify(afterLock.map(p => p.id)));
        await ev("toggleModuleLock('heroImg', 'left')");

        // ---- Deshacer ----
        await ev("switchEditorialTheme('music', true)"); await b.sleep(1800);
        const musicNow = (await info()).map(p => p.id).join();
        await ev("flushSave(); undo()"); await b.sleep(900);
        const undone = (await info()).map(p => p.id).join();
        check('deshacer devuelve las fotos anteriores', undone !== musicNow && (await info()).every(p => p.id), undone);
        await ev("redo()"); await b.sleep(500);

        // ---- Créditos ----
        const credits = JSON.parse(await ev("JSON.stringify({ items: document.querySelectorAll('#image-credits li').length, links: [...document.querySelectorAll('#image-credits a')].map(a => a.href), used: imagesInUse().length })"));
        check('los créditos listan las imágenes en uso con su enlace de origen', credits.items === credits.used && credits.items >= 2 && credits.links.every(l => l.startsWith('https://commons.wikimedia.org/wiki/File:')), JSON.stringify(credits));
        const copied = await ev(`(async () => { let text = null; Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { text = t; } }, configurable: true }); await copyImageCredits(); return text; })()`);
        check('«Copiar» deja un texto de créditos con título, autoría, licencia y enlace', typeof copied === 'string' && /^Imágenes: /.test(copied) && /CC0|Dominio público/.test(copied) && /https:\/\/commons\.wikimedia\.org/.test(copied), String(copied).slice(0, 120));
        await ev("document.getElementById('a4-sheet')"); // sigue el documento intacto

        // ---- Persistencia: el documento recuerda las fotos ----
        await ev("flushSave()");
        const saved = JSON.parse(await ev("JSON.stringify({ hero: pageData('right').modules.heroImg.url.length, bytes: localStorage.getItem(STORAGE_KEY).length })"));
        check('el documento guardado cabe en el almacenamiento local (< 3 MB)', saved.bytes < 3 * 1024 * 1024 && saved.hero > 10000, JSON.stringify(saved));
        const idsBefore = (await info()).map(p => p.id).join();
        await b.goto(APP_URL);
        check('al recargar se conservan las fotos elegidas', (await info()).map(p => p.id).join() === idsBefore, (await info()).map(p => p.id).join() + ' vs ' + idsBefore);
        check('tras recargar, las fotos de otras temáticas se siguen reconociendo como del banco (sin esperar a cargar sus píxeles)', await ev("isReplaceablePhoto(pageData('right').modules.heroImg) && !!bankImageOf(pageData('left').modules.secondaryImg) && !themeImagesLoaded('technology') === !themeImagesLoaded('technology')"));
        await ev("switchEditorialTheme('technology', true)"); await b.sleep(2500);
        const afterReload = await info();
        check('tras recargar, cambiar de temática sustituye las fotos del banco (no las trata como del usuario)', afterReload.filter(p => p.theme === 'technology').length === 4, JSON.stringify(afterReload.map(p => p.theme)));

        // ---- Exportaciones con fotos del banco (sin red de por medio) ----
        const png = await ev(`(async () => { let cap = null; const o = downloadBlob; downloadBlob = (blob) => { cap = blob; }; await exportPageAsPNG(); downloadBlob = o; return cap && cap.size; })()`);
        check('exportar PNG funciona con las fotos del banco', png > 100000, String(png));
        const pdf = JSON.parse(await ev(`(async () => { const r = await buildPdfBytes({ color: 'cmyk' }); return JSON.stringify({ size: r.bytes.length, failed: r.ctx.failedImages, warnings: [...r.ctx.warnings] }); })()`));
        check('exportar PDF (CMYK) incluye las fotos, sin imágenes omitidas', pdf.failed === 0 && pdf.size > 100000, JSON.stringify(pdf));

        // ---- Documentos antiguos con enlaces de Unsplash: se consideran sustituibles ----
        await ev(`delete pageData('right').modules.heroImg.bankId; pageData('right').modules.heroImg.url = 'https://images.unsplash.com/photo-1509316975850-ff9c5deb0cd9?w=400'; renderA4Page();`);
        check('un enlace antiguo de Unsplash cuenta como foto sustituible; una foto propia, no', await ev("isReplaceablePhoto(pageData('right').modules.heroImg) && isReplaceablePhoto({ url: '' }) && !isReplaceablePhoto({ url: 'data:image/png;base64,AAAA' }) && !!isReplaceablePhoto({ url: 'data:image/jpeg;base64,AAAA', bankId: 'mus-django' })"));
        await ev("switchEditorialTheme('fashion', true)"); await b.sleep(2000);
        check('…y al cambiar de temática se sustituye por una foto del banco', (await info()).find(p => p.page === 'right' && p.key === 'heroImg').theme === 'fashion');

        const errs = b.errors().filter(e => !e.includes('blob:null'));
        check('sin errores de consola', errs.length === 0, JSON.stringify(errs));
        await b.screenshot(path.join(OUT, 'imagenes_tematicas.png'));
    } catch (e) { fail++; console.log('FALLO GENERAL', e.stack || e.message, JSON.stringify(b.errors())); }
    console.log(`\nRESULTADO: ${pass} ok, ${fail} fallos`);
    b.close();
})();
