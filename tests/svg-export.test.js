'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
    svgEscape,
    buildSvgHeader,
    svgRectNode,
    svgTextNode,
    extractNestedSvgGroup
} = require('../js/lib/svg-export.js');
const {
    relativeLuminanceRgb,
    compositeRgbaOver,
    contrastRatioRgb,
    wcagMinRatio,
    buildGoogleFontUrls
} = require('../js/lib/pdf-utils.js');

test('svg-export: helpers generan XML válido y escapan caracteres especiales', () => {
    assert.equal(svgEscape('<a & "b">'), '&lt;a &amp; &quot;b&quot;&gt;');
    const hdr = buildSvgHeader(595.28, 841.89, { wMm: 210, hMm: 297, title: 'Hoja <1>' });
    assert.match(hdr, /viewBox="0 0 595\.28 841\.89"/);
    assert.match(hdr, /width="210mm" height="297mm"/);
    assert.match(hdr, /<title>Hoja &lt;1&gt;<\/title>/);

    const rect = svgRectNode({ x: 10, y: 20, w: 100, h: 50, rx: 4, fill: { r: 245, g: 158, b: 11, a: 0.5 }, stroke: '#000', strokeWidth: 2 });
    assert.match(rect, /fill="#f59e0b" fill-opacity="0\.5"/);
    assert.match(rect, /rx="4" ry="4"/);

    const txt = svgTextNode('Diseño & Forma', { x: 12, y: 30, fontFamily: 'Inter', fontSize: 14, fontWeight: 700, fill: '#18181b', textDecoration: 'underline' });
    assert.match(txt, /font-weight="700"/);
    assert.match(txt, /text-decoration="underline"/);
    assert.match(txt, />Diseño &amp; Forma<\/text>/);
});

test('svg-export: extractNestedSvgGroup conserva vectores y elimina scripts', () => {
    const nested = extractNestedSvgGroup('<svg viewBox="0 0 100 50"><script>alert(1)</script><rect x="0" y="0" width="80" height="40" fill="#f59e0b"/></svg>', { x: 10, y: 20, w: 200, h: 100 });
    assert.match(nested, /^<g transform="translate\(10 20\) scale\(2\)">/);
    assert.match(nested, /<rect /);
    assert.equal(nested.includes('<script>'), false);
});

test('pdf-utils: contraste WCAG 2.2, composición rgba y URLs de Google Fonts', () => {
    assert.ok(Math.abs(relativeLuminanceRgb({ r: 255, g: 255, b: 255 }) - 1) < 1e-6);
    assert.ok(Math.abs(contrastRatioRgb('#000000', '#ffffff') - 21) < 0.05);
    assert.ok(contrastRatioRgb('#e4e4e7', '#ffffff') < 1.5);
    assert.equal(wcagMinRatio(12, 400), 4.5);
    assert.equal(wcagMinRatio(18, 400), 3.0);
    assert.equal(wcagMinRatio(14, 700), 3.0);

    const blended = compositeRgbaOver({ r: 0, g: 0, b: 0, a: 0.5 }, { r: 255, g: 255, b: 255, a: 1 });
    assert.equal(blended.r, 128);

    const urls = buildGoogleFontUrls('playfair-display', 700, 'italic');
    assert.ok(urls.length >= 2);
    assert.match(urls[0], /@fontsource\/playfair-display@5\/files\/playfair-display-latin-700-italic\.woff$/);
});

test('pwa: manifest.webmanifest, iconos y precache de sw.js existen sin archivos rotos', () => {
    const root = path.resolve(__dirname, '..');
    const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8'));
    assert.equal(manifest.display, 'standalone');
    assert.equal(manifest.start_url, './Grilla.html');
    for (const ic of manifest.icons) {
        const p = path.join(root, ic.src);
        assert.ok(fs.existsSync(p), `falta icono ${ic.src}`);
        if (ic.src.endsWith('.png')) {
            const buf = fs.readFileSync(p);
            assert.deepEqual([...buf.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], `${ic.src} no es PNG válido`);
        }
    }

    const swSrc = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
    const match = swSrc.match(/const APP_SHELL = \[([\s\S]*?)\];/);
    assert.ok(match, 'APP_SHELL no encontrado en sw.js');
    const entries = Array.from(match[1].matchAll(/'([^']+)'/g)).map(m => m[1]);
    assert.ok(entries.length >= 50, `APP_SHELL demasiado corto: ${entries.length}`);
    for (const rel of entries) {
        const full = path.join(root, rel.replace(/^\.\//, ''));
        assert.ok(fs.existsSync(full), `sw.js referencia archivo inexistente: ${rel}`);
    }
});
