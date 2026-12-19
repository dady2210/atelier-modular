// Verificación E2E: selector de plantillas en Doble Pliego y 3 nuevas familias vanguardistas
// (collage, streetwear y riot) en simple, doble pliego, fanzine y exportación PDF.
const { launch, APP_URL } = require('./cdp.js');

let pass = 0, fail = 0;
const check = (name, cond, extra = '') => {
    (cond ? pass++ : fail++);
    console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  → ' + extra));
};

const pdfMagic = (head, len) => Array.isArray(head) && head.length >= 5 && len > 5000
    && String.fromCharCode(head[0], head[1], head[2], head[3], head[4]) === '%PDF-';

(async () => {
    const b = await launch({ width: 1500, height: 950 });
    const ev = (x) => b.evaluate(x);
    const J = async (x) => JSON.parse(await ev(`JSON.stringify(${x})`));
    const JA = async (x) => JSON.parse(await ev(`(async () => JSON.stringify(await (${x})))()`));
    try {
        await b.goto(APP_URL);
        check('arranque sin errores', b.errors().length === 0, JSON.stringify(b.errors()));

        // 1. Selector de plantilla en Página Simple vs Doble Pliego
        const singleBarHidden = await ev(`document.getElementById('template-scope-bar').classList.contains('hidden')`);
        check('en página simple se oculta la barra de alcance Izq/Der/Ambas', singleBarHidden === true);

        await ev(`toggleSpreadView()`);
        await b.sleep(300);
        const spreadBar = await J(`({
            hidden: document.getElementById('template-scope-bar').classList.contains('hidden'),
            scope: ui.templateScope,
            bothCls: document.getElementById('btn-tpl-scope-both').className
        })`);
        check('en doble pliego se muestra barra con Ambas activo por defecto',
            !spreadBar.hidden && spreadBar.scope === 'both' && spreadBar.bothCls.includes('text-amber-300'),
            JSON.stringify(spreadBar));

        // Seleccionar plantilla índice 2 con alcance "Ambas" actualiza derecha e izquierda
        await ev(`setGridFamily('constructivist'); state.mirrorHorizontal = false; selectTemplate(1);`);
        await b.sleep(250);
        const bothRes = await J(`({
            rIdx: state.currentTemplateIndex,
            lIdx: state.left.currentTemplateIndex,
            rMir: state.mirrorHorizontal,
            lMir: state.left.mirrorHorizontal,
            rSlot: state.currentSlots.headline,
            lSlot: state.left.currentSlots.headline,
            tiltsRight: document.querySelectorAll('#editorial-grid .module-cell[style*="rotate"]').length,
            tiltsLeft: document.querySelectorAll('#editorial-grid-left .module-cell[style*="rotate"]').length
        })`);
        check('selectTemplate con Ambas actualiza derecha e izquierda y espeja la izquierda',
            bothRes.rIdx === 1 && bothRes.lIdx === 1 && bothRes.rMir === false && bothRes.lMir === true
            && bothRes.tiltsRight > 0 && bothRes.tiltsLeft > 0,
            JSON.stringify(bothRes));

        // Alcance "Izq." actualiza solo izquierda
        await ev(`setTemplateScope('left'); selectTemplate(0);`);
        await b.sleep(200);
        const leftOnly = await J(`({ rIdx: state.currentTemplateIndex, lIdx: state.left.currentTemplateIndex })`);
        check('selectTemplate con Izq. cambia solo la hoja izquierda',
            leftOnly.lIdx === 0 && leftOnly.rIdx === 1, JSON.stringify(leftOnly));

        // Alcance "Der." actualiza solo derecha
        await ev(`setTemplateScope('right'); selectTemplate(0);`);
        await b.sleep(200);
        const rightOnly = await J(`({ rIdx: state.currentTemplateIndex, lIdx: state.left.currentTemplateIndex })`);
        check('selectTemplate con Der. cambia solo la hoja derecha',
            rightOnly.rIdx === 0 && rightOnly.lIdx === 0, JSON.stringify(rightOnly));

        await ev(`setTemplateScope('both')`);

        // 2. Familia Collage / Zine Papel Rasgado
        await ev(`setGridFamily('collage')`);
        await b.sleep(300);
        const collageCheck = await J(`(() => {
            const gR = document.getElementById('editorial-grid');
            const gL = document.getElementById('editorial-grid-left');
            const tilted = Array.from(gR.querySelectorAll('.module-cell')).filter(el => el.style.rotate).map(el => el.dataset.modKey);
            const bodyTilt = document.querySelector('#editorial-grid [data-mod-key="body1"]').style.rotate;
            return {
                famR: gR.getAttribute('data-grid-family'),
                famL: gL.getAttribute('data-grid-family'),
                scrapsR: gR.querySelectorAll('.collage-scrap').length,
                scrapsL: gL.querySelectorAll('.collage-scrap').length,
                tapesR: gR.querySelectorAll('.collage-tape').length,
                tilted,
                bodyTilt
            };
        })()`);
        check('familia collage: scraps, cintas e inclinaciones en ambas páginas (cuerpo sin giro)',
            collageCheck.famR === 'collage' && collageCheck.famL === 'collage'
            && collageCheck.scrapsR === 8 && collageCheck.scrapsL === 8
            && collageCheck.tapesR >= 2 && collageCheck.tilted.length >= 4 && !collageCheck.bodyTilt,
            JSON.stringify(collageCheck));

        // 3. Familia Editorial Streetwear / Índice Urbano
        await ev(`setGridFamily('streetwear'); selectTemplate(0);`);
        await b.sleep(300);
        const streetCheck = await J(`(() => {
            const gR = document.getElementById('editorial-grid');
            const gL = document.getElementById('editorial-grid-left');
            const vpubR = gR.querySelector('[data-fit-role="vertical-pub"]');
            const vpubL = gL.querySelector('[data-fit-role="vertical-pub"]');
            const boxR = vpubR && vpubR.parentElement;
            const numsR = Array.from(gR.querySelectorAll('.street-num')).map(el => el.textContent);
            const numsL = Array.from(gL.querySelectorAll('.street-num')).map(el => el.textContent);
            return {
                famR: gR.getAttribute('data-grid-family'),
                colR: gR.style.gridTemplateColumns,
                colL: gL.style.gridTemplateColumns,
                hasVpubR: !!vpubR,
                hasVpubL: !!vpubL,
                vpubFits: !!(vpubR && boxR && vpubR.scrollHeight <= boxR.clientHeight + 2 && vpubR.offsetWidth <= boxR.clientWidth + 2),
                numsR,
                numsL
            };
        })()`);
        check('familia streetwear: carril 0.52fr, cabecera vertical sin corte y folios diferenciados Izq/Der',
            streetCheck.famR === 'streetwear'
            && streetCheck.colR.includes('0.52fr') && streetCheck.colL.includes('0.52fr')
            && streetCheck.hasVpubR && streetCheck.hasVpubL && streetCheck.vpubFits
            && streetCheck.numsR.length >= 4 && streetCheck.numsL.length >= 4
            && streetCheck.numsR[0] !== streetCheck.numsL[0],
            JSON.stringify(streetCheck));

        // 4. Familia Swiss-Punk / Cartel Riot
        await ev(`setGridFamily('riot'); selectTemplate(0);`);
        await b.sleep(300);
        const riotCheck = await J(`(() => {
            const gR = document.getElementById('editorial-grid');
            setAccentColor('#e11d48', 'Rojo suizo');
            const contrastDarkBg = getComputedStyle(document.documentElement).getPropertyValue('--ed-accent-contrast').trim();
            setAccentColor('#f59e0b', 'Ámbar');
            const contrastLightBg = getComputedStyle(document.documentElement).getPropertyValue('--ed-accent-contrast').trim();
            return {
                famR: gR.getAttribute('data-grid-family'),
                accents: gR.querySelectorAll('.module-cell.riot-accent').length,
                inks: gR.querySelectorAll('.module-cell.riot-ink').length,
                framed: gR.querySelectorAll('.module-cell.riot-framed').length,
                crosses: gR.querySelectorAll('.riot-cross').length,
                contrastDarkBg,
                contrastLightBg
            };
        })()`);
        check('familia riot: bloques acento/tinta, marcos, cruces (+) y contraste dinámico de tinta',
            riotCheck.famR === 'riot' && riotCheck.accents >= 1 && riotCheck.inks >= 1
            && riotCheck.framed >= 1 && riotCheck.crosses >= 2
            && riotCheck.contrastDarkBg === '#fafafa' && riotCheck.contrastLightBg === '#09090b',
            JSON.stringify(riotCheck));

        // 5. Exportación PDF en las 3 familias nuevas (incluyendo texto vertical de Streetwear)
        for (const fam of ['collage', 'streetwear', 'riot']) {
            await ev(`setGridFamily('${fam}'); selectTemplate(0);`);
            await b.sleep(250);
            const pdf = await JA(`(async () => {
                if (typeof PDFLib === 'undefined') return { skip: true };
                try {
                    const out = await buildPdfBytes({ bleedMm: 3, marks: true, color: 'rgb' });
                    let hasVerticalCm = false;
                    if ('${fam}' === 'streetwear') {
                        const doc = await PDFLib.PDFDocument.load(out.bytes);
                        const ops = doc.getPages().map(p => {
                            const c = p.node.Contents();
                            const refs = c instanceof PDFLib.PDFArray ? c.asArray() : [c];
                            return refs.map(ref => new TextDecoder('latin1').decode(PDFLib.decodePDFRawStream(doc.context.lookup(ref)).decode())).join('\\n');
                        }).join('\\n');
                        hasVerticalCm = /0 1 -1 0 [\\d.-]+ [\\d.-]+ cm/.test(ops);
                    }
                    return {
                        head: Array.from(out.bytes.slice(0, 8)),
                        len: out.bytes.length,
                        failedImages: out.ctx.failedImages,
                        pages: out.pages,
                        hasVerticalCm
                    };
                } catch (err) {
                    return { error: String(err && err.message || err) };
                }
            })()`);
            if (pdf.skip) {
                console.log('INFO omitiendo prueba PDF (PDFLib no disponible offline)');
            } else {
                check(`exportación PDF ${fam} válida y sin imágenes fallidas`,
                    !pdf.error && pdf.failedImages === 0 && pdf.pages === 2 && pdfMagic(pdf.head, pdf.len)
                    && (fam !== 'streetwear' || pdf.hasVerticalCm),
                    JSON.stringify(pdf));
            }
        }

        // 6. Modo Fanzine A7 con streetwear y collage (el carril vertical debe caber sin cortes en A7)
        await ev(`if (state.viewMode === 'spread') toggleSpreadView(); zineEnter();`);
        await b.sleep(350);
        await ev(`setGridFamily('streetwear'); zineSelect(0);`);
        await b.sleep(250);
        const zineStreet = await J(`(() => {
            const vpub = document.querySelector('#editorial-grid [data-fit-role="vertical-pub"]');
            const box = vpub && vpub.parentElement;
            return {
                active: zineActive(),
                fam: document.getElementById('editorial-grid').getAttribute('data-grid-family'),
                hasVpub: !!vpub,
                fits: !!(vpub && box && vpub.scrollHeight <= box.clientHeight + 2 && vpub.offsetWidth <= box.clientWidth + 2),
                font: vpub ? parseFloat(getComputedStyle(vpub).fontSize) : 0
            };
        })()`);
        check('fanzine A7 streetwear: carril vertical entra sin recortes',
            zineStreet.active && zineStreet.fam === 'streetwear' && zineStreet.hasVpub && zineStreet.fits && zineStreet.font >= 6,
            JSON.stringify(zineStreet));

        await ev(`setGridFamily('collage'); randomizeEditorialLayout();`);
        await b.sleep(200);
        await ev(`setGridFamily('riot'); randomizeEditorialLayout();`);
        await b.sleep(200);
        await ev(`zineExit();`);
        await b.sleep(200);

        // 7. Sin desbordamiento grave de texto en ninguna de las 9 plantillas nuevas en A4
        for (const fam of ['collage', 'streetwear', 'riot']) {
            await ev(`setGridFamily('${fam}');`);
            const tplCount = await ev(`GRID_FAMILIES['${fam}'].templates.length`);
            for (let t = 0; t < tplCount; t++) {
                await ev(`selectTemplate(${t});`);
                await b.sleep(150);
                const ov = await J(`(() => {
                    const sheet = document.getElementById('a4-sheet');
                    const bad = [];
                    sheet.querySelectorAll('[data-fit-role]').forEach(el => {
                        const role = el.getAttribute('data-fit-role');
                        const box = el.parentElement;
                        if (!box || box.clientHeight === 0 || role === 'deck-kicker') return;
                        if (el.scrollHeight > box.clientHeight + 2 || el.scrollWidth > box.clientWidth + 3) {
                            bad.push({ role, sh: el.scrollHeight, ch: box.clientHeight, sw: el.scrollWidth, cw: box.clientWidth });
                        }
                    });
                    return bad;
                })()`);
                check(`${fam} plantilla ${t + 1}: sin desborde vertical/horizontal`, ov.length === 0, JSON.stringify(ov));
            }
        }

        // 7. Sin errores de consola ni uncaught exceptions en toda la sesión
        check('cero errores de página/consola', b.errors().length === 0, JSON.stringify(b.errors()));
    } finally {
        await b.close();
    }
    console.log(`\nResultado: ${pass} pasaron, ${fail} fallaron.`);
    if (fail) process.exit(1);
})();
