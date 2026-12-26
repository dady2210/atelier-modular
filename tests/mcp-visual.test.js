'use strict';
const test = require('node:test');
const assert = require('node:assert');
const ad = require('../js/lib/art-director.js');

function composeVisual(texto, pageCount, extra = {}) {
    const a = ad.analyzeEditorialContent({ title: '', topic: 'KRON', rawText: texto, mode: 'social', pageCount, paperFormat: 'ig_portrait' });
    Object.assign(a, { perSlide: true, visual: true }, extra);
    const prop = ad.proposeArtDirections(a)[0];
    const res = ad.buildDesignSpecFromDirection(a, prop, { mode: 'social', pageCount, paperFormat: 'ig_portrait', ctx: {} });
    return { a, res };
}

const TEXTO = 'Herramientas hechas por un diseñador\nCosas que construyo con IA para que diseñar sea más rápido.\n\nPrimera herramienta: un editor de retículas que no estorba cuando estás trabajando en serio.\n\nSegunda: un generador de carruseles que respeta tu marca y mide cada placa antes de entregarla.\n\nTercera: todo gratis y en el navegador, sin cuentas ni instalaciones. Probala y contame qué te falta.';

test('visual primero: toda placa lleva la imagen a sangre y ninguna lleva caja de cuerpo', () => {
    const { res } = composeVisual(TEXTO, 4);
    assert.ok(res.ok);
    const pages = res.composition.pages || res.spec.pages;
    const used = Object.keys(res.composition.variantsUsed);
    assert.ok(used.every(id => /^vis_/.test(id)), 'solo variantes visuales: ' + used.join(','));
    assert.ok(used.includes('vis_cover'), 'portada visual');
    assert.ok(pages.length >= 4);
    for (const pg of res.spec.pages) {
        const tipos = pg.elements.map(e => e.type);
        assert.ok(tipos.includes('heroImg'), 'placa ' + pg.number + ' con imagen');
        assert.ok(!tipos.includes('body1') && !tipos.includes('colophon'), 'placa ' + pg.number + ' sin cuerpo ni colofón');
    }
});

test('visual primero: las placas interiores llevan el titular en una banda y no sobre la imagen', () => {
    const { res } = composeVisual(TEXTO, 6);
    const used = res.composition.variantsUsed;
    const interiores = res.spec.pages.filter(pg => pg.role !== 'cover' && !/^vis_cover$/.test(pg.variantId || ''));
    assert.ok(Object.keys(used).some(id => /^vis_band/.test(id)), JSON.stringify(used));
    assert.ok(!('vis_cover' in used && used.vis_cover > 1), 'una sola portada');
    assert.ok(interiores.length >= 1);
});

test('visual primero: el cuerpo no cuenta como texto perdido (va a la leyenda del post)', () => {
    const { res } = composeVisual(TEXTO, 4);
    assert.equal(res.composition.textFlow.leftoverChars, 0);
});

test('visual primero: el titular de cada placa son pocas palabras', () => {
    const { res } = composeVisual(TEXTO, 4);
    const heads = res.spec.pages.map(pg => (pg.elements.find(e => e.type === 'headline') || { content: {} }).content.text).filter(Boolean);
    assert.ok(heads.length >= 3, 'hay titulares: ' + heads.length);
    for (const h of heads) assert.ok(h.split(/\s+/).length <= 9, 'titular corto: ' + h);
});

test('sin visual, las composiciones siguen siendo las de siempre', () => {
    const { res } = composeVisual(TEXTO, 4, { visual: false });
    const used = Object.keys(res.composition.variantsUsed);
    assert.ok(used.every(id => !/^vis_/.test(id)), used.join(','));
});

test('visual primero con marcos de pantalla: la portada lleva el titular en banda y no sobre la interfaz', () => {
    const { res } = composeVisual(TEXTO, 4, { visualCoverBand: true });
    const used = res.composition.variantsUsed;
    assert.ok('vis_cover_band' in used && !('vis_cover' in used), JSON.stringify(used));
});
