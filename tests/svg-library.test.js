'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const svgLib = require('../js/lib/svg-library.js');

test('svg-library: catálogo offline completo con 9 categorías y 180 IDs únicos', () => {
    assert.equal(svgLib.SVG_CATEGORIES.length, 9);
    assert.ok(svgLib.SVG_ICON_CATALOG.length >= 160);
    assert.equal(svgLib.SVG_ICON_CATALOG.length, 180);

    const ids = new Set();
    const catCounts = new Map();
    for (const item of svgLib.SVG_ICON_CATALOG) {
        assert.ok(item.id && !ids.has(item.id), `ID duplicado o vacío: ${item.id}`);
        ids.add(item.id);
        assert.ok(item.cat && svgLib.SVG_CATEGORIES.some(c => c.id === item.cat));
        assert.ok(Array.isArray(item.keywords) && item.keywords.length >= 2);
        assert.ok(typeof item.body === 'string' && item.body.length > 10);
        catCounts.set(item.cat, (catCounts.get(item.cat) || 0) + 1);
    }
    for (const c of svgLib.SVG_CATEGORIES) {
        assert.equal(catCounts.get(c.id), 20, `categoría ${c.id} debe tener 20 pictogramas`);
    }
});

test('svg-library: emparejamiento por palabras clave en español e inglés y búsqueda', () => {
    const jag = svgLib.matchSvgIcon('yaguareté en la selva');
    assert.equal(jag.id, 'fauna-paw');

    const condor = svgLib.matchSvgIcon('cóndor andino');
    assert.equal(condor.id, 'fauna-bird');

    const reactor = svgLib.matchSvgIcon('reactor nuclear fukushima');
    assert.equal(reactor.id, 'sci-atom');

    const rain = svgLib.matchSvgIcon('precipitación y lluvia');
    assert.equal(rain.id, 'cli-rain');

    const results = svgLib.searchSvgCatalog('sol', { category: 'clima' });
    assert.ok(results.length >= 1);
    assert.ok(results.every(r => r.cat === 'clima'));
});

test('svg-library: sanitizador estricto elimina scripts, foreignObject, on* y URLs peligrosas', () => {
    const dirty = `<svg viewBox="0 0 24 24" onload="alert(1)">
        <script>alert('xss')</script>
        <foreignObject width="20" height="20"><div>hack</div></foreignObject>
        <path d="M2 2L22 22" onclick="evil()" stroke="#111" fill="none"/>
        <circle cx="12" cy="12" r="5" fill="url(https://evil.test/x.svg)"/>
        <a href="javascript:alert(1)"><rect x="1" y="1" width="4" height="4" fill="#000"/></a>
    </svg>`;
    const res = svgLib.sanitizeSvgMarkup(dirty);
    assert.equal(res.ok, true);
    assert.equal(res.viewBox, '0 0 24 24');
    assert.equal(/<script/i.test(res.svg), false);
    assert.equal(/foreignObject/i.test(res.svg), false);
    assert.equal(/onload|onclick|javascript:|https:\/\/evil/i.test(res.svg), false);
    assert.match(res.inner, /<path /);
    assert.match(res.inner, /<circle /);

    const onlyScript = svgLib.sanitizeSvgMarkup('<svg><script>alert(1)</script></svg>');
    assert.equal(onlyScript.ok, false);
});

test('svg-library: renderSvgIconSnippet resuelve currentColor a hex explícito', () => {
    const out = svgLib.renderSvgIconSnippet('fauna-paw', { size: 32, color: '#e11d48' });
    assert.match(out, /^<svg /);
    assert.equal(out.includes('currentColor'), false);
    assert.match(out, /#e11d48/);
    assert.match(out, /width="32\.0"/);
});

test('svg-library: helpers de URL y parseo de Iconify', () => {
    const searchUrl = svgLib.iconifySearchUrl('solar energy', 20);
    assert.match(searchUrl, /^https:\/\/api\.iconify\.design\/search\?query=solar%20energy&limit=20/);

    assert.equal(svgLib.isValidIconifyId('lucide:bird'), true);
    assert.equal(svgLib.isValidIconifyId('../evil:icon'), false);
    assert.equal(svgLib.iconifySvgUrl('lucide:bird'), 'https://api.iconify.design/lucide/bird.svg?width=64&height=64');
    assert.equal(svgLib.iconifySvgUrl('javascript:alert(1)'), null);

    const parsed = svgLib.parseIconifySearchResponse({ icons: ['lucide:bird', 'bad_id', 'tabler:music'] });
    assert.equal(parsed.length, 2);
    assert.equal(parsed[0].prefix, 'lucide');
    assert.equal(parsed[1].name, 'music');
});
