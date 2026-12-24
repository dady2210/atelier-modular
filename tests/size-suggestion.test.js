const test = require('node:test');
const assert = require('node:assert/strict');
const adm = require('../js/lib/art-director.js');

const PARA = 'El fenómeno de El Niño altera la circulación atmosférica del Pacífico y modifica los patrones de lluvia en toda Sudamérica, con efectos que se sienten durante meses en la agricultura y la pesca. Los registros históricos muestran que los episodios intensos duplican el riesgo de inundaciones en la costa norte. Los especialistas recomiendan combinar sistemas de alerta temprana, obras de drenaje y planificación del uso del suelo.';
const ARTICLE = Array.from({ length: 5 }, (_, i) => PARA.replace('Niño', 'Niño ' + (i + 1))).join('\n\n');

function suggest(mode, pageCount, paperFormat, rawText = ARTICLE) {
    const a = adm.analyzeEditorialContent({ title: 'El Niño', rawText, pageCount, mode, paperFormat });
    const prop = adm.proposeArtDirections(a)[0];
    return { a, prop, s: adm.suggestPublicationSize(a, prop, { mode, pageCount, paperFormat }) };
}

test('fanzine A7 que no admite el artículo: propone un formato mayor y con él de verdad cabe', () => {
    const { a, prop, s } = suggest('zine', 9, 'a7');
    assert.ok(s && s.current.leftoverChars > 500, JSON.stringify(s));
    assert.equal(s.canFit, true);
    const fit = s.options.find(o => o.fits);
    assert.ok(fit && fit.apply.paperFormat && fit.apply.paperFormat !== 'a7', JSON.stringify(s.options));
    const res = adm.buildDesignSpecFromDirection(a, prop, { mode: 'zine', pageCount: 9, paperFormat: fit.apply.paperFormat, seed: 7 });
    assert.equal(res.composition.textFlow.leftoverChars, 0, 'aplicando la sugerencia no sobra nada');
});

test('revista corta: propone más páginas y no propone menos ni las mismas', () => {
    const { s } = suggest('magazine', 4, 'a4');
    assert.ok(s && s.canFit);
    assert.ok(s.options.every(o => o.apply.pageCount > 4), JSON.stringify(s.options));
    assert.ok(s.options.some(o => o.fits));
});

test('redes: propone más placas; las opciones mejoran lo actual', () => {
    const { s } = suggest('social', 4, 'ig_portrait');
    assert.ok(s && s.options.length >= 1);
    s.options.forEach(o => assert.ok(o.leftoverChars < s.current.leftoverChars, JSON.stringify(o)));
});

test('si el artículo ya cabe, o no hay artículo, no hay sugerencia', () => {
    assert.equal(suggest('magazine', 8, 'a4').s, null);
    assert.equal(suggest('magazine', 8, 'a4', '').s, null);
});

test('modos sin escalera de tamaños (infografía) no sugieren nada', () => {
    assert.equal(suggest('infographic', 1, 'a4').s, null);
});
