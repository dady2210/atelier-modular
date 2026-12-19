'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
    ART_DIRECTOR_ADAPTERS,
    ART_SCHOOLS,
    analyzeEditorialContent,
    proposeArtDirections,
    selectAutoArtDirection,
    customizeArtDirection,
    buildDesignSpecFromDirection,
    buildArtDirectionPrompt,
    buildApiRequestPayload,
    parseExternalArtDirectionReply
} = require('../js/lib/art-director.js');

const CTX = {
    paperFormats: ['a4', 'a3', 'a5', 'letter', 'tabloid', 'square', 'a7', 'a4l', 'a3l', 'ig_portrait', 'ig_story', 'infog_tall', 'infog_wide'],
    gridFamilies: ['modular', 'vandegraaf', 'asymmetric_column', 'constructivist', 'brutalist', 'collage', 'streetwear', 'riot', 'brockmann'],
    themes: ['architecture', 'art', 'fashion', 'music', 'technology'],
    paperTones: ['white', 'cream', 'blush', 'sage', 'black', 'navy']
};

const SAMPLE_INPUT = {
    topic: 'Energía solar y arquitectura urbana',
    title: 'La ciudad fotovoltaica del siglo XXI',
    mode: 'magazine',
    paperFormat: 'a4',
    pageCount: 9,
    rawText: [
        'Las fachadas solares están redefiniendo la arquitectura urbana contemporánea con una reducción del 42 % en consumo eléctrico durante el verano.',
        'La adopción en edificios públicos creció un 68 % y el retorno de inversión bajó a 4 años en zonas de alta radiación.',
        '«El edificio del futuro no solo consume menos energía, la cosecha como una hoja viva.» — ELENA VARGAS',
        'Residencial: 48%',
        'Comercial: 31%',
        'Industrial: 21%',
        '2018 — Primer piloto modular en cubiertas escolares.',
        '2021 — Integración de vidrio fotovoltaico en fachadas sur.',
        '2025 — Estándar municipal de edificios de balance neto.',
        'El diseño editorial y técnico permite visualizar cómo cada metro cuadrado de envolvente arquitectónica participa en la transición energética.'
    ].join('\n\n')
};

test('art-director: analyzeEditorialContent extrae citas, KPIs, comparativas, cronología y oportunidades', () => {
    const a = analyzeEditorialContent(SAMPLE_INPUT);
    assert.equal(a.domain, 'scientific');
    assert.ok(a.quotes.length >= 1);
    assert.equal(a.quotes[0].author, 'ELENA VARGAS');
    assert.ok(a.metrics.length >= 2);
    assert.ok(a.comparisons.length >= 3);
    assert.ok(a.timeline.length >= 3);
    assert.ok(a.dataRichness >= 0.45);
    assert.equal(a.narrative, 'data_story');
    const oppIds = a.opportunities.map(o => o.id);
    assert.ok(oppIds.includes('kpi_highlight'));
    assert.ok(oppIds.includes('bar_comparison'));
    assert.ok(oppIds.includes('timeline_steps'));
    assert.ok(oppIds.includes('pull_quote'));
    assert.ok(a.hierarchy.length >= 5);
});

test('art-director: proposeArtDirections genera 3 direcciones realmente diferenciadas con WCAG >= 4.5', () => {
    const a = analyzeEditorialContent(SAMPLE_INPUT);
    const props = proposeArtDirections(a);
    assert.equal(props.length, 3);
    assert.equal(new Set(props.map(p => p.grid.gridFamily)).size, 3);
    assert.equal(new Set(props.map(p => p.typography.fontPair)).size, 3);
    assert.ok(Object.keys(ART_SCHOOLS).length >= 6);
    assert.equal(ART_DIRECTOR_ADAPTERS.length, 3);

    const required = [
        'id', 'schoolId', 'name', 'description', 'communicativeIntent', 'editorialStyle',
        'palette', 'typography', 'visualHierarchy', 'graphicLanguage', 'photoTreatment',
        'grid', 'density', 'decorativeResources', 'narrativeStrategy', 'pageBehavior', 'score'
    ];
    for (const p of props) {
        for (const k of required) assert.ok(k in p, `falta campo ${k}`);
        assert.ok(p.palette.wcagRatio >= 4.5, `WCAG insuficiente en ${p.name}: ${p.palette.wcagRatio}`);
        assert.equal(p.pageBehavior.length, 9);
    }

    const alt = proposeArtDirections(a, { variantSeed: 2 });
    assert.notDeepEqual(alt.map(p => p.schoolId), props.map(p => p.schoolId));
});

test('art-director: selectAutoArtDirection y customizeArtDirection preservan WCAG e integridad', () => {
    const a = analyzeEditorialContent(SAMPLE_INPUT);
    const props = proposeArtDirections(a);
    const pick = selectAutoArtDirection(props, a);
    assert.ok(pick.proposal && pick.reason.length > 10);

    // Amarillo muy claro sobre blanco: ensureContrast lo oscurece a >= 4.5:1
    const cust = customizeArtDirection(props[0], {
        name: 'Mi Dirección Custom',
        gridFamily: 'brockmann',
        paperTheme: 'white',
        accentColor: '#fef08a',
        density: 'airy',
        dropCapStyle: 'box'
    });
    assert.equal(cust.name, 'Mi Dirección Custom');
    assert.equal(cust.grid.gridFamily, 'brockmann');
    assert.equal(cust.grid.rows, 8);
    assert.equal(cust.density, 'airy');
    assert.equal(cust.typography.dropCapStyle, 'box');
    assert.ok(cust.palette.wcagRatio >= 4.5);
});

test('art-director: buildDesignSpecFromDirection compila revista 9p y todos los modos con 0 avisos', () => {
    const a = analyzeEditorialContent(SAMPLE_INPUT);
    const props = proposeArtDirections(a);
    const built = buildDesignSpecFromDirection(a, props[0], { mode: 'magazine', pageCount: 9, paperFormat: 'a4', ctx: CTX });
    assert.equal(built.ok, true, JSON.stringify(built.errors));
    assert.deepEqual(built.warnings, []);
    assert.equal(built.compiled.payload.magazine.count, 9);
    assert.equal(built.compiled.payload.artDirection.conceptName, props[0].name);
    const roles = new Set(built.spec.pages.map(p => p.role));
    assert.ok(roles.size >= 4, 'debe tener roles variados en las 9 páginas');
    assert.ok(roles.has('data_spread'), 'debe incluir página analítica de datos');

    for (const [mode, count, fmt] of [['editorial', 2, 'a4'], ['zine', 9, 'a7'], ['social', 5, 'ig_portrait'], ['infographic', 1, 'a3']]) {
        const res = buildDesignSpecFromDirection(a, props[1], { mode, pageCount: count, paperFormat: fmt, ctx: CTX });
        assert.equal(res.ok, true, `${mode}: ${JSON.stringify(res.errors)}`);
        assert.deepEqual(res.warnings, [], `${mode}: warnings inesperados`);
    }
});

test('art-director: adaptadores prompt_json y api generan y validan JSON externo de forma segura', () => {
    const a = analyzeEditorialContent(SAMPLE_INPUT);
    const prompt = buildArtDirectionPrompt(a, { pageCount: 9, mode: 'magazine' });
    assert.match(prompt, /JSON válido/);
    assert.match(prompt, /Páginas: 9/);

    const apiReq = buildApiRequestPayload(a, { model: 'test-model', pageCount: 9, mode: 'magazine' });
    assert.equal(apiReq.model, 'test-model');
    assert.equal(apiReq.messages.length, 2);

    const fenced = '```json\n' + JSON.stringify({
        proposals: [
            { name: 'Concepto Externo 1', gridFamily: 'modular', fontPair: 'swiss', paperTheme: 'white', accentColor: '#0284c7', imageFilter: 'bw', density: 'airy', dropCapStyle: 'none' },
            { name: 'Concepto Malo', gridFamily: 'invalida', fontPair: 'script', paperTheme: 'neon', accentColor: 'javascript:1' }
        ]
    }) + '\n```';
    const parsed = parseExternalArtDirectionReply(fenced, a, CTX);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.kind, 'proposals');
    assert.equal(parsed.proposals.length, 2);
    assert.equal(parsed.proposals[0].name, 'Concepto Externo 1');
    assert.ok(parsed.proposals[1].palette.wcagRatio >= 4.5);

    const bad = parseExternalArtDirectionReply('no es json', a, CTX);
    assert.equal(bad.ok, false);
});
