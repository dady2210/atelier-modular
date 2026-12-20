const assert = require('node:assert/strict');
const { launch, APP_URL } = require('./cdp.js');

(async () => {
    const b = await launch({ width: 1550, height: 950 });
    const ev = (x) => b.evaluate(x);
    const J = async (x) => JSON.parse(await ev('JSON.stringify(' + x + ')'));
    const JA = async (x) => JSON.parse(await ev(`(() => { const p = (async () => JSON.stringify(await (${x})))(); (window.__cdpP ||= new Set()).add(p); p.finally(() => setTimeout(() => window.__cdpP.delete(p), 500)); return p; })()`));

    try {
        await b.goto(APP_URL);
        await b.sleep(450);

        // Stub de descargas para capturar PNG, PDF, GIF, ZIP sin tocar disco
        await ev(`(() => {
            window.__dl = [];
            window.downloadBlob = (blob, name) => window.__dl.push({ size: blob.size, type: blob.type, name });
        })()`);

        // 1. Camaleón Editorial: extrae paleta WCAG >= 4.5 + aplica tipografía y paleta
        const cham = await JA(`extractChameleonFromActivePhoto(true)`);
        assert.ok(cham && cham.accent && cham.paperBg);
        assert.ok(cham.contrastAccent >= 4.5, `Contraste WCAG >= 4.5 (obtuvo ${cham.contrastAccent})`);
        assert.ok(cham.contrastText >= 7.0);
        await ev(`applyChameleonResult({ includeTypo: true, includeRiso: false })`);
        await b.sleep(150);
        assert.equal(await ev('state.accentColor'), cham.accent);
        assert.equal(await ev('state.customPaperBg'), cham.paperBg);

        // 2. Risografía: 2 tintas + desfase + vista previa + PDF placas separadas + recarga
        await ev(`setRisoPreset('pink_blue'); setRisoOffset('x', 1.4); setRisoOffset('y', 0.9);`);
        await b.sleep(350);
        const risoDom = await J(`({
            active: document.body.classList.contains('riso-active'),
            overlays: document.querySelectorAll('.riso-sim-overlay').length,
            dx: state.riso.offsetXMm
        })`);
        assert.equal(risoDom.active, true);
        assert.ok(risoDom.overlays >= 1, 'vista previa risográfica generada sobre foto');
        assert.equal(risoDom.dx, 1.4);

        const risoPlates = await JA(`(async () => {
            const r = await buildRisoPlatesPdfBytes({ bleedMm: 3 });
            return { pages: r.pages, failed: r.ctx.failedImages, hdr: String.fromCharCode(...r.bytes.slice(0, 5)) };
        })()`);
        assert.equal(risoPlates.pages, 2, '2 placas separadas por tinta');
        assert.equal(risoPlates.failed, 0);
        assert.equal(risoPlates.hdr, '%PDF-');

        // 3. Overprint Layer: QR dinámico, Code-39, N.º serie, sticker rotado, imán a esquina, PNG & PDF vectorial
        await ev(`
            addOverprint('serial', { x: 25, y: 20 });
            addOverprint('barcode', { x: 55, y: 20, text: 'TEST-2026' });
            const qrIt = addOverprint('qr', { x: 75, y: 80, url: 'https://atelier.studio/fanzine' });
            addOverprint('sticker', { x: 20, y: 80, rot: 15 });
            window.__qrId = qrIt.id;
        `);
        await b.sleep(200);
        const ovDom = await J(`({
            count: document.querySelectorAll('#overprint-layer-right .overprint-item').length,
            qrImgs: document.querySelectorAll('#overprint-layer-right .overprint-qr-img').length,
            qrSrc: document.querySelector('#overprint-layer-right .overprint-qr-img').getAttribute('src')
        })`);
        assert.equal(ovDom.count, 4);
        assert.equal(ovDom.qrImgs, 1);
        assert.match(ovDom.qrSrc, /^data:image\/png;base64,/);

        // Probar imán a esquina de módulo cercano
        const cornerSnap = await J(`(() => {
            const { w, h } = getSheetDesignSize();
            const corners = collectSheetModuleCorners('right');
            const c = corners[0];
            const nearPctX = ((c.left + 4) / w) * 100;
            const nearPctY = ((c.top + 4) / h) * 100;
            return moveOverprintTo(window.__qrId, 'right', nearPctX, nearPctY, { snap: true });
        })()`);
        assert.equal(cornerSnap.snapped, true, 'Overprint encaja por imán a esquina de módulo');

        // Exportar PDF vectorial con Riso + Overprint + QR
        const vecPdf = await JA(`(async () => {
            const r = await buildPdfBytes({ bleedMm: 3, marks: true, color: 'rgb' });
            return { pages: r.pages, failed: r.ctx.failedImages, hdr: String.fromCharCode(...r.bytes.slice(0, 5)) };
        })()`);
        assert.equal(vecPdf.pages, 1);
        assert.equal(vecPdf.failed, 0);
        assert.equal(vecPdf.hdr, '%PDF-');

        // Persistencia de Riso + Overprint tras recarga
        await ev('flushSave()');
        await b.sleep(100);
        await b.goto(APP_URL);
        await b.sleep(400);
        assert.equal(await ev('state.riso.enabled'), true);
        assert.equal(await ev('state.overprints.length'), 4);

        // Limpiar Riso/Overprints para probar Mesa 3D y Secuenciador en estado limpio
        await ev('clearOverprints(); toggleRisoMode(); flushSave();');

        // 4. Mesa de Corte 3D: Fanzine (8 pasos físicos exactos 0 -> 100%) + fidelidad tipográfica + reverso cartel + lectura 1..8 + Mockup PNG 1600x1200
        await ev('zineEnter()');
        await b.sleep(250);
        // Comprobar fidelidad de textos de cabecera (onCloneNode real + nowrap sin saltos artificiales por redondeo subpíxel)
        const cloneCheck = await JA(`(async () => {
            const prevPair = state.fontPair;
            const prevMh = Object.assign({}, state.modules.masthead);
            state.fontPair = 'vanguard';
            state.modules.masthead.pub = 'LETRA Y FORMA';
            state.modules.masthead.issue = 'FOLIO N.º 19 — DÉTOURNEMENT';
            state.modules.masthead.meta = 'PUBLICACIÓN CRÍTICA';
            applyAllFromState();
            if (document.fonts && document.fonts.ready) await document.fonts.ready;

            const sheet = document.getElementById('a4-sheet');
            const marked = markLiveSingleLineTexts(sheet);
            let svgEl;
            try {
                svgEl = await modernScreenshot.domToForeignObjectSvg(sheet, {
                    scale: 2,
                    width: getSheetDesignSize().w,
                    height: getSheetDesignSize().h,
                    filter: exportNodeFilter,
                    onCloneNode: makeExportCloneHandler(new Map())
                });
            } finally {
                marked.forEach(el => el.removeAttribute('data-export-nowrap'));
            }
            svgEl.style.position = 'fixed';
            svgEl.style.left = '-9999px';
            svgEl.style.top = '0';
            document.body.appendChild(svgEl);
            const h2 = svgEl.querySelector('[data-mod-key="masthead"] h2');
            const sp = svgEl.querySelector('[data-mod-key="masthead"] span');
            const styles = {
                h2: { w: h2.style.width, is: h2.style.inlineSize, ws: h2.style.whiteSpace },
                sp: { w: sp.style.width, is: sp.style.inlineSize, ws: sp.style.whiteSpace }
            };
            // Simular ensanchamiento de métricas DirectWrite/Skia (+1px letterSpacing)
            h2.style.letterSpacing = '1px';
            sp.style.letterSpacing = '1px';
            const lineCount = (el) => {
                const r = document.createRange();
                r.selectNodeContents(el);
                const rects = Array.from(r.getClientRects()).filter(x => x.width > 0.5 && x.height > 0.5);
                if (!rects.length) return 0;
                const tops = rects.map(x => Math.round(x.top));
                return Math.max(...tops) - Math.min(...tops) < 4 ? 1 : 2;
            };
            const lines = { h2: lineCount(h2), sp: lineCount(sp) };
            svgEl.remove();

            // Verificar limpieza de atributos temporales tras captureStageCanvas
            await captureStageCanvas(2.0);
            const leftover = document.querySelectorAll('[data-export-nowrap], [data-bake-id]').length;

            state.fontPair = prevPair;
            Object.assign(state.modules.masthead, prevMh);
            applyAllFromState();
            return { styles, lines, leftover };
        })()`);
        assert.deepEqual(cloneCheck.styles.h2, { w: 'auto', is: 'auto', ws: 'nowrap' }, 'onCloneNode descongela h2 de cabecera');
        assert.deepEqual(cloneCheck.styles.sp, { w: 'auto', is: 'auto', ws: 'nowrap' }, 'onCloneNode descongela folio de cabecera');
        assert.deepEqual(cloneCheck.lines, { h2: 1, sp: 1 }, 'Cabecera permanece en 1 sola línea aun con +1px letterSpacing');
        assert.equal(cloneCheck.leftover, 0, 'Sin atributos temporales residuales tras captureStageCanvas');

        await JA(`openStudio3D('zine').then(() => true)`);
        await b.sleep(150);
        assert.equal(await ev("document.getElementById('studio3d-modal').classList.contains('hidden')"), false);
        assert.equal(await ev("document.querySelectorAll('[data-zine-step]').length"), 8, '8 botones de paso físicos');

        // Reverso (cartel A4 apaisado grande) capturado y troceado en 2×4 = 8 tiles PNG
        const posterInfo = await J(`({
            hasPoster: !!(studio3d.poster && studio3d.poster.canvas),
            rows: studio3d.posterTiles ? studio3d.posterTiles.length : 0,
            cols: studio3d.posterTiles && studio3d.posterTiles[0] ? studio3d.posterTiles[0].length : 0,
            flatFaces: document.querySelectorAll('#studio3d-stage .zine3d-poster-back img[src^="data:image/png"]').length
        })`);
        assert.deepEqual(posterInfo, { hasPoster: true, rows: 2, cols: 4, flatFaces: 8 });

        // Toggle Reverso: Cartel <-> Blanco
        await ev('toggleStudio3DPosterBack()');
        assert.equal(await ev("document.querySelectorAll('#studio3d-stage .zine3d-paper-back').length"), 8);
        await ev('toggleStudio3DPosterBack()');
        assert.equal(await ev("document.querySelectorAll('#studio3d-stage .zine3d-poster-back img').length"), 8);

        // Paso 2 (pliegue V muestra el cartel del reverso)
        await ev('setStudio3DFoldProgress(19)');
        assert.equal(await ev("document.querySelectorAll('#studio3d-stage .zine3d-poster-back img').length"), 8);

        // Paso 5 (corte central)
        await ev('setStudio3DFoldProgress(60)');
        assert.ok(await ev("!!document.querySelector('.zine3d-slit-cut')"), 'corte central visible en paso 5');
        assert.match(await ev("document.getElementById('studio3d-fold-label').textContent"), /corte central/i);

        // Paso 6 (ventana central)
        await ev('setStudio3DFoldProgress(72)');
        assert.ok(await ev("!!document.querySelector('.zine3d-window-slit')"), 'ventana central visible en paso 6');

        // Paso 7 (cruz / rombo 3D con 6 paneles = 8 páginas y 4 caras internas del cartel)
        await ev('setStudio3DFoldProgress(89)');
        assert.equal(await ev("document.querySelectorAll('#studio3d-stage .zine3d-wing, #studio3d-stage .zine3d-panel').length"), 6, '6 paneles (2 aletas dobles + 4 simples = 8 págs.) en cruz 3D');
        assert.equal(await ev("document.querySelectorAll('#studio3d-stage .zine3d-poster-back img').length"), 4, '4 caras internas del cartel en cruz 3D');
        assert.match(await ev("document.getElementById('studio3d-fold-label').textContent"), /cruz/i);

        // Paso 8 (Libreto A7 armado, grande, centrado + zoom + navegación Portada 1 -> Págs. 2-3 -> Contraportada 8)
        await ev('setStudio3DFoldProgress(100)');
        assert.match(await ev("document.getElementById('studio3d-fold-label').textContent"), /Libreto A7/);
        assert.match(await ev("document.getElementById('studio3d-booklet-label').textContent"), /Portada/);
        const coverBox = await J(`(() => {
            const wing = document.querySelector('#studio3d-stage .zine3d-wing');
            const st = document.getElementById('studio3d-stage').getBoundingClientRect();
            const r = wing.getBoundingClientRect();
            return {
                w: Math.round(r.width),
                deltaX: Math.round(Math.abs((r.left + r.width / 2) - (st.left + st.width / 2)))
            };
        })()`);
        assert.ok(coverBox.w >= 240, `Portada 3D grande >= 240 px (obtuvo ${coverBox.w} px)`);
        assert.ok(coverBox.deltaX < 35, `Portada 3D centrada (desfase ${coverBox.deltaX} px)`);
        await ev('stepStudio3DZoom(0.25)');
        assert.equal(await ev('studio3d.zoom'), 1.25);
        await ev('setStudio3DZoom(1)');
        await ev('studio3dStepZineSpread(1)');
        assert.match(await ev("document.getElementById('studio3d-booklet-label').textContent"), /2–3/);
        const spreadMockup = await JA(`(async () => {
            const r = await exportStudio3DMockupPNG();
            return { w: r.width, h: r.height, sig: Array.from(r.bytes.slice(0, 4)) };
        })()`);
        assert.deepEqual(spreadMockup, { w: 1600, h: 1200, sig: [0x89, 0x50, 0x4e, 0x47] });
        await ev('studio3dStepZineSpread(3)');
        assert.match(await ev("document.getElementById('studio3d-booklet-label').textContent"), /Contraportada/);
        await ev("setStudio3DFoldProgress(0); setStudio3DCamera('back');");
        const backMockup = await JA(`(async () => {
            const r = await exportStudio3DMockupPNG();
            return { w: r.width, h: r.height, sig: Array.from(r.bytes.slice(0, 4)) };
        })()`);
        assert.deepEqual(backMockup, { w: 1600, h: 1200, sig: [0x89, 0x50, 0x4e, 0x47] });

        await ev('closeStudio3D(); zineExit();');
        await b.sleep(150);

        // 5. Ritmo BPM & Secuenciador Editorial HD (1080×1920 WebM + GIF compacto + ZIP HD + restauración de estado)
        const preSeqTheme = await ev('state.gridFamily');
        await ev('setBeatBpm(128); toggleBeatPulse();');
        await b.sleep(150);
        assert.equal(await ev('beatState.running'), true);
        await ev('toggleBeatPulse();');
        assert.equal(await ev('beatState.running'), false);

        await ev('openSequencerModal(); setSeqConfig("aspect", "reel"); setSeqConfig("count", 4);');
        await JA('captureEditorialSequence().then(() => true)');
        const seqInfo = await J(`({
            count: seqState.frames.length,
            w: seqState.frames[0]?.canvas.width,
            h: seqState.frames[0]?.canvas.height,
            thumb: (seqState.frames[0]?.thumbUrl || '').slice(0, 23),
            family: state.gridFamily
        })`);
        assert.equal(seqInfo.count, 4);
        assert.equal(seqInfo.w, 1080, 'Secuenciador Reel captura a 1080 px de ancho');
        assert.equal(seqInfo.h, 1920, 'Secuenciador Reel captura a 1920 px de alto');
        assert.match(seqInfo.thumb, /^data:image\/jpeg;base64,/);
        assert.equal(seqInfo.family, preSeqTheme, 'Secuenciador restaura estado tras capturar');

        const webmRes = await JA(`(async () => {
            const r = await exportSequenceWebm();
            return r ? { kind: r.kind, frames: r.frames, width: r.width, height: r.height, byteLength: r.byteLength } : null;
        })()`);
        assert.ok(webmRes, 'exportSequenceWebm devuelve resultado');
        assert.equal(webmRes.kind, 'webm');
        assert.equal(webmRes.frames, 4);
        assert.equal(webmRes.width, 1080);
        assert.equal(webmRes.height, 1920);
        assert.ok(webmRes.byteLength > 15000, `WebM HD debe superar 15 KB (obtuvo ${webmRes.byteLength})`);

        const gifRes = await JA(`(async () => {
            const r = await exportSequenceGif();
            return {
                kind: r.kind,
                frames: r.frames,
                w: r.width,
                h: r.height,
                hdr: String.fromCharCode(...r.bytes.slice(0, 6)),
                tail: r.bytes[r.bytes.length - 1]
            };
        })()`);
        assert.equal(gifRes.kind, 'gif');
        assert.equal(gifRes.frames, 4);
        assert.ok(Math.max(gifRes.w, gifRes.h) <= 540, `GIF compacto <= 540 px (obtuvo ${gifRes.w}x${gifRes.h})`);
        assert.equal(gifRes.hdr, 'GIF89a');
        assert.equal(gifRes.tail, 0x3b);

        const zipSeq = await JA(`(async () => {
            const r = await exportSequenceZip();
            return { kind: r.kind, frames: r.frames, w: r.width, h: r.height, b0: r.bytes[0], b1: r.bytes[1] };
        })()`);
        assert.deepEqual(zipSeq, { kind: 'zip', frames: 4, w: 1080, h: 1920, b0: 0x50, b1: 0x4b });

        await ev('closeSequencerModal()');

        // 6. Secuenciador fiel a la configuración actual (Carrusel 4:5 de 9 placas, papel Rosado + carmesí + Constructivista)
        await ev(`
            enterSocial('carousel');
            setSocialSlideCount(9, true);
            setPaperTone('blush');
            setAccentColor('#b91c1c', 'Carmesí');
            setGridFamily('constructivist');
            openSequencerModal();
        `);
        const curInit = await J(`({
            mode: seqState.mode,
            count: seqState.count,
            aspect: seqState.aspect,
            useCurrentText: document.getElementById('btn-seq-use-current')?.textContent?.trim() || ''
        })`);
        assert.deepEqual(curInit.mode, 'current_exact');
        assert.equal(curInit.count, 'auto');
        assert.equal(curInit.aspect, 'portrait');
        assert.match(curInit.useCurrentText, /Usando config\. actual/);

        await JA('captureEditorialSequence().then(() => true)');
        const curCap = await J(`({
            count: seqState.frames.length,
            w: seqState.frames[0]?.canvas.width,
            h: seqState.frames[0]?.canvas.height,
            firstLbl: seqState.frames[0]?.label,
            lastLbl: seqState.frames[8]?.label,
            accent: state.accentColor,
            paper: state.paperTheme,
            family: state.gridFamily
        })`);
        assert.deepEqual(curCap, {
            count: 9,
            w: 1080,
            h: 1350,
            firstLbl: 'Placa 1/9',
            lastLbl: 'Placa 9/9',
            accent: '#b91c1c',
            paper: 'blush',
            family: 'constructivist'
        });

        await ev('setSeqConfig("mode", "current_templates"); setSeqConfig("count", 4);');
        await JA('captureEditorialSequence().then(() => true)');
        const tplCap = await J(`({
            count: seqState.frames.length,
            accent: state.accentColor,
            paper: state.paperTheme,
            family: state.gridFamily,
            useCurrentText: document.getElementById('btn-seq-use-current')?.textContent?.trim() || ''
        })`);
        assert.equal(tplCap.count, 4);
        assert.equal(tplCap.accent, '#b91c1c');
        assert.equal(tplCap.paper, 'blush');
        assert.equal(tplCap.family, 'constructivist');
        assert.equal(tplCap.useCurrentText, 'Usar configuración actual');

        await ev('applyCurrentConfigToSequencer(true)');
        const resetCur = await J(`({ mode: seqState.mode, count: seqState.count, aspect: seqState.aspect })`);
        assert.deepEqual(resetCur, { mode: 'current_exact', count: 'auto', aspect: 'portrait' });

        await ev('closeSequencerModal(); exitSocial();');
        assert.deepEqual(b.errors(), []);
        console.log(`PASS innovaciones e2e (WebM HD ${webmRes.width}x${webmRes.height} ${Math.round(webmRes.byteLength / 1024)}KB, GIF ${gifRes.w}x${gifRes.h}, Fanzine 3D 8 pasos + lectura + mockup 1600x1200, Secuenciador config actual 9 placas 1080x1350)`);
    } finally {
        await b.close();
    }
})();
