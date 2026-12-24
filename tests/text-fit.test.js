const test = require('node:test');
const assert = require('node:assert/strict');
const tf = require('../js/lib/text-fit.js');

const A4 = { paperFormat: 'a4', cols: 4, rows: 6, margin: 22, gap: 10 };
const A7 = { paperFormat: 'a7', cols: 4, rows: 6, margin: 12, gap: 6 };
const SOCIAL = { paperFormat: 'ig_portrait', cols: 4, rows: 6, margin: 24, gap: 10 };
const slot = (cs, rs) => ({ c: 1, cs, r: 1, rs });

// Capacidades REALES medidas en la app (caracteres que caben antes de que el texto se corte), por formato y tamaño de caja.
const MEASURED_BODY = [
    [A4, 1, 1, 225], [A4, 1, 3, 762], [A4, 2, 1, 481], [A4, 2, 3, 1481], [A4, 4, 1, 996],
    [A7, 1, 1, 43], [A7, 1, 3, 146], [A7, 1, 6, 293], [A7, 2, 1, 81], [A7, 2, 3, 318], [A7, 2, 6, 631], [A7, 4, 1, 162], [A7, 4, 3, 718], [A7, 4, 6, 1468],
    [SOCIAL, 1, 1, 131], [SOCIAL, 2, 1, 281], [SOCIAL, 3, 1, 443], [SOCIAL, 4, 1, 596]
];

test('capacity del cuerpo: nunca sobreestima lo que cabe de verdad y aprovecha la mayor parte', () => {
    for (const [ds, cs, rs, real] of MEASURED_BODY) {
        const pred = tf.capacity('body1', slot(cs, rs), ds);
        assert.ok(pred <= real, `${ds.paperFormat} ${cs}x${rs}: predice ${pred} y caben ${real}`);
        assert.ok(pred >= real * 0.6, `${ds.paperFormat} ${cs}x${rs}: predice ${pred}, demasiado poco para ${real}`);
    }
});

test('capacity: crece con la caja, es 0 sin ranura ni tipo, y titulares/bajadas/citas exigen un ancho mínimo', () => {
    assert.ok(tf.capacity('body1', slot(2, 3), A4) > tf.capacity('body1', slot(1, 3), A4));
    assert.ok(tf.capacity('body1', slot(2, 4), A4) > tf.capacity('body1', slot(2, 2), A4));
    assert.equal(tf.capacity('body1', null, A4), 0);
    assert.equal(tf.capacity('nada', slot(2, 2), A4), 0);
    // En un fanzine A7, una columna son ~42 px: caben cuerpos pequeños, pero no un titular, una bajada ni una cita.
    assert.ok(tf.capacity('body1', slot(1, 3), A7) > 0);
    ['headline', 'deck', 'quote'].forEach(t => assert.equal(tf.capacity(t, slot(1, 2), A7), 0, t));
    ['headline', 'deck', 'quote'].forEach(t => assert.ok(tf.capacity(t, slot(2, 2), A7) > 0, t));
    assert.ok(tf.capacity('deck', slot(1, 2), A4) > 0, 'en A4 una columna (130 px) sí vale');
});

test('boxOf: la caja de una ranura suma columnas y canales', () => {
    const b = tf.boxOf(slot(2, 1), A4);
    assert.ok(Math.abs(b.w - (2 * ((595 - 44 - 30) / 4) + 10)) < 0.01);
    assert.equal(tf.boxOf(slot(4, 6), A4).w > 500, true);
    assert.equal(tf.sheetSize('desconocido')[0], 595, 'formato desconocido = A4');
});

const TEXT = 'La primera idea es sencilla. La segunda idea es algo más larga y explica el contexto. La tercera cierra el párrafo con una conclusión clara. La cuarta abre otro asunto distinto. La quinta lo desarrolla con detalle suficiente. La sexta termina.';

test('trimToSentences: frases completas; sin espacio para una, corta por palabras con puntos suspensivos', () => {
    assert.equal(tf.trimToSentences('Corto.', 50), 'Corto.');
    const t = tf.trimToSentences(TEXT, 120);
    assert.ok(t.length <= 120 && /[.]$/.test(t), t);
    assert.ok(TEXT.startsWith(t), 'conserva el principio tal cual');
    const w = tf.trimToSentences('Una frase larguísima sin ningún punto intermedio que no cabe en la caja disponible por mucho que se intente', 40);
    assert.ok(w.length <= 40 && w.endsWith('…') && !/\s…$/.test(w), w);
    assert.equal(tf.cutAtWord('abc def ghi', 7, false), 'abc def');
    assert.equal(tf.trimToSentences('', 10), '');
});

test('allocateArticle: reparte todo el artículo en orden, sin repetir ni perder nada, y respeta cada caja', () => {
    const sections = [TEXT, TEXT.replace(/primera/g, 'séptima'), TEXT.replace(/segunda/g, 'octava')];
    const r = tf.allocateArticle(sections, [0, 400, 400, 0, 400, 400]);
    assert.deepEqual(r.texts.map(t => t.length > 0), [false, true, true, false, true, true], 'solo las páginas con cuerpo');
    r.texts.forEach((t, i) => assert.ok(t.length <= [0, 400, 400, 0, 400, 400][i], `página ${i + 1}: ${t.length}`));
    const joined = r.texts.filter(Boolean).join(' ') + (r.leftover ? ' ' + r.leftover : '');
    assert.equal(joined.replace(/\s+/g, ' '), sections.join(' ').replace(/\s+/g, ' '), 'mismo texto, mismo orden');
    assert.equal(r.leftover, '', 'cabe: no sobra nada');
    const sizes = r.texts.filter(Boolean).map(t => t.length);
    assert.ok(Math.max(...sizes) - Math.min(...sizes) < 220, 'las páginas con texto quedan parecidas: ' + sizes.join());
});

test('allocateArticle: si no cabe, llena las cajas y devuelve el sobrante (nada se pierde en silencio)', () => {
    const long = Array.from({ length: 10 }, () => TEXT);
    const r = tf.allocateArticle(long, [300, 300, 300]);
    assert.ok(r.texts.every(t => t.length > 200 && t.length <= 300), JSON.stringify(r.texts.map(t => t.length)));
    assert.ok(r.leftover.length > 1000);
    const all = (r.texts.join(' ') + ' ' + r.leftover).replace(/\s+/g, ' ').trim();
    assert.equal(all, long.join(' ').replace(/\s+/g, ' ').trim());
});

test('allocateArticle: una frase más larga que cualquier caja se parte por palabras y casos vacíos no fallan', () => {
    const giant = 'palabra '.repeat(100).trim() + '.';
    const r = tf.allocateArticle([giant], [120, 120, 120, 120, 120, 120, 120]);
    r.texts.forEach(t => assert.ok(t.length <= 120));
    assert.equal(r.texts.join(' ').replace(/\s+/g, ' ') + (r.leftover ? ' ' + r.leftover : ''), giant);
    assert.deepEqual(tf.allocateArticle([], [100, 100]).texts, ['', '']);
    assert.deepEqual(tf.allocateArticle([TEXT], []).texts, []);
    const none = tf.allocateArticle([TEXT], [0, 0]);
    assert.deepEqual(none.texts, ['', '']);
    assert.equal(none.leftover.replace(/\s+/g, ' '), TEXT, 'sin cajas de cuerpo todo el artículo es sobrante: se informa');
    assert.equal(none.placed, 0);
    assert.equal(tf.allocateArticle(undefined, [50]).texts[0], '');
});

test('pickFittingText: la cita más larga que cabe; si ninguna cabe, recorta la más corta', () => {
    const quotes = [{ text: '«Corta.»', author: 'A' }, { text: '«Una cita de longitud media que dice algo.»', author: 'B' }, { text: '«' + 'Muy larga. '.repeat(30) + '»', author: 'C' }];
    assert.equal(tf.pickFittingText(quotes, 80).item.author, 'B');
    const none = tf.pickFittingText(quotes, 5);
    assert.equal(none.trimmed, true);
    assert.equal(none.item.author, 'A');
    assert.ok(none.text.length <= 5);
    assert.equal(tf.pickFittingText([], 50), null);
    assert.equal(tf.pickFittingText([{ text: '  ' }], 50), null);
});

test('widerSlotCandidates: solo amplía hacia celdas libres, dentro de la retícula, de menor a mayor aumento', () => {
    const me = { c: 2, cs: 1, r: 3, rs: 2 };
    const others = [{ c: 3, cs: 2, r: 3, rs: 2 }];
    const c = tf.widerSlotCandidates(me, others, 4, 6);
    assert.ok(!c.some(x => x.side === 'e'), 'la derecha está ocupada');
    assert.deepEqual(c.map(x => x.side).sort(), ['n', 's', 'w']);
    assert.ok(c.every((x, i) => i === 0 || c[i - 1].gain <= x.gain));
    assert.deepEqual(c.find(x => x.side === 'w').slot, { c: 1, cs: 2, r: 3, rs: 2 });
    const corner = tf.widerSlotCandidates({ c: 1, cs: 4, r: 1, rs: 6 }, [], 4, 6);
    assert.deepEqual(corner, [], 'ya ocupa toda la retícula');
    assert.equal(tf.widerSlotCandidates(me, null, 4, 6).length, 4);
});

test('edgeMargins / bleedOverhang: el margen real de cada familia y solo los lados en que la caja toca el borde de la retícula', () => {
    assert.deepEqual(tf.edgeMargins(A4), { t: 22, r: 22, b: 22, l: 22 });
    const vdg = tf.edgeMargins(Object.assign({}, A4, { gridFamily: 'vandegraaf' }));
    assert.ok(vdg.b > vdg.t && vdg.r > vdg.l, JSON.stringify(vdg));
    assert.deepEqual(tf.edgeMargins(Object.assign({}, A4, { gridFamily: 'brutalist' })), { t: 0, r: 0, b: 0, l: 0 });
    assert.deepEqual(tf.bleedOverhang({ c: 1, cs: 4, r: 1, rs: 6 }, A4), { t: 22, b: 22, l: 22, r: 22 }, 'a toda hoja');
    assert.deepEqual(tf.bleedOverhang({ c: 1, cs: 2, r: 3, rs: 2 }, A4), { l: 22 }, 'solo toca el borde izquierdo');
    assert.equal(tf.bleedOverhang({ c: 2, cs: 2, r: 2, rs: 2 }, A4), null, 'caja interior: no sobresale');
    assert.equal(tf.bleedOverhang({ c: 1, cs: 4, r: 1, rs: 6 }, Object.assign({}, A4, { gridFamily: 'brutalist' })), null, 'sin margen ya está a sangre');
    assert.equal(tf.bleedOverhang(null, A4), null);
});
