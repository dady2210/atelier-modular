const test = require('node:test');
const assert = require('node:assert/strict');
const {
    MAGAZINE_MIN_PAGES, MAGAZINE_MAX_PAGES, MAGAZINE_PAGE_COUNTS, MAGAZINE_PRESET_COUNTS,
    normalizeMagazineCount, magazinePageRole, magazineSpreads, saddleStitchSheets, planMagazineTexts
} = require('../js/lib/magazine.js');

test('normalizeMagazineCount admite cualquier entero entre 2 y 16 páginas', () => {
    assert.equal(MAGAZINE_MIN_PAGES, 2);
    assert.equal(MAGAZINE_MAX_PAGES, 16);
    assert.deepEqual(MAGAZINE_PAGE_COUNTS, [4, 8, 12]);
    assert.ok(MAGAZINE_PRESET_COUNTS.includes(9));
    for (const n of [2, 3, 4, 6, 8, 9, 12, 16]) {
        assert.equal(normalizeMagazineCount(n), n);
    }
    assert.equal(normalizeMagazineCount(1), 4);
    assert.equal(normalizeMagazineCount(17), 4);
    assert.equal(normalizeMagazineCount(0), 4);
    assert.equal(normalizeMagazineCount(5.5), 4);
});

test('magazinePageRole distingue portada, interiores y contraportada', () => {
    assert.equal(magazinePageRole(0, 8), 'cover');
    assert.equal(magazinePageRole(3, 8), 'inner');
    assert.equal(magazinePageRole(7, 8), 'back');
});

test('magazineSpreads agrupa portada sola, interiores de 2 en 2 y contraportada sola', () => {
    assert.deepEqual(magazineSpreads(4), [
        { index: 0, label: 'Portada (1)', left: null, right: 0 },
        { index: 1, label: '2–3', left: 1, right: 2 },
        { index: 2, label: 'Contraportada (4)', left: null, right: 3 }
    ]);
    const s12 = magazineSpreads(12);
    assert.equal(s12.length, 7);
    assert.equal(s12[0].right, 0);
    assert.equal(s12[5].left, 9);
    assert.equal(s12[5].right, 10);
    assert.equal(s12[6].right, 11);

    // Extensión impar (9 páginas): portada sola + 4 pliegos completos incluyendo [8–9 (Cierre)]
    const s9 = magazineSpreads(9);
    assert.equal(s9.length, 5);
    assert.equal(s9[0].right, 0);
    assert.equal(s9[4].left, 7);
    assert.equal(s9[4].right, 8);
    assert.match(s9[4].label, /Cierre/);
    const seen9 = s9.flatMap(s => [s.left, s.right]).filter(x => x !== null).sort((a, b) => a - b);
    assert.deepEqual(seen9, [0, 1, 2, 3, 4, 5, 6, 7, 8]);
});

test('saddleStitchSheets impone pliegos a caballete con cortesías null si N no es múltiplo de 4', () => {
    for (const n of MAGAZINE_PAGE_COUNTS) {
        const sheets = saddleStitchSheets(n);
        assert.equal(sheets.length, n / 2);
        const seen = [];
        for (const s of sheets) {
            assert.equal(s.left + s.right, n - 1, `par ${s.left}|${s.right} en ${n} pág.`);
            seen.push(s.left, s.right);
        }
        assert.deepEqual(seen.sort((a, b) => a - b), Array.from({ length: n }, (_, i) => i));
    }
    assert.deepEqual(saddleStitchSheets(8).map(s => [s.left + 1, s.right + 1]), [[8, 1], [2, 7], [6, 3], [4, 5]]);

    // 9 páginas → impuesto en 12 (3 hojas físicas = 6 caras) con 3 cortesías en blanco (null)
    const sh9 = saddleStitchSheets(9);
    assert.equal(sh9.length, 6);
    const flat9 = sh9.flatMap(s => [s.left, s.right]);
    assert.equal(flat9.filter(x => x === null).length, 3);
    assert.deepEqual(flat9.filter(x => x !== null).sort((a, b) => a - b), [0, 1, 2, 3, 4, 5, 6, 7, 8]);
});

test('planMagazineTexts genera N páginas con foliación PÁG. 01..NN y roles', () => {
    const theme = {
        mastheads: [{ pub: 'Revista', issue: 'N1', date: '2026', price: '10€' }],
        headlines: ['H1', 'H2'],
        decks: ['D1'],
        quotes: [{ text: 'Q1', author: 'A1' }],
        colophons: [{ title: 'C1', text: 'Colofón' }],
        bodySentences: ['S1.', 'S2.', 'S3.']
    };
    const pages = planMagazineTexts(theme, 8, () => 0);
    assert.equal(pages.length, 8);
    assert.equal(pages[0].deck.kicker, 'PORTADA · PÁG. 01');
    assert.equal(pages[3].deck.kicker, 'PÁG. 04 / 08');
    assert.equal(pages[7].deck.kicker, 'CONTRAPORTADA · PÁG. 08');
    assert.equal(pages[4].masthead.meta, 'PÁG. 05 / 08');
});
