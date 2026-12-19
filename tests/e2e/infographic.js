'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { launch, APP_URL } = require('./cdp.js');
const { getConfig } = require('../../mcp-instagram/lib/env.js');
const { createBridgeServer } = require('../../mcp-instagram/lib/bridge.js');

function startMockExternal() {
    const events = { uploads: [], destroys: [], graphPosts: [] };
    let childSeq = 0;
    let parentSeq = 0;
    const server = http.createServer((req, res) => {
        const chunks = [];
        req.on('data', c => chunks.push(c));
        req.on('end', () => {
            const raw = Buffer.concat(chunks).toString('utf8');
            const url = new URL(req.url, 'http://127.0.0.1');
            const send = (code, obj) => {
                res.statusCode = code;
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify(obj));
            };
            if (url.pathname.endsWith('/image/upload')) {
                const pub = (/name="public_id"\r\n\r\n([^\r\n]+)/.exec(raw) || [])[1] || `u${events.uploads.length + 1}`;
                const hasJpegHeader = Buffer.concat(chunks).includes(Buffer.from([0xff, 0xd8, 0xff]));
                events.uploads.push({ pub, hasJpegHeader });
                send(200, { public_id: `atelier-temp/${pub}`, secure_url: `https://res.cloudinary.com/demo/image/upload/atelier-temp/${pub}.jpg` });
                return;
            }
            if (url.pathname.endsWith('/image/destroy')) {
                const pub = (/name="public_id"\r\n\r\n([^\r\n]+)/.exec(raw) || [])[1];
                events.destroys.push({ pub });
                send(200, { result: 'ok' });
                return;
            }
            const json = raw ? JSON.parse(raw) : {};
            if (req.method === 'GET' && url.pathname === '/v22.0/17840001') {
                send(200, { id: '17840001', username: 'atelier_test', account_type: 'CREATOR' });
                return;
            }
            if (req.method === 'GET' && url.pathname === '/v22.0/17840001/content_publishing_limit') {
                send(200, { data: [{ quota_usage: 0, config: { quota_total: 100 } }] });
                return;
            }
            if (req.method === 'POST' && url.pathname === '/v22.0/17840001/media') {
                events.graphPosts.push(json);
                if (json.is_carousel_item) { send(200, { id: `c${++childSeq}` }); return; }
                if (json.media_type === 'CAROUSEL') { send(200, { id: `p${++parentSeq}` }); return; }
                send(200, { id: 's1' });
                return;
            }
            if (req.method === 'GET' && /^\/v22\.0\/(c\d+|p\d+|s1)$/.test(url.pathname)) {
                send(200, { id: url.pathname.split('/').pop(), status_code: 'FINISHED' });
                return;
            }
            if (req.method === 'POST' && url.pathname === '/v22.0/17840001/media_publish') {
                send(200, { id: `pub_${json.creation_id}` });
                return;
            }
            if (req.method === 'GET' && url.pathname.startsWith('/v22.0/pub_')) {
                const id = url.pathname.split('/').pop();
                send(200, { id, permalink: `https://www.instagram.com/p/${id}/` });
                return;
            }
            send(404, { error: { message: `Unhandled ${req.method} ${url.pathname}` } });
        });
    });
    return new Promise(resolve => server.listen(0, '127.0.0.1', () => {
        resolve({ server, baseUrl: `http://127.0.0.1:${server.address().port}`, events, close: () => new Promise(r => server.close(r)) });
    }));
}

(async () => {
    const mock = await startMockExternal();
    const tmpOutbox = fs.mkdtempSync(path.join(os.tmpdir(), 'atelier-infog-e2e-'));
    const cfg = getConfig({
        IG_ACCESS_TOKEN: 'IG_INFOG_E2E',
        IG_USER_ID: '17840001',
        IG_API_VERSION: 'v22.0',
        IG_API_BASE_OVERRIDE: `${mock.baseUrl}/v22.0`,
        CLOUDINARY_CLOUD_NAME: 'demo',
        CLOUDINARY_API_KEY: 'ckey',
        CLOUDINARY_API_SECRET: 'csec',
        CLOUDINARY_AUTO_DELETE: 'true',
        CLOUDINARY_API_BASE_OVERRIDE: mock.baseUrl,
        IG_OUTBOX_DIR: tmpOutbox
    });
    const bridge = createBridgeServer({ getConfigFn: () => cfg, pollIntervalMs: 1, sleepImpl: async () => {}, outboxDir: tmpOutbox });
    await new Promise(r => bridge.listen(0, '127.0.0.1', r));
    const bridgeUrl = `http://127.0.0.1:${bridge.address().port}`;

    const b = await launch({ width: 1550, height: 950 });
    const ev = (x) => b.evaluate(x);
    const J = async (x) => JSON.parse(await ev('JSON.stringify(' + x + ')'));
    const JA = async (x) => JSON.parse(await ev(`(() => { const p = (async () => JSON.stringify(await (${x})))(); (window.__cdpP ||= new Set()).add(p); p.finally(() => setTimeout(() => window.__cdpP.delete(p), 500)); return p; })()`));

    try {
        await b.goto(APP_URL);
        await b.sleep(400);
        await ev(`localStorage.setItem('atelier_ig_bridge_url', ${JSON.stringify(bridgeUrl)})`);

        // 1. Entrar a Modo Infografía y comprobar módulos de datos + SVG
        await ev('toggleInfographicMode()');
        await b.sleep(250);
        const initState = await J(`({
            active: infographicActive(),
            format: state.infographic.format,
            svgCount: document.querySelectorAll('#editorial-grid svg.infographic-svg').length,
            hasKpi: !!document.querySelector('#editorial-grid .infographic-kpi-val'),
            hasTimeline: !!document.querySelector('#editorial-grid [data-mod-key="dataTimeline"]'),
            stripVisible: !document.getElementById('infographic-strip').classList.contains('hidden'),
            editorVisible: !document.getElementById('infographic-editor-card').classList.contains('hidden')
        })`);
        assert.equal(initState.active, true);
        assert.equal(initState.format, 'poster_a4');
        assert.equal(initState.svgCount, 2);
        assert.equal(initState.hasKpi, true);
        assert.equal(initState.hasTimeline, true);
        assert.equal(initState.stripVisible, true);
        assert.equal(initState.editorVisible, true);

        // 2. Recorrer los 6 formatos, 4 estilos y 3 paletas
        for (const fmt of ['poster_a3', 'long_vertical', 'ig_feed', 'ig_carousel', 'ig_story', 'poster_a4']) {
            await ev(`setInfographicFormat('${fmt}')`);
            await b.sleep(80);
            assert.equal(await ev('state.infographic.format'), fmt);
        }
        for (const st of ['isotype_poster', 'data_zine', 'monograph_dark', 'editorial_swiss']) {
            await ev(`setInfographicStyle('${st}')`);
            await b.sleep(40);
            assert.equal(await ev("document.getElementById('editorial-grid').getAttribute('data-infographic-style')"), st);
        }
        for (const pal of ['editorial_ink', 'diverging_editorial', 'okabe_ito']) {
            await ev(`setInfographicDataPalette('${pal}')`);
            await b.sleep(40);
            assert.equal(await ev('state.infographic.dataPalette'), pal);
        }

        // Probar los 7 tipos de gráfico desde el editor de datos en vivo
        for (const t of ['bars', 'lollipop', 'donut', 'waffle', 'isotype', 'slope', 'radial']) {
            await ev(`(() => {
                document.getElementById('infog-chartPrimary-type').value = '${t}';
                applyInfographicEditorChange();
            })()`);
            await b.sleep(40);
            assert.equal(await ev('state.modules.chartPrimary.chartType'), t);
            assert.ok(await ev("document.querySelectorAll('#editorial-grid svg.infographic-svg').length >= 1"));
        }

        // 3. Flujo completo Contenido con IA en modo Infografía
        await ev('openAiDialog()');
        const promptTxt = await ev('aiGeneratePrompt()');
        assert.match(promptTxt, /INFOGRAFÍA/);
        assert.match(promptTxt, /\[KPI\]/);
        assert.match(promptTxt, /\[GRAFICO1\]/);
        await ev(`(() => {
            document.getElementById('ai-reply').value = [
                '[TITULAR]', 'EL DISEÑO DE DATOS AUMENTA LA RETENCIÓN',
                '[KPI]', '88 % | Comprensión | +21 %; 3,2 s | Lectura inicial | Rápida; 100 % | Base cero | OK',
                '[GRAFICO1]', 'lollipop | Eficacia por recurso | % | Pictogramas=88; Barras=81; Tabla=49 | Síntesis IA',
                '[GRAFICO2]', 'waffle | Preferencia visual | % | Infografía=72; Solo texto=28 | Muestra test',
                '[PASOS]', '01 | Datos | Validar unidades; 02 | Gráfica | Elegir escala; 03 | Fuente | Citar origen',
                '[FUENTE]', 'Prueba E2E Atelier Modular 2026.'
            ].join('\\n');
            aiUnderstandReply();
        })()`);
        await JA('aiApplyReply().then(() => true)');
        await b.sleep(150);
        assert.equal(await ev('state.modules.headline.text'), 'EL DISEÑO DE DATOS AUMENTA LA RETENCIÓN');
        assert.equal(await ev('state.modules.chartPrimary.chartType'), 'lollipop');
        assert.equal(await ev('state.modules.chartPrimary.series[0].value'), 88);
        assert.equal(await ev('state.modules.chartSecondary.chartType'), 'waffle');
        assert.equal(await ev('state.modules.dataTimeline.steps.length'), 3);
        const qaText = await ev("document.getElementById('infographic-qa-badge').textContent");
        assert.match(qaText, /QA 100\/100/);

        // 3b. Regresión ATLAS NATIVO (texto exacto reportado por usuario) en A3 riot, A4 e IG 4:5
        const atlasReply = [
            '[TEMA]', 'Arte',
            '[PÁGINA 1]',
            '[CABECERA]', 'ATLAS NATIVO',
            '[TITULAR]', 'Cinco animales autóctonos revelan la extraordinaria diversidad natural de Argentina',
            '[BAJADA]', 'Desde las selvas subtropicales hasta los bosques patagónicos, la fauna argentina refleja la riqueza de cinco grandes ambientes y la importancia de conservarlos.',
            '[KPI]', '5 | Especies emblemáticas | Selección representativa; 5 | Ambientes naturales | Cobertura ilustrativa; 4 | Amenazas principales | Identificadas',
            '[GRAFICO1]', 'isotype | Cinco especies, cinco ambientes | especies | Yaguareté=1; Carpincho=1; Cóndor andino=1; Huemul=1; Oso hormiguero=1 | Selección editorial de especies representativas, no representa la diversidad total.',
            '[GRAFICO2]', 'bars | Principales amenazas para la fauna | tipos de amenaza identificados | Pérdida de hábitat=1; Fragmentación=1; Caza ilegal=1; Atropellamientos=1 | Inventario ilustrativo de cuatro amenazas documentadas; valores binarios, no indican frecuencia ni gravedad.',
            '[PASOS]', '1 | Selvas subtropicales | El yaguareté necesita grandes territorios y presas abundantes para sobrevivir.',
            '2 | Esteros y humedales | El carpincho encuentra refugio y alimento en ambientes acuáticos.',
            '3 | Cordillera de los Andes | El cóndor andino cumple una función esencial como consumidor de carroña.',
            '4 | Bosques patagónicos | El huemul depende de ambientes cordilleranos bien conservados.',
            '[CUERPO]', 'Argentina alberga una fauna extraordinariamente diversa, adaptada a selvas, humedales, montañas, pastizales y bosques. El yaguareté regula poblaciones de presas; el carpincho participa en las dinámicas de los humedales; el cóndor recicla nutrientes; el huemul representa la fauna andina patagónica y el oso hormiguero controla poblaciones de insectos. La pérdida y fragmentación de hábitats, la caza ilegal y los atropellamientos amenazan su supervivencia. Proteger estas especies también significa conservar los ecosistemas que las sostienen.',
            '[CITA]', '«Conservar una especie es también proteger el territorio que hace posible su existencia.»',
            '[AUTOR]', 'SÍNTESIS EDITORIAL',
            '[FUENTE]', 'Administración de Parques Nacionales, Sistema de Información de Biodiversidad (SIB) y Ministerio de Ambiente de Argentina. Consultas de distribución, características y conservación. Gráficos de elaboración editorial: selección ilustrativa, sin estimaciones poblacionales.',
            '[COLOFON]', 'ATLAS NATIVO | Biodiversidad argentina. Cinco especies seleccionadas por su representatividad ecológica y geográfica. Las asociaciones entre animales y ambientes son orientativas: sus áreas de distribución pueden abarcar más de una región.',
            '[FOTO]', 'yaguareté carpincho cóndor huemul fauna argentina'
        ].join('\n');

        await ev(`setInfographicFormat('poster_a3')`);
        await ev(`setGridFamily('riot')`);
        await b.sleep(150);
        await ev(`openAiDialog()`);
        await ev(`(() => {
            document.getElementById('ai-reply').value = ${JSON.stringify(atlasReply)};
            aiUnderstandReply();
        })()`);
        await JA('aiApplyReply().then(() => true)');
        await b.sleep(250);

        const colText = await ev('state.modules.colophon.text');
        assert.match(colText, /Administración de Parques Nacionales/, '[FUENTE] no debe ser sobrescrito por [COLOFON]');
        assert.equal(colText.includes('Biodiversidad argentina'), false, '[COLOFON] debe omitirse si [FUENTE] está presente');
        assert.equal(await ev('state.modules.kpiStrip.items[0].delta'), 'Selección representativa', 'delta de KPI no debe cortarse a mitad de palabra');

        const checkAtlasFit = async (label) => {
            const report = await J(`(() => {
                const sheet = pageEl('right', 'sheet');
                const html = sheet.innerText || '';
                const stale = ['100 celdas', 'Impacto en recordación', 'Capas de lectura en el cartel'].filter(s => html.includes(s));
                const overflows = [];
                const svgIssues = [];
                sheet.querySelectorAll('[data-mod-key]').forEach(cell => {
                    const key = cell.getAttribute('data-mod-key');
                    if (key === 'heroImg' || key === 'secondaryImg') return;
                    const roles = cell.querySelectorAll('[data-fit-role="colophon-copy"], [data-fit-role="infog-timeline"], [data-fit-role="infog-kpi"], [data-fit-role="infog-chart-title"], [data-fit-role="infog-note"], [data-fit-role="headline"], [data-fit-role="deck-copy"], [data-fit-role="body-copy"], [data-fit-role="quote-copy"]');
                    roles.forEach(el => {
                        const role = el.getAttribute('data-fit-role');
                        const box = el.parentElement;
                        const limitH = (role === 'headline' && box && box.clientHeight > 0)
                            ? (box.clientHeight - (parseFloat(getComputedStyle(box).paddingBottom) || 0))
                            : el.clientHeight;
                        if (limitH > 0 && el.scrollHeight > limitH + 2) {
                            overflows.push({ key, role, sh: el.scrollHeight, ch: Math.round(limitH), axis: 'y' });
                        }
                        if (el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 2) {
                            overflows.push({ key, role, sw: el.scrollWidth, cw: el.clientWidth, axis: 'x' });
                        }
                    });
                    cell.querySelectorAll('svg.infographic-svg').forEach(svg => {
                        const vb = svg.viewBox.baseVal;
                        svg.querySelectorAll('text').forEach(t => {
                            const bb = t.getBBox();
                            if (bb.width <= 0 && bb.height <= 0) return;
                            if (bb.x < -1 || bb.y < -1 || bb.x + bb.width > vb.width + 1 || bb.y + bb.height > vb.height + 1) {
                                svgIssues.push({ key, text: t.textContent, x: +bb.x.toFixed(1), y: +bb.y.toFixed(1), w: +bb.width.toFixed(1), h: +bb.height.toFixed(1), vbW: vb.width, vbH: vb.height });
                            }
                        });
                    });
                });
                const qa = document.getElementById('infographic-qa-badge')?.textContent || '';
                return { stale, overflows, svgIssues, qa };
            })()`);
            assert.deepEqual(report.stale, [], `${label}: subtítulos residuales encontrados`);
            assert.deepEqual(report.overflows, [], `${label}: desbordes detectados: ${JSON.stringify(report.overflows)}`);
            assert.deepEqual(report.svgIssues, [], `${label}: textos SVG fuera de viewBox: ${JSON.stringify(report.svgIssues)}`);
            assert.match(report.qa, /QA 100\/100/, `${label}: auditoría esperada 100/100, obtenido ${report.qa}`);
        };

        await checkAtlasFit('A3 riot');
        if (typeof b.screenshot === 'function') {
            await b.screenshot(path.join(os.tmpdir(), 'atlas-nativo-a3-riot.png'));
        }
        await ev(`setInfographicFormat('poster_a4')`);
        await b.sleep(200);
        await checkAtlasFit('A4 riot');
        await ev(`setInfographicFormat('ig_feed')`);
        await b.sleep(200);
        await checkAtlasFit('IG 4:5 riot');
        await ev(`setGridFamily('modular'); setInfographicFormat('poster_a4');`);
        await b.sleep(200);

        // 4. Exportación PDF vectorial (con rasterizado de .infographic-svg) y PNG
        await ev(`(() => { window.__dl = []; window.downloadBlob = (blob, name) => window.__dl.push({ size: blob.size, name }); })()`);
        const pdfA4 = await JA(`(async () => {
            const r = await buildInfographicPdfBytes({ marks: true, bleedMm: 3, color: 'rgb', dpi: 300 });
            return { pages: r.pages, failed: r.ctx.failedImages, hdr: String.fromCharCode(...r.bytes.slice(0, 5)) };
        })()`);
        assert.deepEqual(pdfA4, { pages: 1, failed: 0, hdr: '%PDF-' });

        const pngA4 = await JA('exportInfographicPNG()');
        assert.equal(pngA4.kind, 'png');
        assert.equal(pngA4.failedImages, 0);

        // 5. Publicación a Instagram desde Carrusel Infográfico IG (5 placas 1080×1350)
        await ev(`setInfographicFormat('ig_carousel')`);
        await b.sleep(200);
        await ev("document.getElementById('btn-infog-instagram').click()");
        await b.sleep(250);
        assert.equal(await ev("document.getElementById('ig-mode').value"), 'carousel');
        await ev("document.getElementById('ig-dry-run').checked = false");
        const pubInfog = await JA('publishInstagramFromModal()');
        assert.equal(pubInfog.ok, true);
        assert.equal(pubInfog.mode, 'carousel');
        assert.equal(pubInfog.slideCount, 5);
        assert.equal(mock.events.uploads.length, 5);
        assert.ok(mock.events.uploads.every(u => u.hasJpegHeader));
        const p1 = mock.events.graphPosts.find(p => p.media_type === 'CAROUSEL');
        assert.equal(p1.children, 'c1,c2,c3,c4,c5');
        await ev('closeInstagramPublishModal()');

        // 6. Publicación a Instagram desde Fanzine (8 páginas A7 → carrusel 1080×1350)
        await ev('zineEnter()');
        await b.sleep(300);
        assert.equal(await ev('zineActive()'), true);
        assert.ok(await ev("!!document.getElementById('btn-zine-instagram')"), 'Fanzine debe tener botón Instagram');
        await ev("document.getElementById('btn-zine-instagram').click()");
        await b.sleep(250);
        assert.equal(await ev("document.getElementById('ig-mode').value"), 'carousel');
        await ev("document.getElementById('ig-dry-run').checked = false");
        const pubZine = await JA('publishInstagramFromModal()');
        assert.equal(pubZine.ok, true);
        assert.equal(pubZine.mode, 'carousel');
        assert.equal(pubZine.slideCount, 8);
        assert.equal(mock.events.uploads.length, 13, '5 infografía + 8 fanzine = 13 JPEGs');
        assert.equal(mock.events.destroys.length, 13, 'Todos los temporales eliminados');
        await ev('closeInstagramPublishModal(); zineExit();');

        // 7. Editor de Texto unificado en modo normal (A4), Redes Sociales e Infografía
        await ev("selectModuleFromPicker('right:headline')");
        await b.sleep(100);
        await ev("setBlockTextStyle({ size: 42, weight: 800, italic: true, underline: true, strike: true, transform: 'uppercase' }); setBlockColorStyle({ fg: '#e11d48', bg: '#fef2f2', pad: 6 });");
        await b.sleep(100);
        const normalStyle = await J(`({
            size: document.querySelector('#a4-sheet [data-mod-key="headline"]').getAttribute('data-size'),
            varSize: document.querySelector('#a4-sheet [data-mod-key="headline"]').style.getPropertyValue('--mod-size'),
            italic: document.querySelector('#a4-sheet [data-mod-key="headline"]').getAttribute('data-italic'),
            underline: document.querySelector('#a4-sheet [data-mod-key="headline"]').getAttribute('data-underline'),
            strike: document.querySelector('#a4-sheet [data-mod-key="headline"]').getAttribute('data-strike'),
            hasEditor: !!document.querySelector('#block-text-editor textarea'),
            pickerVal: document.getElementById('scope-module-select').value
        })`);
        assert.equal(normalStyle.size, '1');
        assert.equal(normalStyle.varSize, '42px');
        assert.equal(normalStyle.italic, '1');
        assert.equal(normalStyle.underline, '1');
        assert.equal(normalStyle.strike, '1');
        assert.equal(normalStyle.hasEditor, true);
        assert.equal(normalStyle.pickerVal, 'right:headline');
        await ev('resetBlockStyle();');

        // Verificar PDF vectorial con tachado y subrayado sin errores
        await ev("selectModuleFromPicker('right:deck'); setBlockTextStyle({ size: 15, underline: true, strike: true });");
        await b.sleep(80);
        const normalPdf = await JA(`(async () => {
            const r = await buildPdfBytes({ marks: false, bleedMm: 0, color: 'rgb', dpi: 150 });
            return { pages: r.pages, hdr: String.fromCharCode(...r.bytes.slice(0, 5)) };
        })()`);
        assert.deepEqual(normalPdf, { pages: 1, hdr: '%PDF-' });
        await ev('resetBlockStyle(); clearSelection();');

        // Verificar en Modo Redes
        await ev("enterSocial('carousel')");
        await b.sleep(200);
        await ev("selectModuleFromPicker('right:headline')");
        await b.sleep(100);
        assert.ok(await ev("!!document.querySelector('#block-text-editor textarea')"), 'Editor de texto debe funcionar en Redes');
        await ev("setBlockTextStyle({ size: 30, weight: 700 });");
        assert.equal(await ev("document.querySelector('#a4-sheet [data-mod-key=\"headline\"]').style.getPropertyValue('--mod-size')"), '30px');
        await ev('exitSocial();');

        // 8. Infografía: orientación horizontal (A4L, A3L, 3:2), 4 nuevos gráficos creativos, preset Creativa y Doble Página
        await ev("enterInfographic('poster_a4')");
        await b.sleep(250);
        await ev('toggleInfographicOrientation()');
        await b.sleep(100);
        assert.equal(await ev('state.paperFormat'), 'a4l');
        await ev("setInfographicFormat('poster_a3')");
        await b.sleep(100);
        assert.equal(await ev('state.paperFormat'), 'a3l');
        await ev("setInfographicFormat('long_vertical')");
        await b.sleep(100);
        assert.equal(await ev('state.paperFormat'), 'infog_wide');
        await ev("setInfographicFormat('poster_a4')");
        await b.sleep(100);
        await ev('toggleInfographicOrientation()');
        await b.sleep(100);
        assert.equal(await ev('state.paperFormat'), 'a4');

        // Editor de texto en Infografía
        await ev("selectModuleFromPicker('right:headline')");
        await b.sleep(100);
        assert.ok(await ev("!!document.querySelector('#block-text-editor textarea')"), 'Editor de texto debe funcionar en Infografía');

        // Probar los 4 gráficos creativos nuevos y revisar getBBox dentro de viewBox
        for (const t of ['isometric', 'storyboard', 'proportional', 'anatomy']) {
            await ev(`(() => {
                document.getElementById('infog-chartPrimary-type').value = '${t}';
                applyInfographicEditorChange();
            })()`);
            await b.sleep(120);
            const svgIssues = await J(`(() => {
                const issues = [];
                document.querySelectorAll('#editorial-grid [data-mod-key="chartPrimary"] svg.infographic-svg').forEach(svg => {
                    const vb = svg.viewBox.baseVal;
                    svg.querySelectorAll('text').forEach(el => {
                        const bb = el.getBBox();
                        if (bb.width <= 0 && bb.height <= 0) return;
                        if (bb.x < -1.5 || bb.y < -1.5 || bb.x + bb.width > vb.width + 1.5 || bb.y + bb.height > vb.height + 1.5) {
                            issues.push({ t: el.textContent, x: +bb.x.toFixed(1), y: +bb.y.toFixed(1), r: +(bb.x + bb.width).toFixed(1), b: +(bb.y + bb.height).toFixed(1), vbW: vb.width, vbH: vb.height });
                        }
                    });
                });
                return issues;
            })()`);
            assert.deepEqual(svgIssues, [], `Gráfico ${t} tiene textos fuera de viewBox: ${JSON.stringify(svgIssues)}`);
        }

        // Activar Doble Página + Preset Creativa (Prensa Técnica cian/coral)
        await ev('toggleInfographicSpread()');
        await b.sleep(200);
        await ev('applyCreativeInfographicPreset()');
        await b.sleep(300);
        const spreadInfo = await J(`({
            spread: state.infographic.spread,
            viewMode: state.viewMode,
            leftVisible: !document.getElementById('spread-left-page').classList.contains('hidden'),
            aiTargetsLen: aiTargets().length,
            leftChart: state.left.modules.chartPrimary.chartType,
            rightChart: state.modules.chartPrimary.chartType,
            style: state.infographic.style,
            palette: state.infographic.dataPalette,
            qa: document.getElementById('infographic-qa-badge')?.textContent || '',
            overflows: measureInfographicOverflow()
        })`);
        assert.equal(spreadInfo.spread, true);
        assert.equal(spreadInfo.viewMode, 'spread');
        assert.equal(spreadInfo.leftVisible, true);
        assert.equal(spreadInfo.aiTargetsLen, 2);
        assert.equal(spreadInfo.leftChart, 'anatomy');
        assert.equal(spreadInfo.rightChart, 'storyboard');
        assert.equal(spreadInfo.style, 'tech_press');
        assert.equal(spreadInfo.palette, 'tech_cyan_coral');
        assert.deepEqual(spreadInfo.overflows, [], `Doble página creativa tiene desbordes: ${JSON.stringify(spreadInfo.overflows)}`);
        assert.match(spreadInfo.qa, /QA 100\/100/);

        // Editar datos en ambas páginas desde el editor
        await ev("setInfographicEditorPage('left'); document.getElementById('infog-chartPrimary-title').value = 'CORTE PRINCIPAL IZQ'; applyInfographicEditorChange();");
        await ev("setInfographicEditorPage('right'); document.getElementById('infog-chartPrimary-title').value = 'SECUENCIA TÉCNICA DER'; applyInfographicEditorChange();");
        await b.sleep(150);
        assert.equal(await ev('state.left.modules.chartPrimary.title'), 'CORTE PRINCIPAL IZQ');
        assert.equal(await ev('state.modules.chartPrimary.title'), 'SECUENCIA TÉCNICA DER');

        // Exportar PDF de 2 páginas y PNG panorámico doble
        const pdfSpread = await JA(`(async () => {
            const r = await buildInfographicPdfBytes({ marks: true, bleedMm: 3, color: 'rgb', dpi: 300 });
            return { pages: r.pages, failed: r.ctx.failedImages, hdr: String.fromCharCode(...r.bytes.slice(0, 5)) };
        })()`);
        assert.deepEqual(pdfSpread, { pages: 2, failed: 0, hdr: '%PDF-' });
        const pngSpread = await JA('exportInfographicPNG()');
        assert.equal(pngSpread.kind, 'png');
        assert.ok(pngSpread.width > pngSpread.height * 1.3, 'PNG de doble página debe ser apaisado');
        assert.equal(pngSpread.failedImages, 0);

        if (typeof b.screenshot === 'function') {
            await b.screenshot(path.join(os.tmpdir(), 'infog-creative-spread.png'));
        }

        // Volver a simple y comprobar restauración limpia
        await ev('toggleInfographicSpread()');
        await b.sleep(150);
        assert.equal(await ev('state.infographic.spread'), false);
        assert.equal(await ev('state.viewMode'), 'single');
        await ev('exitInfographic()');

        // 9. Verificación integral del prompt IA y badge de alcance en TODOS los modos + regresión legacy spread
        const checkAiPrompt = async (label, expectedPages, expectPoster, badgeRe) => {
            await ev('openAiDialog()');
            await b.sleep(80);
            const info = await J(`({
                prompt: document.getElementById('ai-prompt').value,
                badge: document.getElementById('ai-scope-badge').textContent,
                count: aiTargets().length
            })`);
            await ev('closeAiDialog()');
            for (let i = 1; i <= expectedPages; i++) {
                assert.ok(info.prompt.includes('[PÁGINA ' + i + ']'), `${label}: falta [PÁGINA ${i}] en prompt`);
            }
            assert.equal(info.prompt.includes('[PÁGINA ' + (expectedPages + 1) + ']'), false, `${label}: no debe pedir [PÁGINA ${expectedPages + 1}]`);
            assert.equal(info.prompt.includes('[REVERSO]'), expectPoster, `${label}: [REVERSO] inesperado`);
            assert.equal(info.count, expectedPages + (expectPoster ? 1 : 0), `${label}: aiTargets().length incorrecto`);
            assert.match(info.badge, badgeRe, `${label}: badge="${info.badge}"`);
            return info;
        };

        // 9.1 Página simple
        if (await ev('state.viewMode') === 'spread') await ev('toggleSpreadView()');
        await b.sleep(100);
        await checkAiPrompt('Normal simple', 1, false, /1 página/);

        // 9.2 Doble pliego normal
        await ev('toggleSpreadView()');
        await b.sleep(120);
        await checkAiPrompt('Normal doble pliego', 2, false, /2 páginas/);
        await ev('toggleSpreadView()');

        // 9.3 Revista (4 páginas)
        await ev('enterMagazine(4)');
        await b.sleep(150);
        await checkAiPrompt('Revista 4p', 4, false, /4 páginas/);
        await ev('exitMagazine()');

        // 9.4 Fanzine (8 páginas + reverso)
        await ev('zineEnter()');
        await b.sleep(150);
        await checkAiPrompt('Fanzine', 8, true, /8 páginas \+ reverso/);
        await ev('zineExit()');

        // 9.5 Redes sociales carrusel (5 placas)
        await ev("enterSocial('carousel')");
        await b.sleep(150);
        await checkAiPrompt('Redes carrusel', 5, false, /5 placas/);
        await ev('exitSocial()');

        // 9.6 Infografía simple
        await ev("enterInfographic('poster_a4')");
        await b.sleep(150);
        await checkAiPrompt('Infografía simple', 1, false, /1 lámina/);

        // 9.7 Infografía carrusel IG (5 placas)
        await ev("setInfographicFormat('ig_carousel')");
        await b.sleep(150);
        await checkAiPrompt('Infografía carrusel IG', 5, false, /5 placas/);

        // 9.8 Infografía doble página vertical y horizontal (A4L) + aplicación de respuesta de 2 páginas
        await ev("setInfographicFormat('poster_a4'); toggleInfographicSpread();");
        await b.sleep(200);
        const infSpV = await checkAiPrompt('Infografía doble vertical', 2, false, /2 páginas · Infografía \(doble pliego\)/);
        assert.match(infSpV.prompt, /2 páginas \(doble pliego\)/);
        await ev('toggleInfographicOrientation()');
        await b.sleep(200);
        await checkAiPrompt('Infografía doble horizontal A4L', 2, false, /2 páginas · Infografía \(doble pliego\)/);

        await ev('openAiDialog()');
        await ev(`(() => {
            document.getElementById('ai-reply').value = [
                '[PÁGINA 1]',
                '[TITULAR]', 'EL NIÑO: ORIGEN EN EL PACÍFICO',
                '[GRAFICO1]', 'anatomy | Anatomía del evento | % | Vientos=70; Temp=90 | Síntesis izq',
                '[PÁGINA 2]',
                '[TITULAR]', 'IMPACTO EN LLUVIAS Y COSECHAS',
                '[PASOS]', '1 | Calentamiento | Sube temperatura; 2 | Lluvias | Aumenta caudal',
                '[FUENTE]', 'NOAA y SMN, síntesis ilustrativa 2026.'
            ].join('\\n');
            aiUnderstandReply();
        })()`);
        await JA('aiApplyReply().then(() => true)');
        await b.sleep(150);
        assert.equal(await ev('state.left.modules.headline.text'), 'EL NIÑO: ORIGEN EN EL PACÍFICO');
        assert.equal(await ev('state.modules.headline.text'), 'IMPACTO EN LLUVIAS Y COSECHAS');
        assert.match(await ev('state.modules.colophon.text'), /NOAA y SMN/);

        // 9.9 Regresión exacta de la captura: sesión legada con viewMode='spread' sin propiedad spread y página izquierda editorial
        await ev(`(() => {
            const payload = buildPayload();
            payload.viewMode = 'spread';
            payload.paperFormat = 'a4l';
            payload.left = {
                currentTemplateIndex: 0,
                mirrorHorizontal: false,
                currentSlots: {
                    headline: { c: 1, cs: 4, r: 1, rs: 2 },
                    body1: { c: 1, cs: 4, r: 3, rs: 4 }
                },
                modules: {
                    headline: { text: 'LADY GAGA EDITORIAL VIEJA' },
                    body1: { text: 'Texto editorial viejo' }
                }
            };
            delete payload.infographic.spread;
            payload.infographic.format = 'poster_a4';
            payload.infographic.orientation = 'landscape';
            localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
            loadStateFromLocalStorage();
            applyAllFromState();
        })()`);
        await b.sleep(250);
        const reg = await J(`({
            spread: state.infographic.spread,
            viewMode: state.viewMode,
            btnText: document.getElementById('btn-infog-spread')?.textContent?.trim() || '',
            leftHasChart: !!state.left.currentSlots.chartPrimary || !!state.left.currentSlots.kpiStrip || !!state.left.currentSlots.chartSecondary,
            leftHeadline: state.left.modules.headline.text
        })`);
        assert.equal(reg.spread, true, 'Regresión: legacy viewMode=spread debe promover infographic.spread=true');
        assert.equal(reg.viewMode, 'spread');
        assert.match(reg.btnText, /Doble Pág\./);
        assert.equal(reg.leftHasChart, true, 'Regresión: página izquierda editorial obsoleta debe sembrarse con módulos de infografía');
        assert.notEqual(reg.leftHeadline, 'LADY GAGA EDITORIAL VIEJA');
        await checkAiPrompt('Regresión legacy spread captura', 2, false, /2 páginas · Infografía \(doble pliego\)/);

        // 10. Expansión: 7 nuevos gráficos SVG, Biblioteca SVG (180 + upload sanitizado + Iconify offline) y Fuentes (Google/Sistema/Offline + PDF)
        await ev("setInfographicFormat('poster_a4'); if (infographicIsSpread()) toggleInfographicSpread();");
        await b.sleep(150);
        const newCharts = ['treemap', 'sankey', 'pyramid', 'scatter', 'heatmap', 'area', 'geo'];
        for (const chartType of newCharts) {
            await ev(`(() => {
                state.modules.chartPrimary.chartType = '${chartType}';
                state.modules.chartPrimary.title = 'Test ${chartType}';
                state.modules.chartPrimary.series = [
                    { label: 'Norte', value: 82, value2: 64, highlight: true },
                    { label: 'Centro', value: 58, value2: 45 },
                    { label: 'Sur', value: 36, value2: 28 },
                    { label: 'Costa', value: 24, value2: 72 }
                ];
                renderA4Page();
            })()`);
            await b.sleep(60);
            const bbIssues = await J(`(() => {
                const svg = document.querySelector('#editorial-grid [data-mod-key="chartPrimary"] svg.infographic-svg');
                if (!svg) return ['missing svg'];
                const vb = svg.viewBox.baseVal;
                const bad = [];
                svg.querySelectorAll('text').forEach(t => {
                    const bb = t.getBBox();
                    if (bb.width <= 0 && bb.height <= 0) return;
                    if (bb.x < -2 || bb.y < -2 || bb.x + bb.width > vb.width + 2 || bb.y + bb.height > vb.height + 2) {
                        bad.push({ text: t.textContent, x: +bb.x.toFixed(1), y: +bb.y.toFixed(1), w: +bb.width.toFixed(1), h: +bb.height.toFixed(1), vbW: vb.width, vbH: vb.height });
                    }
                });
                return bad;
            })()`);
            assert.deepEqual(bbIssues, [], `chart ${chartType}: textos SVG fuera de viewBox: ${JSON.stringify(bbIssues)}`);
        }

        // 10b. Biblioteca SVG: catálogo offline -> chartPrimary + Overprint + subida sanitizada + Iconify incrustado
        await ev("openSvgLibrary({ kind: 'chart', key: 'chartSecondary' })");
        await b.sleep(80);
        assert.equal(await ev("document.querySelectorAll('#svg-lib-grid button').length"), 180);
        await ev("applyLocalSvgIcon('fauna-bird')");
        assert.equal(await ev('state.modules.chartSecondary.iconId'), 'fauna-bird');

        await ev("openSvgLibrary({ kind: 'overprint', tab: 'upload' })");
        await ev(`inspectRawSvgUpload('<svg viewBox="0 0 24 24"><script>window.__xss=1</script><circle cx="12" cy="12" r="8" fill="#06b6d4"/></svg>', 'Sello Test')`);
        await ev('applyUploadedSvg()');
        await b.sleep(80);
        assert.equal(await ev('!!window.__xss'), false);
        assert.equal(await ev("state.overprints.some(o => o.kind === 'svg' && o.customSvg && o.customSvg.inner.includes('circle') && !o.customSvg.inner.includes('script'))"), true);

        // Mock de Iconify (se incrusta en el proyecto y sigue vivo en modo offline)
        await ev(`(() => {
            window.__origFetch = window.fetch;
            window.fetch = async (url) => {
                const s = String(url);
                if (s.includes('api.iconify.design/search')) {
                    return { ok: true, json: async () => ({ icons: ['lucide:rocket'] }) };
                }
                if (s.includes('api.iconify.design/lucide/rocket.svg')) {
                    return { ok: true, text: async () => '<svg viewBox="0 0 24 24"><path d="M5 19L19 5" stroke="currentColor" stroke-width="2" fill="none"/></svg>' };
                }
                return window.__origFetch(url);
            };
        })()`);
        await ev("openSvgLibrary({ kind: 'chart', key: 'chartPrimary', tab: 'online' }); document.getElementById('svg-online-query').value = 'rocket';");
        await JA('searchIconifyOnline().then(() => true)');
        assert.equal(await ev('svgPickerState.onlineResults.length'), 1);
        await JA("pickIconifyResult('lucide:rocket').then(() => true)");
        await ev('window.fetch = window.__origFetch; delete window.__origFetch;');
        assert.equal(await ev("state.modules.chartPrimary.customSvg && state.modules.chartPrimary.customSvg.name"), 'lucide:rocket');

        // 10c. Explorador de tipografías: tendencia Google + fuente del sistema + modo Offline forzado + PDF %PDF-
        await ev("openFontBrowser('trend', 'display')");
        await b.sleep(80);
        const trendCards = await ev("document.querySelectorAll('#font-browser-list > div').length");
        assert.ok(trendCards >= 6, 'El explorador debe sugerir Google Fonts para la tendencia activa');
        await ev("applyTrendFont('display', 'Bodoni Moda', 'google')");
        await ev("selectModule('right', 'headline'); setBlockCustomFont('Georgia', 'system')");
        await b.sleep(60);
        await ev('closeFontBrowser()');

        // Forzar offline y confirmar respaldo fiel al estilo (serif para Bodoni Moda, Georgia conservada para sistema)
        await ev('toggleForceOfflineFonts(true)');
        await b.sleep(100);
        const offCheck = await J(`({
            badge: document.getElementById('font-net-badge')?.textContent || '',
            trendVar: document.getElementById('editorial-grid').style.getPropertyValue('--trend-font-display'),
            blockVar: document.querySelector('#editorial-grid [data-mod-key="headline"]')?.style.getPropertyValue('--mod-font') || ''
        })`);
        assert.match(offCheck.badge, /Offline/);
        assert.equal(offCheck.trendVar.includes('Bodoni Moda'), false, 'en offline forzado no debe pedir Bodoni Moda');
        assert.match(offCheck.trendVar, /Bodoni MT|Didot|Georgia/, 'en offline debe usar serif de contraste equivalente');
        assert.match(offCheck.blockVar, /Georgia/, 'fuente del sistema debe mantenerse en offline');

        const offlinePdfHeader = await JA(`(async () => {
            const out = await buildPdfBytes({ bleedMm: 0, marks: false, color: 'rgb' });
            return String.fromCharCode(...out.bytes.slice(0, 5));
        })()`);
        assert.equal(offlinePdfHeader, '%PDF-');

        // Captura visual final: doble página infográfica con nuevos gráficos + icono SVG incrustado
        await ev("toggleForceOfflineFonts(false); resetTrendFonts(); clearSelection(); setInfographicFormat('poster_a4'); toggleInfographicSpread();");
        await b.sleep(200);
        await ev(`(() => {
            state.left.modules.chartPrimary.chartType = 'treemap';
            state.left.modules.chartPrimary.title = 'Ecosistemas (Treemap)';
            state.left.modules.chartSecondary.chartType = 'geo';
            state.left.modules.chartSecondary.title = 'Mapa Regiones';
            state.modules.chartPrimary.chartType = 'sankey';
            state.modules.chartPrimary.title = 'Flujo Energético (Sankey)';
            state.modules.chartSecondary.chartType = 'scatter';
            state.modules.chartSecondary.title = 'Correlación XY';
            state.modules.chartSecondary.series = [
                { label: 'Norte', value: 82, value2: 68, highlight: true },
                { label: 'Centro', value: 55, value2: 49 },
                { label: 'Sur', value: 38, value2: 32 },
                { label: 'Costa', value: 24, value2: 74 }
            ];
            renderA4Page();
        })()`);
        await b.sleep(300);
        await b.screenshot(path.join(os.tmpdir(), 'infog-expanded-suite.png'));

        await ev('exitInfographic()');

        assert.deepEqual(b.errors(), []);
        console.log('PASS infographic e2e (18 gráficos incl. 7 nuevos con getBBox OK, Biblioteca SVG 180 + upload sanitizado + Iconify offline, Explorador fuentes Google/Sistema/Offline + PDF, IA 9 modos + legacy spread, 0 errores)');
    } finally {
        await b.close();
        await new Promise(r => bridge.close(r));
        await mock.close();
        fs.rmSync(tmpOutbox, { recursive: true, force: true });
    }
})();
