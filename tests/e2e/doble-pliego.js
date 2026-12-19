const { launch, APP_URL, OUT } = require('./cdp.js');
const fs = require('node:fs');
const SP = OUT;
const URL = APP_URL;
let pass = 0, fail = 0;
const check = (name, cond, extra = '') => { (cond ? pass++ : fail++); console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  → ' + extra)); };

(async () => {
    const b = await launch({ width: 1600, height: 900 });
    const ev = (x) => b.evaluate(x);
    try {
        await b.goto(URL);
        check('arranque sin errores', b.errors().length === 0, JSON.stringify(b.errors()));

        // Modo pliego: dos páginas modulares con módulos propios
        await ev(`toggleSpreadView()`); await b.sleep(900);
        const s0 = JSON.parse(await ev(`JSON.stringify({
            left: document.querySelectorAll('#editorial-grid-left .module-cell').length,
            right: document.querySelectorAll('#editorial-grid .module-cell').length,
            hl: [state.modules.headline.text, state.left.modules.headline.text],
            tpl: [pageTemplate('right').name, pageTemplate('left').name],
            leftVisible: !document.getElementById('spread-left-page').classList.contains('hidden'),
            sheetSizes: [document.getElementById('spread-left-page').offsetWidth, document.getElementById('a4-sheet').offsetWidth],
            inspector: document.querySelectorAll('#modules-inspector-list > div').length
        })`));
        check('pliego: 8 módulos en cada hoja', s0.left === 8 && s0.right === 8, JSON.stringify(s0));
        check('cada hoja tiene textos y plantilla propios', s0.hl[0] !== s0.hl[1] && s0.tpl[0] !== s0.tpl[1], JSON.stringify(s0));
        check('hojas del mismo tamaño fijo', s0.sheetSizes[0] === s0.sheetSizes[1] && s0.leftVisible, JSON.stringify(s0));
        check('inspector lista módulos de ambas hojas', s0.inspector === 18, JSON.stringify(s0)); // 2 títulos + 16 módulos

        // Editar el titular de la hoja izquierda no toca la derecha
        const e1 = JSON.parse(await ev(`(() => {
            const h = document.querySelector('#editorial-grid-left [data-fit-role=headline]');
            h.innerText = 'Titular de la izquierda'; handleHeadlineBlur(h);
            return JSON.stringify({ left: state.left.modules.headline.text, right: state.modules.headline.text });
        })()`));
        check('editar la izquierda no modifica la derecha', e1.left === 'Titular de la izquierda' && e1.right !== e1.left, JSON.stringify(e1));

        // Bloquear módulo izquierdo: sobrevive a cambio de plantilla y a "Renovar textos"
        const l1 = JSON.parse(await ev(`(() => {
            toggleModuleLock('headline', 'left');
            const slotBefore = JSON.stringify(state.left.currentSlots.headline);
            const textBefore = state.left.modules.headline.text;
            shuffleLoremText();
            const textAfter = state.left.modules.headline.text;
            const rightChanged = true;
            setGridFamily('asymmetric_column');
            return JSON.stringify({ locked: state.left.modules.headline.locked, rightLocked: state.modules.headline.locked, textKept: textBefore === textAfter, slotBefore, slotAfter: JSON.stringify(state.left.currentSlots.headline) });
        })()`));
        check('candado de la hoja izquierda independiente y respetado', l1.locked && !l1.rightLocked && l1.textKept, JSON.stringify(l1));
        await ev(`toggleModuleLock('headline', 'left')`);

        // Intercambio dentro de la hoja izquierda
        const d1 = JSON.parse(await ev(`(() => {
            const keys = Object.keys(state.left.currentSlots).filter(k => !state.left.modules[k].locked);
            const [a, bKey] = keys;
            const before = JSON.stringify(state.left.currentSlots);
            const rightBefore = JSON.stringify(state.currentSlots);
            swapModuleSlots('left', a, bKey);
            return JSON.stringify({ swapped: before !== JSON.stringify(state.left.currentSlots), rightUntouched: rightBefore === JSON.stringify(state.currentSlots) });
        })()`));
        check('intercambio dentro de la hoja izquierda', d1.swapped, JSON.stringify(d1));
        check('la hoja derecha no se altera', d1.rightUntouched, JSON.stringify(d1));

        // Foto en la hoja izquierda
        const up = JSON.parse(await ev(`(async () => {
            const c = document.createElement('canvas'); c.width = 3000; c.height = 2000;
            const x = c.getContext('2d'); x.fillStyle = '#2563eb'; x.fillRect(0, 0, 3000, 2000);
            const blob = await new Promise(r => c.toBlob(r, 'image/png'));
            const file = new File([blob], 'a.png', { type: 'image/png' });
            const dt = new DataTransfer(); dt.items.add(file);
            const input = document.getElementById('global-image-input'); input.files = dt.files;
            ui.activeUploadPage = 'left'; ui.activeUploadTarget = 'heroImg';
            const before = state.modules.heroImg.url;
            await processImageUpload({ target: input });
            return JSON.stringify({ leftIsData: state.left.modules.heroImg.url.startsWith('data:image/'), rightKept: state.modules.heroImg.url === before });
        })()`));
        check('subir foto a la hoja izquierda', up.leftIsData && up.rightKept, JSON.stringify(up));

        // Deshacer / rehacer con cambios en la izquierda
        const h = JSON.parse(await ev(`(async () => {
            const sleep = (ms) => new Promise(r => setTimeout(r, ms));
            await sleep(600); flushSave();
            const before = state.left.modules.deck.text;
            const el = document.querySelector('#editorial-grid-left [data-fit-role=deck-copy]');
            el.innerText = 'Bajada nueva izquierda'; updateModuleField('deck', 'text', el.innerText, el);
            await sleep(600);
            const edited = state.left.modules.deck.text;
            undo();
            const undone = state.left.modules.deck.text;
            const shown = document.querySelector('#editorial-grid-left [data-fit-role=deck-copy]').textContent.replace(/[\\u00AD\\u00A0]/g, ' ').replace(/\\s+/g, ' ').trim();
            redo();
            return JSON.stringify({ edited, undoneOk: undone === before, shownOk: shown.includes(before.slice(0, 15).replace(/\\s+/g, ' ')), redoOk: state.left.modules.deck.text === 'Bajada nueva izquierda' });
        })()`));
        check('deshacer/rehacer restaura la hoja izquierda', h.undoneOk && h.redoOk && h.shownOk, JSON.stringify(h));

        // Persistencia: recargar conserva la izquierda y el modo pliego
        await ev(`setGridFamily('vandegraaf')`);
        await b.sleep(700);
        const p0 = JSON.parse(await ev(`JSON.stringify({ slots: state.left.currentSlots, tpl: state.left.currentTemplateIndex, mirror: state.left.mirrorHorizontal, deck: state.left.modules.deck.text, img: state.left.modules.heroImg.url.length })`));
        await b.goto(URL);
        const p1 = JSON.parse(await ev(`JSON.stringify({ slots: state.left.currentSlots, tpl: state.left.currentTemplateIndex, mirror: state.left.mirrorHorizontal, deck: state.left.modules.deck.text, img: state.left.modules.heroImg.url.length, mode: state.viewMode, cells: document.querySelectorAll('#editorial-grid-left .module-cell').length })`));
        check('recarga conserva la hoja izquierda', JSON.stringify(Object.entries(p0.slots).sort()) === JSON.stringify(Object.entries(p1.slots).sort()) && p0.tpl === p1.tpl && p0.mirror === p1.mirror && p0.deck === p1.deck && p0.img === p1.img, JSON.stringify({ p0, p1 }));
        check('recarga conserva modo pliego y su render', p1.mode === 'spread' && p1.cells === 8, JSON.stringify(p1));

        // Exportar JSON y reimportarlo
        const rt = JSON.parse(await ev(`(async () => {
            let cap = null; const o = downloadBlob; downloadBlob = (blob) => { cap = blob; };
            exportProjectJSON(); downloadBlob = o;
            const text = await cap.text();
            const parsed = JSON.parse(text);
            const leftDeck = state.left.modules.deck.text;
            state.left.modules.deck.text = 'cambiado';
            const file = new File([text], 'p.json'); const dt = new DataTransfer(); dt.items.add(file);
            const input = document.getElementById('project-json-input'); input.files = dt.files;
            handleProjectImport({ target: input });
            await new Promise(r => setTimeout(r, 700));
            return JSON.stringify({ hasLeft: !!parsed.state.left, version: parsed.version, restored: state.left.modules.deck.text === leftDeck });
        })()`));
        check('JSON exporta e importa la hoja izquierda', rt.hasLeft && rt.restored, JSON.stringify(rt));

        // Exportación PNG del pliego
        const ex = JSON.parse(await Promise.race([ev(`(async () => {
            let cap = null; const o = downloadBlob; downloadBlob = (blob) => { cap = blob; };
            await exportPageAsPNG(); downloadBlob = o;
            const buf = new Uint8Array(await cap.arrayBuffer()); const dv = new DataView(buf.buffer);
            return JSON.stringify({ w: dv.getUint32(16), h: dv.getUint32(20) });
        })()`), new Promise((_, rej) => setTimeout(() => rej(new Error('TIMEOUT export')), 240000))]));
                check('PNG del pliego ≈ 2×A4 + lomo', ex.w > 4900 && ex.h > 3500, JSON.stringify({ w: ex.w, h: ex.h }));

        // Volver a página simple
        await ev(`toggleSpreadView()`); await b.sleep(600);
        const sg = JSON.parse(await ev(`JSON.stringify({ left: document.querySelectorAll('#editorial-grid-left .module-cell').length, right: document.querySelectorAll('#editorial-grid .module-cell').length, hidden: document.getElementById('spread-left-page').classList.contains('hidden'), inspector: document.querySelectorAll('#modules-inspector-list > div').length })`));
        check('página simple: izquierda oculta y vacía', sg.left === 0 && sg.right === 8 && sg.hidden && sg.inspector === 8, JSON.stringify(sg));

        check('sin errores', b.errors().length === 0, JSON.stringify(b.errors()));
    } catch (e) { fail++; console.log('FALLO GENERAL', e.stack || e.message, JSON.stringify(b.errors())); }
    console.log(`\nRESULTADO: ${pass} ok, ${fail} fallos`);
    b.close();
})();
