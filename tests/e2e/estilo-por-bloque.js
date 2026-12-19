// Microtipografía, espaciado y tipografía por bloque: lo que se cambia afecta solo al bloque seleccionado y se refleja en los informes.
const { launch, APP_URL, OUT } = require('./cdp.js');
const path = require('node:path');

let pass = 0, fail = 0;
const check = (n, c, x = '') => { (c ? pass++ : fail++); console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  → ' + x)); };

(async () => {
    const b = await launch({ width: 1500, height: 950 });
    const ev = (x) => b.evaluate(x);
    const J = async (x) => JSON.parse(await ev(`JSON.stringify(${x})`));
    const css = (key, prop, sel = '[data-fit-role]') => ev(`getComputedStyle(document.querySelector('#editorial-grid [data-mod-key="${key}"] ${sel}')).${prop}`);
    const clickModule = async (key) => {
        const pt = await J(`(() => { const r = document.querySelector('#editorial-grid [data-mod-key="${key}"]').getBoundingClientRect(); return { x: r.left + r.width * 0.5, y: r.top + r.height * 0.55 }; })()`);
        await b.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
        await b.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
        await b.sleep(250);
    };
    const setSlider = (id, v) => ev(`(() => { const el = document.getElementById('${id}'); el.value = '${v}'; applyTypographySettings(); })()`);

    try {
        await b.goto(APP_URL);
        check('carga sin errores', b.errors().length === 0, JSON.stringify(b.errors()));
        await ev("switchPanelTab('typo')");

        // ---- Sin selección: el panel invita a seleccionar y los ajustes son del documento ----
        const idle = await J("({ hint: document.getElementById('scope-hint').textContent, blockBtn: document.getElementById('scope-block-btn').disabled, font: document.getElementById('select-block-font').disabled, options: document.getElementById('select-block-font').options.length, hasBuiltIns: ['inter','syne','playfair display'].every(id => Array.from(document.getElementById('select-block-font').options).some(o => o.value === id)) })");
        check('sin selección: el panel pide seleccionar un bloque y la tipografía de bloque está desactivada', /Haz clic en un bloque/.test(idle.hint) && idle.blockBtn && idle.font && idle.options >= 11 && idle.hasBuiltIns, JSON.stringify(idle));

        // ---- Seleccionar con un clic real ----
        const base = await J(`({ head: '${'x'}', hl: getComputedStyle(document.querySelector('#editorial-grid [data-fit-role="headline"]')).letterSpacing, deck: getComputedStyle(document.querySelector('#editorial-grid [data-fit-role="deck-copy"]')).letterSpacing, body: getComputedStyle(document.querySelector('#editorial-grid [data-fit-role="body-copy"]')).letterSpacing })`);
        await clickModule('body1');
        const sel = await J("({ selected: !!document.querySelector('.module-cell.is-selected'), key: (document.querySelector('.module-cell.is-selected') || { getAttribute: () => null }).getAttribute('data-mod-key'), btn: document.getElementById('scope-block-btn').textContent, hint: document.getElementById('scope-hint').textContent })");
        check('un clic en el bloque lo selecciona y el panel dice cuál es', sel.key === 'body1' && /Cuerpo 1/.test(sel.btn) && /solo afecta a este bloque/.test(sel.hint), JSON.stringify(sel));
        await b.screenshot(path.join(OUT, 'bloque_seleccionado.png'));

        // ---- Espaciado entre letras: solo el bloque ----
        await setSlider('rng-tracking', '0.06'); await b.sleep(500);
        const t1 = await J(`({ global: state.tracking, style: state.modules.body1.style, others: ['headline', 'deck', 'quote', 'colophon', 'masthead'].map(k => state.modules[k].style), attr: document.querySelector('#editorial-grid [data-mod-key="body1"]').hasAttribute('data-tracking'), body: getComputedStyle(document.querySelector('#editorial-grid [data-fit-role="body-copy"]')).letterSpacing, hl: getComputedStyle(document.querySelector('#editorial-grid [data-fit-role="headline"]')).letterSpacing, deck: getComputedStyle(document.querySelector('#editorial-grid [data-fit-role="deck-copy"]')).letterSpacing, label: document.getElementById('lbl-tracking').textContent })`);
        check('el espaciado entre letras se guarda solo en el bloque seleccionado (el del documento no cambia)', t1.global === 0 && t1.style && t1.style.tracking === 0.06 && t1.others.every(s => s == null), JSON.stringify(t1));
        check('el texto del bloque se ensancha y el titular y la bajada siguen igual', parseFloat(t1.body) > 0.4 && t1.hl === base.hl && t1.deck === base.deck, JSON.stringify([t1.body, t1.hl, base.hl, t1.deck, base.deck]));
        check('el panel muestra el valor del bloque y marca el bloque como personalizado', /0\.060/.test(t1.label) && (await ev("document.querySelector('.module-cell.is-selected').hasAttribute('data-custom')")));

        // ---- Espacio entre palabras, silabeo y equilibrado ----
        await setSlider('rng-wordspace', '0.08'); await b.sleep(300);
        await ev("document.getElementById('chk-hyphens').checked = false; applyTypographySettings();"); await b.sleep(400);
        await ev("document.getElementById('chk-balance').checked = false; applyTypographySettings();"); await b.sleep(400);
        const m1 = await J("({ global: [state.wordSpacing, state.hyphens, state.balance], style: state.modules.body1.style, soft: document.querySelector('#editorial-grid [data-fit-role=\"body-copy\"]').textContent.includes('\\u00ad'), softDeck: document.querySelector('#editorial-grid [data-fit-role=\"deck-copy\"]').textContent.includes('\\u00ad') || true })");
        check('espacio entre palabras, silabeo y equilibrado también son solo del bloque', m1.global[0] === 0 && m1.global[1] === true && m1.global[2] === true && m1.style.wordSpacing === 0.08 && m1.style.hyphens === false && m1.style.balance === false, JSON.stringify(m1));
        check('con el silabeo desactivado en el bloque su texto ya no lleva guiones blandos', m1.soft === false, JSON.stringify(m1));

        // ---- Alineación del bloque ----
        await ev("setBodyAlignment('justify')"); await b.sleep(400);
        const al = await J("({ global: state.bodyAlign, own: state.modules.body1.style.align, css: getComputedStyle(document.querySelector('#editorial-grid [data-fit-role=\"body-copy\"]')).textAlign })");
        check('la alineación justificada es solo del bloque', al.global === 'left' && al.own === 'justify' && al.css === 'justify', JSON.stringify(al));

        // ---- Tipografía del bloque ----
        const fam0 = { body: await css('body1', 'fontFamily', '[data-fit-role="body-copy"]'), hl: await css('headline', 'fontFamily', '[data-fit-role="headline"]'), kick: await css('deck', 'fontFamily', '[data-fit-role="deck-kicker"]') };
        await ev("document.getElementById('select-block-font').value = 'syne'; setBlockFont('syne')"); await b.sleep(600);
        const fam1 = { body: await css('body1', 'fontFamily', '[data-fit-role="body-copy"]'), hl: await css('headline', 'fontFamily', '[data-fit-role="headline"]'), kick: await css('deck', 'fontFamily', '[data-fit-role="deck-kicker"]') };
        check('cambiar la tipografía del bloque: su texto pasa a Syne y el resto no cambia', /Syne/.test(fam1.body) && !/Syne/.test(fam0.body) && fam1.hl === fam0.hl && fam1.kick === fam0.kick, JSON.stringify([fam0, fam1]));
        check('el selector del panel refleja la tipografía elegida', (await ev("document.getElementById('select-block-font').value")) === 'syne');
        const qt = await ev('qualityReport && qualityReport.at');
        check('el informe de calidad se vuelve a medir tras el cambio', qt > 0);
        await b.screenshot(path.join(OUT, 'bloque_estilo.png'));

        // ---- Informes: el informe tipográfico recoge los ajustes y la fuente ----
        await ev(`new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js'; s.onload = res; s.onerror = rej; document.head.appendChild(s); })`);
        await ev(`(async () => { const w = await (await fetch('https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js')).text(); pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([w], { type: 'text/javascript' })); })()`);
        const rep = JSON.parse(await ev(`(async () => { const r = await buildReportPdfBytes(null); const d = await pdfjsLib.getDocument({ data: r.bytes.slice() }).promise; let text = ''; for (let i = 1; i <= d.numPages; i++) { const p = await d.getPage(i); text += (await p.getTextContent()).items.map(x => x.str).join(' ') + ' '; } return JSON.stringify(text.replace(/\\s+/g, ' ')); })()`));
        check('el informe tipográfico lista «Ajustes propios de bloque» con el bloque y sus valores', /Ajustes propios de bloque/i.test(rep) && /Cuerpo 1/.test(rep) && /letras 0\.060 em/.test(rep) && /palabras 0\.08 em/.test(rep) && /justificado/.test(rep) && /silabeo no/.test(rep), rep.slice(rep.indexOf('Ajustes propios') - 50, rep.indexOf('Ajustes propios') + 400));
        check('…y la tipografía Syne aparece entre las usadas', /Syne/.test(rep), rep.slice(0, 200));
        const pdfFonts = JSON.parse(await ev(`(async () => { const r = await buildPdfBytes({}); return JSON.stringify({ warnings: [...r.ctx.warnings], failed: r.ctx.failedImages, size: r.bytes.length }); })()`));
        check('el PDF incrusta la tipografía elegida sin sustituirla', pdfFonts.warnings.length === 0 && pdfFonts.failed === 0, JSON.stringify(pdfFonts));

        // ---- Alcance: todo el documento no toca el estilo propio del bloque ----
        await ev("setTypoScope('doc')"); await b.sleep(200);
        const doc0 = await J("({ track: document.getElementById('rng-tracking').value, font: document.getElementById('select-block-font').disabled, hint: document.getElementById('scope-hint').textContent })");
        check('en «Todo el documento» los controles muestran los valores del documento y la tipografía de bloque se desactiva', parseFloat(doc0.track) === 0 && doc0.font && /todos los bloques/.test(doc0.hint), JSON.stringify(doc0));
        await setSlider('rng-tracking', '-0.02'); await b.sleep(500);
        const doc1 = await J("({ global: state.tracking, own: state.modules.body1.style.tracking, hl: getComputedStyle(document.querySelector('#editorial-grid [data-fit-role=\"body-copy\"]')).letterSpacing })");
        check('cambiar el documento no pisa el ajuste propio del bloque', doc1.global === -0.02 && doc1.own === 0.06 && parseFloat(doc1.hl) > 0.4, JSON.stringify(doc1));
        await setSlider('rng-tracking', '0'); await ev("setTypoScope('block')"); await b.sleep(300);

        // ---- Guardado, recarga, deshacer ----
        await ev('flushSave()');
        const stored = await ev("JSON.parse(localStorage.getItem(STORAGE_KEY)).modules.body1.style");
        check('los ajustes del bloque se guardan en el documento', stored && stored.tracking === 0.06 && stored.font === 'syne' && stored.align === 'justify', JSON.stringify(stored));
        await b.goto(APP_URL);
        const reloaded = await J("({ style: state.modules.body1.style, font: getComputedStyle(document.querySelector('#editorial-grid [data-fit-role=\"body-copy\"]')).fontFamily, others: state.modules.headline.style })");
        check('al recargar se conservan y se aplican solo a su bloque', reloaded.style && reloaded.style.font === 'syne' && /Syne/.test(reloaded.font) && reloaded.others === undefined, JSON.stringify(reloaded));

        await ev("selectModule('right', 'body1')");
        await ev('flushSave(); resetBlockStyle(); flushSave()'); await b.sleep(500);
        check('«Quitar ajustes del bloque» lo devuelve al documento', (await ev('state.modules.body1.style === undefined')) && !/Syne/.test(await css('body1', 'fontFamily', '[data-fit-role="body-copy"]')));
        await ev('undo()'); await b.sleep(900);
        check('deshacer recupera los ajustes del bloque', (await ev('state.modules.body1.style && state.modules.body1.style.font')) === 'syne');
        // un ajuste nuevo se puede deshacer del todo (no deja estilo fantasma en el bloque)
        await ev("selectModule('right', 'headline'); state.modules.headline.style === undefined"); 
        await ev("document.getElementById('rng-tracking').value = '0.04'; applyTypographySettings(); flushSave()"); await b.sleep(400);
        check('un ajuste nuevo en el titular se aplica solo al titular', (await ev('state.modules.headline.style && state.modules.headline.style.tracking')) === 0.04);
        await ev('undo()'); await b.sleep(800);
        check('deshacerlo quita el estilo del titular por completo', (await ev('state.modules.headline.style === undefined')) && !(await ev("document.querySelector('#editorial-grid [data-mod-key=\"headline\"]').hasAttribute('data-tracking')")));
        await ev('redo()'); await b.sleep(500);
        await ev("delete state.modules.headline.style; clearSelection(); renderA4Page()");

        // ---- Corrección automática: ajusta el bloque, no el documento ----
        await ev("resetBlockStyle && (state.modules.body1.style && delete state.modules.body1.style); clearSelection(); state.modules.body1.text = 'Una frase ' + 'palabra '.repeat(60) + 'final.'; state.bodyAlign = 'justify'; renderA4Page();"); await b.sleep(1200);
        const issues = await J('qualityReport.blocks.flatMap(blockIssueList).filter(i => i.kind !== "corte").map(i => i.tag + ":" + i.kind)');
        const g0 = await J('({ t: state.tracking, w: state.wordSpacing, bl: state.balance })');
        await ev('autoFixQuality()');
        for (let i = 0; i < 80 && (await ev('autofixRunning')); i++) await b.sleep(250);
        await b.sleep(600);
        const g1 = await J('({ t: state.tracking, w: state.wordSpacing, bl: state.balance, styled: Object.keys(state.modules).filter(k => state.modules[k].style), headline: state.modules.headline.style })');
        check('la corrección automática no cambia el espaciado del documento', g1.t === g0.t && g1.w === g0.w && g1.bl === g0.bl, JSON.stringify([g0, g1]));
        check('…y solo toca bloques que tenían problemas', g1.styled.every(k => ['body1', 'deck', 'quote', 'colophon', 'headline'].includes(k)) && (issues.length === 0 || g1.styled.length <= issues.length + 1), JSON.stringify({ issues, styled: g1.styled }));
        await ev("state.bodyAlign = 'left'; renderA4Page()");

        // ---- Fanzine: la selección es de la página abierta ----
        await ev('toggleZineMode()'); await b.sleep(2500);
        await clickModule(await ev("Object.keys(state.currentSlots).includes('body1') ? 'body1' : Object.keys(state.currentSlots)[0]"));
        const zsel = await J("({ sel: !!selectedTarget(), cur: state.zine.cur })");
        await ev('zineSelect(2)'); await b.sleep(700);
        const zsel2 = await J("({ sel: !!selectedTarget(), hint: document.getElementById('scope-hint').textContent, marked: document.querySelectorAll('.module-cell.is-selected').length })");
        check('en el fanzine la selección pertenece a su página: al cambiar de página no queda nada seleccionado', zsel.sel && !zsel2.sel && zsel2.marked === 0 && /Haz clic/.test(zsel2.hint), JSON.stringify([zsel, zsel2]));
        await ev('zineSelect(0)'); await b.sleep(700);
        check('…y al volver a la página, el bloque sigue seleccionado', (await ev('!!selectedTarget()')) === true);

        // ---- Bug de cajas amarillas punteadas: Enter multilínea + estilo real por subcampo en Streetwear A7 ----
        await ev("setGridFamily('streetwear'); zineSelect(0); switchPanelTab('typo')"); await b.sleep(900);
        const metaPt = await J(`(() => {
            const el = document.querySelector('#editorial-grid [data-mod-key="masthead"] [data-field="meta"]');
            if (!el) return null;
            const r = el.getBoundingClientRect();
            return { x: r.left + r.width * 0.5, y: r.top + r.height * 0.5, h: r.height };
        })()`);
        check('streetwear A7 muestra el subcampo editable masthead.meta', !!metaPt, JSON.stringify(metaPt));
        if (metaPt) {
            await b.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: metaPt.x, y: metaPt.y, button: 'left', clickCount: 1 });
            await b.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: metaPt.x, y: metaPt.y, button: 'left', clickCount: 1 });
            await b.sleep(250);
            const selMeta = await J("({ key: selectedTarget() && selectedTarget().key, field: selectedTarget() && selectedTarget().field })");
            check('clic en PUBLICACIÓN CRÍTICA selecciona masthead.meta', selMeta.key === 'masthead' && selMeta.field === 'meta', JSON.stringify(selMeta));

            // Posicionar cursor al final, presionar Enter real y escribir una segunda línea
            await ev(`(() => {
                const el = document.querySelector('#editorial-grid [data-mod-key="masthead"] [data-field="meta"]');
                el.focus();
                const range = document.createRange();
                range.selectNodeContents(el);
                range.collapse(false);
                const sel = window.getSelection();
                sel.removeAllRanges();
                sel.addRange(range);
            })()`);
            await b.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
            await b.send('Input.dispatchKeyEvent', { type: 'char', text: '\r' });
            await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
            await b.send('Input.insertText', { text: 'LÍNEA DOS' });
            await b.sleep(200);
            const hAfter = await ev("document.querySelector('#editorial-grid [data-mod-key=\"masthead\"] [data-field=\"meta\"]').getBoundingClientRect().height");
            check('Enter dentro de PUBLICACIÓN CRÍTICA estira la caja hacia abajo', hAfter > metaPt.h * 1.4, JSON.stringify({ before: metaPt.h, after: hAfter }));
            await ev("document.activeElement && document.activeElement.blur()");
            await b.sleep(300);
            const savedMeta = await ev("state.modules.masthead.meta");
            check('el salto de línea y la segunda línea se guardan en el estado', savedMeta.includes('\n') && savedMeta.includes('LÍNEA DOS'), JSON.stringify(savedMeta));

            // Aplicar tamaño, cursiva, subrayado, color, tipografía y alineación solo a meta
            await ev("setBlockTextStyle({ size: 14 }); toggleBlockTextFlag('italic'); toggleBlockTextFlag('underline'); setBlockColorStyle({ fg: '#ef4444' }); setBlockFont('syne'); setBodyAlignment('left')");
            await b.sleep(500);
            const metaCss = await J(`(() => {
                const m = document.querySelector('#editorial-grid [data-mod-key="masthead"] [data-field="meta"]');
                const p = document.querySelector('#editorial-grid [data-mod-key="masthead"] [data-field="pub"]');
                const cm = getComputedStyle(m), cp = getComputedStyle(p);
                return { size: cm.fontSize, italic: cm.fontStyle, deco: cm.textDecorationLine, color: cm.color, font: cm.fontFamily, align: cm.textAlign, pubSize: cp.fontSize, pubFont: cp.fontFamily, pubAlign: cp.textAlign };
            })()`);
            check('los controles de formato cambian realmente masthead.meta sin romper masthead.pub',
                metaCss.size === '14px' && metaCss.italic === 'italic' && metaCss.deco.includes('underline') && /239,\s*68,\s*68/.test(metaCss.color) && /Syne/.test(metaCss.font) && metaCss.align === 'left' && !/Syne/.test(metaCss.pubFont),
                JSON.stringify(metaCss));

            await ev("setBodyAlignment('right')");
            await b.sleep(250);
            check('alinear a la derecha funciona sobre masthead.meta', (await ev("getComputedStyle(document.querySelector('#editorial-grid [data-mod-key=\"masthead\"] [data-field=\"meta\"]')).textAlign")) === 'right');

            const pdfSub = JSON.parse(await ev(`(async () => { const r = await buildPdfBytes({}); return JSON.stringify({ size: r.bytes.length, magic: String.fromCharCode(...r.bytes.slice(0, 5)), warnings: [...r.ctx.warnings] }); })()`));
            check('el PDF con texto multilínea y fieldStyles se genera sin errores', pdfSub.magic === '%PDF-' && pdfSub.size > 1000 && pdfSub.warnings.length === 0, JSON.stringify(pdfSub));

            await b.screenshot(path.join(require('node:os').tmpdir(), 'editable-boxes-verified.png'));
        }

        // Volver a revista para comprobar deck.kicker y heroImg.caption
        await ev("toggleZineMode(); setGridFamily('modular'); selectTemplate(0)"); await b.sleep(800);
        const revSub = await J(`(() => {
            if (state.currentSlots.deck) {
                selectModule('right', 'deck', { field: 'kicker' });
                setBlockTextStyle({ size: 15 });
                setBodyAlignment('center');
            }
            if (state.currentSlots.heroImg) {
                selectModule('right', 'heroImg', { field: 'caption' });
                setBlockTextStyle({ size: 12 });
                setBodyAlignment('right');
                state.modules.heroImg.caption = 'EPÍGRAFE\\nSEGUNDA LÍNEA';
                renderA4Page();
            }
            const k = document.querySelector('#editorial-grid [data-mod-key="deck"] [data-field="kicker"]');
            const c = document.querySelector('#editorial-grid [data-mod-key="heroImg"] [data-field="caption"]');
            return {
                hasDeck: !!k,
                kSize: k ? getComputedStyle(k).fontSize : null,
                kAlign: k ? getComputedStyle(k).textAlign : null,
                hasCap: !!c,
                cSize: c ? getComputedStyle(c).fontSize : null,
                cAlign: c ? getComputedStyle(c).textAlign : null,
                cWrap: c ? getComputedStyle(c).whiteSpace : null
            };
        })()`);
        check('deck.kicker y heroImg.caption responden a tamaño, alineación y multilínea',
            (!revSub.hasDeck || (revSub.kSize === '15px' && revSub.kAlign === 'center')) &&
            (!revSub.hasCap || (revSub.cSize === '12px' && revSub.cAlign === 'right' && revSub.cWrap === 'pre-wrap')),
            JSON.stringify(revSub));

        const errs = b.errors().filter(e => !e.includes('blob:null'));
        check('sin errores de consola', errs.length === 0, JSON.stringify(errs));
    } catch (e) { fail++; console.log('FALLO GENERAL', e.stack || e.message, JSON.stringify(b.errors())); }
    console.log(`\nRESULTADO: ${pass} ok, ${fail} fallos`);
    b.close();
})();
