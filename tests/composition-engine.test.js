const test = require('node:test');
const assert = require('node:assert/strict');
const comp = require('../js/lib/composition-engine.js');
const layout = require('../js/lib/layoutgen.js');
const ad = require('../js/lib/art-director.js');
const { createOverprintItem, sanitizeOverprints, OVERPRINT_BOX_KINDS } = require('../js/lib/overprint.js');
const { sanitizeProject, ALL_MODULE_KEYS } = require('../js/lib/project.js');

const TEXT = ('La arquitectura moderna redefine la ciudad. «El espacio es el lenguaje de la forma», afirma el arquitecto. '
    + 'En 2019 se completó el 42% de las obras; en 2022, el 68%. Madera: 35%\n\nHormigón: 45%\n\nAcero: 20%\n\n'
    + '1920 — fundación.\n\n1950 — expansión.\n\n1990 — renovación.\n\n2020 — digitalización. ').repeat(5);
const analysis = (pages = 9) => ad.analyzeEditorialContent({ title: 'Arquitectura del siglo XXI', rawText: TEXT, pageCount: pages, mode: 'magazine' });

test('cada rol de página tiene al menos dos variantes y sus ranuras caben en la retícula 4×6', () => {
    for (const [role, list] of Object.entries(comp.ARCHETYPES)) {
        assert.ok(list.length >= 2, `${role} tiene solo ${list.length} variante(s)`);
        for (const v of list) {
            for (const [key, [c, cs, r, rs]] of Object.entries(v.slots)) {
                assert.ok(ALL_MODULE_KEYS.includes(key), `${v.id}: módulo desconocido ${key}`);
                assert.ok(c >= 1 && c + cs - 1 <= 4 && r >= 1 && r + rs - 1 <= 6, `${v.id}.${key} se sale de la retícula`);
            }
        }
    }
});

test('scaleSlot adapta una ranura 4×6 a 4×8 sin salirse', () => {
    const s = comp.scaleSlot({ c: 1, cs: 4, r: 6, rs: 1 }, 4, 8);
    assert.ok(s.r + s.rs - 1 <= 8 && s.r >= 7);
    assert.deepEqual(comp.scaleSlot({ c: 3, cs: 4, r: 1, rs: 1 }, 4, 6), { c: 3, cs: 2, r: 1, rs: 1 });
});

test('la curva de tensión sube hacia el clímax, baja en los descansos y es reproducible', () => {
    const plan = ['cover', 'opener', 'feature', 'manifesto', 'rest', 'feature', 'closing', 'back'].map((role, i) => ({ page: i + 1, role }));
    const t = comp.tensionCurve(plan);
    assert.equal(t.length, plan.length);
    assert.ok(t[0] >= 0.8, 'la portada es intensa');
    assert.ok(t[4] <= 0.22, 'el descanso es sereno');
    assert.ok(t[7] <= 0.3, 'la contraportada es serena');
    assert.deepEqual(comp.tensionCurve(plan), t);
});

test('una publicación de 9 páginas usa composiciones distintas y no repite páginas seguidas, para cada dirección', () => {
    const a = analysis(9);
    for (let seed = 0; seed < 3; seed++) {
        for (const prop of ad.proposeArtDirections(a, { variantSeed: seed })) {
            const r = ad.buildDesignSpecFromDirection(a, prop, { pageCount: 9, mode: 'magazine' });
            assert.equal(r.ok, true, `${prop.schoolId}: ${JSON.stringify(r.errors)}`);
            assert.deepEqual(r.errors, []);
            assert.ok(r.composition, 'el motor de composición participa');
            assert.equal(r.composition.consecutiveRepeats, 0, `${prop.schoolId} repite variante seguida`);
            assert.equal(r.composition.signatureRepeats, 0, `${prop.schoolId} repite esquema seguido`);
            assert.ok(r.composition.distinctVariants >= 6, `${prop.schoolId} solo usa ${r.composition.distinctVariants} variantes`);
            assert.equal(r.spec.pages.length, 9);
        }
    }
});

test('es determinista: misma semilla, mismo resultado; otra semilla puede variar', () => {
    const a = analysis(9);
    const prop = ad.proposeArtDirections(a)[0];
    const plan = prop.pageBehavior;
    const run = (seed) => comp.composePublication({ analysis: a, proposal: prop, plan, seed }).pages.map(p => p.variantId).join(',');
    assert.equal(run(7), run(7));
    const different = [1, 2, 3, 4, 5, 6].some(s => run(s) !== run(7));
    assert.ok(different, 'las semillas producen alternativas');
});

test('la dirección artística influye en la composición (perfiles de pesos)', () => {
    const a = analysis(9);
    const swiss = layout.layoutProfileFor('swiss_international');
    const riot = layout.layoutProfileFor('riot_zine');
    assert.notDeepEqual(swiss.criteria, riot.criteria);
    assert.ok(swiss.preferTags.includes('grid') && riot.preferTags.includes('giant'));
    assert.deepEqual(layout.layoutProfileFor('no_existe').preferTags, []);
    const proposals = ad.proposeArtDirections(a, { variantSeed: 0 });
    const sets = proposals.map(p => comp.composePublication({ analysis: a, proposal: p, plan: p.pageBehavior, seed: 1 }).pages.map(pg => pg.variantId).join(','));
    assert.equal(new Set(sets).size, sets.length, 'cada dirección compone distinto');
});

test('scoreLayout acepta pesos por dirección y siempre devuelve 0–100', () => {
    const slots = { headline: { c: 1, cs: 4, r: 1, rs: 2 }, body1: { c: 1, cs: 2, r: 3, rs: 3 }, heroImg: { c: 3, cs: 2, r: 3, rs: 3 } };
    const grid = { colW: 120, fieldH: 100, gap: 10 };
    const base = layout.scoreLayout(slots, 4, 6, grid);
    const weighted = layout.scoreLayout(slots, 4, 6, grid, { alineacion: 1, blanco: 0, jerarquia: 0, equilibrio: 0, proporciones: 0, lectura: 0, cohesion: 0 });
    assert.ok(base.score >= 0 && base.score <= 100 && weighted.score >= 0 && weighted.score <= 100);
    assert.notEqual(base.score, weighted.score);
});

test('layoutgen coloca los módulos de datos de la infografía', () => {
    ['kpiStrip', 'chartPrimary', 'chartSecondary', 'dataTimeline'].forEach(k => assert.ok(layout.sizesFor(k, 4, 6).length > 0, k));
    assert.ok(layout.PLACEMENT_ORDER.includes('dataTimeline'));
    let n = 0;
    const rng = () => { n = (n * 9301 + 49297) % 233280; return n / 233280; };
    const res = layout.generateLayout({
        cols: 4, rows: 6, grid: { colW: 120, fieldH: 100, gap: 10 },
        modules: ['headline', 'kpiStrip', 'chartPrimary', 'dataTimeline'], required: ['headline', 'chartPrimary'],
        rng, tries: 60, profile: layout.layoutProfileFor('scientific_atlas')
    });
    assert.ok(res && res.slots.chartPrimary && res.slots.headline);
});

test('primitivas overprint: filete, forma, banda y folio con límites y capa por defecto', () => {
    assert.deepEqual(OVERPRINT_BOX_KINDS, ['image', 'rule', 'shape', 'band']);
    const rule = createOverprintItem('rule', { w: 500, h: 0, x: -3 });
    assert.equal(rule.w, 100); assert.equal(rule.h, 0.1); assert.equal(rule.x, 0); assert.equal(rule.layer, 'front');
    const shape = createOverprintItem('shape', { shape: 'triangulo', outline: 1 });
    assert.equal(shape.shape, 'rect'); assert.equal(shape.outline, true); assert.equal(shape.layer, 'back');
    assert.equal(createOverprintItem('shape', { shape: 'circle' }).shape, 'circle');
    const band = createOverprintItem('band', {});
    assert.equal(band.w, 100); assert.equal(band.text, 'SECCIÓN');
    assert.equal(createOverprintItem('folio', { text: '07', x: 100 }).x, 100);
    const clean = sanitizeOverprints([{ kind: 'band', h: 999, w: 5 }, { kind: 'shape', shape: 'circle', outline: true, layer: 'front' }]);
    assert.equal(clean[0].h, 100); assert.equal(clean[0].w, 10);
    assert.equal(clean[1].layer, 'front');
});

test('sanitizeProject conserva las primitivas con su caja y capa', () => {
    const ctx = { paperFormats: [], gridFamilies: [], themes: [], paperTones: [] };
    const res = sanitizeProject({ cols: 4, rows: 6, overprints: [
        { kind: 'rule', x: 50, y: 10, w: 90, h: 0.12, color: '#112233' },
        { kind: 'shape', shape: 'circle', outline: true, w: 8, h: 5.6 },
        { kind: 'band', text: 'CIERRE', y: 96 }
    ] }, ctx);
    const [rule, shape, band] = res.state.overprints;
    assert.equal(rule.w, 90); assert.equal(rule.layer, 'front');
    assert.equal(shape.shape, 'circle'); assert.equal(shape.outline, true); assert.equal(shape.layer, 'back');
    assert.equal(band.text, 'CIERRE'); assert.equal(band.w, 100);
});

test('el DesignSpec admite primitivas con tamaño normalizado y las compila a overprints', () => {
    const a = analysis(5);
    const prop = ad.proposeArtDirections(a)[0];
    const r = ad.buildDesignSpecFromDirection(a, prop, { pageCount: 5, mode: 'magazine' });
    assert.equal(r.ok, true);
    const kinds = new Set();
    r.spec.pages.forEach(pg => pg.elements.filter(e => e.type === 'overprint').forEach(e => kinds.add(e.overprintKind)));
    assert.ok([...kinds].some(k => ['rule', 'shape', 'folio', 'band'].includes(k)), 'se usa al menos una primitiva: ' + [...kinds]);
    const rulePage = r.spec.pages.find(pg => pg.elements.some(e => e.overprintKind === 'rule'));
    if (rulePage) {
        const rule = rulePage.elements.find(e => e.overprintKind === 'rule').overprint;
        assert.ok(rule.w > 80 && rule.h < 1 && rule.h >= 0.1);
    }
});
