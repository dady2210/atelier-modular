'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { PLACAS, HISTORIAS, PORTADAS, LEYENDA, placa } = require('../kit-marca/presentacion.js');

test('la presentación tiene 6 placas con titulares cortos y completos (nunca cortados por un motor)', () => {
    assert.equal(PLACAS.length, 6);
    for (const p of PLACAS) {
        assert.ok(p.l.length <= 2, 'hasta dos líneas de titular');
        p.l.forEach(l => assert.ok(l.length <= 16, 'línea de titular entrada en la placa: ' + l));
        assert.ok(p.sub.length <= 80, 'bajada corta');
    }
    assert.match(PLACAS[0].l.join(' '), /ANDRÉS/);
    assert.match(PLACAS[PLACAS.length - 1].sub, /contacto/i);
});

test('cada placa trae su marco, su contador y el ajuste de ancho; las historias y portadas son 1080×1920', () => {
    PLACAS.forEach((p, i) => {
        const h = placa(Object.assign({ n: i + 1, total: PLACAS.length }, p));
        assert.match(h, /height:1350px/);
        assert.ok(h.includes(('0' + (i + 1)).slice(-2) + ' / 06'));
        assert.ok(h.includes('data-fit'));
    });
    assert.equal(HISTORIAS.length, 4);
    [...HISTORIAS, ...Object.values(PORTADAS)].forEach(h => assert.match(h, /height:1920px/));
    assert.equal(Object.keys(PORTADAS).length, 5);
});

test('la leyenda solo dice lo que Andrés contó y trae la firma, los hashtags y la forma de contacto', () => {
    assert.match(LEYENDA, /San Juan/); assert.match(LEYENDA, /Diseño Gráfico/); assert.match(LEYENDA, /encargo/);
    assert.match(LEYENDA, /KRON · Letras a mano\. Herramientas con IA\./);
    assert.ok(!/@gmail|danielpersonal/.test(LEYENDA), 'el correo no va escrito en la leyenda');
    assert.equal((LEYENDA.match(/#\w+/g) || []).length, 4);
});
