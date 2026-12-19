'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { sanitizeProject } = require('../js/lib/project.js');
const {
    DESIGN_SPEC_VERSION,
    PUBLICATION_MODES,
    PAGE_ROLES,
    normalizedRectToGridSlot,
    gridSlotToNormalizedRect,
    validateDesignSpec,
    compileDesignSpecToProjectPatch,
    extractDesignSpecFromState
} = require('../js/lib/design-spec.js');

const CTX = {
    paperFormats: ['a4', 'a3', 'a5', 'letter', 'tabloid', 'square', 'a7', 'a4l', 'a3l', 'ig_portrait', 'ig_story', 'infog_tall', 'infog_wide'],
    gridFamilies: ['modular', 'vandegraaf', 'asymmetric_column', 'constructivist', 'brutalist', 'collage', 'streetwear', 'riot', 'brockmann'],
    themes: ['architecture', 'art', 'fashion', 'music', 'technology'],
    paperTones: ['white', 'cream', 'blush', 'sage', 'black', 'navy']
};

test('design-spec: conversión bidireccional normalizedRect ↔ gridSlot y sujeción en bordes', () => {
    const slot = normalizedRectToGridSlot({ x: 0.25, y: 0.5, w: 0.5, h: 0.5 }, 4, 6);
    assert.deepEqual(slot, { c: 2, cs: 2, r: 4, rs: 3 });
    assert.deepEqual(gridSlotToNormalizedRect(slot, 4, 6), { x: 0.25, y: 0.5, w: 0.5, h: 0.5 });

    const clamped = normalizedRectToGridSlot({ x: 0.99, y: -0.2, w: 0.8, h: 2 }, 4, 6);
    assert.deepEqual(clamped, { c: 4, cs: 1, r: 1, rs: 6 });
});

test('design-spec: validateDesignSpec rechaza no-objetos y neutraliza entradas hostiles o inválidas', () => {
    assert.equal(validateDesignSpec(null, CTX).ok, false);
    assert.equal(validateDesignSpec({}, CTX).ok, false);
    assert.ok(PUBLICATION_MODES.includes('magazine'));
    assert.ok(PAGE_ROLES.includes('data_spread'));

    const res = validateDesignSpec({
        document: { mode: 'inexistente', pageCount: 1, paperFormat: 'a4', theme: 'architecture' },
        designSystem: {
            gridFamily: 'modular',
            fontPair: 'maliciosa',
            accentColor: 'url(javascript:1)',
            customPaperBg: 'no-hex',
            cols: 99,
            rows: 99
        },
        pages: [{
            role: 'cover',
            elements: [
                { type: 'script_tag', content: { text: 'mal' } },
                { type: 'heroImg', rect: { x: 0, y: 0, w: 0.5, h: 0.5 }, content: { url: 'javascript:alert(1)', caption: 'Pie' } },
                { type: 'headline', slot: { c: 1, cs: 10, r: 1, rs: 1 }, content: { text: 'Hola mundo' } },
                { type: 'overprint', overprintKind: 'serial', position: { x: 0.2, y: 0.8 }, text: 'N.º 001' }
            ]
        }]
    }, CTX);
    assert.equal(res.ok, true);
    assert.equal(res.spec.version, DESIGN_SPEC_VERSION);
    assert.equal(res.spec.document.mode, 'editorial');
    assert.equal(res.spec.designSystem.fontPair, 'highcontrast');
    assert.equal(res.spec.designSystem.accentColor, '#f59e0b');
    assert.equal(res.spec.designSystem.cols, 4);
    assert.equal(res.spec.designSystem.rows, 6);
    assert.equal(res.spec.pages[0].elements.length, 3);
    assert.equal(res.spec.pages[0].elements[0].content.url, undefined);
    assert.equal(res.spec.pages[0].elements[1].slot.cs, 4);
    assert.equal(res.spec.pages[0].elements[2].overprint.x, 20);
    assert.ok(res.warnings.length >= 4);
});

test('design-spec: compila revista de 9 páginas con roles heterogéneos y 0 avisos de sanitizeProject', () => {
    const roles = ['cover', 'opener', 'feature', 'photo_essay', 'data_spread', 'quote_feature', 'rest', 'closing', 'back'];
    const spec = {
        version: 1,
        document: {
            id: 'mag_9p_test',
            title: 'Atlas del Sonido',
            conceptId: 'swiss_lab',
            conceptName: 'Laboratorio Suizo',
            conceptSummary: 'Rigor ortogonal con respiración fotográfica e infografía integrada.',
            mode: 'magazine',
            paperFormat: 'a4',
            pageCount: 9,
            theme: 'music',
            narrative: 'De la síntesis analógica al audio espacial en 9 capítulos.',
            referenceIds: ['ref_swiss_01'],
            generatedAt: 1734600000000
        },
        designSystem: {
            gridFamily: 'modular',
            cols: 4,
            rows: 6,
            gap: 10,
            margin: 22,
            baselineStep: 18,
            paperTheme: 'white',
            accentColor: '#e11d48',
            accentName: 'Rojo Suizo',
            fontPair: 'swiss',
            dropCap: false,
            dropCapStyle: 'none',
            density: 'balanced',
            decoratives: ['rules', 'folios']
        },
        pages: roles.map((role, i) => {
            if (role === 'data_spread') {
                return {
                    role,
                    title: 'Datos de audiencia',
                    elements: [
                        { type: 'headline', slot: { c: 1, cs: 4, r: 1, rs: 1 }, content: { text: 'MÉTRICAS DEL FORMATO' } },
                        { type: 'kpiStrip', slot: { c: 1, cs: 4, r: 2, rs: 1 }, content: { title: 'KPIs', items: [{ value: '68 %', label: 'Vinilo', delta: '+12 %' }] } },
                        { type: 'chartPrimary', slot: { c: 1, cs: 4, r: 3, rs: 3 }, content: { chartType: 'bars', title: 'Escucha', unit: '%', series: [{ label: 'Digital', value: 72, highlight: true }, { label: 'Vinilo', value: 28 }] } },
                        { type: 'colophon', slot: { c: 1, cs: 4, r: 6, rs: 1 }, content: { title: 'FUENTE', text: 'Estudio editorial ilustrativo.' } }
                    ]
                };
            }
            if (role === 'rest') {
                return {
                    role,
                    title: 'Pausa visual',
                    density: 'airy',
                    elements: [
                        { type: 'quote', rect: { x: 0.25, y: 0.33, w: 0.5, h: 0.34 }, content: { text: '«El silencio también es ritmo.»', author: 'DIRECCIÓN' } },
                        { type: 'overprint', overprintKind: 'serial', position: { x: 0.85, y: 0.9 }, text: `PÁG. 0${i + 1}` }
                    ]
                };
            }
            return {
                role,
                title: `Página ${i + 1}`,
                templateIndex: i % 5,
                mirrorHorizontal: i % 2 === 1,
                elements: [
                    { type: 'masthead', slot: { c: 1, cs: 4, r: 1, rs: 1 }, content: { pub: 'ATLAS SONORO', issue: 'N.º 01', date: '2026', meta: `PÁG. 0${i + 1} / 09` } },
                    { type: 'headline', slot: { c: 1, cs: 4, r: 2, rs: 1 }, content: { text: `CAPÍTULO ${i + 1}` } },
                    { type: 'heroImg', slot: { c: 1, cs: 2, r: 3, rs: 3 }, content: { bankId: 'mus-django', caption: 'Archivo sonoro' } },
                    { type: 'body1', slot: { c: 3, cs: 2, r: 3, rs: 3 }, content: { text: 'Cuerpo editorial estructurado sobre la retícula modular.' }, rich: { text: [{ start: 0, end: 6, b: true, fg: '#e11d48' }] } },
                    { type: 'colophon', slot: { c: 1, cs: 4, r: 6, rs: 1 }, content: { title: 'FOLIO', text: `ATLAS ${i + 1}/9` } }
                ]
            };
        })
    };

    const compiled = compileDesignSpecToProjectPatch(spec, CTX);
    assert.equal(compiled.ok, true, JSON.stringify(compiled.errors));
    assert.deepEqual(compiled.warnings, []);
    assert.equal(compiled.payload.magazine.count, 9);
    assert.equal(compiled.payload.magazine.pages.length, 9);
    assert.equal(compiled.payload.magazine.pages[4].modules.chartPrimary.chartType, 'bars');
    assert.equal(compiled.payload.magazine.pages[6].overprints.length, 1);
    assert.equal(compiled.payload.artDirection.conceptId, 'swiss_lab');
    assert.deepEqual(compiled.payload.artDirection.pageRoles, roles);
    assert.equal(compiled.payload.modules.body1.rich.text[0].fg, '#e11d48');
});

test('design-spec: compila editorial doble pliego, fanzine 9 paneles, carrusel social e infografía con 0 avisos', () => {
    const cases = [
        { mode: 'editorial', pageCount: 2, paperFormat: 'a4' },
        { mode: 'zine', pageCount: 9, paperFormat: 'a7' },
        { mode: 'social', pageCount: 5, paperFormat: 'ig_portrait', socialKind: 'carousel', continuous: true, continuityStyle: 'editorial_ribbon' },
        { mode: 'infographic', pageCount: 1, paperFormat: 'a3', infographicFormat: 'poster_a3', infographicStyle: 'tech_press', dataPalette: 'okabe_ito' }
    ];
    for (const c of cases) {
        const pages = Array.from({ length: c.pageCount }, (_, i) => ({
            role: i === 0 ? 'cover' : 'feature',
            elements: [
                { type: 'headline', slot: { c: 1, cs: 4, r: 1, rs: 2 }, content: { text: `TITULAR ${i + 1}` } },
                { type: 'body1', slot: { c: 1, cs: 4, r: 3, rs: 4 }, content: { text: 'Texto de prueba editorial.' } }
            ]
        }));
        const res = compileDesignSpecToProjectPatch({ document: c, designSystem: { gridFamily: 'modular', fontPair: 'swiss' }, pages }, CTX);
        assert.equal(res.ok, true, `${c.mode}: ${JSON.stringify(res.errors)}`);
        assert.deepEqual(res.warnings, [], `${c.mode}: warnings inesperados`);
    }
});

test('design-spec: extractDesignSpecFromState hace ida y vuelta limpia y preserva compatibilidad sin artDirection', () => {
    const legacy = sanitizeProject({
        cols: 4,
        rows: 6,
        paperFormat: 'a4',
        gridFamily: 'modular',
        fontPair: 'classic',
        viewMode: 'single',
        modules: {
            masthead: { pub: 'LEGADO', issue: 'N1', date: '2026', meta: '01' },
            headline: { text: 'SIN ART DIRECTION' },
            body1: { text: 'Un proyecto guardado antes de la Fase 1.' }
        },
        currentSlots: {
            masthead: { c: 1, cs: 4, r: 1, rs: 1 },
            headline: { c: 1, cs: 4, r: 2, rs: 1 },
            body1: { c: 1, cs: 4, r: 3, rs: 4 }
        }
    }, CTX);
    assert.equal(legacy.ok, true);
    assert.equal(legacy.state.artDirection, undefined);

    const extracted = extractDesignSpecFromState(legacy.state, { ctx: CTX });
    assert.equal(extracted.document.mode, 'editorial');
    assert.equal(extracted.designSystem.fontPair, 'classic');
    assert.equal(extracted.pages.length, 1);

    const recompiled = compileDesignSpecToProjectPatch(extracted, CTX);
    assert.equal(recompiled.ok, true);
    assert.deepEqual(recompiled.warnings, []);
    assert.equal(recompiled.payload.modules.headline.text, 'SIN ART DIRECTION');
    assert.equal(recompiled.payload.artDirection.mode, 'editorial');

    const cleared = sanitizeProject({ cols: 4, rows: 6, artDirection: null }, CTX);
    assert.equal(cleared.state.artDirection, null);
});
