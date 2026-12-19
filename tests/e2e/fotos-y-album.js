// Buscador en vivo de fotos por tema (Wikipedia/Commons) y álbum local por lote.
const { launch, APP_URL } = require('./cdp.js');

let pass = 0, fail = 0;
const check = (n, c, x = '') => { (c ? pass++ : fail++); console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  → ' + x)); };

(async () => {
    const b = await launch({ width: 1500, height: 950 });
    const ev = (x) => b.evaluate(x);
    const J = async (x) => JSON.parse(await ev(`JSON.stringify(${x})`));
    const JA = async (x) => JSON.parse(await ev(`(async () => JSON.stringify(await (${x})))()`));
    try {
        await b.goto(APP_URL);
        check('arranque sin errores', b.errors().length === 0, JSON.stringify(b.errors()));
        check('opción web de IA desactivada por defecto', (await ev("document.getElementById('ai-fetch-web-photos').checked")) === false);

        // 1. Buscador web en vivo: "Lady Gaga"
        const webRes = await JA(`(async () => {
            await runWebPhotoSearch('Lady Gaga');
            return {
                count: webPhotoState.items.length,
                thumbs: document.querySelectorAll('#web-photo-results img').length,
                btnEnabled: !document.getElementById('btn-web-apply-all').disabled,
                firstTitle: webPhotoState.items[0] && webPhotoState.items[0].title,
                firstCredit: webPhotoState.items[0] && webPhotoState.items[0].credit && webPhotoState.items[0].credit.source
            };
        })()`);
        check('buscador encuentra fotos reales de Lady Gaga sin API key',
            webRes.count >= 3 && webRes.thumbs >= 3 && webRes.btnEnabled && /commons\.wikimedia\.org|wikipedia\.org/i.test(webRes.firstCredit || ''),
            JSON.stringify(webRes));

        await ev(`applyWebPhoto(0, 'heroImg')`);
        // Esperar a que la imagen de Wikimedia cargue en el DOM
        for (let i = 0; i < 40; i++) {
            const loaded = await ev(`(() => { const img = document.querySelector('#editorial-grid [data-mod-key="heroImg"] img'); return !!(img && img.complete && img.naturalWidth > 0); })()`);
            if (loaded) break;
            await b.sleep(250);
        }
        const appliedWeb = await JA(`(async () => {
            const img = document.querySelector('#editorial-grid [data-mod-key="heroImg"] img');
            const png = await captureStageCanvas(1);
            const pdf = await buildPdfBytes({ bleedMm: 0, marks: false, color: 'rgb' });
            return {
                nw: img ? img.naturalWidth : 0,
                credit: state.modules.heroImg.credit,
                bankId: state.modules.heroImg.bankId,
                creditsHtml: document.getElementById('image-credits').innerText,
                pngW: png.canvas.width,
                pdfPages: pdf.pages,
                pdfFail: pdf.ctx.failedImages
            };
        })()`);
        check('foto de Wikipedia carga con CORS limpio y se exporta en PNG y PDF',
            appliedWeb.nw > 0 && !appliedWeb.bankId && !!appliedWeb.credit && /origen/.test(appliedWeb.creditsHtml) && appliedWeb.pngW > 0 && appliedWeb.pdfPages === 1 && appliedWeb.pdfFail === 0,
            JSON.stringify(appliedWeb));

        // La edición se conserva aunque se cambien los textos (no pisa fotos con credit ni propias)
        await ev(`shuffleLoremText()`); await b.sleep(400);
        const heroAfter = await J(`({ credit: state.modules.heroImg.credit, bankId: state.modules.heroImg.bankId })`);
        check('renovar textos conserva la foto aplicada de Wikipedia',
            !!heroAfter.credit && !heroAfter.bankId, JSON.stringify(heroAfter));

        // 2. Álbum local por lote y reparto en doble pliego (respetando candado)
        await ev(`toggleSpreadView()`); await b.sleep(500);
        await ev(`state.left.modules.secondaryImg.locked = true;`);
        const albumRes = await JA(`(async () => {
            const mk = (name, color) => new Promise(resolve => {
                const c = document.createElement('canvas'); c.width = 400; c.height = 300;
                const g = c.getContext('2d'); g.fillStyle = color; g.fillRect(0, 0, 400, 300);
                c.toBlob(blob => resolve(new File([blob], name, { type: 'image/png' })), 'image/png');
            });
            const files = await Promise.all([
                mk('gaga_look_1.png', '#dc2626'),
                mk('gaga_look_2.png', '#2563eb'),
                mk('gaga_look_3.png', '#059669')
            ]);
            await handleAlbumFiles(files);
            const lockedBefore = state.left.modules.secondaryImg.url;
            applyAlbumToAll();
            return {
                albumLen: userAlbum.length,
                badge: document.getElementById('album-count').textContent,
                gridBtns: document.querySelectorAll('#user-album-grid img').length,
                leftHeroCap: state.left.modules.heroImg.caption,
                rightHeroCap: state.modules.heroImg.caption,
                rightSecCap: state.modules.secondaryImg.caption,
                leftSecPreserved: state.left.modules.secondaryImg.url === lockedBefore,
                creditCleared: !state.modules.heroImg.credit
            };
        })()`);
        check('álbum local procesa lote, reparte en el pliego y respeta módulos bloqueados',
            albumRes.albumLen === 3 && albumRes.badge === '3' && albumRes.gridBtns === 3
            && /gaga look/i.test(albumRes.leftHeroCap) && /gaga look/i.test(albumRes.rightHeroCap)
            && albumRes.leftHeroCap !== albumRes.rightHeroCap && albumRes.leftSecPreserved && albumRes.creditCleared,
            JSON.stringify(albumRes));

        // 3. Limpiar álbum
        await ev(`clearUserAlbum()`);
        check('vaciar álbum limpia miniaturas y contador',
            (await ev('userAlbum.length')) === 0 && (await ev("document.getElementById('album-count').textContent")) === '0');

        const errs = b.errors().filter(e => !e.includes('blob:null'));
        check('sin errores de consola', errs.length === 0, JSON.stringify(errs));
    } catch (e) { fail++; console.log('FALLO GENERAL', e.stack || e.message, JSON.stringify(b.errors())); }
    console.log(`\nRESULTADO: ${pass} ok, ${fail} fallos`);
    b.close();
})();
