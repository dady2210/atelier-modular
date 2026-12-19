'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const infog = require('../js/lib/infographic.js');
const { MODULE_KEYS, INFOGRAPHIC_MODULE_KEYS, ALL_MODULE_KEYS, sanitizeProject } = require('../js/lib/project.js');
const { buildAiPrompt, parseAiReply } = require('../js/lib/aitext.js');
const { fitRectContain, buildSuggestedCaption } = require('../js/lib/instagram-client.js');

const CTX = {
    paperFormats: ['a4', 'a3', 'a5', 'letter', 'tabloid', 'square', 'a7', 'a4l', 'a3l', 'ig_portrait', 'ig_story', 'infog_tall', 'infog_wide'],
    gridFamilies: ['modular', 'vandegraaf', 'asymmetric_column', 'constructivist', 'brutalist', 'collage', 'streetwear', 'riot', 'brockmann'],
    themes: ['architecture', 'fashion', 'music', 'technology', 'art'],
    paperTones: ['white', 'cream', 'newsprint', 'slate', 'black', 'navy']
};

test('infographic: renderInfographicChartSvg genera SVG válido y seguro en los 18 tipos', () => {
    assert.equal(infog.INFOGRAPHIC_CHART_TYPE_IDS.length, 18);
    const palette = infog.resolveInfographicPalette('okabe_ito');
    assert.deepEqual(palette, ['#E69F00', '#56B4E9', '#009E73', '#0072B2', '#D55E00', '#CC79A7']);

    const baseSeries = [
        { label: 'Alpha <script>', value: 80, value2: 95, highlight: true },
        { label: 'Beta', value: 52, value2: 68 },
        { label: 'Gamma', value: 30, value2: 20 }
    ];

    for (const type of infog.INFOGRAPHIC_CHART_TYPE_IDS) {
        const svg = infog.renderInfographicChartSvg({
            chartType: type,
            title: `Test <${type}>`,
            subtitle: '2020 → 2026',
            unit: '%',
            series: baseSeries
        }, { palette, ink: '#18181b', paper: '#ffffff', muted: '#52525b', style: 'editorial_swiss' });

        assert.match(svg, /^<svg[^>]*class="infographic-svg/);
        assert.match(svg, /<\/svg>$/);
        assert.equal(svg.includes('<script>'), false, `${type}: debe escapar HTML`);
        assert.equal(/\bNaN\b|\bundefined\b/.test(svg), false, `${type}: sin NaN ni undefined`);
        if (type === 'bars' || type === 'lollipop') {
            assert.match(svg, />0</, `${type}: debe mostrar base 0`);
        }
        if (type === 'isotype') {
            assert.match(svg, /ISOTYPE/);
            assert.match(svg, /base 0 \(ISOTYPE\)/);
        }
    }

    // Iconos temáticos automáticos y customSvg sanitizado
    const isoFauna = infog.renderInfographicChartSvg({
        chartType: 'isotype',
        title: 'Fauna de selva',
        unit: 'especies',
        series: [{ label: 'Yaguareté', value: 3 }, { label: 'Cóndor', value: 2 }]
    }, { palette, ink: '#18181b', paper: '#fff', muted: '#52525b' });
    assert.equal(isoFauna.includes('currentColor'), false, 'los pictogramas deben resolver currentColor a hex');
    assert.match(isoFauna, /<svg /);

    const anatCustom = infog.renderInfographicChartSvg({
        chartType: 'anatomy',
        title: 'Corte',
        customSvg: { viewBox: '0 0 24 24', inner: '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor"/>' },
        series: [{ label: 'Parte A', value: 60 }, { label: 'Parte B', value: 40 }]
    }, { palette, ink: '#18181b', paper: '#fff', muted: '#52525b' });
    assert.match(anatCustom, /<circle /);
    assert.equal(anatCustom.includes('currentColor'), false);

    // Persistencia y sanitización de iconId y customSvg en sanitizeProject
    const sanChart = sanitizeProject({
        paperFormat: 'a4',
        modules: {
            chartPrimary: {
                chartType: 'treemap',
                title: 'Jerarquía',
                iconId: 'fauna-paw',
                customSvg: { viewBox: '0 0 24 24', name: 'Prueba', inner: '<script>alert(1)</script><rect x="2" y="2" width="10" height="10"/>' },
                series: [{ label: 'A', value: 50 }]
            }
        }
    }, CTX);
    assert.equal(sanChart.state.modules.chartPrimary.chartType, 'treemap');
    assert.equal(sanChart.state.modules.chartPrimary.iconId, 'fauna-paw');
    assert.equal(sanChart.state.modules.chartPrimary.customSvg.inner.includes('script'), false);
    assert.match(sanChart.state.modules.chartPrimary.customSvg.inner, /<rect /);
});

test('infographic: KPIs, Timeline y plantillas sin solapamientos', () => {
    const ds = infog.INFOGRAPHIC_THEME_DATASETS.architecture;
    const kpiHtml = infog.renderKpiStripHtml(ds.kpiStrip, { accent: '#f59e0b', ink: '#18181b', paper: '#fff', muted: '#52525b', slot: { c: 1, cs: 4, r: 3, rs: 1 } });
    assert.match(kpiHtml, /infographic-kpi-val/);
    assert.match(kpiHtml, /\+34 %/);

    const tlVert = infog.renderDataTimelineHtml(ds.dataTimeline, { accent: '#f59e0b', ink: '#18181b', muted: '#52525b', slot: { c: 1, cs: 2, r: 3, rs: 3 } });
    assert.match(tlVert, /infographic-timeline-spine/);
    const tlHoriz = infog.renderDataTimelineHtml(ds.dataTimeline, { accent: '#f59e0b', ink: '#18181b', muted: '#52525b', slot: { c: 1, cs: 3, r: 6, rs: 1 } });
    assert.match(tlHoriz, /1928/);

    const checkNoOverlap = (slots) => {
        const keys = Object.keys(slots);
        for (let i = 0; i < keys.length; i++) {
            const a = slots[keys[i]];
            assert.ok(a.c >= 1 && a.r >= 1 && a.c + a.cs - 1 <= 4 && a.r + a.rs - 1 <= 6);
            for (let j = i + 1; j < keys.length; j++) {
                const b = slots[keys[j]];
                const overlaps = a.c < b.c + b.cs && b.c < a.c + a.cs && a.r < b.r + b.rs && b.r < a.r + a.rs;
                assert.equal(overlaps, false, `Solapamiento entre ${keys[i]} y ${keys[j]}`);
            }
        }
    };
    infog.INFOGRAPHIC_TEMPLATES.single.forEach(t => checkNoOverlap(t.slots));
    infog.INFOGRAPHIC_TEMPLATES.carousel.forEach(t => checkNoOverlap(t.slots));
    infog.INFOGRAPHIC_TEMPLATES.landscape.forEach(t => checkNoOverlap(t.slots));
    infog.INFOGRAPHIC_TEMPLATES.spread_left.forEach(t => checkNoOverlap(t.slots));
    infog.INFOGRAPHIC_TEMPLATES.spread_right.forEach(t => checkNoOverlap(t.slots));
    assert.equal(infog.INFOGRAPHIC_TEMPLATES.single.length, 7);
    assert.equal(infog.INFOGRAPHIC_TEMPLATES.landscape.length, 4);
    assert.equal(infog.INFOGRAPHIC_TEMPLATES.spread_left.length, 3);
    assert.equal(infog.INFOGRAPHIC_TEMPLATES.spread_right.length, 3);
});

test('infographic: orientación horizontal, doble página, nuevos estilos/paletas y sanitizeProject', () => {
    assert.equal(infog.normalizeInfographicOrientation('landscape', 'poster_a4'), 'landscape');
    assert.equal(infog.normalizeInfographicOrientation('landscape', 'ig_feed'), 'portrait');
    assert.equal(infog.resolveInfographicPaperFormat('poster_a4', 'landscape'), 'a4l');
    assert.equal(infog.resolveInfographicPaperFormat('poster_a3', 'landscape'), 'a3l');
    assert.equal(infog.resolveInfographicPaperFormat('long_vertical', 'landscape'), 'infog_wide');
    assert.equal(infog.resolveInfographicPaperFormat('ig_carousel', 'landscape'), 'ig_portrait');

    const pair = infog.planInfographicDataset('architecture', { format: 'poster_a4', spread: true });
    assert.equal(pair.length, 2);
    assert.equal(pair[0].chartPrimary.chartType, 'anatomy');
    assert.equal(pair[1].chartPrimary.chartType, 'storyboard');
    assert.equal(pair[1].chartSecondary.chartType, 'isometric');

    const okSpread = sanitizeProject({
        paperFormat: 'a4l',
        modules: {
            chartPrimary: { chartType: 'isometric', title: 'Corte', series: [{ label: 'A', value: 10 }] },
            chartSecondary: { chartType: 'anatomy', title: 'Anatomía', series: [{ label: 'B', value: 20 }] }
        },
        infographic: {
            format: 'poster_a4',
            orientation: 'landscape',
            spread: true,
            style: 'tech_press',
            dataPalette: 'tech_cyan_coral',
            count: 1,
            cur: 0
        }
    }, CTX);
    assert.equal(okSpread.ok, true);
    assert.equal(okSpread.state.infographic.orientation, 'landscape');
    assert.equal(okSpread.state.infographic.spread, true);
    assert.equal(okSpread.state.infographic.style, 'tech_press');
    assert.equal(okSpread.state.infographic.dataPalette, 'tech_cyan_coral');
    assert.equal(okSpread.state.modules.chartPrimary.chartType, 'isometric');
    assert.equal(okSpread.state.modules.chartSecondary.chartType, 'anatomy');

    const igForced = sanitizeProject({
        infographic: {
            format: 'ig_carousel',
            orientation: 'landscape',
            spread: true,
            style: 'magazine_atlas',
            dataPalette: 'atlas_terracotta',
            count: 5,
            cur: 0
        }
    }, CTX);
    assert.equal(igForced.state.infographic.orientation, 'portrait');
    assert.equal(igForced.state.infographic.spread, false);
    assert.equal(igForced.state.infographic.style, 'magazine_atlas');
    assert.equal(igForced.state.infographic.dataPalette, 'atlas_terracotta');
});

test('infographic: parsers de editor e integración completa con Contenido IA', () => {
    const kpi = infog.parseAiKpiField('78 % | Lectura móvil | +14 %; 62 ch | Medida | OK; 4,5:1 | WCAG');
    assert.equal(kpi.items.length, 3);
    assert.deepEqual(kpi.items[0], { value: '78 %', label: 'Lectura móvil', delta: '+14 %' });

    const cSlope = infog.parseAiChartField('slope | Cambio 2018-2026 | % | A=20>75; B=60>35 | Nota Tufte');
    assert.equal(cSlope.chartType, 'slope');
    assert.equal(cSlope.series[0].value, 20);
    assert.equal(cSlope.series[0].value2, 75);

    const tl = infog.parseAiTimelineField('1928 | ISOTYPE | Neurath\n1983 | Data-Ink | Tufte');
    assert.equal(tl.steps.length, 2);
    assert.equal(tl.steps[1].marker, '1983');

    const prompt = buildAiPrompt({
        topic: 'Energía solar en Europa',
        mode: 'infographic',
        pages: [{ label: 'infografía', fields: [{ tag: 'TITULAR', max: 60 }, { tag: 'KPI' }, { tag: 'GRAFICO1' }, { tag: 'PASOS' }, { tag: 'FUENTE' }] }]
    });
    assert.match(prompt, /INFOGRAFÍA/);
    assert.match(prompt, /\[KPI\]/);
    assert.match(prompt, /slope/);

    const reply = parseAiReply(`[TITULAR]\nLa solar lidera el cambio\n[KPI]\n42 % | Renovables | +9 %\n18 GW | Capacidad | Récord\n[GRAFICO1]\nbars | Generación | % | Solar=42; Eólica=31; Hidro=19 | Síntesis\n[PASOS]\n2020 | Inicio | Expansión base\n2026 | Actual | Escala masiva\n[FUENTE]\nSíntesis didáctica 2026.`);
    assert.equal(reply.pages.length, 1);
    assert.match(reply.pages[0].fields.KPI, /;/);
    assert.equal(infog.parseAiKpiField(reply.pages[0].fields.KPI).items.length, 2);
    assert.equal(infog.parseAiChartField(reply.pages[0].fields.GRAFICO1).series.length, 3);
    assert.equal(infog.parseAiTimelineField(reply.pages[0].fields.PASOS).steps.length, 2);
});

test('infographic: auditoría académica detecta falta de fuentes, donut saturado y bajo contraste', () => {
    const ds = infog.INFOGRAPHIC_THEME_DATASETS.architecture;
    const good = infog.evaluateInfographicAudit({
        modules: { headline: { text: ds.headline }, kpiStrip: ds.kpiStrip, chartPrimary: ds.chartPrimary, colophon: ds.colophon },
        slots: { headline: {}, kpiStrip: {}, chartPrimary: {}, colophon: {} },
        contrast: 14,
        format: 'poster_a4'
    });
    assert.equal(good.score, 100);

    const manySlices = Array.from({ length: 8 }, (_, i) => ({ label: `C${i}`, value: 10 }));
    const bad = infog.evaluateInfographicAudit({
        modules: { headline: { text: 'Ok' }, chartPrimary: { chartType: 'donut', series: manySlices }, colophon: { text: '' } },
        slots: { headline: {}, chartPrimary: {}, colophon: {} },
        contrast: 2.1,
        format: 'ig_feed'
    });
    assert.equal(bad.checks.find(c => c.id === 'clarity').ok, false);
    assert.equal(bad.checks.find(c => c.id === 'sources').ok, false);
    assert.equal(bad.checks.find(c => c.id === 'contrast').ok, false);
    assert.ok(bad.score < 60);
});

test('project: MODULE_KEYS intacto, validación de infographic y exclusión mutua', () => {
    assert.deepEqual(MODULE_KEYS, ['masthead', 'headline', 'deck', 'heroImg', 'secondaryImg', 'body1', 'quote', 'colophon']);
    assert.equal(ALL_MODULE_KEYS.length, MODULE_KEYS.length + INFOGRAPHIC_MODULE_KEYS.length);

    const ds = infog.INFOGRAPHIC_THEME_DATASETS.music;
    const res = sanitizeProject({
        paperFormat: 'ig_portrait',
        modules: {
            kpiStrip: ds.kpiStrip,
            chartPrimary: ds.chartPrimary,
            chartSecondary: ds.chartSecondary,
            dataTimeline: ds.dataTimeline
        },
        currentSlots: {
            headline: { c: 1, cs: 4, r: 1, rs: 1 },
            chartPrimary: { c: 1, cs: 4, r: 2, rs: 3 }
        },
        infographic: {
            format: 'ig_carousel',
            style: 'isotype_poster',
            dataPalette: 'okabe_ito',
            count: 5,
            cur: 1,
            showSafeZones: true,
            slides: [null, null, null, null, null]
        }
    }, CTX);
    assert.equal(res.ok, true);
    assert.equal(res.state.infographic.format, 'ig_carousel');
    assert.equal(res.state.infographic.style, 'isotype_poster');
    assert.equal(res.state.infographic.dataPalette, 'okabe_ito');
    assert.equal(res.state.modules.chartPrimary.chartType, 'lollipop');
    assert.equal(res.state.currentSlots.chartPrimary.rs, 3);

    const conflict = sanitizeProject({
        social: { kind: 'carousel', count: 5, cur: 0 },
        infographic: { format: 'poster_a4', style: 'editorial_swiss', dataPalette: 'okabe_ito', count: 1, cur: 0 }
    }, CTX);
    assert.equal(conflict.state.infographic, undefined);
    assert.ok(conflict.warnings.some(w => /incompatible/i.test(w)));
});

test('instagram-client: fitRectContain y caption de infografía/fanzine', () => {
    const a4 = fitRectContain(210, 297, 1080, 1350, 28);
    assert.ok(a4.w <= 1024 && a4.h <= 1294);
    assert.ok(a4.x >= 28 && a4.y >= 28);
    const ratioDiff = Math.abs((a4.w / a4.h) - (210 / 297));
    assert.ok(ratioDiff < 0.01, 'Debe conservar la proporción original sin deformar');

    const capInf = buildSuggestedCaption({
        source: 'infographic',
        themeName: 'Arquitectura',
        kind: 'carousel',
        slides: [{ modules: { headline: { text: 'Tesis visual' }, kpiStrip: { items: [{ value: '+34 %', label: 'Lectura' }] }, colophon: { text: 'Tufte 1983.' } } }]
    });
    assert.match(capInf, /#infografia/);
    assert.match(capInf, /\+34 %/);
    assert.match(capInf, /Fuentes:/);

    const capZine = buildSuggestedCaption({
        source: 'zine',
        themeName: 'Música',
        kind: 'carousel',
        slides: [{ modules: { headline: { text: 'Zine punk' } } }, { modules: { headline: { text: 'Pág 2' } } }]
    });
    assert.match(capZine, /#fanzine/);
    assert.match(capZine, /Fanzine de 2 páginas/);
});

test('infographic: ATLAS NATIVO unidades largas, isotype/bars sin recortes y auditoría de desborde', () => {
    assert.equal(infog.isCompactUnit('%'), true);
    assert.equal(infog.isCompactUnit('pts'), true);
    assert.equal(infog.isCompactUnit('especies'), false);
    assert.equal(infog.isCompactUnit('tipos de amenaza identificados'), false);
    assert.equal(infog.formatInlineValue(42, '%'), '42%');
    assert.equal(infog.formatInlineValue(5, 'pts'), '5 pts');
    assert.equal(infog.formatInlineValue(1, 'especies'), '1');
    assert.equal(infog.formatInlineValue(1, 'tipos de amenaza identificados'), '1');

    const c1 = infog.parseAiChartField('isotype | Cinco especies, cinco ambientes | especies | Yaguareté=1; Carpincho=1; Cóndor andino=1; Huemul=1; Oso hormiguero=1 | Selección editorial de especies representativas, no representa la diversidad total.');
    assert.equal(c1.unit, 'especies');
    assert.equal(c1.subtitle, 'Unidad: especies');

    const c2 = infog.parseAiChartField('bars | Principales amenazas para la fauna | tipos de amenaza identificados | Pérdida de hábitat=1; Fragmentación=1; Caza ilegal=1; Atropellamientos=1 | Inventario ilustrativo de cuatro amenazas documentadas; valores binarios, no indican frecuencia ni gravedad.');
    assert.equal(c2.unit, 'tipos de amenaza identificados');
    assert.equal(c2.subtitle, 'Unidad: tipos de amenaza identificados');

    const palette = infog.resolveInfographicPalette('okabe_ito');
    const opts = { palette, ink: '#18181b', paper: '#ffffff', muted: '#52525b', style: 'editorial_swiss' };
    const svgIso = infog.renderInfographicChartSvg(c1, opts);
    assert.equal(svgIso.includes('1especies'), false);
    assert.equal(svgIso.includes('escala linea'), false);
    assert.match(svgIso, /ISOTYPE/);

    const svgBars = infog.renderInfographicChartSvg(c2, opts);
    assert.equal(svgBars.includes('tipos de a'), false);
    assert.equal(svgBars.includes('1 tipos'), false);

    const ds = infog.INFOGRAPHIC_THEME_DATASETS.art;
    const withOverflow = infog.evaluateInfographicAudit({
        modules: { headline: { text: ds.headline }, kpiStrip: ds.kpiStrip, chartPrimary: c1, colophon: ds.colophon },
        slots: { headline: {}, kpiStrip: {}, chartPrimary: {}, colophon: {} },
        contrast: 14,
        format: 'poster_a3',
        overflowModules: ['Gráfico 1', 'Fuentes']
    });
    const ovCheck = withOverflow.checks.find(c => c.id === 'overflow');
    assert.ok(ovCheck);
    assert.equal(ovCheck.ok, false);
    assert.match(ovCheck.detail, /Gráfico 1/);
    assert.ok(withOverflow.score < 100);
});

test('project + aitext: invariantes viewMode↔modo y prompt IA en doble pliego', () => {
    // Caso legado reportado en captura: viewMode='spread' sin campo spread en infographic
    const legacy = sanitizeProject({
        paperFormat: 'a4l',
        viewMode: 'spread',
        infographic: { format: 'poster_a4', orientation: 'landscape', style: 'editorial_swiss', dataPalette: 'okabe_ito', count: 1, cur: 0 }
    }, CTX);
    assert.equal(legacy.ok, true);
    assert.equal(legacy.state.infographic.spread, true);
    assert.equal(legacy.state.viewMode, 'spread');

    // spread explícito en false fuerza viewMode='single'
    const explicitSingle = sanitizeProject({
        viewMode: 'spread',
        infographic: { format: 'poster_a4', spread: false, style: 'editorial_swiss', dataPalette: 'okabe_ito', count: 1, cur: 0 }
    }, CTX);
    assert.equal(explicitSingle.state.infographic.spread, false);
    assert.equal(explicitSingle.state.viewMode, 'single');

    // Modos de placa única siempre fuerzan viewMode='single'
    const zineForced = sanitizeProject({ viewMode: 'spread', zine: { cur: 0 } }, CTX);
    assert.equal(zineForced.state.viewMode, 'single');
    const socialForced = sanitizeProject({ viewMode: 'spread', social: { kind: 'carousel', count: 5, cur: 0 } }, CTX);
    assert.equal(socialForced.state.viewMode, 'single');
    for (const igFmt of ['ig_feed', 'ig_carousel', 'ig_story']) {
        const igRes = sanitizeProject({
            viewMode: 'spread',
            infographic: { format: igFmt, spread: true, style: 'editorial_swiss', dataPalette: 'okabe_ito', count: igFmt === 'ig_carousel' ? 5 : 1, cur: 0 }
        }, CTX);
        assert.equal(igRes.state.infographic.spread, false);
        assert.equal(igRes.state.viewMode, 'single');
    }

    // Prompt de doble pliego infográfico
    const prompt = buildAiPrompt({
        topic: 'Fenómeno El Niño',
        mode: 'infographic',
        spread: true,
        pages: [
            { number: 1, label: 'infografía pág. izquierda', fields: [{ tag: 'TITULAR', max: 60 }, { tag: 'GRAFICO1' }] },
            { number: 2, label: 'infografía pág. derecha', fields: [{ tag: 'TITULAR', max: 60 }, { tag: 'PASOS' }, { tag: 'FUENTE', max: 200 }] }
        ]
    });
    assert.match(prompt, /2 páginas \(doble pliego\)/);
    assert.match(prompt, /\[PÁGINA 1\] \(infografía pág\. izquierda\)/);
    assert.match(prompt, /\[PÁGINA 2\] \(infografía pág\. derecha\)/);
});
