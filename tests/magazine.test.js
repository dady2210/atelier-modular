const test = require('node:test');
const assert = require('node:assert/strict');
const {
    MAGAZINE_PAGE_COUNTS, normalizeMagazineCount, magazinePageRole,
    magazineSpreads, saddleStitchSheets, planMagazineTexts
} = require('../js/lib/magazine.js');

test('normalizeMagazineCount solo admite 4, 8 y 12 páginas', () => {
    assert.deepEqual(MAGAZINE_PAGE_COUNTS, [4, 8, 12]);
    assert.equal(normalizeMagazineCount(4), 4);
    assert.equal(normalizeMagazineCount(8), 8);
    assert.equal(normalizeMagazineCount(12), 12);
    assert.equal(normalizeMagazineCount(6), 4);
    assert.equal(normalizeMagazineCount(0), 4);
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
});

test('saddleStitchSheets impone pliegos a caballete sin repetir ni omitir páginas y sumando N-1', () => {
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
