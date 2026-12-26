'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { PROPUESTAS, esquemas, K } = require('../kit-marca/generar.js');

test('el trazo de la K gótica conserva sus proporciones (101 × 110 en la malla del logo original)', () => {
    assert.ok(Math.abs(K.w - 100.9) < 1.5 && Math.abs(K.h - 109.9) < 1.5, K.w + 'x' + K.h);
});

test('cada propuesta de logo es un SVG con la K trazada y corchetes', () => {
    for (const id of ['A', 'B', 'C']) {
        const s = PROPUESTAS[id](esquemas.negro);
        assert.match(s, /<path[^>]+fill-rule="evenodd"/, id + ' lleva la K');
        assert.ok((s.match(/<polygon/g) || []).length >= 2, id + ' lleva los dos corchetes');
    }
    assert.match(PROPUESTAS.C(esquemas.negro), /<rect[^>]+#f26a21/, 'C lleva el cursor naranja');
});

test('los datos del logo para el collage están completos y se pueden serializar', () => {
    require('../kit-marca/generar.js').escribir();
    const L = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'kit-marca', 'fuente', 'logo.json'), 'utf8'));
    assert.equal(L.vb, 400);
    assert.ok(L.brackets.startsWith('M') && L.k.length > 500 && L.kTransform.s > 1);
});

test('el kit de marca guardado usa los activos y firma como KRON', () => {
    const marca = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'marca.json'), 'utf8'));
    assert.equal(marca.kit, true);
    assert.equal(marca.nombre, 'KRON');
    assert.match(marca.firma_leyenda, /KRON/);
    assert.ok(marca.hashtags.length <= 4);
});
