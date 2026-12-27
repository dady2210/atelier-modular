'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { planificar } = require('../kit-marca/reel.js');

const guion = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'kit-marca', 'reels', 'bluebird-proceso.json'), 'utf8'));

test('el plan de un reel suma las duraciones y pone un efecto en cada transición', () => {
    const p = planificar(guion);
    assert.equal(p.escenas[0].t0, 0);
    assert.ok(Math.abs(p.dur - guion.escenas.reduce((a, e) => a + e.dur, 0)) < 1e-9);
    for (let i = 1; i < p.escenas.length; i++) assert.ok(Math.abs(p.escenas[i].t0 - (p.escenas[i - 1].t0 + p.escenas[i - 1].dur)) < 1e-9);
    assert.equal(p.sfx.filter(e => e.tipo === 'whoosh').length, p.escenas.length - 1);
    assert.equal(p.sfx.filter(e => e.tipo === 'campana').length, p.escenas.filter(e => e.tipo === 'revelar').length);
    assert.ok(p.sfx.every(e => e.t >= 0 && e.t <= p.dur));
});

test('el guion solo usa tipos de escena conocidos y empieza con título y termina con cierre', () => {
    const tipos = new Set(['titulo', 'imagen', 'barrido', 'revelar', 'cierre']);
    assert.ok(guion.escenas.every(e => tipos.has(e.tipo)));
    assert.equal(guion.escenas[0].tipo, 'titulo');
    assert.equal(guion.escenas[guion.escenas.length - 1].tipo, 'cierre');
});

test('cada frase de la locución cabe en su escena (hasta ~3,3 palabras por segundo)', () => {
    for (const e of guion.escenas) {
        if (!e.locucion) continue;
        const palabras = e.locucion.split(/\s+/).length;
        assert.ok(palabras / (e.dur - 0.3) <= 3.3, `«${e.locucion}» no cabe en ${e.dur} s`);
    }
});

test('el sintetizador de sonido admite duración, efectos y narración sin cambiar las salidas por defecto', () => {
    const src = require('../kit-marca/sonido.js').sintetizar.toString();
    assert.match(src, /opts\.dur/);
    assert.match(src, /opts\.sfx/);
    assert.match(src, /opts\.narracion/);
    assert.ok(!/require\(|process\./.test(src), 'corre dentro de Chrome: sin APIs de Node');
});

test('las escenas con movimiento (palabras, interfaz, collage) planifican sus sonidos', () => {
    const { planificar } = require('../kit-marca/reel.js');
    const p = planificar({ escenas: [
        { tipo: 'palabras', dur: 3, palabras: 'UN *TEXTO.* UNA *REVISTA.*' },
        { tipo: 'interfaz', dur: 4, imagen: 'x.png', cursor: [{ t: 1, x: 0.5, y: 0.5, click: true }, { t: 2, x: 0.6, y: 0.6 }] },
        { tipo: 'collage', dur: 3, imagenes: ['a.jpg', 'b.jpg'] }
    ] });
    assert.equal(p.dur, 10);
    assert.ok(p.sfx.some(s => s.tipo === 'clic' && Math.abs(s.t - 4) < 0.01), 'clic del cursor en 3 + 1');
    assert.equal(p.sfx.filter(s => s.tipo === 'whoosh').length >= 2 + 1, true);
});

test('cada transición usa una forma de la familia y no repite la anterior salvo que el guion lo pida', () => {
    const { TRANSICIONES } = require('../kit-marca/reel.js');
    for (const f of ['atelier-por-dentro', 'bluebird-proceso']) {
        const p = planificar(JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'kit-marca', 'reels', f + '.json'), 'utf8')));
        assert.equal(p.escenas[0].trans, undefined);
        for (let i = 1; i < p.escenas.length; i++) {
            assert.ok(TRANSICIONES.includes(p.escenas[i].trans), f + ' escena ' + i);
            if (!p.escenas[i].transicion) assert.notEqual(p.escenas[i].trans, p.escenas[i - 1].trans);
        }
    }
    assert.equal(planificar({ escenas: [{ tipo: 'titulo', dur: 2 }, { tipo: 'cierre', dur: 2, transicion: 'zoom' }] }).escenas[1].trans, 'zoom');
});

test('los reels de funciones de Atelier tienen escenas conocidas, locución que cabe y transiciones distintas', () => {
    for (const f of ['atelier-carruseles', 'atelier-fanzine']) {
        const g = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'kit-marca', 'reels', f + '.json'), 'utf8'));
        const p = planificar(g);
        assert.equal(g.escenas[0].tipo, 'palabras'); assert.equal(g.escenas[g.escenas.length - 1].tipo, 'cierre');
        for (const e of g.escenas) {
            if (e.locucion) assert.ok(e.locucion.split(/\s+/).length / (e.dur - 0.55) <= 3.4, f + ': locución larga en ' + e.tipo);
            (e.marcas || []).forEach(m => assert.ok(m.t + m.dur <= e.dur + 0.05 && m.x >= 0 && m.x + m.w <= 1.001 && m.y >= 0 && m.y + m.h <= 1.001, f + ': marca fuera de la captura (' + m.texto + ')'));
        }
        for (let i = 2; i < p.escenas.length; i++) assert.notEqual(p.escenas[i].trans, p.escenas[i - 1].trans);
    }
});
