'use strict';

// Prueba E2E integral de las 4 mejoras de producción:
//   1. IndexedDB + Gestor de Proyectos (guardar, recargar, listar, abrir, duplicar, eliminar)
//   2. Preflight de imprenta (contraste WCAG, 300 ppp offset, fuentes PDF + .TTF/.OTF)
//   3. Rich Text inline por selección de texto (mini-barra flotante, .ed-rt, persistencia y PDF)
//   4. Exportación SVG editable (capas, textos, vectores) + PWA (manifest + Service Worker sobre HTTP local)
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const { launch } = require('./cdp.js');
const { createStaticServer } = require('../../scripts/serve.js');

(async () => {
    const server = createStaticServer();
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;
    const url = `http://127.0.0.1:${port}/Grilla.html`;
    const b = await launch({ width: 1500, height: 950 });
    const ev = (x) => b.evaluate(x);
    const J = async (x) => JSON.parse(await ev(`JSON.stringify(${x})`));
    const JA = async (x) => JSON.parse(await ev(`(() => { const p = (async () => JSON.stringify(await (${x})))(); (window.__cdpHold = window.__cdpHold || new Set()).add(p); p.finally(() => window.__cdpHold.delete(p)); return p; })()`));

    let pass = 0, fail = 0;
    const check = (name, cond, extra = '') => {
        if (cond) { pass++; console.log('PASS ' + name); }
        else { fail++; console.log('FAIL ' + name + '  → ' + extra); }
    };

    try {
        await b.goto(url);
        await b.sleep(900);
        check('carga sobre servidor HTTP sin errores', b.errors().length === 0, JSON.stringify(b.errors()));

        // ================= Pilar 4b: PWA (Manifest + Service Worker) =================
        const pwa = await JA(`(async () => {
            const mf = await (await fetch('./manifest.webmanifest')).json();
            const readyOrTimeout = await Promise.race([
                navigator.serviceWorker.ready,
                new Promise(r => setTimeout(() => r(null), 8000))
            ]);
            const regs = await navigator.serviceWorker.getRegistrations();
            const active = !!((readyOrTimeout && readyOrTimeout.active) || (regs[0] && regs[0].active));
            return { manifestName: mf.short_name, swCount: regs.length, swActive: active, swReady: !!pwaState.swReady };
        })()`);
        check('PWA manifest válido y Service Worker registrado en localhost',
            pwa.manifestName === 'Atelier Modular' && pwa.swCount >= 1 && pwa.swActive, JSON.stringify(pwa));

        // ================= Pilar 1: IndexedDB + Gestor de Proyectos =================
        await ev(`state.modules.headline.text = 'PROYECTO UNO ALFA'; renderA4Page();`);
        await b.sleep(200);
        const saved1 = await JA(`saveCurrentProject({ asNew: true, name: 'Proyecto Uno', quiet: true, skipThumb: true })`);
        await ev(`state.modules.headline.text = 'PROYECTO DOS BETA'; renderA4Page();`);
        await b.sleep(200);
        const saved2 = await JA(`saveCurrentProject({ asNew: true, name: 'Proyecto Dos', quiet: true, skipThumb: true })`);
        check('IndexedDB guarda 2 proyectos distintos', !!(saved1 && saved2 && saved1.id !== saved2.id), JSON.stringify([saved1, saved2]));

        await b.goto(url);
        await b.sleep(800);
        await ev('openProjectsModal()');
        await b.sleep(400);
        const listAfterReload = await J(`projectsCache.map(p => p.name)`);
        check('tras recargar, IndexedDB conserva ambos proyectos y se listan en #projects-modal',
            listAfterReload.includes('Proyecto Uno') && listAfterReload.includes('Proyecto Dos'), JSON.stringify(listAfterReload));
        await JA(`openSavedProject(${JSON.stringify(saved1.id)})`);
        await b.sleep(400);
        check('abrir Proyecto Uno restaura su titular exacto', (await ev('state.modules.headline.text')) === 'PROYECTO UNO ALFA', await ev('state.modules.headline.text'));
        const dup = await JA(`duplicateSavedProject(${JSON.stringify(saved1.id)})`);
        check('duplicar proyecto crea copia en IndexedDB', !!(dup && dup.id !== saved1.id && /copia/.test(dup.name)), JSON.stringify(dup));
        await ev(`idbDeleteProject(${JSON.stringify(saved2.id)}); idbDeleteProject(${JSON.stringify(dup.id)}); idbListProjects().then(() => renderProjectsList());`);
        await b.sleep(200);

        // ================= Pilar 3: Rich Text Inline por selección =================
        const selInfo = await J(`(() => {
            const el = document.querySelector('#editorial-grid [data-mod-key="body1"] [data-field="text"]');
            if (!el) return null;
            el.focus();
            const txt = el.textContent;
            const len = Math.min(8, Math.max(3, txt.indexOf(' ')));
            const r = restorePlainSelection(el, 0, len);
            if (!r) return null;
            updateInlineFormatToolbar();
            return { len, barVisible: !document.getElementById('inline-format-toolbar').classList.contains('hidden'), inlineSel: ui.inlineSel ? { s: ui.inlineSel.start, e: ui.inlineSel.end } : null };
        })()`);
        check('seleccionar texto en cuerpo muestra mini-barra flotante #inline-format-toolbar',
            !!(selInfo && selInfo.barVisible && selInfo.inlineSel && selInfo.inlineSel.e > selInfo.inlineSel.s), JSON.stringify(selInfo));

        await ev(`applyInlineSelectionFormat({ b: 'toggle', u: 'toggle', fg: '#e11d48' })`);
        await b.sleep(300);
        const rtState = await J(`(() => {
            const mod = state.modules.body1;
            const span = document.querySelector('#editorial-grid [data-mod-key="body1"] .ed-rt');
            const cs = span ? getComputedStyle(span) : null;
            return {
                hasHtmlTagInPlainText: /<span|<b|<u/.test(mod.text),
                runs: mod.rich && mod.rich.text,
                color: cs ? cs.color : null,
                weight: cs ? cs.fontWeight : null,
                deco: cs ? cs.textDecorationLine : null
            };
        })()`);
        check('formato inline crea .ed-rt rojo en negrita subrayado sin meter HTML en mod.text',
            !rtState.hasHtmlTagInPlainText && rtState.runs && rtState.runs.length === 1 && /225,\s*29,\s*72/.test(rtState.color || '') && parseInt(rtState.weight, 10) >= 700 && (rtState.deco || '').includes('underline'),
            JSON.stringify(rtState));

        await ev('flushSave()');
        await b.sleep(300);
        await b.goto(url);
        await b.sleep(700);
        const rtReloaded = await J(`({ runs: state.modules.body1.rich && state.modules.body1.rich.text, spanCount: document.querySelectorAll('#editorial-grid [data-mod-key="body1"] .ed-rt').length })`);
        check('formato inline persiste tras recargar página',
            Array.isArray(rtReloaded.runs) && rtReloaded.runs.length === 1 && rtReloaded.spanCount >= 1, JSON.stringify(rtReloaded));

        await b.screenshot(path.join(os.tmpdir(), 'produccion-avanzada.png'));

        // ================= Pilar 4a: Exportación a SVG Editable =================
        const svgOut = await JA(`(async () => {
            const r = await buildEditableSvgString({ embedFonts: false });
            return {
                head: r.svg.slice(0, 120),
                hasPaper: r.svg.includes('id="layer-paper"'),
                hasMods: r.svg.includes('id="layer-modules"'),
                hasInlineRed: r.svg.includes('#e11d48'),
                textCount: r.textCount,
                moduleCount: r.moduleCount
            };
        })()`);
        check('exportación SVG editable produce capas semánticas, textos reales y color inline',
            /<\?xml/.test(svgOut.head) && svgOut.hasPaper && svgOut.hasMods && svgOut.hasInlineRed && svgOut.textCount >= 5 && svgOut.moduleCount >= 4,
            JSON.stringify(svgOut));

        // ================= Pilar 2: Preflight de Imprenta (WCAG + 300 ppp) + PDF =================
        await ev(`(() => {
            selectModule('right', 'headline');
            setBlockColorStyle({ fg: '#e4e4e7' });
            const c = document.createElement('canvas'); c.width = 480; c.height = 360;
            const g = c.getContext('2d'); g.fillStyle = '#334'; g.fillRect(0, 0, 480, 360);
            state.modules.heroImg.url = c.toDataURL('image/jpeg'); delete state.modules.heroImg.bankId;
            renderA4Page();
        })()`);
        await b.sleep(400);
        await ev(`openPdfDialog(); document.getElementById('pdf-out-print').checked = true; updatePdfSummary();`);
        for (let i = 0; i < 60 && (await ev('exportChecks.running')); i++) await b.sleep(150);
        await b.sleep(150);
        const pre = await J(`({ kinds: exportChecks.issues.map(i => i.kind), text: document.getElementById('pdf-precheck').innerText })`);
        check('preflight detecta contraste bajo WCAG y foto bajo 300 ppp en modo imprenta',
            pre.kinds.includes('contraste') && (pre.kinds.includes('ppp-imprenta') || pre.kinds.includes('ppp')),
            JSON.stringify(pre));

        await ev('closePdfDialog()');
        const pdfRes = await JA(`(async () => {
            const r = await buildPdfBytes({ bleedMm: 3, marks: true, color: 'cmyk' });
            return { magic: String.fromCharCode(...r.bytes.slice(0, 5)), bytes: r.bytes.length, failed: r.ctx.failedImages };
        })()`);
        check('PDF CMYK con sangrado, marcas y rich text inline se genera válido',
            pdfRes.magic === '%PDF-' && pdfRes.bytes > 2000 && pdfRes.failed === 0, JSON.stringify(pdfRes));

        // SVG infográfico vectorial puro dentro de buildEditableSvgString
        await ev('toggleInfographicMode()');
        await b.sleep(400);
        const svgInfog = await JA(`(async () => { const r = await buildEditableSvgString({ embedFonts: false }); return { vectorCount: r.vectorCount, hasRect: r.svg.includes('<rect ') }; })()`);
        check('SVG editable de infografía conserva gráficos como vectores (<g>)', svgInfog.vectorCount >= 1 && svgInfog.hasRect, JSON.stringify(svgInfog));
        await ev('toggleInfographicMode()');
        await b.sleep(300);

        // ================= Capitulares Inteligentes y Arranques de Párrafo =================
        await ev(`state.dropCap = true; state.dropCapStyle = 'auto'; setGridFamily('riot');`);
        await b.sleep(250);
        const dcRiot = await J(`({ eff: activeDropCapResolution().effective, dcCount: document.querySelectorAll('#editorial-grid .ed-dropcap-char, #editorial-grid .ed-leadin-words').length, hint: document.getElementById('dropcap-auto-hint').textContent })`);
        check('capitular automática en Riot desactiva la capitular', dcRiot.eff === 'none' && dcRiot.dcCount === 0, JSON.stringify(dcRiot));

        await ev(`setGridFamily('modular'); document.getElementById('select-font-pair').value = 'classic'; applyTypographySettings();`);
        await b.sleep(250);
        const dcClassic = await J(`(() => {
            const body = document.querySelector('#editorial-grid [data-fit-role="body-copy"]');
            const dc = document.querySelector('#editorial-grid .ed-dropcap-char.ed-dc-2line');
            const bodyFs = body ? parseFloat(getComputedStyle(body).fontSize) : 0;
            const dcFs = dc ? parseFloat(getComputedStyle(dc).fontSize) : 0;
            return { eff: activeDropCapResolution().effective, ratio: bodyFs ? Number((dcFs / bodyFs).toFixed(2)) : 0, has2line: !!dc };
        })()`);
        check('capitular automática en Clásico aplica ed-dc-2line proporcional (< 2.35× cuerpo)',
            dcClassic.eff === '2line' && dcClassic.has2line && dcClassic.ratio > 1.7 && dcClassic.ratio < 2.35, JSON.stringify(dcClassic));

        await ev(`onDropCapStyleChange('leadin')`);
        await b.sleep(250);
        const dcLead = await J(`(() => {
            const el = document.querySelector('#editorial-grid .ed-leadin-words');
            const cs = el ? getComputedStyle(el) : null;
            return { exists: !!el, text: el ? el.textContent : '', tt: cs ? cs.textTransform : '' };
        })()`);
        check('arranque en versalitas renderiza .ed-leadin-words en mayúsculas', dcLead.exists && dcLead.text.length >= 2 && dcLead.tt === 'uppercase', JSON.stringify(dcLead));

        await ev(`onDropCapStyleChange('box')`);
        await b.sleep(300);
        const dcBox = await J(`(() => {
            const el = document.querySelector('#editorial-grid .ed-dropcap-char.ed-dc-box');
            const cs = el ? getComputedStyle(el) : null;
            return { exists: !!el, bg: cs ? cs.backgroundColor : '', fg: cs ? cs.color : '' };
        })()`);
        const dcBoxSvg = await JA(`(async () => { const r = await buildEditableSvgString({ embedFonts: false }); return { hasRect: r.svg.includes('<rect '), textCount: r.textCount }; })()`);
        const dcBoxPdf = await JA(`(async () => { const r = await buildPdfBytes({ bleedMm: 0, marks: false, color: 'rgb' }); return { magic: String.fromCharCode(...r.bytes.slice(0, 5)), bytes: r.bytes.length }; })()`);
        check('capitular en caja (box) renderiza con fondo acento y exporta a SVG y PDF',
            dcBox.exists && dcBox.bg && dcBox.bg !== 'rgba(0, 0, 0, 0)' && dcBoxSvg.hasRect && dcBoxPdf.magic === '%PDF-' && dcBoxPdf.bytes > 2000,
            JSON.stringify({ dcBox, dcBoxSvg, dcBoxPdf }));

        await b.screenshot(path.join(os.tmpdir(), 'capitulares-estilos.png'));

        // ================= Fase 1: DesignSpec + Revista flexible 2..16 =================
        const dsCheck = await J(`(() => {
            const hasApi = typeof validateDesignSpec === 'function' && typeof compileDesignSpecToProjectPatch === 'function' && typeof extractDesignSpecFromState === 'function';
            const compiled = hasApi ? compileDesignSpecToProjectPatch({
                document: { mode: 'magazine', pageCount: 9, paperFormat: 'a4', theme: 'architecture', conceptName: 'Prueba 9p' },
                designSystem: { gridFamily: 'modular', fontPair: 'swiss' },
                pages: Array.from({ length: 9 }, (_, i) => ({
                    role: i === 0 ? 'cover' : (i === 8 ? 'back' : 'feature'),
                    elements: [{ type: 'headline', slot: { c: 1, cs: 4, r: 1, rs: 2 }, content: { text: 'P' + (i + 1) } }]
                }))
            }, projectCtx()) : { ok: false };
            enterMagazine(4);
            const sel = document.getElementById('magazine-count-select');
            if (sel) { sel.value = '9'; setMagazinePageCount(9); }
            const magState = { count: state.magazine && state.magazine.count, spreads: magazineSpreads(state.magazine.count).length, hasSel: !!sel };
            exitMagazine();
            return { hasApi, compiledOk: compiled.ok, compiledWarnings: compiled.warnings || [], compiledCount: compiled.payload && compiled.payload.magazine && compiled.payload.magazine.count, magState };
        })()`);
        check('DesignSpec cargado en navegador, compila revista de 9 págs y selector #magazine-count-select funciona',
            dsCheck.hasApi && dsCheck.compiledOk && dsCheck.compiledWarnings.length === 0 && dsCheck.compiledCount === 9 && dsCheck.magState.hasSel && dsCheck.magState.count === 9 && dsCheck.magState.spreads === 5,
            JSON.stringify(dsCheck));

        const errs = b.errors().filter(e => !e.includes('blob:null'));
        check('sin errores de consola', errs.length === 0, JSON.stringify(errs));
    } catch (err) {
        fail++;
        console.log('FALLO GENERAL', err.stack || err.message);
    } finally {
        b.close();
        await new Promise(r => server.close(r));
    }
    console.log(`\nRESULTADO: ${pass} ok, ${fail} fallos`);
    process.exit(fail ? 1 : 0);
})();
