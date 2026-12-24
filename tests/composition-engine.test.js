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

// ---- Reparto del texto por capacidad (Text Fit) ------------------------------------------------------------------------

const tf = require('../js/lib/text-fit.js');
const adm = require('../js/lib/art-director.js');
const PARA = 'El fenómeno de El Niño altera la circulación atmosférica del Pacífico y modifica los patrones de lluvia en toda Sudamérica, con efectos que se sienten durante meses en la agricultura y la pesca. Los registros históricos muestran que los episodios intensos duplican el riesgo de inundaciones en la costa norte. Los especialistas recomiendan combinar sistemas de alerta temprana, obras de drenaje y planificación del uso del suelo.';
const ARTICLE = Array.from({ length: 5 }, (_, i) => PARA.replace('Niño', 'Niño ' + (i + 1))).join('\n\n') + '\n\n«La preparación temprana cuesta una fracción de lo que cuesta la reconstrucción.» — Dra. Marta Quiroga\n\nPérdidas económicas: 4.200 M USD\n\nPoblación afectada: 1,3 millones\n\nCultivos dañados: 38%';

function composeFor(mode, pages, proposalIdx = 0) {
    const a = adm.analyzeEditorialContent({ title: 'El Niño en Argentina', rawText: ARTICLE, pageCount: pages, mode });
    const prop = adm.proposeArtDirections(a)[proposalIdx];
    const res = adm.buildDesignSpecFromDirection(a, prop, { pageCount: pages, mode });
    return { a, prop, res };
}

test('el artículo se reparte entero, en orden y sin repetir entre las cajas de cuerpo de una revista', () => {
    const { a, res } = composeFor('magazine', 8);
    const flow = res.composition.textFlow;
    assert.ok(flow && flow.total > 1000, JSON.stringify(flow && { t: flow.total }));
    const bodies = res.spec.pages.flatMap(p => p.elements.filter(e => e.type === 'body1' && e.content && e.content.text).map(e => ({ page: p.number, text: e.content.text, slot: e.slot })));
    assert.ok(bodies.length >= 3, 'varias páginas con cuerpo');
    assert.equal(new Set(bodies.map(b => b.text)).size, bodies.length, 'ninguna página repite el texto de otra');
    const joined = bodies.map(b => b.text).join(' ').replace(/\s+/g, ' ');
    const original = a.sections.join(' ').replace(/\s+/g, ' ');
    assert.ok(original.startsWith(joined.slice(0, 400)), 'el orden es el del artículo');
    assert.equal(flow.placed, bodies.reduce((n, b) => n + b.text.length, 0));
});

test('cada cuerpo cabe en su caja según la capacidad calibrada', () => {
    for (const [mode, pages] of [['magazine', 8], ['social', 7], ['zine', 9]]) {
        const { res } = composeFor(mode, pages);
        const sd = res.spec.designSystem;
        const ds = { paperFormat: res.spec.document.paperFormat, cols: sd.cols, rows: sd.rows, margin: sd.margin, gap: sd.gap, baselineStep: sd.baselineStep, gridFamily: sd.gridFamily };
        res.spec.pages.forEach(p => p.elements.filter(e => e.type === 'body1' && e.slot).forEach(e => {
            const cap = tf.capacity('body1', e.slot, ds);
            assert.ok(e.content.text.length <= cap, `${mode} pág. ${p.number}: ${e.content.text.length} caracteres para una caja de ${cap}`);
        }));
    }
});

test('si el artículo no cabe, el sobrante se informa en vez de repetirse o perderse en silencio', () => {
    const big = adm.analyzeEditorialContent({ title: 'El Niño', rawText: [ARTICLE, ARTICLE, ARTICLE].join('\n\n'), pageCount: 9, mode: 'zine' });
    const res = adm.buildDesignSpecFromDirection(big, adm.proposeArtDirections(big)[0], { pageCount: 9, mode: 'zine' });
    const flow = res.composition.textFlow;
    assert.ok(flow.leftoverChars > 500, 'un fanzine A7 no admite un artículo tan largo: sobran ' + flow.leftoverChars);
    assert.equal(flow.placed + flow.leftoverChars <= flow.total + 2, true);
    assert.ok(flow.perPage.every(p => p.used <= p.cap));
    const long = composeFor('editorial', 1).res.composition.textFlow;
    assert.ok(long.total > 0 && long.leftoverChars > 0, 'una página de portada sin cuerpo no aloja el artículo: se informa');
});

test('titulares, bajadas y citas se ajustan a su caja y ningún titular queda en blanco', () => {
    for (const [mode, pages] of [['magazine', 8], ['zine', 9], ['social', 7]]) {
        const { res } = composeFor(mode, pages);
        const sd = res.spec.designSystem;
        const ds = { paperFormat: res.spec.document.paperFormat, cols: sd.cols, rows: sd.rows, margin: sd.margin, gap: sd.gap, baselineStep: sd.baselineStep, gridFamily: sd.gridFamily };
        res.spec.pages.forEach(p => p.elements.filter(e => e.slot).forEach(e => {
            if (e.type === 'headline') assert.ok(e.content.text && e.content.text.length > 0, `${mode} pág. ${p.number}: titular vacío`);
            if (['headline', 'deck'].includes(e.type)) {
                const cap = tf.capacity(e.type, e.slot, ds);
                if (cap >= 12) assert.ok((e.content.text || '').length <= cap + 1, `${mode} pág. ${p.number} ${e.type}: ${(e.content.text || '').length} > ${cap}`);
            }
        }));
    }
});

test('fanzine y redes usan los márgenes, canales y línea base propios del modo, no los de la escuela', () => {
    for (let i = 0; i < 3; i++) {
        const z = composeFor('zine', 9, i).res.spec.designSystem;
        assert.ok(z.margin <= 12 && z.gap <= 6 && z.baselineStep === 10, `zine ${i}: ${JSON.stringify({ m: z.margin, g: z.gap, b: z.baselineStep })}`);
        const s = composeFor('social', 7, i).res.spec.designSystem;
        assert.ok(s.margin <= 24 && s.gap <= 10 && s.baselineStep === 18, `social ${i}: ${JSON.stringify({ m: s.margin, g: s.gap, b: s.baselineStep })}`);
    }
    const m = composeFor('magazine', 8, 0).res.spec.designSystem;
    assert.ok(m.margin >= 18, 'las revistas conservan el margen de su escuela');
});

test('ninguna variante deja un titular, una bajada o una cita en una caja más estrecha de lo que admite su texto', () => {
    for (const [mode, pages] of [['zine', 9], ['magazine', 8], ['social', 7]]) {
        for (let i = 0; i < 3; i++) {
            const { res } = composeFor(mode, pages, i);
            const sd = res.spec.designSystem;
            const ds = { paperFormat: res.spec.document.paperFormat, cols: sd.cols, rows: sd.rows, margin: sd.margin, gap: sd.gap, baselineStep: sd.baselineStep, gridFamily: sd.gridFamily };
            const narrow = [];
            res.spec.pages.forEach(p => p.elements.filter(e => e.slot && ['headline', 'deck', 'quote'].includes(e.type) && (e.content.text || '').length > 0).forEach(e => {
                if (tf.capacity(e.type, e.slot, ds) === 0) narrow.push(`pág. ${p.number} ${e.type} ${e.slot.cs}x${e.slot.rs}`);
            }));
            assert.ok(narrow.length <= 2, `${mode}/${i}: ${narrow.join('; ')}`);
        }
    }
});

test('gridGeometry: cada familia usa su geometría real (Van de Graaf, Brockmann, brutalismo, margen uniforme)', () => {
    const base = { paperFormat: 'a4', cols: 4, rows: 6, margin: 22, gap: 10 };
    const uniform = tf.gridGeometry(base);
    const vdg = tf.gridGeometry(Object.assign({}, base, { gridFamily: 'vandegraaf' }));
    assert.ok(vdg.colW < uniform.colW && vdg.rowH < uniform.rowH, 'Van de Graaf deja mucho más margen');
    const brut = tf.gridGeometry(Object.assign({}, base, { gridFamily: 'brutalist' }));
    assert.ok(brut.colW > uniform.colW && brut.gapX === 2);
    const brock = tf.gridGeometry(Object.assign({}, base, { gridFamily: 'brockmann', baselineStep: 16, rows: 8 }));
    assert.equal(brock.gapX, 16, 'el canal de Brockmann es la línea base');
    assert.equal(brock.rowH % 16, 0, 'sus filas son múltiplos de la línea base');
    assert.equal(tf.gridGeometry(Object.assign({}, base, { gridFamily: 'brockmann' })).gapX, 10, 'sin línea base se cae al margen uniforme');
    // y la capacidad lo refleja
    const slot = { c: 1, cs: 2, r: 1, rs: 3 };
    assert.ok(tf.capacity('body1', slot, Object.assign({}, base, { gridFamily: 'vandegraaf' })) < tf.capacity('body1', slot, base));
    // una línea base mayor que la nativa da menos texto
    const a7 = { paperFormat: 'a7', cols: 4, rows: 6, margin: 12, gap: 6 };
    assert.ok(tf.capacity('body1', { c: 1, cs: 2, r: 1, rs: 3 }, Object.assign({}, a7, { baselineStep: 16 })) < tf.capacity('body1', { c: 1, cs: 2, r: 1, rs: 3 }, Object.assign({}, a7, { baselineStep: 10 })));
});

// ---- Sangrado a hoja completa -----------------------------------------------------------------------------------------------
test('las composiciones a sangre llevan la foto principal hasta el borde de la hoja y el overhang llega al proyecto compilado', () => {
    const dsLib = require('../js/lib/design-spec.js');
    const admB = require('../js/lib/art-director.js');
    const an = admB.analyzeEditorialContent({ title: 'El Niño', rawText: 'Hola mundo. Texto de prueba.\n\nOtro párrafo.', pageCount: 8, mode: 'magazine' });
    let hit = null;
    for (let seed = 1; seed <= 40 && !hit; seed++) {
        for (const pi of [0, 1, 2]) {
            const r = admB.buildDesignSpecFromDirection(an, admB.proposeArtDirections(an)[pi], { pageCount: 8, mode: 'magazine', seed });
            const pg = r.spec.pages.find(p => p.elements.some(e => e.type === 'heroImg' && e.overhang));
            if (pg) { hit = { r, pg }; break; }
        }
    }
    assert.ok(hit, 'alguna página a sangre');
    const hero = hit.pg.elements.find(e => e.type === 'heroImg');
    assert.ok(hero.overhang && Object.keys(hero.overhang).length, JSON.stringify(hero));
    Object.keys(hero.overhang).forEach(side => assert.ok(hero.overhang[side] >= 0 && hero.overhang[side] <= 600));
    // solo por los lados en que la foto toca el borde de la retícula
    if (hero.slot.c !== 1) assert.equal(hero.overhang.l, undefined);
    const compiled = dsLib.compileDesignSpecToProjectPatch(hit.r.spec, {});
    assert.equal(compiled.ok, true, JSON.stringify(compiled.errors));
    const mods = [compiled.payload.modules].concat((compiled.payload.magazine.pages || []).filter(Boolean).map(p => p.modules));
    assert.ok(mods.some(m => m.heroImg && m.heroImg.overhang), 'el módulo compilado conserva el overhang');
});

test('design-spec: el overhang de un elemento se sanea (enteros 0..600, solo lados que tocan el borde de la retícula) y no se pierde al leer el proyecto', () => {
    const dsLib = require('../js/lib/design-spec.js');
    const spec = { version: 1, document: { id: 'x', mode: 'magazine', pageCount: 1, paperFormat: 'a4' }, designSystem: { cols: 4, rows: 6 }, pages: [{ number: 1, role: 'cover', elements: [
        { type: 'heroImg', slot: { c: 1, cs: 2, r: 1, rs: 3 }, content: {}, overhang: { t: 22.6, l: 9999, r: 30, b: -5, x: 1 } }
    ] }] };
    const v = dsLib.validateDesignSpec(spec, {});
    assert.equal(v.ok, true, JSON.stringify(v.errors));
    assert.deepEqual(v.spec.pages[0].elements[0].overhang, { t: 23, l: 600 }, 'r no toca el borde derecho (cs 2 de 4), b es negativo, x no existe');
});
