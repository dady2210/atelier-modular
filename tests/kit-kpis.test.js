'use strict';
const test = require('node:test');
const assert = require('node:assert');
const KPIS = require('../kit-marca/kpis.js');

const post = (fecha, tipo, alcance, extra) => Object.assign({ fecha, tipo, titulo: 'p ' + fecha, alcance, vistas: alcance * 2, likes: 1, guardados: 0, compartidos: 0, interacciones: 2 }, extra);
const R = {
    cuenta: { seguidores: 1000, siguiendo: 3000 },
    historial: [{ fecha: '2026-12-20', seguidores: 990 }, { fecha: '2026-12-28', seguidores: 1000 }],
    posts: [
        post('2026-12-28', 'CAROUSEL_ALBUM', 150, { guardados: 4, compartidos: 2, interacciones: 12 }),
        post('2026-12-23', 'VIDEO', 100), post('2026-12-21', 'CAROUSEL_ALBUM', 50, { guardados: 1 }),
        post('2026-12-14', 'IMAGE', 80)
    ]
};

test('lunesDe devuelve el lunes de la semana (la semana va de lunes a domingo)', () => {
    assert.equal(KPIS.lunesDe('2026-12-28'), '2026-12-28'); // lunes
    assert.equal(KPIS.lunesDe('2026-12-27'), '2026-12-21'); // domingo
    assert.equal(KPIS.lunesDe('2026-12-23'), '2026-12-21');
});

test('calcular agrupa por semana y mide alcance, interacciones y guardados', () => {
    const K = KPIS.calcular(R, { hoy: '2026-12-28' });
    assert.equal(K.semanas.length, 4);
    const actual = K.semanas[3], anterior = K.semanas[2];
    assert.equal(actual.inicio, '2026-12-28'); assert.equal(actual.publicaciones, 1);
    assert.equal(actual.pctSeguidores, 15); assert.equal(actual.guardCompPorPost, 6); assert.equal(actual.interaccionesPct, 8);
    assert.equal(anterior.inicio, '2026-12-21'); assert.equal(anterior.publicaciones, 2); assert.equal(anterior.alcanceMedio, 75);
    assert.equal(K.semanas[1].publicaciones, 1, 'la semana del 14/12');
});

test('los semáforos comparan contra las metas y las metas se pueden cambiar', () => {
    const K = KPIS.calcular(R, { hoy: '2026-12-28' });
    assert.equal(K.semaforos.alcance.estado, 'bien');
    assert.equal(K.semaforos.guardComp.estado, 'bien');
    assert.equal(K.semaforos.publicaciones.estado, 'mal', '1 publicación contra una meta de 3');
    const K2 = KPIS.calcular(R, { hoy: '2026-12-28', metas: { publicacionesSemana: 1, alcancePctSeguidores: 40 } });
    assert.equal(K2.semaforos.publicaciones.estado, 'bien');
    assert.equal(K2.semaforos.alcance.estado, 'mal');
});

test('si la semana actual no tiene publicaciones, el semáforo usa la anterior', () => {
    const K = KPIS.calcular(R, { hoy: '2026-12-30' }); // la semana del 28 sí tiene
    assert.equal(K.semaforos.semana, '2026-12-28');
    const K3 = KPIS.calcular({ cuenta: R.cuenta, historial: [], posts: [post('2026-12-23', 'VIDEO', 100)] }, { hoy: '2026-12-28' });
    assert.equal(K3.semaforos.semana, '2026-12-21');
});

test('seguidores: cambio contra la foto de hace una semana y relación seguidos/seguidores', () => {
    const K = KPIS.calcular(R, { hoy: '2026-12-28' });
    assert.equal(K.seguidores.delta, 10); assert.equal(K.seguidores.desde, '2026-12-20'); assert.equal(K.seguidores.relacion, 3);
    const solo = KPIS.calcular({ cuenta: R.cuenta, historial: [{ fecha: '2026-12-28', seguidores: 1000 }], posts: [] }, { hoy: '2026-12-28' });
    assert.equal(solo.seguidores.delta, null, 'con una sola foto no hay comparación');
});

test('los formatos avisan cuando hay pocos datos y las recomendaciones salen de los números', () => {
    const K = KPIS.calcular(R, { hoy: '2026-12-28' });
    assert.ok(K.formatos.every(f => f.pocos), 'ningún formato llega a 3 publicaciones');
    assert.ok(K.recomendaciones.some(r => r.tema === 'Calidad de la audiencia'), 'sigue 3 a 1');
    assert.ok(K.recomendaciones.some(r => r.tema === 'Constancia'));
    assert.ok(K.recomendaciones.some(r => r.tema === 'Formato' && /pocas/.test(r.texto)));
    assert.equal(K.mejor.alcance, 150);
    assert.equal(KPIS.calcular(null), null);
});

test('enlaceMedido arma los parámetros de campaña y rechaza direcciones raras', () => {
    assert.equal(KPIS.enlaceMedido('https://app.example.com', 'Siu Guaraní!', 'Reel'), 'https://app.example.com?utm_source=instagram&utm_medium=reel&utm_campaign=siu_guarani');
    assert.equal(KPIS.enlaceMedido('https://a.com/x?y=1', 'c', 'bio'), 'https://a.com/x?y=1&utm_source=instagram&utm_medium=bio&utm_campaign=c');
    assert.equal(KPIS.enlaceMedido('javascript:alert(1)', 'c', 'bio'), '');
    assert.equal(KPIS.enlaceMedido('', 'c', 'bio'), '');
});
