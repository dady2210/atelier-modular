const test = require('node:test');
const assert = require('node:assert/strict');
const vr = require('../js/lib/visual-research.js');
const ad = require('../js/lib/art-director.js');
const comp = require('../js/lib/composition-engine.js');

const GRIDS = ['modular', 'vandegraaf', 'asymmetric_column', 'constructivist', 'brutalist', 'collage', 'streetwear', 'riot', 'brockmann'];
const TAGS = ['grid', 'swiss', 'classic', 'overlay', 'photo', 'bold', 'cultural', 'type', 'giant', 'riot', 'asym', 'editorial', 'text', 'dense', 'scientific', 'data', 'airy'];

function image(w, h, fn) {
    const a = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const [r, g, b] = fn(x, y);
        const o = (y * w + x) * 4;
        a[o] = r; a[o + 1] = g; a[o + 2] = b; a[o + 3] = 255;
    }
    return { rgba: a, width: w, height: h };
}
// Página con titular a ancho y tres columnas de texto (líneas finas, como un texto real a baja resolución)
const threeColumns = () => image(120, 160, (x, y) => {
    const inCol = (x > 10 && x < 38) || (x > 46 && x < 74) || (x > 82 && x < 110);
    if (y > 14 && y < 30 && x > 10 && x < 110) return [20, 20, 20];
    if (inCol && y > 50 && y < 140 && y % 5 === 0) return [30, 30, 30];
    return [250, 250, 250];
});
const photoPage = () => image(120, 160, (x, y) => {
    if (x > 10 && x < 110 && y > 10 && y < 110) { const v = (Math.sin(x / 5) + Math.cos(y / 7) + 2) / 4; return [Math.round(60 + 150 * v), Math.round(90 + 100 * v), Math.round(50 + 120 * (1 - v))]; }
    if (y > 120 && y < 150 && x > 10 && x < 60 && y % 5 === 0) return [30, 30, 30];
    return [250, 250, 250];
});
const blankPage = () => image(120, 160, () => [250, 250, 250]);

const analysis = (extra = {}) => Object.assign({ domain: 'editorial_journalism', mode: 'magazine', dataRichness: 0, quoteRichness: 0, visualRichness: 0 }, extra);

test('el catálogo base son principios con procedencia, sin obras concretas ni enlaces a ellas', () => {
    const cat = vr.catalogReferences();
    assert.ok(cat.length >= 12);
    assert.equal(new Set(cat.map(c => c.id)).size, cat.length, 'ids únicos');
    for (const c of cat) {
        assert.equal(c.origin, 'catalog');
        assert.ok(c.title && c.summary && c.author && c.source, c.id);
        assert.equal(c.url, '', `${c.id} no enlaza a una obra`);
        assert.match(c.licenseNote, /no reproduce ni cita obras/);
        assert.equal(c.provenance.complete, true);
        assert.ok(GRIDS.includes(c.pattern.gridFamily), `${c.id} retícula válida`);
        assert.ok(['airy', 'balanced', 'dense', 'monumental'].includes(c.pattern.density));
        [...c.pattern.composeTags.prefer, ...c.pattern.composeTags.avoid].forEach(t => assert.ok(TAGS.includes(t), `${c.id}: etiqueta ${t}`));
        assert.ok(c.pattern.rules.length >= 2);
    }
});

test('las fuentes de investigación son páginas principales https (el motor no descarga nada)', () => {
    assert.ok(vr.REFERENCE_SOURCES.length >= 6);
    vr.REFERENCE_SOURCES.forEach(s => { assert.match(s.url, /^https:\/\/[^/]+$/); assert.ok(s.name && s.note); });
    const names = vr.REFERENCE_SOURCES.map(s => s.name).join(' ');
    ['Behance', 'Pinterest', 'Design Reviewed', 'Letterform Archive', 'Society for News Design', 'Zürich'].forEach(n => assert.ok(names.includes(n), n));
});

test('analyzeReferenceImage detecta columnas, fotografía y blanco, y descarta entradas inválidas', () => {
    assert.equal(vr.analyzeReferenceImage(), null);
    assert.equal(vr.analyzeReferenceImage({ rgba: [], width: 10, height: 10 }), null);
    const cols = vr.analyzeReferenceImage(threeColumns());
    assert.equal(cols.columns, 3);
    assert.ok(cols.gridRegularity > 0.8);
    assert.ok(cols.photoShare < 0.1, 'el texto y el titular no son fotografía');
    assert.ok(cols.whitespace > 0.5);
    const photo = vr.analyzeReferenceImage(photoPage());
    assert.ok(photo.photoShare > 0.7);
    assert.equal(photo.hierarchy, 'single_dominant');
    assert.ok(photo.paletteTraits.saturation !== 'low');
    const blank = vr.analyzeReferenceImage(blankPage());
    assert.equal(blank.density, 'airy');
    assert.ok(blank.whitespace >= 0.99);
});

test('el análisis solo conserva rasgos: nunca píxeles ni la imagen', () => {
    const a = vr.analyzeReferenceImage(photoPage());
    const json = JSON.stringify(a);
    assert.ok(json.length < 1500, `análisis ligero (${json.length} bytes)`);
    assert.ok(!/data:image|rgba":\[/.test(json));
    const p = vr.derivePattern(a, { referenceId: 'x1', name: 'Prueba' });
    assert.ok(JSON.stringify(p).length < 1500);
    assert.equal(p.referenceId, 'x1');
    assert.ok(GRIDS.includes(p.gridFamily));
    assert.ok(p.composeTags.prefer.includes('photo'));
});

test('derivePattern traduce rasgos a etiquetas de composición coherentes', () => {
    const airy = vr.derivePattern({ columns: 2, density: 'airy', whitespace: 0.6, hierarchy: 'single_dominant', photoShare: 0.1, asymmetry: 0.05, gridRegularity: 0.9 });
    assert.ok(airy.composeTags.prefer.includes('airy') && airy.composeTags.avoid.includes('dense'));
    const loud = vr.derivePattern({ columns: 3, density: 'monumental', whitespace: 0.1, hierarchy: 'flat', photoShare: 0.3, asymmetry: 0.4, gridRegularity: 0.3 });
    assert.ok(loud.composeTags.prefer.includes('giant') && loud.composeTags.avoid.includes('classic'));
    assert.equal(loud.gridFamily, 'riot');
    assert.ok(loud.composeTags.prefer.every(t => !loud.composeTags.avoid.includes(t)), 'ninguna etiqueta a la vez preferida y evitada');
});

test('sanitizeReference exige título, limpia texto y URLs y marca la procedencia incompleta', () => {
    assert.equal(vr.sanitizeReference(null), null);
    assert.equal(vr.sanitizeReference({ title: '   ' }), null);
    const r = vr.sanitizeReference({
        id: 'a b<script>', title: '<b>Portada</b>\u0000 X', author: 'Autoría', source: '', url: 'javascript:alert(1)', license: 'inventada',
        thumb: 'javascript:alert(1)', analysis: { columns: 99, whitespace: 5, density: 'rara', paletteTraits: { contrast: 'x' } }
    });
    assert.equal(r.id, 'abscript');
    assert.ok(!/\u0000/.test(r.title));
    assert.equal(r.url, '');
    assert.equal(r.license, 'unknown');
    assert.equal(r.thumb, null);
    assert.equal(r.analysis.columns, 6);
    assert.equal(r.analysis.whitespace, 1);
    assert.equal(r.analysis.density, 'balanced');
    assert.equal(r.provenance.complete, false);
    assert.ok(r.provenance.notes.some(n => /Falta indicar la fuente/.test(n)));
    assert.ok(r.provenance.notes.some(n => /solo se usa su patrón abstracto/.test(n)));
    const ok = vr.sanitizeReference({ title: 'Mi obra', source: 'Archivo propio', license: 'own', url: 'https://example.com/a', thumb: 'data:image/jpeg;base64,AAAA' });
    assert.equal(ok.provenance.complete, true);
    assert.equal(ok.url, 'https://example.com/a');
    assert.ok(ok.thumb);
    assert.equal(ok.origin, 'user');
});

test('la procedencia distingue obra propia, licenciada y solo estudio', () => {
    assert.equal(vr.describeProvenance({ title: 'x', source: 'y', license: 'own' }).complete, true);
    const study = vr.describeProvenance({ title: 'x', source: 'y', license: 'educational' });
    assert.ok(study.notes.some(n => /Solo estudio/.test(n)));
    assert.equal(vr.describeProvenance({ title: 'x', source: 'y', license: 'unknown' }).complete, false);
});

test('matchReferences ordena según el contenido y es determinista', () => {
    const lib = vr.buildLibrary([{ title: 'Mi referencia', source: 's', license: 'own', analysis: vr.analyzeReferenceImage(threeColumns()) }]);
    assert.equal(lib.length, vr.catalogReferences().length + 1);
    const data = vr.matchReferences(analysis({ domain: 'scientific', mode: 'infographic', dataRichness: 0.9 }), lib, { limit: 3 });
    assert.equal(data.length, 3);
    assert.ok(data.every(m => ['cat_data_atlas', 'cat_news_design', 'cat_scientific_journal', 'cat_swiss_grid'].includes(m.ref.id)), data.map(m => m.ref.id).join());
    assert.ok(data[0].why.length > 0);
    const quote = vr.matchReferences(analysis({ domain: 'luxury', quoteRichness: 0.9 }), lib, { limit: 2 });
    assert.ok(quote.some(m => ['cat_quote_pages', 'cat_art_monograph', 'cat_book_classic'].includes(m.ref.id)), quote.map(m => m.ref.id).join());
    const photo = vr.matchReferences(analysis({ domain: 'cultural', visualRichness: 0.9 }), lib, { limit: 3 });
    assert.ok(photo.some(m => m.ref.id === 'cat_photo_documentary' || m.ref.id === 'cat_experimental_cultural'));
    assert.deepEqual(vr.matchReferences(analysis({ domain: 'scientific', dataRichness: 0.9 }), lib).map(m => m.ref.id), vr.matchReferences(analysis({ domain: 'scientific', dataRichness: 0.9 }), lib).map(m => m.ref.id));
    scoreRange(data);
});

function scoreRange(list) { list.forEach(m => assert.ok(m.score >= 0 && m.score <= 100)); }

test('patternsToBias suma etiquetas, neutraliza contradicciones y vota retícula y densidad', () => {
    const cat = vr.catalogReferences().reduce((m, c) => (m[c.id] = c.pattern, m), {});
    const bias = vr.patternsToBias([cat.cat_data_atlas, cat.cat_news_design, cat.cat_scientific_journal]);
    assert.equal(bias.count, 3);
    assert.ok(bias.preferTags.includes('data') && bias.preferTags.includes('dense'));
    assert.ok(bias.avoidTags.includes('giant'));
    assert.equal(bias.density, 'dense');
    const mixed = vr.patternsToBias([{ composeTags: { prefer: ['giant'], avoid: [] } }, { composeTags: { prefer: [], avoid: ['giant'] } }]);
    assert.ok(!mixed.preferTags.includes('giant') || !mixed.avoidTags.includes('giant'), 'no puede estar en ambas listas');
    assert.deepEqual(vr.patternsToBias([]), { preferTags: [], avoidTags: [], gridFamily: null, density: null, count: 0 });
});

test('toDirectorPatterns entrega solo rasgos abstractos y la licencia', () => {
    const out = vr.toDirectorPatterns(vr.catalogReferences().slice(0, 2));
    assert.equal(out.length, 2);
    out.forEach(p => {
        assert.ok(p.id && p.gridFamily && p.density && p.composeTags);
        assert.ok(!('thumb' in p) && !('analysis' in p));
    });
});

test('el Director de Arte usa los patrones: referencias en la propuesta, sesgo, prompt e ids en el DesignSpec', () => {
    const text = 'La arquitectura moderna redefine la ciudad. Madera: 35%\n\nHormigón: 45%\n\nAcero: 20%\n\n1920 — fundación.\n\n1950 — expansión.\n\n1990 — renovación. '.repeat(6);
    const patterns = vr.toDirectorPatterns(vr.catalogReferences().filter(c => ['cat_data_atlas', 'cat_news_design'].includes(c.id)));
    const a = ad.analyzeEditorialContent({ title: 'Ciudad', rawText: text, pageCount: 9, mode: 'magazine', referencePatterns: patterns });
    const proposals = ad.proposeArtDirections(a);
    proposals.forEach(p => {
        assert.deepEqual(p.references.map(r => r.id), patterns.map(x => x.id));
        assert.ok(p.referenceBias.preferTags.includes('data'));
    });
    const without = ad.proposeArtDirections(ad.analyzeEditorialContent({ title: 'Ciudad', rawText: text, pageCount: 9, mode: 'magazine' }));
    assert.deepEqual(without[0].references, []);
    assert.equal(without[0].referenceBias, null);
    assert.match(ad.buildArtDirectionPrompt(a), /Patrones de referencia \(principios abstractos, no copies obras\)/);
    const built = ad.buildDesignSpecFromDirection(a, proposals[0], { pageCount: 9, mode: 'magazine' });
    assert.equal(built.ok, true);
    assert.deepEqual(built.spec.document.referenceIds, patterns.map(x => x.id));
});

test('los patrones cambian la composición: un patrón aireado frente a uno monumental', () => {
    const text = 'La arquitectura moderna redefine la ciudad. «El espacio es el lenguaje de la forma», afirma el arquitecto. '.repeat(10);
    const base = ad.analyzeEditorialContent({ title: 'Ciudad', rawText: text, pageCount: 9, mode: 'magazine' });
    const proposal = ad.proposeArtDirections(base)[0];
    const run = (tags) => comp.composePublication({
        analysis: base,
        proposal: Object.assign({}, proposal, { referenceBias: { preferTags: tags.prefer, avoidTags: tags.avoid, gridFamily: null, density: null, count: 1 } }),
        plan: proposal.pageBehavior,
        seed: 3
    });
    const airy = run({ prefer: ['airy', 'classic', 'type'], avoid: ['giant', 'overlay', 'bold'] });
    const loud = run({ prefer: ['giant', 'overlay', 'bold'], avoid: ['airy', 'classic'] });
    const tagsOf = (res) => res.pages.flatMap(p => comp.ARCHETYPES[p.role].find(v => v.id === p.variantId).tags);
    const count = (list, t) => list.filter(x => x === t).length;
    assert.notEqual(airy.pages.map(p => p.variantId).join(), loud.pages.map(p => p.variantId).join());
    assert.ok(count(tagsOf(loud), 'overlay') + count(tagsOf(loud), 'giant') + count(tagsOf(loud), 'bold') > count(tagsOf(airy), 'overlay') + count(tagsOf(airy), 'giant') + count(tagsOf(airy), 'bold'));
    assert.equal(airy.report.consecutiveRepeats, 0);
    assert.equal(loud.report.consecutiveRepeats, 0);
});
