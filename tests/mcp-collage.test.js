'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { planCollage, dibujarCollage, PLANTILLAS } = require('../mcp-atelier/lib/collage.js');
const { normalizePiece } = require('../mcp-atelier/lib/render-pieces.js');

test('el plan de collage rota las plantillas sin repetir dos placas seguidas', () => {
    const plan = planCollage(8);
    assert.equal(plan.length, 8);
    for (let i = 1; i < plan.length; i++) assert.notEqual(plan[i].plantilla, plan[i - 1].plantilla);
    assert.ok(new Set(plan.map(x => x.plantilla)).size === PLANTILLAS.length);
});

test('con marco, todas las placas llevan marco; con panorama se marca', () => {
    assert.ok(planCollage(4, { marco: 'telefono' }).every(x => x.plantilla === 'marco'));
    assert.ok(planCollage(3, { modo: 'panorama' }).every(x => x.panorama));
});

test('dibujarCollage se puede serializar y volver a evaluar (corre dentro de Chrome, sin cierres sobre Node)', () => {
    const src = dibujarCollage.toString();
    const fn = new Function('return (' + src + ')')();
    assert.equal(typeof fn, 'function');
    assert.ok(!/require\(|process\.|Buffer/.test(src), 'sin APIs de Node');
});

test('las piezas validan collage y marco y calculan su plan', () => {
    const texto = 'Titular de prueba claro\nBajada razonable.\n\nUna idea por placa, con su frase. Y algo más de cuerpo.\n\nOtra idea distinta con su frase. Y más cuerpo aquí.';
    const p = normalizePiece({ texto, placas: 3, visual: true, collage: 'panorama', marco: 'raro' }, 0, {});
    assert.equal(p.collage, 'panorama');
    assert.equal(p.marco, 'ninguno');
    assert.equal(p.planCollage.length, 3);
    const q = normalizePiece({ texto, placas: 3 }, 0, {});
    assert.equal(q.collage, 'no');
});

test('el kit de marca guarda dorado y cian y rechaza colores mal escritos', () => {
    const brand = require('../mcp-atelier/lib/brand.js');
    const b = brand.sanitizeBrand({ nombre: 'KRON', acento: '#F26A21', dorado: '#E0A526', cian: '#21a08a' });
    assert.equal(b.dorado, '#e0a526');
    assert.equal(b.cian, '#21a08a');
    assert.throws(() => brand.sanitizeBrand({ cian: 'azul' }), /cian/);
});

test('el pilar elige el color de apoyo de la marca: obra dorado, herramienta cian, proceso ninguno', () => {
    const texto = 'Titular de prueba claro\nBajada razonable.\n\nUna idea por placa, con su frase. Y algo más de cuerpo.\n\nOtra idea distinta con su frase. Y más cuerpo aquí.';
    const marca = { dorado: '#e0a526', cian: '#21a08a' };
    const mk = (pilar) => normalizePiece({ texto, placas: 3, pilar }, 0, { marca });
    assert.equal(mk('obra').apoyo, '#e0a526');
    assert.equal(mk('herramienta').apoyo, '#21a08a');
    assert.equal(mk('proceso').apoyo, null);
    assert.equal(mk(undefined).apoyo, null);
});
