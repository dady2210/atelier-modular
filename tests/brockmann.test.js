const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { BROCKMANN_SCALE, BROCKMANN_MATRICES, scaleSizes, snapToScale, recommendedBaselineStep, deriveBrockmannGrid, lineMeasureChars } = require('../js/lib/brockmann.js');
const { computeTemplateSlots, sanitizeProject } = require('../js/lib/project.js');

test('la serie de cuerpos es ascendente, sin repetidos', () => {
    for (let i = 1; i < BROCKMANN_SCALE.length; i++) assert.ok(BROCKMANN_SCALE[i] > BROCKMANN_SCALE[i - 1]);
});

test('scaleSizes devuelve la serie entre dos límites, de mayor a menor', () => {
    assert.deepEqual(scaleSizes(8, 12), [12, 11, 10, 9, 8]);
    assert.deepEqual(scaleSizes(10.5, 52), [48, 36, 28, 24, 20, 18, 16, 14, 12, 11]);
    assert.deepEqual(scaleSizes(7.5, 9.5), [9, 8]);
    assert.deepEqual(scaleSizes(100, 200), []);
});

test('snapToScale baja o sube al valor de la serie más cercano', () => {
    assert.equal(snapToScale(10.5), 10);
    assert.equal(snapToScale(13.9), 12);
    assert.equal(snapToScale(14), 14);
    assert.equal(snapToScale(10.5, 'up'), 11);
    assert.equal(snapToScale(3), 6);
    assert.equal(snapToScale(500), 72);
    assert.equal(snapToScale(500, 'up'), 72);
});

test('recommendedBaselineStep: ~1,35× el cuerpo, entre los pasos habituales', () => {
    assert.equal(recommendedBaselineStep(10.5), 14);
    assert.equal(recommendedBaselineStep(7.5), 10);
    assert.equal(recommendedBaselineStep(12), 16);
    assert.equal(recommendedBaselineStep(40), 20);
});

test('deriveBrockmannGrid: cada campo mide un número entero de líneas y el canal es una línea', () => {
    for (const [cols, rows] of BROCKMANN_MATRICES) {
        for (const step of [10, 12, 14, 16, 18]) {
            const g = deriveBrockmannGrid({ sheetW: 595, sheetH: 842, step, cols, rows, margin: 22 });
            assert.equal(g.gap, step, 'canal = una línea');
            assert.ok(Number.isInteger(g.linesPerField) && g.linesPerField >= 1);
            assert.equal(g.fieldH, g.linesPerField * step);
            assert.equal(g.contentH, rows * g.fieldH + (rows - 1) * g.gap);
            assert.ok(Math.abs(g.top + g.contentH + g.bottom - 842) < 1e-9, 'los márgenes y el área suman la hoja');
            assert.equal(g.top % step, 0, 'el margen superior es múltiplo de la línea base');
            assert.ok(g.bottom >= 22 - 1e-9, 'el margen inferior no es menor que el pedido');
            assert.ok(g.bottom - 22 < rows * step + 1e-9, 'el campo es el mayor que cabe: no sobra una línea más por campo');
            assert.ok(g.colW > 0);
        }
    }
});

test('deriveBrockmannGrid: el área de campos crece con la hoja y se adapta a páginas pequeñas (A7)', () => {
    const a4 = deriveBrockmannGrid({ sheetW: 595, sheetH: 842, step: 14, cols: 4, rows: 6, margin: 22 });
    const a3 = deriveBrockmannGrid({ sheetW: 842, sheetH: 1191, step: 14, cols: 4, rows: 6, margin: 22 });
    const a7 = deriveBrockmannGrid({ sheetW: 210, sheetH: 298, step: 10, cols: 4, rows: 6, margin: 12 });
    assert.ok(a3.linesPerField > a4.linesPerField);
    assert.ok(a7.linesPerField >= 1 && a7.top + a7.contentH + a7.bottom === 298);
});

test('deriveBrockmannGrid: con una hoja diminuta no falla (mínimo una línea por campo)', () => {
    const g = deriveBrockmannGrid({ sheetW: 100, sheetH: 100, step: 20, cols: 4, rows: 8, margin: 10 });
    assert.equal(g.linesPerField, 1);
});

test('lineMeasureChars: caracteres por línea según el cuerpo', () => {
    assert.equal(lineMeasureChars(300, 10), 60);
    assert.equal(lineMeasureChars(300, 0), 0);
});

test('computeTemplateSlots con plantillas nativas no reescala y espeja sobre las columnas reales', () => {
    const base = { headline: { c: 1, cs: 3, r: 1, rs: 2 }, body1: { c: 3, cs: 2, r: 3, rs: 4 } };
    const plain = computeTemplateSlots(base, { cols: 4, rows: 8, mirror: false, native: true });
    assert.deepEqual(plain, base);
    const mirrored = computeTemplateSlots(base, { cols: 4, rows: 8, mirror: true, native: true });
    assert.deepEqual(mirrored.headline, { c: 2, cs: 3, r: 1, rs: 2 });
    assert.deepEqual(mirrored.body1, { c: 1, cs: 2, r: 3, rs: 4 });
});

test('las matrices de Brockmann se aceptan al validar un proyecto, y otras no', () => {
    const ctx = { paperFormats: ['a4'], gridFamilies: ['modular', 'brockmann'], themes: ['architecture'], paperTones: ['white'] };
    for (const [c, r] of BROCKMANN_MATRICES) assert.equal(sanitizeProject({ cols: c, rows: r, gridFamily: 'brockmann' }, ctx).state.cols, c);
    assert.equal(sanitizeProject({ cols: 5, rows: 5, gap: 4 }, ctx).state.cols, undefined);
});

test('familia y plantillas de Brockmann: nativas, dentro de su matriz y sin superposiciones', () => {
    const sandbox = vm.createContext({});
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js/data/layouts.js'), 'utf8') + '\n;this.OUT = { GRID_FAMILIES, BROCKMANN_TEMPLATES };', sandbox);
    const { GRID_FAMILIES, BROCKMANN_TEMPLATES } = JSON.parse(JSON.stringify(sandbox.OUT));
    assert.ok(GRID_FAMILIES.brockmann);
    assert.deepEqual(Object.keys(BROCKMANN_TEMPLATES).sort(), BROCKMANN_MATRICES.map(([c, r]) => c + 'x' + r).sort());
    const overlap = (a, b) => a.c < b.c + b.cs && b.c < a.c + a.cs && a.r < b.r + b.rs && b.r < a.r + a.rs;
    for (const [key, list] of Object.entries(BROCKMANN_TEMPLATES)) {
        const [cols, rows] = key.split('x').map(Number);
        assert.ok(list.length >= 2, key);
        for (const t of list) {
            assert.equal(t.native, true);
            const keys = Object.keys(t.slots);
            assert.ok(keys.includes('headline') && keys.includes('body1'), `${key}/${t.name}: lleva titular y cuerpo`);
            keys.forEach(k => {
                const s = t.slots[k];
                assert.ok(s.c >= 1 && s.c + s.cs - 1 <= cols && s.r >= 1 && s.r + s.rs - 1 <= rows, `${key}/${t.name}/${k} fuera de la matriz`);
            });
            for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) assert.ok(!overlap(t.slots[keys[i]], t.slots[keys[j]]), `${key}/${t.name}: ${keys[i]} pisa a ${keys[j]}`);
            const used = keys.reduce((n, k) => n + t.slots[k].cs * t.slots[k].rs, 0);
            assert.ok(used < cols * rows, `${key}/${t.name}: debe dejar campos vacíos (el blanco es parte del diseño)`);
        }
    }
});
