const test = require('node:test');
const assert = require('node:assert/strict');
const { groupLines, analyzeBlock, misalignedBaselines, baselineShift } = require('../js/lib/quality.js');

// words: [[x1, x2, cont?], …]
const line = (col, y, words) => ({ col, y, words: words.map(([x1, x2, cont = false]) => ({ x1, x2, len: Math.max(1, Math.round((x2 - x1) / 5)), cont })) });
const full = (col, y) => line(col, y, [[0, 40], [48, 90], [98, 150], [158, 200]]);
const analyze = (lines, o = {}) => analyzeBlock(lines, { em: 10, ...o });

test('groupLines agrupa fragmentos en líneas, tolera pequeñas diferencias y separa columnas', () => {
    const frags = [
        { x1: 0, x2: 20, top: 100, len: 4 }, { x1: 25, x2: 50, top: 100.4, len: 5 },
        { x1: 0, x2: 30, top: 112, len: 6 },
        { x1: 210, x2: 240, top: 100, len: 6 }, { x1: 245, x2: 270, top: 111.8, len: 5 }
    ];
    const lines = groupLines(frags, x => (x >= 200 ? 1 : 0), 3);
    assert.equal(lines.length, 4);
    assert.deepEqual(lines.map(l => [l.col, l.words.length]), [[0, 2], [0, 1], [1, 1], [1, 1]]);
    assert.ok(lines[0].words[0].x1 < lines[0].words[1].x1, 'palabras ordenadas por x');
});

test('un bloque normal no produce ningún aviso', () => {
    const lines = [full(0, 0), full(0, 12), full(0, 24), line(0, 36, [[0, 60], [68, 120]])];
    // huecos distintos en cada línea → sin ríos
    lines[1] = line(0, 12, [[0, 55], [63, 100], [108, 150], [158, 200]]);
    lines[2] = line(0, 24, [[0, 30], [38, 95], [103, 140], [148, 200]]);
    const r = analyze(lines);
    assert.deepEqual([r.orphans, r.widows, r.looseLast, r.rivers.length, r.ladders.length], [0, 0, 0, 0, 0]);
    assert.equal(r.lines, 4);
});

test('bloque vacío o de una línea no da avisos', () => {
    assert.equal(analyze([]).lines, 0);
    const r = analyze([line(0, 0, [[0, 30]])]);
    assert.deepEqual([r.orphans, r.widows, r.looseLast], [0, 0, 0]);
});

test('palabra suelta: última línea de una sola palabra, mucho más corta que el resto', () => {
    const r = analyze([full(0, 0), full(0, 12), line(0, 24, [[0, 25]])]);
    assert.equal(r.looseLast, 1);
    // una sola palabra larga no se considera suelta
    assert.equal(analyze([full(0, 0), full(0, 12), line(0, 24, [[0, 150]])]).looseLast, 0);
    // dos palabras tampoco
    assert.equal(analyze([full(0, 0), full(0, 12), line(0, 24, [[0, 25], [33, 60]])]).looseLast, 0);
});

test('huérfana: la primera línea del bloque queda sola al pie de la primera columna', () => {
    const r = analyze([full(0, 100), full(1, 0), full(1, 12), full(1, 24)]);
    assert.equal(r.orphans, 1);
    assert.equal(r.widows, 0);
});

test('viuda: la última línea del bloque queda sola al inicio de la última columna', () => {
    const r = analyze([full(0, 0), full(0, 12), full(0, 24), line(1, 0, [[300, 340], [348, 380]])]);
    assert.equal(r.widows, 1);
    assert.equal(r.orphans, 0);
});

test('con una sola columna no hay huérfanas ni viudas de columna', () => {
    const r = analyze([full(0, 0), full(0, 12)]);
    assert.deepEqual([r.orphans, r.widows], [0, 0]);
});

test('escalera de guiones: 3 o más líneas seguidas terminadas en guion', () => {
    const hy = (y) => line(0, y, [[0, 40], [48, 90], [98, 150, true]]);
    const three = analyze([full(0, 0), hy(12), hy(24), hy(36), full(0, 48)]);
    assert.equal(three.ladders.length, 1);
    assert.equal(three.ladders[0].len, 3);
    assert.equal(three.maxHyphenRun, 3);
    const two = analyze([full(0, 0), hy(12), hy(24), full(0, 36)]);
    assert.equal(two.ladders.length, 0);
    assert.equal(two.maxHyphenRun, 2);
});

test('una escalera larga cuenta una sola vez', () => {
    const hy = (y) => line(0, y, [[0, 40], [48, 90, true]]);
    const r = analyze([hy(0), hy(12), hy(24), hy(36), hy(48), full(0, 60)]);
    assert.equal(r.ladders.length, 1);
    assert.equal(r.ladders[0].len, 5);
});

test('río: 4 líneas con huecos anchos alineados', () => {
    // hueco de ~6 px (0,6 em) siempre cerca de x=100
    const rows = [0, 12, 24, 36].map((y, i) => line(0, y, [[0, 100 + i], [106 + i, 200]]));
    const r = analyze(rows);
    assert.equal(r.rivers.length, 1);
    assert.equal(r.rivers[0].len, 4);
    assert.deepEqual([r.rivers[0].from, r.rivers[0].to], [0, 3]);
});

test('río: 3 líneas con huecos normales (0,3 em) no son río, 5 sí', () => {
    const narrow = (y, i) => line(0, y, [[0, 100 + i * 0.5], [103 + i * 0.5, 200]]); // hueco de 3 px
    assert.equal(analyze([0, 1, 2].map((i) => narrow(i * 12, i))).rivers.length, 0);
    assert.equal(analyze([0, 1, 2, 3, 4].map((i) => narrow(i * 12, i))).rivers.length, 1);
});

test('huecos que no se alinean no forman río', () => {
    const rows = [
        line(0, 0, [[0, 60], [66, 200]]),
        line(0, 12, [[0, 100], [106, 200]]),
        line(0, 24, [[0, 140], [146, 200]]),
        line(0, 36, [[0, 80], [86, 200]])
    ];
    assert.equal(analyze(rows).rivers.length, 0);
});

test('los ríos se buscan dentro de cada columna, no entre columnas', () => {
    const a = [0, 12].map(y => line(0, y, [[0, 100], [106, 200]]));
    const b = [0, 12].map(y => line(1, y, [[0, 100], [106, 200]]));
    assert.equal(analyze([...a, ...b]).rivers.length, 0, '2+2 líneas no deben encadenarse');
});

test('un hueco muy estrecho (unión sin espacio) se ignora', () => {
    const rows = [0, 12, 24, 36, 48].map(y => line(0, y, [[0, 100], [101, 200]]));
    assert.equal(analyze(rows).rivers.length, 0);
});

test('misalignedBaselines cuenta las líneas fuera de la rejilla', () => {
    const origin = 22, step = 18;
    const on = [22, 40, 58, 76, 94];
    assert.deepEqual(misalignedBaselines(on, step, origin), { total: 5, off: 0, maxDev: 0 });
    const r = misalignedBaselines([22, 40.4, 58, 70, 94], step, origin, 1);
    assert.equal(r.off, 1);
    assert.ok(Math.abs(r.maxDev - 6) < 1e-9);
});

test('misalignedBaselines trata la desviación por ambos lados de la línea', () => {
    assert.equal(misalignedBaselines([39.6, 40.4, 57.2], 18, 22, 1).off, 0);
    assert.equal(misalignedBaselines([-14], 18, 22, 1).off, 0, 'valores por encima del origen también');
});

test('baselineShift lleva una línea base a la siguiente línea de la rejilla', () => {
    for (const [base, step, origin] of [[30, 18, 22], [22, 18, 22], [43.2, 12, 22], [10, 9, 22], [999.7, 14, 22]]) {
        const s = baselineShift(base, step, origin);
        assert.ok(s >= 0 && s < step, `desplazamiento en [0, paso): ${s}`);
        assert.equal(misalignedBaselines([base + s], step, origin, 1e-6).off, 0, `${base}/${step}`);
    }
    assert.equal(baselineShift(40, 18, 22), 0, 'ya alineada: sin desplazamiento');
});

test('la detección de texto visible distingue a, d, 0 y guiones de puntuación sin confundir escapes', () => {
    const visibleRe = /[^\s\u00a0\u00ad]/;
    assert.equal(visibleRe.test(''), false);
    assert.equal(visibleRe.test(' \t\n\u00a0\u00ad'), false);
    for (const ch of ['a', 'd', '0', 'A', '—']) assert.equal(visibleRe.test(ch), true, `caracter ${ch} debe medirse`);
    const wordRe = /[^\s\u00a0]+/g;
    assert.deepEqual(Array.from('uno\u00a0dos a d'.matchAll(wordRe), m => m[0]), ['uno', 'dos', 'a', 'd']);
});
