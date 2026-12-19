const test = require('node:test');
const assert = require('node:assert/strict');
const { CRITERIA, spanAspect, emptyRegions, occupancy, scoreLayout, sizesFor, generateLayout } = require('../js/lib/layoutgen.js');

// Generador pseudoaleatorio determinista
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

const GRID = { colW: 124, fieldH: 108, gap: 18 };
const overlap = (a, b) => a.c < b.c + b.cs && b.c < a.c + a.cs && a.r < b.r + b.rs && b.r < a.r + a.rs;

test('los pesos de los criterios suman 1', () => {
    assert.ok(Math.abs(CRITERIA.reduce((s, c) => s + c.weight, 0) - 1) < 1e-9);
});

test('spanAspect: proporción real de un módulo (incluye los canales)', () => {
    assert.ok(Math.abs(spanAspect({ c: 1, cs: 1, r: 1, rs: 1 }, GRID) - 124 / 108) < 1e-9);
    assert.ok(Math.abs(spanAspect({ c: 1, cs: 2, r: 1, rs: 3 }, GRID) - (2 * 124 + 18) / (3 * 108 + 36)) < 1e-9);
});

test('emptyRegions cuenta las zonas continuas de blanco', () => {
    const occ = (slots, c, r) => occupancy(slots, c, r);
    assert.equal(emptyRegions(occ({ a: { c: 1, cs: 2, r: 1, rs: 2 } }, 4, 4)), 1);
    assert.equal(emptyRegions(occ({ a: { c: 2, cs: 1, r: 1, rs: 3 }, b: { c: 1, cs: 4, r: 2, rs: 1 } }, 4, 3)), 4);
    assert.equal(emptyRegions(occ({ a: { c: 1, cs: 4, r: 1, rs: 3 } }, 4, 3)), 0);
});

test('scoreLayout: devuelve 0–100 y siete criterios entre 0 y 1', () => {
    const s = scoreLayout({ headline: { c: 1, cs: 4, r: 1, rs: 1 }, body1: { c: 1, cs: 2, r: 2, rs: 3 } }, 4, 6, GRID);
    assert.ok(Number.isInteger(s.score) && s.score >= 0 && s.score <= 100);
    assert.equal(s.criteria.length, 7);
    s.criteria.forEach(c => assert.ok(c.value >= 0 && c.value <= 1, c.id));
    assert.deepEqual(scoreLayout({}, 4, 6, GRID).score, 0);
});

test('scoreLayout: una composición ordenada puntúa más que una desordenada', () => {
    const ordered = {
        masthead: { c: 1, cs: 2, r: 1, rs: 1 }, headline: { c: 1, cs: 4, r: 2, rs: 1 }, heroImg: { c: 1, cs: 2, r: 3, rs: 4 },
        deck: { c: 3, cs: 2, r: 3, rs: 1 }, body1: { c: 3, cs: 2, r: 4, rs: 2 }
    };
    const messy = {
        masthead: { c: 4, cs: 1, r: 6, rs: 1 }, headline: { c: 3, cs: 1, r: 5, rs: 1 }, heroImg: { c: 2, cs: 1, r: 2, rs: 1 },
        deck: { c: 1, cs: 1, r: 4, rs: 1 }, body1: { c: 4, cs: 1, r: 1, rs: 2 }
    };
    assert.ok(scoreLayout(ordered, 4, 6, GRID).score > scoreLayout(messy, 4, 6, GRID).score + 15);
});

test('scoreLayout: sin nada de blanco o con demasiado, baja el criterio de blanco', () => {
    const full = { a: { c: 1, cs: 4, r: 1, rs: 6 } };
    const sparse = { a: { c: 1, cs: 1, r: 1, rs: 1 } };
    const good = { a: { c: 1, cs: 3, r: 1, rs: 5 } };
    const w = (s) => scoreLayout(s, 4, 6, GRID).criteria.find(c => c.id === 'blanco').value;
    assert.ok(w(good) > w(full) && w(good) > w(sparse));
});

test('scoreLayout: las imágenes en proporciones simples puntúan más que las raras', () => {
    const p = (slot) => scoreLayout({ heroImg: slot }, 4, 6, GRID).criteria.find(c => c.id === 'proporciones').value;
    const square = p({ c: 1, cs: 2, r: 1, rs: 2 }); // ≈ 1:1
    const odd = p({ c: 1, cs: 4, r: 1, rs: 1 });   // ≈ 5,7:1
    assert.ok(square > odd);
});

test('scoreLayout: el orden de lectura natural puntúa 1; el contrario, 0', () => {
    const read = (slots) => scoreLayout(slots, 4, 6, GRID).criteria.find(c => c.id === 'lectura').value;
    assert.equal(read({ headline: { c: 1, cs: 4, r: 1, rs: 1 }, body1: { c: 1, cs: 2, r: 3, rs: 2 } }), 1);
    assert.equal(read({ headline: { c: 1, cs: 4, r: 5, rs: 1 }, body1: { c: 1, cs: 2, r: 1, rs: 2 } }), 0);
});

test('sizesFor: tamaños dentro de la matriz y razonables para cada módulo', () => {
    for (const [cols, rows] of [[4, 5], [4, 6], [4, 8]]) {
        for (const key of ['masthead', 'headline', 'deck', 'heroImg', 'secondaryImg', 'body1', 'quote', 'colophon']) {
            const sizes = sizesFor(key, cols, rows);
            assert.ok(sizes.length > 0, `${key} ${cols}x${rows}`);
            sizes.forEach(([cs, rs]) => assert.ok(cs >= 1 && cs <= cols && rs >= 1 && rs <= rows));
        }
        assert.ok(sizesFor('headline', cols, rows).every(([cs]) => cs >= 2), 'el titular ocupa al menos dos columnas');
        assert.ok(sizesFor('body1', cols, rows).every(([cs, rs]) => cs >= 2 && rs >= 2), 'el cuerpo no es una tira estrecha');
    }
});

const ALL = ['masthead', 'headline', 'deck', 'heroImg', 'secondaryImg', 'body1', 'quote', 'colophon'];

test('generateLayout: sin solapes, dentro de la matriz y con los módulos obligatorios, en todas las matrices', () => {
    for (const [cols, rows] of [[4, 5], [4, 6], [4, 8]]) {
        for (let seed = 1; seed <= 12; seed++) {
            const r = generateLayout({ cols, rows, grid: GRID, modules: ALL, rng: mulberry32(seed), tries: 60 });
            assert.ok(r, `${cols}x${rows} seed ${seed}`);
            const keys = Object.keys(r.slots);
            assert.ok(keys.includes('headline') && keys.includes('body1'));
            keys.forEach(k => {
                const s = r.slots[k];
                assert.ok(s.c >= 1 && s.c + s.cs - 1 <= cols && s.r >= 1 && s.r + s.rs - 1 <= rows, k);
            });
            for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) assert.ok(!overlap(r.slots[keys[i]], r.slots[keys[j]]), `${keys[i]} / ${keys[j]}`);
            assert.equal(r.score, scoreLayout(r.slots, cols, rows, GRID).score);
        }
    }
});

test('generateLayout es determinista con la misma semilla y varía con otra', () => {
    const run = (seed) => generateLayout({ cols: 4, rows: 6, grid: GRID, modules: ALL, rng: mulberry32(seed), tries: 40 });
    assert.deepEqual(run(7), run(7));
    const seen = new Set([1, 2, 3, 4, 5, 6].map(s => JSON.stringify(run(s).slots)));
    assert.ok(seen.size >= 4, 'hay variedad entre semillas');
});

test('generateLayout: respeta los módulos bloqueados (posición fija) y construye alrededor', () => {
    const fixed = { heroImg: { c: 3, cs: 2, r: 1, rs: 3 } };
    for (let seed = 1; seed <= 10; seed++) {
        const r = generateLayout({ cols: 4, rows: 6, grid: GRID, modules: ALL, fixed, rng: mulberry32(seed), tries: 50 });
        assert.deepEqual(r.slots.heroImg, fixed.heroImg);
        Object.keys(r.slots).filter(k => k !== 'heroImg').forEach(k => assert.ok(!overlap(r.slots[k], fixed.heroImg), k));
    }
});

test('generateLayout: si lo obligatorio no cabe, devuelve null', () => {
    const fixed = { a: { c: 1, cs: 4, r: 1, rs: 6 } };
    assert.equal(generateLayout({ cols: 4, rows: 6, grid: GRID, modules: ['headline', 'body1'], fixed, rng: mulberry32(1), tries: 10 }), null);
});

test('la generación con reglas puntúa claramente más que colocar módulos al azar', () => {
    const rng = mulberry32(99);
    const average = (arr) => arr.reduce((a, b) => a + b, 0) / arr.length;
    // colocación al azar sin reglas: primera posición libre al azar, tamaños al azar
    const naive = [];
    for (let i = 0; i < 30; i++) {
        const slots = {};
        const taken = Array.from({ length: 6 }, () => new Array(4).fill(false));
        ALL.forEach(k => {
            for (let t = 0; t < 30; t++) {
                const cs = 1 + Math.floor(rng() * 3), rs = 1 + Math.floor(rng() * 3);
                const c = 1 + Math.floor(rng() * (4 - cs + 1)), r = 1 + Math.floor(rng() * (6 - rs + 1));
                let free = true;
                for (let y = r; y < r + rs; y++) for (let x = c; x < c + cs; x++) if (taken[y - 1][x - 1]) free = false;
                if (free) { slots[k] = { c, cs, r, rs }; for (let y = r; y < r + rs; y++) for (let x = c; x < c + cs; x++) taken[y - 1][x - 1] = true; break; }
            }
        });
        naive.push(scoreLayout(slots, 4, 6, GRID).score);
    }
    const generated = [];
    for (let seed = 1; seed <= 30; seed++) generated.push(generateLayout({ cols: 4, rows: 6, grid: GRID, modules: ALL, rng: mulberry32(seed), tries: 80 }).score);
    assert.ok(average(generated) > average(naive) + 12, `generadas ${average(generated).toFixed(1)} frente a azar ${average(naive).toFixed(1)}`);
    assert.ok(Math.min(...generated) >= 60, 'ninguna composición generada es mala: ' + Math.min(...generated));
});

test('generateLayout: canHold descarta las ranuras donde no cabe el contenido', () => {
    const canHold = (key, s) => !(key === 'colophon' && s.cs < 2) && !(key === 'masthead' && s.cs < 2);
    for (let seed = 1; seed <= 15; seed++) {
        const r = generateLayout({ cols: 4, rows: 6, grid: GRID, modules: ALL, canHold, rng: mulberry32(seed), tries: 60 });
        if (r.slots.colophon) assert.ok(r.slots.colophon.cs >= 2, 'colofón estrecho');
        if (r.slots.masthead) assert.ok(r.slots.masthead.cs >= 2, 'cabecera estrecha');
    }
});

test('generateLayout: si canHold no admite ninguna ranura para un módulo obligatorio, devuelve null', () => {
    assert.equal(generateLayout({ cols: 4, rows: 6, grid: GRID, modules: ['headline', 'body1'], canHold: (k) => k !== 'body1', rng: mulberry32(1), tries: 10 }), null);
});
