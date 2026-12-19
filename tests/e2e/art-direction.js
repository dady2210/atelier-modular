'use strict';

// Prueba E2E de la Fase 2 — Automated Art Direction Engine:
//   - Abrir #art-direction-modal
//   - Analizar contenido real con estadísticas, comparativas, cita y cronología (revista 9 páginas)
//   - Verificar 3 propuestas diferenciadas, personalización y plan de páginas heterogéneo
//   - Aplicar al editor, verificar estado/Undo (Ctrl+Z), modo Auto 1 clic y captura visual
const os = require('node:os');
const path = require('node:path');
const { launch } = require('./cdp.js');
const { createStaticServer } = require('../../scripts/serve.js');

(async () => {
    const server = createStaticServer();
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${server.address().port}/Grilla.html`;
    const b = await launch({ width: 1500, height: 950 });
    const ev = (x) => b.evaluate(x);
    const J = async (x) => JSON.parse(await ev(`JSON.stringify(${x})`));

    let pass = 0, fail = 0;
    const check = (name, cond, extra = '') => {
        if (cond) { pass++; console.log('PASS ' + name); }
        else { fail++; console.log('FAIL ' + name + '  → ' + extra); }
    };

    try {
        await b.goto(url);
        await b.sleep(700);
        check('carga inicial sin errores', b.errors().length === 0, JSON.stringify(b.errors()));

        await ev(`(() => {
            openArtDirectionModal();
            document.getElementById('ad-topic').value = 'Energía solar y arquitectura urbana';
            document.getElementById('ad-title').value = 'La ciudad fotovoltaica del siglo XXI';
            document.getElementById('ad-mode').value = 'magazine';
            document.getElementById('ad-format').value = 'a4';
            document.getElementById('ad-pages').value = '9';
            document.getElementById('ad-raw-text').value = [
                'Las fachadas solares reducen el 42 % del consumo eléctrico y la adopción creció un 68 % en cuatro años.',
                '«El edificio del futuro cosecha energía como una hoja viva.» — ELENA VARGAS',
                'Residencial: 48%',
                'Comercial: 31%',
                'Industrial: 21%',
                '2018 — Piloto modular escolar.',
                '2021 — Vidrio fotovoltaico en fachadas.',
                '2025 — Estándar municipal de balance neto.'
            ].join('\\n\\n');
            runContentAnalysis();
        })()`);
        await b.sleep(350);

        const state1 = await J(`(() => {
            const modalVisible = !document.getElementById('art-direction-modal').classList.contains('hidden');
            const summary = document.getElementById('ad-analysis-summary').textContent;
            const cards = document.querySelectorAll('#ad-proposals-grid [data-ad-proposal]').length;
            const grids = new Set(adState.proposals.map(p => p.grid.gridFamily)).size;
            const fonts = new Set(adState.proposals.map(p => p.typography.fontPair)).size;
            const planCount = document.querySelectorAll('#ad-pages-plan > div').length;
            const roles = new Set(adState.lastSpec ? adState.lastSpec.pages.map(p => p.role) : []).size;
            return { modalVisible, summary, cards, grids, fonts, planCount, roles };
        })()`);
        check('Content Analyzer detecta KPIs, comparativas, cronología y citas en la UI',
            state1.modalVisible && /KPIs/.test(state1.summary) && /Gráfico comparativo/.test(state1.summary) && /Cronología/.test(state1.summary) && /cita/i.test(state1.summary),
            JSON.stringify(state1));
        check('muestra 3 propuestas genuinamente distintas (3 retículas y 3 tipografías)',
            state1.cards === 3 && state1.grids === 3 && state1.fonts === 3,
            JSON.stringify(state1));
        check('plan editorial de 9 páginas con roles heterogéneos',
            state1.planCount === 9 && state1.roles >= 4,
            JSON.stringify(state1));

        await b.screenshot(path.join(os.tmpdir(), 'art-direction-fase2.png'));

        // Personalización + rotación de alternativas + aplicar al editor
        await ev(`regenerateArtDirections(); selectArtDirectionProposal(1); updateCustomArtDirection('density', 'airy'); updateCustomArtDirection('accentColor', '#0284c7');`);
        await b.sleep(200);
        const appliedName = await ev(`adState.proposals[adState.selectedIndex].name`);
        await ev(`applySelectedArtDirectionToEditor()`);
        await b.sleep(500);

        const afterApply = await J(`({
            modalHidden: document.getElementById('art-direction-modal').classList.contains('hidden'),
            magCount: state.magazine ? state.magazine.count : 0,
            adConcept: state.artDirection ? state.artDirection.conceptName : null,
            adRoles: state.artDirection ? state.artDirection.pageRoles : []
        })`);
        check('aplicar al editor crea revista de 9 páginas con metadatos artDirection',
            afterApply.modalHidden && afterApply.magCount === 9 && afterApply.adConcept === appliedName && afterApply.adRoles.length === 9,
            JSON.stringify({ appliedName, afterApply }));

        // Deshacer vuelve al estado previo
        await ev(`undo()`);
        await b.sleep(400);
        const afterUndo = await J(`({ hasMag: !!state.magazine, hasAd: !!state.artDirection })`);
        check('deshacer revierte la aplicación de Dirección de Arte', !afterUndo.hasMag, JSON.stringify(afterUndo));

        // Modo automático 1 clic
        await ev(`openArtDirectionModal(); runAutoArtDirection();`);
        await b.sleep(450);
        const afterAuto = await J(`({ magCount: state.magazine ? state.magazine.count : 0, hasConcept: !!(state.artDirection && state.artDirection.conceptName) })`);
        check('modo Automático (1 clic) analiza, elige y aplica revista de 9 páginas',
            afterAuto.magCount === 9 && afterAuto.hasConcept, JSON.stringify(afterAuto));

        // Adaptador Prompt JSON seguro
        await ev(`openArtDirectionModal(); onAdAdapterChange('prompt_json'); copyArtDirectionPrompt();`);
        const promptLen = await ev(`document.getElementById('ad-prompt-output').value.length`);
        check('adaptador Prompt JSON genera prompt estructurado', promptLen > 200, String(promptLen));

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
