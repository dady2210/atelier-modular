const assert = require('node:assert/strict');
const { launch, APP_URL } = require('./cdp.js');

(async () => {
    const b = await launch({ width: 1550, height: 950 });
    const ev = (x) => b.evaluate(x);
    const J = async (x) => JSON.parse(await ev('JSON.stringify(' + x + ')'));
    const JA = async (x) => JSON.parse(await ev('(async () => JSON.stringify(await (' + x + ')))()'));

    try {
        await b.goto(APP_URL);
        await b.sleep(400);

        const initialFmt = await ev('state.paperFormat');
        assert.equal(initialFmt, 'a4');

        // 1. Entrar a Modo Redes Sociales (Carrusel 4:5 por defecto)
        await ev('toggleSocialMode()');
        await b.sleep(250);

        const enterState = await J(`{
            active: socialActive(),
            kind: state.social.kind,
            count: state.social.count,
            continuous: state.social.continuous,
            continuityStyle: state.social.continuityStyle,
            format: state.paperFormat,
            size: getSheetDesignSize(),
            stripVisible: !document.getElementById('social-strip').classList.contains('hidden'),
            overlayVisible: !document.getElementById('social-safe-overlay').classList.contains('hidden'),
            contBgVisible: !document.getElementById('social-continuity-layer').classList.contains('hidden'),
            contFgVisible: !document.getElementById('social-continuity-fg').classList.contains('hidden'),
            overlayHtml: document.getElementById('social-safe-overlay').innerHTML
        }`);
        assert.equal(enterState.active, true);
        assert.equal(enterState.kind, 'carousel');
        assert.equal(enterState.count, 5);
        assert.equal(enterState.continuous, true);
        assert.equal(enterState.continuityStyle, 'swiss_flow');
        assert.equal(enterState.format, 'ig_portrait');
        assert.deepEqual(enterState.size, { w: 540, h: 675 });
        assert.equal(enterState.stripVisible, true);
        assert.equal(enterState.overlayVisible, true);
        assert.equal(enterState.contBgVisible, true);
        assert.equal(enterState.contFgVisible, true);
        assert.match(enterState.overlayHtml, /1012×1350/i);

        // Verificar foto puente continua píxel a píxel entre Placa 1 y Placa 2 (left 275 → left -265 = -540 pt exactos)
        const bridgeS0 = await J(`(() => {
            const el = document.querySelector('#social-continuity-layer .social-bridge-frame');
            const img = el && el.querySelector('img');
            return el ? { left: parseFloat(el.style.left), w: parseFloat(el.style.width), src: img && img.getAttribute('src') } : null;
        })()`);
        assert.ok(bridgeS0 && bridgeS0.left === 275 && bridgeS0.w === 530, 'Placa 1 tiene foto puente arrancando en x=275');
        await ev('socialSelect(1)');
        await b.sleep(100);
        const bridgeS1 = await J(`(() => {
            const el = document.querySelector('#social-continuity-layer .social-bridge-frame');
            const img = el && el.querySelector('img');
            return el ? { left: parseFloat(el.style.left), w: parseFloat(el.style.width), src: img && img.getAttribute('src') } : null;
        })()`);
        assert.ok(bridgeS1 && bridgeS1.left === -265 && bridgeS1.w === 530, 'Placa 2 continúa misma foto exactamente desplazada -540 px');
        assert.equal(bridgeS0.src, bridgeS1.src);

        // Probar los 4 estilos de continuidad y el interruptor Continuo ON/OFF
        for (const st of ['editorial_ribbon', 'diagonal_vanguard', 'typo_bridge', 'swiss_flow']) {
            await ev(`setSocialContinuityStyle('${st}')`);
            await b.sleep(60);
            assert.equal(await ev('state.social.continuityStyle'), st);
        }
        await ev('toggleSocialContinuous()');
        await b.sleep(100);
        assert.equal(await ev('state.social.continuous'), false);
        assert.equal(await ev("document.getElementById('social-continuity-layer').classList.contains('hidden')"), true);
        await ev('toggleSocialContinuous()');
        await b.sleep(100);
        assert.equal(await ev('state.social.continuous'), true);
        assert.equal(await ev("document.getElementById('social-continuity-layer').classList.contains('hidden')"), false);
        await ev('socialSelect(0)');

        // Verificar áreas seguras del carrusel en SVG (margen perfil 3:4 = 17 pt = 34 px por lado)
        const svgRects = await J(`(() => {
            const rects = Array.from(document.querySelectorAll('#social-safe-overlay rect'));
            return rects.map(r => ({
                x: parseFloat(r.getAttribute('x')),
                w: parseFloat(r.getAttribute('width')),
                h: parseFloat(r.getAttribute('height'))
            }));
        })()`);
        assert.ok(svgRects.some(r => Math.abs(r.x - 17) < 0.2 && Math.abs(r.w - 506) < 0.2), 'recuadro 1012×1350 px en SVG');

        // 2. Independencia de placas + Añadir / Duplicar / Eliminar
        await ev(`(() => {
            socialSelect(0);
            state.modules.headline.text = 'PLACA UNO ÚNICA';
            renderA4Page();
            socialSelect(1);
            state.modules.headline.text = 'PLACA DOS ÚNICA';
            renderA4Page();
            socialSelect(0);
        })()`);
        assert.equal(await ev('state.modules.headline.text'), 'PLACA UNO ÚNICA');
        await ev('socialSelect(1)');
        assert.equal(await ev('state.modules.headline.text'), 'PLACA DOS ÚNICA');

        await ev('socialAddSlide()');
        assert.equal(await ev('state.social.count'), 6);
        await ev('socialDuplicateSlide()');
        assert.equal(await ev('state.social.count'), 7);
        await ev('socialRemoveSlide()');
        assert.equal(await ev('state.social.count'), 6);
        await ev('setSocialSlideCount(5)');
        assert.equal(await ev('state.social.count'), 5);

        // 3. Cambio de formatos: Historia individual, Serie de Historias y Reel 9:16
        await ev(`setSocialKind('story_single')`);
        await b.sleep(150);
        const storySingle = await J(`({ kind: state.social.kind, count: state.social.count, format: state.paperFormat, size: getSheetDesignSize() })`);
        assert.deepEqual(storySingle, { kind: 'story_single', count: 1, format: 'ig_story', size: { w: 540, h: 960 } });

        await ev(`setSocialKind('story_series')`);
        await b.sleep(150);
        const storySeries = await J(`({
            kind: state.social.kind,
            count: state.social.count,
            format: state.paperFormat,
            continuous: state.social.continuous,
            fgVisible: !document.getElementById('social-continuity-fg').classList.contains('hidden'),
            fgText: document.getElementById('social-continuity-fg').innerText,
            audit: measureSocialAudit()
        })`);
        assert.equal(storySeries.kind, 'story_series');
        assert.equal(storySeries.count, 5);
        assert.equal(storySeries.format, 'ig_story');
        assert.equal(storySeries.continuous, true);
        assert.equal(storySeries.fgVisible, true);
        assert.match(storySeries.fgText, /CAP\./);
        assert.equal(storySeries.audit.audit.checks.find(c => c.id === 'safeZone').ok, true, 'Serie historias continua sin invadir zonas UI IG');

        await ev(`setSocialKind('reel')`);
        await b.sleep(150);
        const reelInfo = await J(`({
            kind: state.social.kind,
            format: state.paperFormat,
            insets: getContentInsets(),
            overlayHtml: document.getElementById('social-safe-overlay').innerHTML
        })`);
        assert.equal(reelInfo.kind, 'reel');
        assert.equal(reelInfo.format, 'ig_story');
        assert.deepEqual(reelInfo.insets, { top: 135, right: 75, bottom: 335, left: 28 });
        assert.match(reelInfo.overlayHtml, /3:4/);

        // Comprobar las 5 plantillas en Reel y en Carrusel sin cortes severos de texto
        for (const kind of ['reel', 'carousel']) {
            await ev(`setSocialKind('${kind}')`);
            await b.sleep(150);
            const tCount = await ev('socialTemplatesList().length');
            assert.equal(tCount, 5);
            for (let i = 0; i < tCount; i++) {
                await ev(`selectTemplate(${i})`);
                await b.sleep(80);
                const ov = await J(`(() => {
                    const sh = pageEl('right', 'sheet');
                    const bad = [];
                    sh.querySelectorAll('[data-fit-role]').forEach(el => {
                        const r = el.getAttribute('data-fit-role');
                        const p = el.parentElement;
                        if (!p || el.clientHeight <= 0) return;
                        const dhParent = Math.round(el.getBoundingClientRect().bottom - p.getBoundingClientRect().bottom);
                        const dhBox = p.scrollHeight - p.clientHeight;
                        const dw = Math.max(el.scrollWidth - el.clientWidth, p.scrollWidth - p.clientWidth);
                        if (dhParent > 2 || dhBox > 4 || dw > 4) bad.push({ r, dhParent, dhBox, dw });
                    });
                    return bad;
                })()`);
                assert.equal(ov.length, 0, `Sin recorte en ${kind} plantilla ${i}: ${JSON.stringify(ov)}`);
            }
        }

        // 4. Auditoría QA, familias vanguardistas, Vista IG y Favoritos
        await ev(`socialSelect(0)`);
        const auditRes = await J(`measureSocialAudit()`);
        assert.ok(auditRes && auditRes.audit && typeof auditRes.audit.score === 'number' && auditRes.audit.checks.length === 5);
        assert.ok(auditRes.rects && auditRes.rects.safeBox);
        assert.equal(auditRes.audit.checks.find(c => c.id === 'safeZone').ok, true);

        for (const fam of ['collage', 'streetwear', 'riot']) {
            await ev(`setGridFamily('${fam}')`);
            await b.sleep(80);
            assert.equal(await ev('state.gridFamily'), fam);
        }
        await ev(`setGridFamily('modular')`);

        await JA('socialOpenPreview().then(() => true)');
        const modalOk = await J(`({
            open: !!document.getElementById('social-preview-modal'),
            imgs: document.querySelectorAll('#social-preview-modal img').length,
            hasProfileGrid: document.getElementById('social-preview-modal').textContent.includes('1012×1350'),
            hasSeamlessText: /sin costuras/i.test(document.getElementById('social-preview-modal').textContent)
        })`);
        assert.equal(modalOk.open, true);
        assert.ok(modalOk.imgs >= 5, 'simulador muestra al menos las 5 placas');
        assert.equal(modalOk.hasProfileGrid, true);
        assert.equal(modalOk.hasSeamlessText, true);
        await ev('socialClosePreview()');
        assert.equal(await ev('!!document.getElementById("social-preview-modal")'), false);

        // Alternador del editor: Placa individual ↔ Tira panorámica continua
        await JA('toggleSocialEditorView().then(() => true)');
        const stripViewOk = await J(`(() => {
            const sc = document.getElementById('social-strip-scroller');
            const sRect = sc.getBoundingClientRect();
            sc.scrollLeft = 0;
            const t0 = document.querySelector('[data-strip-slide="0"]').getBoundingClientRect();
            sc.scrollLeft = sc.scrollWidth;
            const t4 = document.querySelector('[data-strip-slide="4"]').getBoundingClientRect();
            sc.scrollLeft = 0;
            return {
                open: !document.getElementById('social-panoramic-view').classList.contains('hidden'),
                tiles: document.querySelectorAll('#social-panoramic-view [data-strip-slide]').length,
                btnText: document.getElementById('btn-social-view').textContent,
                firstVisible: t0.left >= sRect.left - 1,
                lastVisible: t4.right <= sRect.right + 1
            };
        })()`);
        assert.equal(stripViewOk.open, true);
        assert.equal(stripViewOk.tiles, 5);
        assert.match(stripViewOk.btnText, /Placa individual/i);
        assert.equal(stripViewOk.firstVisible, true, 'Placa 1 visible al inicio del scroll');
        assert.equal(stripViewOk.lastVisible, true, 'Placa 5 visible al final del scroll');
        await ev('socialSelectFromStrip(2)');
        assert.equal(await ev('state.social.cur'), 2);
        await ev('toggleSocialEditorView()');
        await b.sleep(150);
        assert.equal(await ev("document.getElementById('social-panoramic-view').classList.contains('hidden')"), true);
        await ev('socialSelect(0)');

        // Comprobar menú Exportar encima del panel lateral y #scope-banner desplazable en panel Tipografía
        const uiStackOk = await J(`(() => {
            toggleHeaderMenu('menu-export');
            const menu = document.getElementById('menu-export');
            const mr = menu.getBoundingClientRect();
            const hit = document.elementFromPoint(mr.left + mr.width / 2, mr.top + 24);
            const exportAboveDrawer = !!(hit && menu.contains(hit));
            closeHeaderMenus();

            const panel = document.getElementById('panel-typo');
            const banner = document.getElementById('scope-banner');
            panel.scrollTop = 0;
            const topBefore = banner.getBoundingClientRect().top;
            panel.scrollTop = 200;
            const topAfter = banner.getBoundingClientRect().top;
            const pos = getComputedStyle(banner).position;
            panel.scrollTop = 0;
            return { exportAboveDrawer, pos, scrolledDelta: Math.round(topBefore - topAfter) };
        })()`);
        assert.equal(uiStackOk.exportAboveDrawer, true, '#menu-export sobre el panel lateral');
        assert.notEqual(uiStackOk.pos, 'sticky', '#scope-banner no debe quedar fijo');
        assert.ok(uiStackOk.scrolledDelta >= 150, '#scope-banner se desliza al scrollear #panel-typo');

        // Guardar como favorito y comprobar que no rompe el modo
        const favRes = await JA(`saveFavorite({ quiet: true })`);
        assert.ok(favRes && favRes.favorite && favRes.favorite.id);
        assert.match(favRes.favorite.name, /^Redes · /);
        await ev(`applyFavorite(${JSON.stringify(favRes.favorite.id)}, { quiet: true })`);
        assert.equal(await ev('socialActive()'), true);

        // 5. Exportación PNG exacta (1080×1350 y 1080×1920), pack ZIP (5 PNGs) y PDF multipágina
        await ev(`(() => {
            window.__dl = [];
            window.__origDl = window.downloadBlob;
            window.downloadBlob = (blob, name) => window.__dl.push({ size: blob.size, type: blob.type, name });
        })()`);

        const pngCarousel = await JA(`exportSocialPNG({ singleOnly: true })`);
        assert.equal(pngCarousel.kind, 'png');
        assert.equal(pngCarousel.width, 1080);
        assert.equal(pngCarousel.height, 1350);
        assert.equal(pngCarousel.failedImages, 0);

        const zipCarousel = await JA(`(async () => {
            const r = await exportSocialPNG({ singleOnly: false });
            return {
                kind: r.kind,
                files: r.files,
                width: r.width,
                height: r.height,
                failedImages: r.failedImages,
                b0: r.bytes[0],
                b1: r.bytes[1],
                byteLength: r.bytes.length
            };
        })()`);
        assert.equal(zipCarousel.kind, 'zip');
        assert.equal(zipCarousel.files, 5);
        assert.equal(zipCarousel.width, 1080);
        assert.equal(zipCarousel.height, 1350);
        assert.equal(zipCarousel.failedImages, 0);
        assert.equal(zipCarousel.b0, 0x50, 'cabecera ZIP P');
        assert.equal(zipCarousel.b1, 0x4b, 'cabecera ZIP K');
        assert.ok(zipCarousel.byteLength > 1000);

        const pdfCarousel = await JA(`(async () => {
            const r = await buildSocialPdfBytes({ marks: true, bleedMm: 3, color: 'rgb', dpi: 300 });
            return {
                pages: r.pages,
                failed: r.ctx.failedImages,
                hdr: String.fromCharCode(r.bytes[0], r.bytes[1], r.bytes[2], r.bytes[3], r.bytes[4])
            };
        })()`);
        assert.equal(pdfCarousel.pages, 5);
        assert.equal(pdfCarousel.failed, 0);
        assert.equal(pdfCarousel.hdr, '%PDF-');

        await ev(`setSocialKind('story_single')`);
        await b.sleep(150);
        const exportBtnText = await ev(`document.getElementById('btn-social-export').textContent`);
        assert.ok(exportBtnText.includes('1080×1920'), `Botón export debe mostrar 1080×1920, obtuvo: ${exportBtnText}`);
        assert.equal(exportBtnText.includes('undefined'), false);
        const pngStory = await JA(`exportSocialPNG()`);
        assert.equal(pngStory.kind, 'png');
        assert.equal(pngStory.width, 1080);
        assert.equal(pngStory.height, 1920);
        assert.equal(pngStory.failedImages, 0);

        const pdfStory = await JA(`(async () => {
            const r = await buildSocialPdfBytes({ marks: true, bleedMm: 3, color: 'rgb', dpi: 300 });
            return {
                pages: r.pages,
                failed: r.ctx.failedImages,
                hdr: String.fromCharCode(r.bytes[0], r.bytes[1], r.bytes[2], r.bytes[3], r.bytes[4])
            };
        })()`);
        assert.equal(pdfStory.pages, 1);
        assert.equal(pdfStory.failed, 0);
        assert.equal(pdfStory.hdr, '%PDF-');

        // 6. Opción 3: auto-adaptación en Placa 1 (5 plantillas), placa legible al solapar manualmente, alerta QA y botón Separar
        await ev(`setSocialKind('carousel'); socialSelect(0);`);
        await b.sleep(150);
        for (let i = 0; i < 5; i++) {
            await ev(`selectTemplate(${i})`);
            await b.sleep(60);
            const ov = await J(`findTextImageOverlaps(state.currentSlots, socialBridgeGridSlots(0, state.social.count, state.social.kind, true))`);
            assert.deepEqual(ov, [], `Placa 1 plantilla ${i} auto-adaptada sin solapar foto puente`);
            if (i === 1) {
                assert.equal(await ev('state.currentSlots.body1.c'), 1, 'Pliego Editorial en Placa 1 mueve body1 a columna 1');
            }
        }
        // Forzar superposición manual de body1 sobre la foto puente (cols 3-4, filas 4-6)
        await ev(`applySlotChange('right', 'body1', { c: 3, cs: 2, r: 4, rs: 3 }, 'movido')`);
        await b.sleep(120);
        const overlapUi = await J(`({
            hasPlate: !!document.querySelector('#editorial-grid .module-cell[data-mod-key="body1"].is-over-photo'),
            plateBg: getComputedStyle(document.querySelector('#editorial-grid .module-cell[data-mod-key="body1"]')).backgroundColor,
            hasFixBtn: !!document.getElementById('btn-social-fix-overlap'),
            qaCheck: measureSocialAudit().audit.checks.find(c => c.id === 'photoOverlap') || null
        })`);
        assert.equal(overlapUi.hasPlate, true, 'bloque sobre foto recibe placa legible .is-over-photo');
        assert.match(overlapUi.plateBg, /^rgba\(.*0\.\d+\)$/, 'la placa es translúcida (escudo «cristal» por defecto)');
        assert.equal(overlapUi.hasFixBtn, true, 'QA muestra botón Separar texto de foto');
        assert.ok(overlapUi.qaCheck && overlapUi.qaCheck.ok === false);

        const pdfOverlap = await JA(`(async () => {
            const r = await buildSocialPdfBytes({ marks: false, bleedMm: 0, color: 'rgb', dpi: 150 });
            return { failed: r.ctx.failedImages, hdr: String.fromCharCode(...r.bytes.slice(0, 5)) };
        })()`);
        assert.deepEqual(pdfOverlap, { failed: 0, hdr: '%PDF-' });

        await ev(`fixSocialPhotoOverlaps()`);
        await b.sleep(120);
        assert.equal(await ev("document.querySelectorAll('#editorial-grid .module-cell.is-over-photo').length"), 0);
        assert.equal(await ev("!!measureSocialAudit().audit.checks.find(c => c.id === 'photoOverlap')"), false);

        // Lo movido a mano queda con el candado: se suelta para que las pruebas siguientes vuelvan a adaptar solas
        await ev(`Object.keys(state.modules).forEach(k => { state.modules[k].locked = false; })`);
        // 6b. Fotos puente editables (hit-test, selección, encuadre/zoom, reemplazo, geometría, ocultar/mostrar, duotono oscuro, exportación)
        await ev(`setSocialKind('carousel'); socialSelect(0); selectTemplate(0); clearSelection();`);
        await b.sleep(150);

        const hitBridge = async (label) => {
            return await J(`(() => {
                const br = document.querySelector('#social-continuity-layer .social-bridge-frame');
                if (!br) return { ok: false, reason: 'sin .social-bridge-frame' };
                const shRect = pageEl('right', 'sheet').getBoundingClientRect();
                const brRect = br.getBoundingClientRect();
                const x = Math.max(shRect.left + 8, brRect.left + 12);
                const rx = Math.min(shRect.right - 8, brRect.right - 12);
                const px = (x + rx) / 2;
                const py = brRect.top + brRect.height / 2;
                const hit = document.elementFromPoint(px, py);
                return {
                    ok: !!(hit && hit.closest('.social-bridge-frame') === br),
                    hitTag: hit ? hit.tagName : null,
                    hitCls: hit ? String(hit.className || '') : null,
                    bridgeId: br.getAttribute('data-bridge-id'),
                    bridgePage: br.getAttribute('data-bridge-page'),
                    bridgeKey: br.getAttribute('data-bridge-key')
                };
            })()`);
        };

        const hit0 = await hitBridge('Placa 1');
        assert.equal(hit0.ok, true, `Placa 1: elementFromPoint debe alcanzar .social-bridge-frame, obtuvo ${JSON.stringify(hit0)}`);
        await ev(`selectModule(${JSON.stringify(hit0.bridgePage)}, ${JSON.stringify(hit0.bridgeKey)}, { bridgeId: ${JSON.stringify(hit0.bridgeId)} })`);
        await b.sleep(80);
        const uiSel0 = await J(`({
            cropVisible: !document.getElementById('photo-crop-controls').classList.contains('hidden'),
            bridgeVisible: !document.getElementById('social-bridge-controls').classList.contains('hidden'),
            colorHidden: document.getElementById('block-color-controls').classList.contains('hidden'),
            selectedClass: !!document.querySelector('#social-continuity-layer .social-bridge-frame.is-selected'),
            inspectorCard: !!document.querySelector('#modules-inspector-list [data-bridge-card="bridge-0"]')
        })`);
        assert.deepEqual(uiSel0, { cropVisible: true, bridgeVisible: true, colorHidden: true, selectedClass: true, inspectorCard: true });

        // Encuadre/zoom sincronizado entre Placa 1 y Placa 2
        await ev(`setBlockCrop('x', 20); setBlockCrop('y', 80); setBlockCrop('zoom', 1.5);`);
        await b.sleep(80);
        const crop0 = await J(`(() => {
            const img = document.querySelector('#social-continuity-layer .social-bridge-frame img');
            return { fx: img.dataset.focalX, fy: img.dataset.focalY, z: img.dataset.zoom, op: img.style.objectPosition, tr: img.style.transform };
        })()`);
        await ev(`socialSelect(1)`);
        await b.sleep(150);
        const hit1 = await hitBridge('Placa 2');
        assert.equal(hit1.ok, true, `Placa 2: elementFromPoint debe alcanzar .social-bridge-frame, obtuvo ${JSON.stringify(hit1)}`);
        const crop1 = await J(`(() => {
            const img = document.querySelector('#social-continuity-layer .social-bridge-frame img');
            return { fx: img.dataset.focalX, fy: img.dataset.focalY, z: img.dataset.zoom, op: img.style.objectPosition, tr: img.style.transform };
        })()`);
        assert.deepEqual(crop1, crop0, 'El encuadre y zoom del puente deben ser idénticos en ambas placas');
        assert.equal(crop0.fx, '0.2');
        assert.equal(crop0.fy, '0.8');
        assert.equal(crop0.z, '1.5');
        assert.match(crop0.tr, /scale\(1\.5\)/);

        // Reemplazo desde Placa 2 sin target explícito y triggerImageUploadForPrimary apuntando a soc-0 / heroImg
        const testDataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
        await ev(`applyPhotoToSlot({ url: ${JSON.stringify(testDataUrl)}, title: 'Foto puente test' })`);
        await b.sleep(80);
        assert.equal(await ev("document.querySelector('#social-continuity-layer .social-bridge-frame img').getAttribute('src')"), testDataUrl);
        await ev(`(() => {
            const inp = document.getElementById('global-image-input');
            const origClick = inp.click.bind(inp);
            window.__clickCount = 0;
            inp.click = () => { window.__clickCount++; };
            clearSelection();
            triggerImageUploadForPrimary();
            inp.click = origClick;
        })()`);
        assert.equal(await ev('ui.activeUploadPage'), 'soc-0', 'triggerImageUploadForPrimary desde Placa 2 debe apuntar a soc-0');
        assert.equal(await ev('ui.activeUploadTarget'), 'heroImg');
        await ev(`socialSelect(0)`);
        await b.sleep(100);
        assert.equal(await ev("document.querySelector('#social-continuity-layer .social-bridge-frame img').getAttribute('src')"), testDataUrl, 'Placa 1 refleja la nueva foto puente');

        // Geometría editable: mover y ensanchar bridge-0, comprobar costura exacta -540 y cero solapes, luego restablecer
        await ev(`socialSetBridgeOverride('bridge-0', { r: 1, rs: 3, leftCols: 3, rightCols: 3 })`);
        await b.sleep(120);
        const geo0 = await J(`(() => {
            const el = document.querySelector('#social-continuity-layer .social-bridge-frame');
            const ov = findTextImageOverlaps(state.currentSlots, socialCurrentBridgeZones(0));
            return { left: parseFloat(el.style.left), w: parseFloat(el.style.width), ov };
        })()`);
        await ev(`socialSelect(1)`);
        await b.sleep(120);
        const geo1 = await J(`(() => {
            const el = document.querySelector('#social-continuity-layer .social-bridge-frame');
            const ov = findTextImageOverlaps(state.currentSlots, socialCurrentBridgeZones(1));
            return { left: parseFloat(el.style.left), w: parseFloat(el.style.width), ov };
        })()`);
        assert.equal(geo0.w, geo1.w);
        assert.equal(Math.round(geo0.left - geo1.left), 540, 'Costura exacta -540 tras editar geometría');
        assert.deepEqual(geo0.ov, [], 'Placa 1 sin solapes tras editar puente');
        assert.deepEqual(geo1.ov, [], 'Placa 2 sin solapes tras editar puente');

        await ev(`socialResetBridgeOverride('bridge-0'); socialSelect(0);`);
        await b.sleep(120);
        const geoReset = await J(`(() => {
            const el = document.querySelector('#social-continuity-layer .social-bridge-frame');
            return { left: parseFloat(el.style.left), w: parseFloat(el.style.width) };
        })()`);
        assert.equal(geoReset.left, 275);
        assert.equal(geoReset.w, 530);

        // Ocultar / mostrar foto puente desde estado e inspector
        await ev(`socialToggleBridgeHidden('bridge-0')`);
        await b.sleep(80);
        assert.equal(await ev("document.querySelectorAll('#social-continuity-layer .social-bridge-frame').length"), 0);
        assert.ok(await ev("!!document.querySelector('#modules-inspector-list [data-bridge-card=\"bridge-0\"]')"), 'Tarjeta sigue visible en inspector cuando está oculta');
        await ev(`socialToggleBridgeHidden('bridge-0')`);
        await b.sleep(80);
        assert.equal(await ev("document.querySelectorAll('#social-continuity-layer .social-bridge-frame').length"), 1);

        // Duotono sobre papel negro: fondo debe ser accentColor (no #000000)
        await ev(`setPaperTone('black'); setImageFilter('duotone');`);
        await b.sleep(100);
        const duoCheck = await J(`(() => {
            const el = document.querySelector('#social-continuity-layer .social-bridge-frame');
            const bg = getComputedStyle(el).backgroundColor;
            const uiNode = el.querySelector('.social-bridge-ui');
            const skipPng = !exportNodeFilter(uiNode);
            const skipPdf = uiNode.matches(PDF_SKIP_SELECTOR);
            return { bg, inlineBg: el.style.backgroundColor, skipPng, skipPdf };
        })()`);
        assert.notEqual(duoCheck.bg, 'rgb(0, 0, 0)', 'Duotono sobre papel negro no debe usar fondo negro');
        assert.equal(duoCheck.skipPng, true, '.social-bridge-ui excluido en PNG');
        assert.equal(duoCheck.skipPdf, true, '.social-bridge-ui excluido en PDF');
        await ev(`setPaperTone('white'); setImageFilter('normal'); clearSelection();`);
        await b.sleep(80);

        // 6c. Movimiento real de fotos puente: Aleatorio, coreografías, arrastre/redimensionado directo y Tira Panorámica
        const os = require('node:os');
        const path = require('node:path');
        await ev(`setSocialKind('carousel'); socialSelect(0); state.social.bridgeOverrides = {}; relayoutAllPages(); renderA4Page(); syncSocialUI();`);
        await b.sleep(100);

        const bridgeSig = () => ev(`JSON.stringify(resolveSocialBridgeSpecs(state.social.count, state.social.kind, state.social.bridgeOverrides).filter(s => !s.hidden).map(s => [s.id, s.r, s.rs, s.leftCols, s.rightCols]))`);
        const sig0 = await bridgeSig();
        await ev('randomizeEditorialLayout()');
        await b.sleep(120);
        const sig1 = await bridgeSig();
        assert.notEqual(sig1, sig0, 'ALEATORIO debe cambiar la posición/costura de las fotos puente');
        await ev('randomizeEditorialLayout()');
        await b.sleep(120);
        const sig2 = await bridgeSig();
        assert.notEqual(sig2, sig1, 'Un segundo ALEATORIO debe volver a mover las fotos puente');

        for (let i = 0; i < 5; i++) {
            const ov = await J(`findTextImageOverlaps(socialPageData(${i}).currentSlots, socialCurrentBridgeZones(${i}))`);
            assert.deepEqual(ov, [], `Sin solapamientos tras ALEATORIO en placa ${i + 1}: ${JSON.stringify(ov)}`);
        }

        // Coreografías "shifted" y "center_band": costuras no por defecto con alineación exacta -540
        await ev(`applySocialBridgeChoreography('shifted'); socialSelect(1);`);
        await b.sleep(100);
        const sh1 = await J(`(() => { const el = document.querySelector('#social-continuity-layer .social-bridge-frame'); return el ? { id: el.dataset.bridgeId, left: parseFloat(el.style.left), w: parseFloat(el.style.width) } : null; })()`);
        await ev(`socialSelect(2);`);
        await b.sleep(100);
        const sh2 = await J(`(() => { const el = document.querySelector('#social-continuity-layer .social-bridge-frame'); return el ? { id: el.dataset.bridgeId, left: parseFloat(el.style.left), w: parseFloat(el.style.width) } : null; })()`);
        assert.equal(sh1 && sh1.id, 'bridge-1', 'shifted debe abrir puente en costura P2–P3 (bridge-1)');
        assert.equal(sh2 && sh2.id, 'bridge-1');
        assert.equal(Math.round(sh1.left - sh2.left), 540, 'costura exacta -540 en bridge-1');
        assert.equal(sh1.w, sh2.w);

        await ev(`applySocialBridgeChoreography('center_band'); socialSelect(0);`);
        await b.sleep(100);
        const cb0 = await J(`(() => { const b = socialBridgeById('bridge-0'); const ov = findTextImageOverlaps(state.currentSlots, socialCurrentBridgeZones(0)); return { r: b.r, rs: b.rs, ov }; })()`);
        assert.equal(cb0.r, 2);
        assert.equal(cb0.rs, 3);
        assert.deepEqual(cb0.ov, [], 'center_band en Placa 1 sin solapes');

        // Candado respeta puente bloqueado durante ALEATORIO
        await ev(`applySocialBridgeChoreography('classic'); state.modules.heroImg.locked = true; randomizeEditorialLayout();`);
        await b.sleep(100);
        const lockedCheck = await J(`({ b0: socialBridgeById('bridge-0') })`);
        assert.equal(lockedCheck.b0.hidden, false);
        assert.deepEqual([lockedCheck.b0.r, lockedCheck.b0.rs, lockedCheck.b0.leftCols, lockedCheck.b0.rightCols], [4, 3, 2, 2], 'puente bloqueado no se mueve en ALEATORIO');
        await ev(`state.modules.heroImg.locked = false; applySocialBridgeChoreography('classic'); socialSelect(0);`);
        await b.sleep(100);

        // Arrastre directo con mouse sobre .social-bridge-grip (arriba) y resize sobre [data-bridge-handle="w"]
        const gripPt = await J(`(() => {
            const g = document.querySelector('#social-continuity-layer .social-bridge-grip');
            const sh = pageEl('right', 'sheet').getBoundingClientRect();
            const gr = g.getBoundingClientRect();
            return { x: gr.left + gr.width / 2, y: gr.top + gr.height / 2, targetY: sh.top + sh.height * 0.16 };
        })()`);
        await b.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: gripPt.x, y: gripPt.y, button: 'left', clickCount: 1 });
        await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: gripPt.x, y: gripPt.targetY, button: 'left' });
        await b.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: gripPt.x, y: gripPt.targetY, button: 'left' });
        await b.sleep(150);
        const movedB0 = await J(`socialBridgeById('bridge-0')`);
        assert.ok(movedB0.r < 4, `arrastre de .social-bridge-grip debe subir bridge-0 (r=${movedB0.r})`);

        const wPt = await J(`(() => {
            const h = document.querySelector('#social-continuity-layer .social-bridge-handle[data-bridge-handle="w"]');
            const sh = pageEl('right', 'sheet').getBoundingClientRect();
            const hr = h.getBoundingClientRect();
            return { x: hr.left + hr.width / 2, y: hr.top + hr.height / 2, targetX: sh.left + sh.width * 0.30 };
        })()`);
        await b.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: wPt.x, y: wPt.y, button: 'left', clickCount: 1 });
        await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: wPt.targetX, y: wPt.y, button: 'left' });
        await b.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: wPt.targetX, y: wPt.y, button: 'left' });
        await b.sleep(150);
        const resizedB0 = await J(`socialBridgeById('bridge-0')`);
        assert.ok(resizedB0.leftCols >= 3, `resize por borde oeste debe ampliar leftCols (leftCols=${resizedB0.leftCols})`);

        // Tira panorámica + botón "Mover puentes" y captura visual
        await JA('socialOpenStripView().then(() => true)');
        await b.sleep(150);
        const stripSig0 = await bridgeSig();
        await ev(`document.getElementById('btn-strip-shuffle-bridges').click()`);
        await b.sleep(450);
        const stripSig1 = await bridgeSig();
        assert.notEqual(stripSig1, stripSig0, 'Mover puentes en la tira panorámica debe reubicar puentes');
        await b.screenshot(path.join(os.tmpdir(), 'social-bridges-moved.png'));
        await ev('socialCloseStripView()');
        await b.sleep(120);

        // 7. Persistencia tras recargar (incluyendo continuous y continuityStyle) y salida limpia restaurando A4
        await ev(`setSocialKind('carousel'); setSocialContinuityStyle('editorial_ribbon'); flushSave();`);
        await b.sleep(100);
        await b.goto(APP_URL);
        await b.sleep(350);
        assert.equal(await ev('socialActive()'), true);
        assert.equal(await ev('state.social.kind'), 'carousel');
        assert.equal(await ev('state.social.continuous'), true);
        assert.equal(await ev('state.social.continuityStyle'), 'editorial_ribbon');
        assert.equal(await ev('state.paperFormat'), 'ig_portrait');

        await ev('exitSocial()');
        await b.sleep(200);
        assert.equal(await ev('socialActive()'), false);
        assert.equal(await ev('state.paperFormat'), 'a4');
        assert.equal(await ev("document.getElementById('social-strip').classList.contains('hidden')"), true);
        assert.equal(await ev("document.getElementById('social-safe-overlay').classList.contains('hidden')"), true);

        assert.deepEqual(b.errors(), []);
        console.log('PASS redes-sociales e2e (carrusel 1080x1350 + safe 3:4 1012x1350, historia/serie/reel 1080x1920, ZIP, PDF, preview, favoritos)');
    } finally {
        await b.close();
    }
})();
