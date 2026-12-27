'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { PLANTILLAS, PALETAS, FORMATOS, svgDe } = require('../kit-marca/marcos.js');
const { COL } = require('../kit-marca/generar.js');

test('cada plantilla de marco se dibuja en todas las paletas y formatos con la ventana abierta', () => {
    for (const pl of Object.keys(PLANTILLAS)) for (const pa of Object.keys(PALETAS)) for (const fo of Object.keys(FORMATOS)) {
        const svg = svgDe(pl, pa, fo);
        assert.match(svg, /<mask id="m">/, `${pl}/${pa}/${fo}`);
        assert.ok(svg.includes(`width="${FORMATOS[fo].W}"`) && svg.includes(`height="${FORMATOS[fo].H}"`));
        assert.ok(!/NaN|undefined/.test(svg), `${pl}/${pa}/${fo} sin NaN`);
    }
});

test('las paletas de marcos usan solo colores de la marca', () => {
    const permitidos = new Set(Object.values(COL));
    for (const p of Object.values(PALETAS)) for (const k of ['bg', 'ink', 'acc', 'sec']) assert.ok(permitidos.has(p[k]), p.nombre + ' ' + k);
});

test('la biblioteca de elementos está ampliada y todos son SVG válidos en colores de la marca', () => {
    const dir = path.join(__dirname, '..', 'kit-marca', 'elementos'), archivos = fs.readdirSync(dir).filter(f => /[.]svg$/.test(f));
    assert.ok(archivos.length >= 100, 'hay ' + archivos.length);
    const ok = new Set(Object.values(COL).map(c => c.toLowerCase()).concat(['#0e0e10', '#f1eee6', 'none']));
    for (const f of archivos) {
        const s = fs.readFileSync(path.join(dir, f), 'utf8');
        assert.match(s, /^<svg[^>]+viewBox="0 0 400 \d+"/, f); assert.ok(!/NaN/.test(s), f);
        (s.match(/#[0-9a-fA-F]{6}\b/g) || []).forEach(c => assert.ok(ok.has(c.toLowerCase()), f + ' ' + c));
    }
});
