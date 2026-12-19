const test = require('node:test');
const assert = require('node:assert/strict');
const { lineMeasureOf, analyzeBlock } = require('../js/lib/quality.js');

const line = (col, y, lens) => ({ col, y, words: lens.map((len, i) => ({ x1: i * 10, x2: i * 10 + 8, len, cont: false })) });

test('lineMeasureOf: mediana de caracteres por línea sin contar la última de cada columna', () => {
    // 4 palabras de 5 + 3 espacios = 23 caracteres por línea; la última línea (corta) no cuenta
    const col = [line(0, 0, [5, 5, 5, 5]), line(0, 10, [5, 5, 5, 5]), line(0, 20, [5, 5, 5, 5]), line(0, 30, [2])];
    assert.deepEqual(lineMeasureOf([col]), { median: 23, count: 3 });
});

test('lineMeasureOf: con pocas líneas no se puede medir', () => {
    assert.equal(lineMeasureOf([[line(0, 0, [5, 5]), line(0, 10, [5, 5]), line(0, 20, [3])]]), null);
    assert.equal(lineMeasureOf([]), null);
});

test('lineMeasureOf: varias columnas; la mediana ignora una línea extrema', () => {
    const c0 = [line(0, 0, [8, 8, 8, 8, 8, 8, 8, 8]), line(0, 10, [4, 4, 4, 4, 4, 4]), line(0, 20, [4, 4, 4, 4, 4, 4]), line(0, 30, [4])];
    const c1 = [line(1, 0, [4, 4, 4, 4, 4, 4]), line(1, 10, [4, 4, 4, 4, 4, 4]), line(1, 20, [4])];
    const m = lineMeasureOf([c0, c1]);
    assert.equal(m.count, 5);
    assert.equal(m.median, 4 * 6 + 5);
});

test('analyzeBlock incluye la medida de línea', () => {
    const lines = [line(0, 0, [5, 5, 5, 5]), line(0, 10, [5, 5, 5, 5]), line(0, 20, [5, 5, 5, 5]), line(0, 30, [5, 5, 5, 5]), line(0, 40, [2])];
    const r = analyzeBlock(lines, { em: 10 });
    assert.equal(r.measure.median, 23);
    assert.equal(analyzeBlock([], {}).measure, null);
});
