const test = require('node:test');
const assert = require('node:assert/strict');
const { parseAiReply, matchTheme, estimateChars, buildAiPrompt, tagKey, AI_FIELDS } = require('../js/lib/aitext.js');

const THEMES = [
    { id: 'architecture', name: 'Arquitectura & Retícula', badge: 'Arquitectura' },
    { id: 'fashion', name: 'Moda & Alta Costura', badge: 'Alta Costura' },
    { id: 'music', name: 'Música & Cultura Underground', badge: 'Underground' },
    { id: 'technology', name: 'Tecnología & Nuevos Medios', badge: 'Cibernética' },
    { id: 'art', name: 'Arte Contemporáneo & Manifiesto', badge: 'Manifiesto' }
];

test('tagKey quita acentos, signos y mayúsculas', () => {
    assert.equal(tagKey('Página 2'), 'PAGINA2');
    assert.equal(tagKey(' colofón '), 'COLOFON');
});

test('parseAiReply: formato ideal con una página', () => {
    const r = parseAiReply('[TITULAR]\nEl jazz en la ciudad\n[BAJADA]\nUna noche de vinilo\n[CUERPO]\nPrimera frase. Segunda frase.\n[CITA]\n«Todo es ritmo»\n[AUTOR]\nUN MÚSICO\n[FOTO]\njazz guitarra concierto');
    assert.equal(r.pages.length, 1);
    assert.deepEqual(r.pages[0].fields, {
        TITULAR: 'El jazz en la ciudad', BAJADA: 'Una noche de vinilo', CUERPO: 'Primera frase. Segunda frase.',
        CITA: '«Todo es ritmo»', AUTOR: 'UN MÚSICO', FOTO: 'jazz guitarra concierto'
    });
    assert.deepEqual(r.warnings, []);
});

test('parseAiReply: tolera markdown, mayúsculas, acentos, dos puntos y contenido en la misma línea', () => {
    const r = parseAiReply('```\n**[Titular]:** Geometría y ritmo\n## [Bajada] - Un recorrido\n- [Cuerpo] Texto uno\ncontinúa aquí\n[colofón]: Ficha\n```');
    assert.equal(r.pages[0].fields.TITULAR, 'Geometría y ritmo');
    assert.equal(r.pages[0].fields.BAJADA, 'Un recorrido');
    assert.equal(r.pages[0].fields.CUERPO, 'Texto uno continúa aquí');
    assert.equal(r.pages[0].fields.COLOFON, 'Ficha');
});

test('parseAiReply: sinónimos de etiquetas y etiquetas sin corchetes solo si son conocidas', () => {
    const r = parseAiReply('Título: Nuevo mundo\nEntradilla: Resumen\nTexto: Cuerpo largo\nNota: esto no es etiqueta conocida');
    assert.equal(r.pages[0].fields.TITULAR, 'Nuevo mundo');
    assert.equal(r.pages[0].fields.BAJADA, 'Resumen');
    assert.equal(r.pages[0].fields.CUERPO, 'Cuerpo largo Nota: esto no es etiqueta conocida');
});

test('parseAiReply: varias páginas y reverso', () => {
    const text = '[TEMA]\nMúsica\n[PÁGINA 1]\n[TITULAR]\nUno\n[PÁGINA 3]\n[TITULAR]\nTres\n[CUERPO]\nTexto tres\n[REVERSO]\n[TITULAR]\nCartel';
    const r = parseAiReply(text, { pageCount: 8 });
    assert.equal(r.theme, 'Música');
    assert.deepEqual(r.pages.map(p => [p.poster ? 'R' : p.index, p.fields.TITULAR]), [[0, 'Uno'], [2, 'Tres'], ['R', 'Cartel']]);
    assert.equal(r.pages[1].fields.CUERPO, 'Texto tres');
});

test('parseAiReply: páginas fuera de rango y etiquetas desconocidas se ignoran con aviso', () => {
    const r = parseAiReply('[PÁGINA 1]\n[TITULAR]\nA\n[RARA]\nbasura\n[CUERPO]\nok\n[PÁGINA 9]\n[TITULAR]\nB', { pageCount: 2 });
    assert.deepEqual(r.pages.map(p => p.index), [0]);
    assert.equal(r.pages[0].fields.CUERPO, 'ok');
    assert.ok(r.warnings.some(w => /fuera de rango/.test(w)));
    assert.ok(r.warnings.some(w => /RARA/.test(w)));
    assert.ok(!JSON.stringify(r).includes('basura'));
});

test('parseAiReply: respuesta sin etiquetas avisa y no devuelve páginas', () => {
    const r = parseAiReply('Claro, aquí tienes un texto sin formato.');
    assert.equal(r.pages.length, 0);
    assert.ok(r.warnings.length >= 1);
    assert.equal(parseAiReply('', {}).pages.length, 0);
    assert.equal(parseAiReply(null).pages.length, 0);
});

test('parseAiReply: no interpreta HTML ni guarda más de 20000 caracteres por campo', () => {
    const r = parseAiReply('[TITULAR]\n<img src=x onerror=alert(1)>\n[CUERPO]\n' + 'a '.repeat(30000));
    assert.equal(r.pages[0].fields.TITULAR, '<img src=x onerror=alert(1)>'); // se conserva como texto; el render lo escapa
    assert.ok(r.pages[0].fields.CUERPO.length <= 20000);
});

test('parseAiReply: campos repetidos se unen', () => {
    const r = parseAiReply('[CUERPO]\nUno\n[CUERPO]\nDos');
    assert.equal(r.pages[0].fields.CUERPO, 'Uno Dos');
});

test('matchTheme reconoce la temática por id, por primera palabra del nombre o por etiqueta', () => {
    assert.equal(matchTheme('Música', THEMES), 'music');
    assert.equal(matchTheme('musica', THEMES), 'music');
    assert.equal(matchTheme('Tecnología', THEMES), 'technology');
    assert.equal(matchTheme('moda', THEMES), 'fashion');
    assert.equal(matchTheme('Arquitectura y diseño', THEMES), 'architecture');
    assert.equal(matchTheme('arte', THEMES), 'art');
    assert.equal(matchTheme('cocina', THEMES), null);
    assert.equal(matchTheme('', THEMES), null);
});

test('estimateChars crece con el espacio y es 0 sin medidas', () => {
    const small = estimateChars({ w: 160, h: 80, fontSize: 7.5, lineStep: 10 });
    const big = estimateChars({ w: 320, h: 160, fontSize: 7.5, lineStep: 10 });
    assert.ok(small >= 100 && big > small * 3);
    assert.equal(estimateChars({ w: 0, h: 80, fontSize: 7.5, lineStep: 10 }), 0);
});

test('buildAiPrompt: incluye el tema, las reglas, las páginas con sus campos y los máximos', () => {
    const p = buildAiPrompt({
        topic: 'Historia del jazz',
        pages: [
            { label: 'portada', fields: [{ tag: 'TITULAR', max: 40 }, { tag: 'FOTO', max: null }] },
            { poster: true, fields: [{ tag: 'CUERPO', max: 500 }] }
        ],
        themes: [{ id: 'music', name: 'Música' }, { id: 'art', name: 'Arte' }]
    });
    assert.match(p, /Historia del jazz/);
    assert.match(p, /\[PÁGINA 1\] \(portada\)/);
    assert.match(p, /\[REVERSO\]/);
    assert.match(p, /\[TITULAR\] titular — máx\. 40 caracteres/);
    assert.match(p, /\[FOTO\] 3 a 5 palabras clave/);
    assert.match(p, /\[CUERPO\].*máx\. 500/);
    assert.match(p, /Música \/ Arte/);
    assert.match(p, /Sin markdown/);
    assert.match(buildAiPrompt({ topic: '', pages: [{ fields: [{ tag: 'TITULAR' }] }] }), /ESCRIBE AQUÍ/);
});

test('el prompt pide exactamente etiquetas que el lector entiende', () => {
    const tags = Object.keys(AI_FIELDS);
    const p = buildAiPrompt({ topic: 'x', pages: [{ fields: tags.map(tag => ({ tag, max: 10 })) }] });
    const reply = tags.map(t => `[${t}]\nvalor ${t}`).join('\n');
    const r = parseAiReply(reply);
    assert.deepEqual(Object.keys(r.pages[0].fields).sort(), tags.slice().sort());
    assert.ok(p.length > 100);
});

const { fitText } = require('../js/lib/aitext.js');
const { zineAllowedTemplates } = require('../js/lib/zine.js');

test('fitText no toca lo que cabe (con un 10 % de margen)', () => {
    assert.deepEqual(fitText('Una frase corta.', 100, 'CUERPO'), { text: 'Una frase corta.', cut: false });
    assert.equal(fitText('a'.repeat(105), 100, 'CUERPO').cut, false);
    assert.deepEqual(fitText('Texto', 0, 'CUERPO'), { text: 'Texto', cut: false });
});

test('fitText recorta por frases completas', () => {
    const text = 'Primera frase completa y larga. Segunda frase también larga. Tercera frase que ya no cabe en el espacio disponible.';
    const r = fitText(text, 70, 'CUERPO');
    assert.equal(r.cut, true);
    assert.equal(r.text, 'Primera frase completa y larga. Segunda frase también larga.');
    assert.ok(r.text.length <= 77);
});

test('fitText: si ni la primera frase cabe, corta por palabras con puntos suspensivos', () => {
    const r = fitText('Una única frase interminable que sigue y sigue sin ningún punto intermedio hasta mucho después del límite permitido', 50, 'CUERPO');
    assert.equal(r.cut, true);
    assert.match(r.text, /…$/);
    assert.ok(r.text.length <= 56);
    assert.ok(!/\s…$/.test(r.text));
});

test('fitText: los campos cortos se cortan en una palabra, sin puntos suspensivos', () => {
    const r = fitText('LA EVOLUCIÓN ESTÉTICA HACIA BORN THIS WAY Y MÁS', 20, 'TITULAR');
    assert.equal(r.cut, true);
    assert.ok(r.text.length <= 22 && !/…/.test(r.text));
    assert.ok('LA EVOLUCIÓN ESTÉTICA HACIA BORN THIS WAY Y MÁS'.startsWith(r.text));
});

test('zineAllowedTemplates: cada papel usa solo las plantillas que le corresponden', () => {
    assert.deepEqual(zineAllowedTemplates(0, 4), [0]);
    assert.deepEqual(zineAllowedTemplates(3, 4), [1, 2]);
    assert.deepEqual(zineAllowedTemplates(7, 4), [3]);
    assert.deepEqual(zineAllowedTemplates(8, 2), [0, 1]);
    assert.deepEqual(zineAllowedTemplates(7, 2), [0, 1], 'con pocas plantillas se admiten todas');
});

const { shrinkText } = require('../js/lib/aitext.js');
const { qualityScore } = require('../js/lib/quality.js');

test('shrinkText quita la última frase y deja el resto intacto', () => {
    assert.equal(shrinkText('Primera frase. Segunda frase. Tercera frase.'), 'Primera frase. Segunda frase.');
    assert.equal(shrinkText('Solo una. Otra más.'), 'Solo una.');
});

test('shrinkText con una sola frase quita las últimas palabras y añade «…»; no acorta lo mínimo', () => {
    const r = shrinkText('Una única frase larga que no tiene ningún punto intermedio y sigue por mucho tiempo sin parar');
    assert.match(r, /…$/);
    assert.ok(r.length < 90 && 'Una única frase larga que no tiene ningún punto intermedio y sigue por mucho tiempo sin parar'.startsWith(r.replace(/…$/, '')));
    assert.equal(shrinkText('Muy corto así'), null);
    assert.equal(shrinkText(''), null);
});

test('shrinkText repetido termina (no se queda en bucle)', () => {
    let t = 'Frase uno es esta. Frase dos es esta otra. Frase tres larga y final con más palabras para el caso.';
    let n = 0;
    while (t !== null && n++ < 50) t = shrinkText(t);
    assert.ok(n < 50);
});

test('qualityScore: el texto cortado pesa más que huérfanas, ríos, escaleras y línea base', () => {
    assert.equal(qualityScore({}), 0);
    assert.equal(qualityScore(null), 0);
    assert.ok(qualityScore({ overflow: 1 }) > qualityScore({ orphansWidows: 5 }));
    assert.ok(qualityScore({ orphansWidows: 1 }) > qualityScore({ rivers: 1 }));
    assert.ok(qualityScore({ rivers: 1 }) > qualityScore({ ladders: 1 }));
    assert.ok(qualityScore({ ladders: 1 }) > qualityScore({ baselineOff: 1 }));
    assert.equal(qualityScore({ overflow: 1, orphansWidows: 2, rivers: 3, ladders: 4, baselineOff: 5 }), 100 + 20 + 12 + 8 + 5);
});
