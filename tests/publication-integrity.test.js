const test = require('node:test');
const assert = require('node:assert/strict');
const pi = require('../js/lib/publication-integrity.js');
const ad = require('../js/lib/art-director.js');
const ds = require('../js/lib/design-spec.js');
const project = require('../js/lib/project.js');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const TEXT = ('La arquitectura moderna redefine la ciudad. «El espacio es el lenguaje de la forma», afirma el arquitecto. En 2019 se completó el 42% de las obras. Madera: 35%\n\nHormigón: 45%\n\nAcero: 20%\n\n1920 — fundación.\n\n1950 — expansión.\n\n1990 — renovación. ').repeat(6);
// Los archivos de datos son scripts del navegador: se evalúan en un contexto aislado (igual que project.test.js).
const vctx = vm.createContext({});
const readJs = (f) => fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8');
vm.runInContext(readJs('data/themes.js') + '\n;this.EDITORIAL_THEMES = EDITORIAL_THEMES;', vctx);
vm.runInContext(readJs('data/layouts.js') + '\n;this.LAYOUTS = { PAPER_FORMATS, GRID_FAMILIES, PAPER_TONES };', vctx);
const ctx = {
    paperFormats: Object.keys(vctx.LAYOUTS.PAPER_FORMATS),
    gridFamilies: Object.keys(vctx.LAYOUTS.GRID_FAMILIES),
    themes: Object.keys(vctx.EDITORIAL_THEMES),
    paperTones: Object.keys(vctx.LAYOUTS.PAPER_TONES)
};

function compile(mode, pages) {
    const a = ad.analyzeEditorialContent({ title: 'Arquitectura', rawText: TEXT, pageCount: pages, mode });
    const prop = ad.proposeArtDirections(a)[0];
    const spec = ad.buildDesignSpecFromDirection(a, prop, { pageCount: pages, mode }).spec;
    const c = ds.compileDesignSpecToProjectPatch(spec, ctx);
    assert.equal(c.ok, true, JSON.stringify(c.errors));
    return c.payload;
}
const sanitize = (raw) => project.sanitizeProject(raw, ctx);

test('la huella es estable y cambia al tocar una sola página', () => {
    const doc = compile('magazine', 9);
    const a = pi.fingerprintDocument(doc);
    assert.equal(a.mode, 'magazine');
    assert.equal(a.structure.pageCount, 9);
    assert.equal(pi.fingerprintDocument(JSON.parse(JSON.stringify(doc))).id, a.id);
    const edited = JSON.parse(JSON.stringify(doc));
    edited.magazine.pages[4].overprints = (edited.magazine.pages[4].overprints || []).concat([{ id: 'x', kind: 'sticker' }]);
    const diffs = pi.compareFingerprints(a, pi.fingerprintDocument(edited));
    assert.ok(diffs.some(d => d.where === 'página 5' && /sobreimpresiones/.test(d.what)), JSON.stringify(diffs));
    assert.ok(diffs.every(d => d.where === 'página 5' || d.where === 'página guardada 5'), 'solo señala la página tocada');
});

test('las imágenes en base64 no inflan la huella: cuentan por su longitud', () => {
    assert.equal(pi.canonicalJson('data:image/png;base64,AAAA'), '"data:' + 'data:image/png;base64,AAAA'.length + '"');
    assert.notEqual(pi.canonicalJson({ b: 1, a: 2 }), pi.canonicalJson({ b: 2, a: 1 }));
    assert.equal(pi.canonicalJson({ b: 1, a: 2 }), pi.canonicalJson({ a: 2, b: 1 }));
});

for (const [mode, pages] of [['magazine', 9], ['magazine', 4], ['social', 7], ['editorial', 1]]) {
    test(`ida y vuelta sin pérdida: ${mode} de ${pages} páginas`, () => {
        const doc = compile(mode, pages);
        const r = pi.verifyRoundTrip(doc, sanitize, ctx);
        assert.equal(r.ok, true, r.error);
        assert.deepEqual(r.diffs, [], JSON.stringify(r.diffs));
        assert.equal(r.lossless, true);
        assert.equal(r.stable, true);
        assert.ok(r.bytes > 500);
    });
}

test('detecta la pérdida cuando la validación descarta contenido', () => {
    const doc = compile('magazine', 6);
    const lossy = (raw, c) => {
        const out = sanitize(raw, c);
        out.state = JSON.parse(JSON.stringify(out.state));
        out.state.magazine.pages[2] = null;
        out.state.accentColor = '#123456';
        return out;
    };
    const r = pi.verifyRoundTrip(doc, lossy, ctx);
    assert.equal(r.ok, true);
    assert.equal(r.lossless, false);
    assert.ok(r.diffs.some(d => /sistema/.test(d.where) && /accentColor/.test(d.what)), JSON.stringify(r.diffs));
    assert.ok(r.diffs.some(d => /^página/.test(d.where)), JSON.stringify(r.diffs));
});

test('un proyecto que no se puede reabrir se notifica como error', () => {
    const r = pi.verifyRoundTrip({ cols: 4 }, () => ({ ok: false, warnings: ['Archivo JSON no compatible'] }), ctx);
    assert.equal(r.ok, false);
    assert.match(r.error, /no compatible/);
    const v = pi.summarizeIntegrity(r, pi.planExports({}), null);
    assert.equal(v.ready, false);
    assert.equal(v.errors, 1);
});

test('planExports: revista, redes, fanzine y página simple declaran sus salidas reales', () => {
    const mag = pi.planExports(compile('magazine', 9));
    assert.equal(mag.mode, 'magazine');
    assert.equal(mag.pages, 9);
    const png = mag.outputs.find(o => o.id === 'png');
    assert.equal(png.format, 'zip');
    assert.equal(png.files, 5, 'portada + 3 pliegos + cierre');
    assert.ok(mag.outputs.find(o => o.id === 'json') && mag.outputs.find(o => o.id === 'pdf'));
    assert.ok(mag.warnings.some(w => /caballete/.test(w)), 'avisa de 9 páginas no múltiplo de 4');
    assert.equal(pi.planExports(compile('magazine', 8)).warnings.some(w => /caballete/.test(w)), false);

    const soc = pi.planExports(compile('social', 7));
    assert.equal(soc.mode, 'social');
    const pack = soc.outputs.find(o => o.id === 'png');
    assert.equal(pack.files, 7);
    assert.equal(pack.format, 'zip');
    assert.match(pack.detail, /\d+×\d+ px/);

    const one = pi.planExports(compile('editorial', 1));
    assert.equal(one.outputs.find(o => o.id === 'png').format, 'png');
    assert.equal(one.outputs.find(o => o.id === 'png').files, 1);
});

test('planExports avisa si los metadatos de dirección de arte no cuadran con las páginas', () => {
    const doc = compile('magazine', 6);
    assert.equal(pi.planExports(doc).warnings.filter(w => /dirección de arte/.test(w)).length, 0);
    doc.artDirection = Object.assign({}, doc.artDirection, { pageCount: 12 });
    assert.ok(pi.planExports(doc).warnings.some(w => /dirección de arte registra 12/.test(w)));
});

test('summarizeIntegrity combina ida y vuelta, plan y calidad', () => {
    const doc = compile('magazine', 8);
    const round = pi.verifyRoundTrip(doc, sanitize, ctx);
    const plan = pi.planExports(doc);
    const ok = pi.summarizeIntegrity(round, plan, { score: 94, summary: { errors: 0 } });
    assert.equal(ok.ready, true);
    assert.ok(ok.items.every(i => i.level === 'ok'));
    const bad = pi.summarizeIntegrity(round, plan, { score: 60, summary: { errors: 3 } });
    assert.equal(bad.ready, false);
    assert.ok(bad.items.some(i => i.level === 'warn' && /3 error/.test(i.text)));
});

test('projectEnvelope coincide con el archivo que escribe exportProjectJSON', () => {
    const env = pi.projectEnvelope({ a: 1 }, '2026-01-01');
    assert.deepEqual(Object.keys(env), ['generator', 'version', 'date', 'state']);
    assert.equal(env.version, '3.0');
});

test('toda propuesta, en todos los modos, se guarda y reabre sin pérdida (redes e infografía usan siempre 4×6)', () => {
    for (const mode of ['editorial', 'magazine', 'social', 'zine', 'infographic']) {
        const pages = mode === 'editorial' ? 1 : (mode === 'zine' ? 9 : 6);
        const a = ad.analyzeEditorialContent({ title: 'Arquitectura', rawText: TEXT, pageCount: pages, mode });
        for (const prop of ad.proposeArtDirections(a)) {
            const spec = ad.buildDesignSpecFromDirection(a, prop, { pageCount: pages, mode }).spec;
            const c = ds.compileDesignSpecToProjectPatch(spec, ctx);
            assert.equal(c.ok, true, `${mode}/${prop.schoolId}: ${JSON.stringify(c.errors)}`);
            if (mode === 'social' || mode === 'infographic') assert.equal(c.payload.rows, 6, `${mode}/${prop.schoolId} debe usar 4×6`);
            const r = pi.verifyRoundTrip(c.payload, sanitize, ctx);
            assert.equal(r.ok, true, `${mode}/${prop.schoolId}: ${r.error}`);
            assert.deepEqual(r.diffs, [], `${mode}/${prop.schoolId}: ${JSON.stringify(r.diffs)}`);
            assert.ok(r.stable, `${mode}/${prop.schoolId} inestable`);
        }
    }
});
