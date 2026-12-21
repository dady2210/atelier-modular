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

// ---- Sesión de estudio con una IA externa ------------------------------------------------------------------------------

const studyReply = (patterns, topic = 'Bauhaus') => 'Claro, aquí tienes:\n```json\n' + JSON.stringify({ topic, patterns }, null, 2) + '\n```\nEspero que sirva.';
const goodPattern = (over = {}) => Object.assign({
    name: 'Geometría constructiva', summary: 'Bloques y diagonales organizan la lectura.', tradition: 'Bauhaus', publicationType: 'poster',
    gridFamily: 'constructivist', columns: 3, density: 'dense', whitespace: 0.2, hierarchy: 'single_dominant', photoShare: 0.3, asymmetry: 0.3,
    imageTreatment: 'duotone', paletteTraits: { contrast: 'high', saturation: 'high', mood: 'cálido', accents: 3 }, graphicDevices: ['rules'],
    composeTags: { prefer: ['bold', 'asym'], avoid: ['classic'] }, typographyHint: 'Sans gruesa', rules: ['La forma organiza', 'Tres colores'], confidence: 'medium', caveats: ''
}, over);

test('buildStudyPrompt: pide principios abstractos con los valores permitidos y avisa de honestidad', () => {
    const p = vr.buildStudyPrompt({ topic: 'Bauhaus', publicationType: 'poster', count: 5 });
    assert.match(p, /Tema de estudio: "Bauhaus"/);
    assert.match(p, /Describe 5 PRINCIPIOS/);
    assert.match(p, /no cites obras/i);
    assert.match(p, /confidence/);
    GRIDS.forEach(g => assert.ok(p.includes(g), g));
    assert.ok(vr.buildStudyPrompt({}).includes('Estilo Tipográfico Internacional'), 'tema por defecto');
    assert.match(vr.buildStudyPrompt({ topic: 'x', count: 99 }), /Describe 8 PRINCIPIOS/, 'máximo 8');
    assert.ok(vr.STUDY_TOPICS.length >= 10);
});

test('parseStudyReply: importa principios válidos como referencias pendientes con procedencia', () => {
    const r = vr.parseStudyReply(studyReply([goodPattern(), goodPattern({ name: 'Tipografía como forma' })]));
    assert.equal(r.ok, true);
    assert.equal(r.references.length, 2);
    assert.deepEqual(r.corrections, []);
    const ref = r.references[0];
    assert.equal(ref.study.status, 'pending');
    assert.equal(ref.study.topic, 'Bauhaus');
    assert.equal(ref.license, 'educational');
    assert.equal(ref.origin, 'user');
    assert.match(ref.source, /IA externa/);
    assert.equal(ref.pattern.gridFamily, 'constructivist');
    assert.deepEqual(ref.pattern.composeTags.prefer, ['bold', 'asym']);
    assert.equal(ref.provenance.complete, true);
    assert.equal(ref.summary, 'Bloques y diagonales organizan la lectura.');
    assert.equal(ref.thumb, null, 'no hay imagen');
});

test('parseStudyReply: los valores no permitidos se corrigen y se informan, nunca en silencio', () => {
    const r = vr.parseStudyReply(studyReply([goodPattern({ gridFamily: 'hexagonal', density: 'extrema', columns: 12, whitespace: 5, composeTags: { prefer: ['bold', 'mágico'], avoid: ['classic'] } })]));
    assert.equal(r.ok, true);
    const ref = r.references[0];
    assert.equal(ref.pattern.gridFamily, 'modular');
    assert.equal(ref.pattern.density, 'balanced');
    assert.equal(ref.pattern.columns, 6);
    assert.deepEqual(ref.pattern.composeTags.prefer, ['bold']);
    ['gridFamily', 'density', 'columns', 'whitespace', 'mágico'].forEach(k => assert.ok(r.corrections.some(c => c.includes(k)), k + ': ' + JSON.stringify(r.corrections)));
    assert.equal(ref.study.corrections.length, r.corrections.length, 'las correcciones viajan con la referencia');
});

test('parseStudyReply: acepta array suelto y objeto único, y rechaza lo que no sirve', () => {
    assert.equal(vr.parseStudyReply(JSON.stringify([goodPattern()]), { topic: 'T' }).references.length, 1);
    assert.equal(vr.parseStudyReply(JSON.stringify(goodPattern()), { topic: 'T' }).references.length, 1);
    ['', '   ', 'No puedo ayudar', '{"patterns":[', '{"foo":1}', '{"patterns":[]}', '{"patterns":[{"summary":"sin nombre"}]}'].forEach(bad => {
        const r = vr.parseStudyReply(bad);
        assert.equal(r.ok, false, bad);
        assert.equal(r.references.length, 0);
        assert.ok(r.errors[0].length > 5);
    });
    assert.equal(vr.parseStudyReply(studyReply(Array.from({ length: 20 }, (_, i) => goodPattern({ name: 'P' + i })))).references.length, 8, 'máximo 8');
});

test('parseStudyReply: mismo tema y nombre = mismo id (reimportar reemplaza, no duplica) y se sanea el texto', () => {
    const a = vr.parseStudyReply(studyReply([goodPattern()])).references[0];
    const b = vr.parseStudyReply(studyReply([goodPattern({ summary: 'Otra frase' })])).references[0];
    assert.equal(a.id, b.id);
    assert.notEqual(vr.parseStudyReply(studyReply([goodPattern()], 'Otro tema')).references[0].id, a.id);
    const evil = vr.parseStudyReply(studyReply([goodPattern({ name: '<img src=x onerror=alert(1)>', summary: '\u0000<script>x</script>'.repeat(40), rules: ['<b>a</b>'.repeat(60)] })])).references[0];
    assert.ok(evil.title.length <= 80 && evil.summary.length <= 240);
    assert.ok(evil.pattern.rules.every(r => r.length <= 120));
});

test('solo las referencias de estudio aprobadas influyen: ni coincidencias ni patrones del Director', () => {
    const pending = vr.parseStudyReply(studyReply([goodPattern()])).references[0];
    const approved = vr.setStudyStatus(pending, 'approved');
    assert.equal(approved.study.status, 'approved');
    assert.equal(pending.study.status, 'pending', 'no muta el original');
    assert.equal(vr.isUsableReference(pending), false);
    assert.equal(vr.isUsableReference(approved), true);
    assert.equal(vr.isUsableReference({ origin: 'user', pattern: {} }), true, 'las referencias de imagen no cambian');
    assert.equal(vr.toDirectorPatterns([pending]).length, 0);
    assert.equal(vr.toDirectorPatterns([approved]).length, 1);
    const content = { domain: 'avantgarde', mode: 'magazine', dataRichness: 0.1, visualRichness: 0.9, quoteRichness: 0 };
    const lib = vr.buildLibrary([pending]);
    assert.equal(lib.length, vr.catalogReferences().length + 1, 'aparece en la biblioteca para poder revisarla');
    assert.ok(!vr.matchReferences(content, lib, { limit: 8 }).some(m => m.ref.id === pending.id), 'pendiente: no se sugiere');
});

test('el estado de estudio sobrevive a sanitizeReference y se puede exportar e importar', () => {
    const ref = vr.parseStudyReply(studyReply([goodPattern({ confidence: 'low', caveats: 'No estoy seguro de las fechas' })])).references[0];
    const again = vr.sanitizeReference(JSON.parse(JSON.stringify(vr.setStudyStatus(ref, 'approved'))));
    assert.equal(again.study.status, 'approved');
    assert.equal(again.study.confidence, 'low');
    assert.equal(again.study.caveats, 'No estoy seguro de las fechas');
    assert.equal(again.summary, ref.summary);
    const bad = vr.sanitizeReference(Object.assign({}, JSON.parse(JSON.stringify(ref)), { study: { status: 'hacked', confidence: 'maxima', corrections: ['x'.repeat(500)] } }));
    assert.equal(bad.study.status, 'pending', 'un estado desconocido cae a pendiente');
    assert.equal(bad.study.confidence, 'medium');
    assert.ok(bad.study.corrections[0].length <= 120);
    assert.equal(vr.sanitizeReference({ title: 'Con imagen', analysis: {} }).study, undefined, 'las referencias normales no tienen estudio');
});

test('una referencia de estudio aprobada llega al Director de Arte', () => {
    const approved = vr.setStudyStatus(vr.parseStudyReply(studyReply([goodPattern({ gridFamily: 'brutalist', density: 'dense' })])).references[0], 'approved');
    const patterns = vr.toDirectorPatterns([approved]);
    assert.equal(patterns[0].gridFamily, 'brutalist');
    const a = ad.analyzeEditorialContent({ title: 'Prueba', rawText: 'Un texto de prueba.\n\nOtro párrafo.', pageCount: 6, mode: 'magazine', referencePatterns: patterns });
    assert.equal(a.referencePatterns.length, 1);
    assert.ok(ad.buildArtDirectionPrompt(a, { pageCount: 6, mode: 'magazine' }).includes(approved.pattern.name), 'el prompt de Dirección de Arte cita el patrón aprobado');
});
