const { launch, APP_URL, OUT } = require('./cdp.js');
const fs = require('node:fs');
const SP = OUT;
const URL = APP_URL;

let pass = 0, fail = 0;
const check = (name, cond, extra = '') => { (cond ? pass++ : fail++); console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  → ' + extra)); };

(async () => {
    const b = await launch({ width: 1440, height: 900 });
    const ev = (x) => b.evaluate(x);
    const exportPng = async (label) => {
        const r = JSON.parse(await ev(`(async () => {
            let captured = null;
            const orig = downloadBlob;
            downloadBlob = (blob, name) => { captured = { blob, name }; };
            await exportPageAsPNG();
            downloadBlob = orig;
            if (!captured) return JSON.stringify({ error: 'sin descarga' });
            const buf = new Uint8Array(await captured.blob.arrayBuffer());
            const dv = new DataView(buf.buffer);
            let phys = null, pos = 8;
            while (pos < buf.length) {
                const len = dv.getUint32(pos); const type = String.fromCharCode(...buf.subarray(pos + 4, pos + 8));
                if (type === 'pHYs') phys = dv.getUint32(pos + 8);
                pos += 12 + len;
            }
            return JSON.stringify({ w: dv.getUint32(16), h: dv.getUint32(20), phys, size: buf.length, name: captured.name });
        })()`));
        return r;
    };
    try {
        await b.goto(URL);

        // Exportación A4 duotono
        await ev(`setImageFilter('duotone'); setAccentColor('#2563eb','Azul Klein')`);
        await b.sleep(600);
        const e1 = await exportPng('exp_a4_duotone');
        check('PNG A4: 2480×3508 aprox', e1.w >= 2478 && e1.w <= 2482 && e1.h >= 3506 && e1.h <= 3510, JSON.stringify(e1));
        check('PNG declara 300 DPI (pHYs=11811)', e1.phys === 11811, JSON.stringify(e1));

        // Exportación B/N papel negro
        await ev(`setImageFilter('bw'); togglePaperColor();`);
        await b.sleep(600);
        const e2 = await exportPng('exp_a4_bw_black');
        check('PNG papel negro generado', e2.w > 2000, JSON.stringify(e2));

        // Spread
        await ev(`togglePaperColor(); setImageFilter('normal'); toggleSpreadView();`);
        await b.sleep(800);
        await b.screenshot(SP + '/s_spread.png');
        const e3 = await exportPng('exp_spread');
        check('PNG doble pliego ≈ 2×A4 + lomo', e3.w > 4900 && e3.h >= 3506 && e3.h <= 3510, JSON.stringify(e3));
        await ev(`toggleSpreadView()`);

        // Formatos
        for (const f of ['a3', 'square', 'letter']) {
            await ev(`setPaperFormat('${f}')`);
            await b.sleep(500);
            const d = JSON.parse(await ev(`JSON.stringify({ sheet: [document.getElementById('a4-sheet').offsetWidth, document.getElementById('a4-sheet').offsetHeight], scale: view.scale, cells: document.querySelectorAll('.module-cell').length })`));
            check(`formato ${f}: hoja ${d.sheet.join('×')} con 8 módulos`, d.cells === 8 && d.sheet[0] > 100, JSON.stringify(d));
            if (f === 'square') await b.screenshot(SP + '/s_square.png');
        }
        await ev(`setPaperFormat('a4')`);
        await b.sleep(400);

        // Impresión: una sola página
        await b.send('Emulation.setEmulatedMedia', { media: 'print' });
        await b.sleep(300);
        const pdf = await b.send('Page.printToPDF', { preferCSSPageSize: true, printBackground: true });
        fs.writeFileSync(SP + '/print.pdf', Buffer.from(pdf.data, 'base64'));
        const pdfText = Buffer.from(pdf.data, 'base64').toString('latin1');
        const pages = (pdfText.match(/\/Type\s*\/Page[^s]/g) || []).length;
        check('impresión = 1 página', pages === 1, 'páginas: ' + pages);
        const mb = pdfText.match(/\/MediaBox\s*\[\s*([\d.\s]+)\]/);
        check('MediaBox A4 (≈595×842 pt)', !!mb && Math.abs(parseFloat(mb[1].trim().split(/\s+/)[2]) - 595) < 3, mb && mb[1]);
        await b.send('Emulation.setEmulatedMedia', { media: 'screen' });

        // Persistencia: la composición sobrevive a la recarga (antes setGridFamily la pisaba)
        await ev(`setGridFamily('constructivist'); randomizeEditorialLayout(); const h = document.querySelector('[data-fit-role=headline]'); h.innerText = 'Titular persistente de prueba'; handleHeadlineBlur(h);`);
        const before = JSON.parse(await ev(`(async () => { await new Promise(r => setTimeout(r, 600)); return JSON.stringify({ slots: state.currentSlots, family: state.gridFamily, tpl: state.currentTemplateIndex, mirror: state.mirrorHorizontal, head: state.modules.headline.text }); })()`));
        await b.goto(URL);
        const after = JSON.parse(await ev(`JSON.stringify({ slots: state.currentSlots, family: state.gridFamily, tpl: state.currentTemplateIndex, mirror: state.mirrorHorizontal, head: state.modules.headline.text, badge: document.getElementById('preset-badge').innerText, histBtn: document.getElementById('btn-undo').disabled })`));
        check('recarga conserva retícula y plantilla', JSON.stringify(Object.entries(before.slots).sort()) === JSON.stringify(Object.entries(after.slots).sort()) && before.family === after.family && before.tpl === after.tpl, JSON.stringify({ before, after }));
        check('recarga conserva texto editado limpio', after.head === 'Titular persistente de prueba', after.head);
        check('historial arranca limpio tras recargar', after.histBtn === true);

        // Intercambio a mano: funciona aunque haya candado y deja ambos módulos fijados
        const dd = JSON.parse(await ev(`(() => {
            const keys = Object.keys(state.currentSlots);
            const [a, bKey] = keys;
            state.modules[a].locked = true;
            state.modules[bKey].locked = false;
            const before = JSON.stringify(state.currentSlots);
            swapModuleSlots('right', a, bKey);
            return JSON.stringify({ swapped: before !== JSON.stringify(state.currentSlots), bothLocked: !!(state.modules[a].locked && state.modules[bKey].locked) });
        })()`));
        check('un módulo con candado se intercambia a mano y ambos quedan fijados', dd.swapped && dd.bothLocked, JSON.stringify(dd));

        check('sin errores en las pruebas', b.errors().length === 0, JSON.stringify(b.errors()));
    } catch (e) {
        fail++; console.log('FALLO GENERAL', e.stack || e.message); console.log(JSON.stringify(b.errors()));
    }
    console.log(`\nRESULTADO: ${pass} ok, ${fail} fallos`);
    b.close();
})();
