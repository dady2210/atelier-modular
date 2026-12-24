const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ai = require('../js/lib/ai-reply.js');
const adm = require('../js/lib/art-director.js');
const vr = require('../js/lib/visual-research.js');

const fixture = (n) => fs.readFileSync(path.join(__dirname, 'fixtures', 'ai-replies', n), 'utf8');
const analysis = () => adm.analyzeEditorialContent({ title: 'El Niño en Argentina', rawText: 'El fenómeno de El Niño altera el clima.\n\nLos especialistas recomiendan alertas tempranas.', pageCount: 8, mode: 'magazine' });

test('extractJson: saca el JSON de texto + bloque de código y avisa de lo que repara', () => {
    const ok = ai.extractJson('Claro:\n```json\n{"a":1}\n```\nListo.');
    assert.deepEqual(ok.value, { a: 1 });
    assert.deepEqual(ok.repairs, [], 'envolver en markdown es normal, no es una reparación');
    const fixed = ai.extractJson('{ // nota\n "a": [1,2,], /* x */ "b": “hola”, }');
    assert.equal(fixed.ok, true);
    assert.deepEqual(fixed.value, { a: [1, 2], b: 'hola' });
    assert.ok(fixed.repairs.length === 1 && /comas finales/.test(fixed.repairs[0]) && /comentarios/.test(fixed.repairs[0]), JSON.stringify(fixed.repairs));
    assert.deepEqual(ai.extractJson('{"a":{"b":[1,2').value, { a: { b: [1, 2] } }, 'respuesta cortada: cierra lo abierto');
    ['', '   ', 'No puedo ayudarte con eso.', null, undefined].forEach(bad => assert.equal(ai.extractJson(bad).ok, false, String(bad)));
    assert.equal(ai.extractJson('{"a": 1 "b": 2}').ok, false, 'lo irreparable se rechaza');
});

test('extractJson: llaves dentro de textos no confunden el recorte', () => {
    assert.deepEqual(ai.extractJson('Texto { raro } antes\n{"t":"cierra } aquí","n":[{"x":1}]}').value, { t: 'cierra } aquí', n: [{ x: 1 }] });
});

test('matchChoice: exacto, normalizado, sinónimo, lista copiada e inválido', () => {
    const allowed = ['white', 'cream', 'black'];
    assert.deepEqual(ai.matchChoice('black', allowed), { value: 'black', how: 'exact' });
    assert.deepEqual(ai.matchChoice(' Black ', allowed), { value: 'black', how: 'normalized' });
    assert.equal(ai.matchChoice('Negro', allowed, { negro: 'black' }).how, 'alias');
    assert.deepEqual(ai.matchChoice('white | cream | black', allowed), { value: 'white', how: 'alternative' });
    assert.equal(ai.matchChoice('verde lima', allowed).value, undefined);
    assert.equal(ai.matchChoice(undefined, allowed).how, 'invalid');
    assert.equal(ai.matchChoice('3 Lines', ['2line', '3line'], { '3lines': '3line' }).value, '3line');
});

test('toHexColor: hex, sin almohadilla, abreviado, rgb() y nombres; lo demás se rechaza', () => {
    assert.equal(ai.toHexColor('#E11D48'), '#e11d48');
    assert.equal(ai.toHexColor('F43F5E'), '#f43f5e');
    assert.equal(ai.toHexColor('#abc'), '#aabbcc');
    assert.equal(ai.toHexColor('rgb(180, 83, 9)'), '#b45309');
    assert.equal(ai.toHexColor('Azul'), '#2563eb');
    assert.equal(ai.toHexColor('un rojo vibrante'), undefined);
    assert.equal(ai.toHexColor(5), undefined);
});

test('Prompt JSON · respuesta de chat con texto alrededor y ```json: se lee tal cual, sin avisos', () => {
    const r = adm.parseExternalArtDirectionReply(fixture('ad-chat-envuelto.txt'), analysis());
    assert.equal(r.ok, true, JSON.stringify(r.errors));
    assert.equal(r.proposals.length, 3);
    assert.deepEqual(r.proposals.map(p => p.grid.gridFamily), ['modular', 'vandegraaf', 'brutalist']);
    assert.deepEqual(r.proposals.map(p => p.palette.paperTheme), ['white', 'cream', 'black']);
    assert.deepEqual(r.proposals.map(p => p.photoTreatment), ['bw', 'normal', 'duotone']);
    assert.deepEqual(r.proposals.map(p => p.typography.dropCapStyle), ['box', '3line', 'none']);
    assert.deepEqual(r.warnings, [], 'nada que corregir');
});

test('Prompt JSON · comas finales, comentarios, mayúsculas y sinónimos en español: se entienden y se avisa de cada uno', () => {
    const r = adm.parseExternalArtDirectionReply(fixture('ad-comas-comentarios.txt'), analysis());
    assert.equal(r.ok, true, JSON.stringify(r.errors));
    const [a, b, c] = r.proposals;
    assert.equal(a.grid.gridFamily, 'brockmann');
    assert.equal(a.typography.fontPair, 'swiss');
    assert.equal(a.palette.paperTheme, 'white');
    assert.equal(a.photoTreatment, 'bw');
    assert.equal(a.density, 'dense');
    assert.equal(a.typography.dropCapStyle, '3line');
    assert.equal(b.palette.paperTheme, 'cream');
    assert.equal(b.typography.dropCapStyle, 'none');
    assert.equal(c.grid.gridFamily, 'brutalist');
    assert.equal(c.typography.fontPair, 'brutalist_exp');
    assert.equal(c.palette.paperTheme, 'black');
    assert.equal(c.photoTreatment, 'duotone');
    assert.equal(c.density, 'monumental');
    const w = r.warnings.join('\n');
    assert.match(w, /JSON reparado/);
    assert.match(w, /paperTheme «Negro» se entendió como «black»/);
    assert.match(w, /accentColor «azul» se entendió como #2563eb/);
    assert.match(w, /accentColor «F43F5E» se entendió como #f43f5e/);
});

test('Prompt JSON · si la IA copia la lista de opciones o inventa valores, se avisa y se conserva lo válido', () => {
    const r = adm.parseExternalArtDirectionReply(fixture('ad-copia-opciones.txt'), analysis());
    assert.equal(r.ok, true);
    assert.equal(r.proposals.length, 3, 'máximo 3');
    assert.equal(r.proposals[0].grid.gridFamily, 'modular', 'lista copiada: se toma la primera opción');
    assert.equal(r.proposals[0].palette.paperTheme, 'white');
    const seed = adm.proposeArtDirections(analysis())[1];
    assert.equal(r.proposals[1].palette.paperTheme, seed.palette.paperTheme, 'valor inventado: se queda el de la escuela');
    assert.equal(r.proposals[1].grid.gridFamily, seed.grid.gridFamily);
    const w = r.warnings.join('\n');
    assert.match(w, /Propuesta 2: gridFamily «hexagonal» no es una opción válida/);
    assert.match(w, /Propuesta 2: paperTheme «amarillo» no es una opción válida/);
    assert.match(w, /Propuesta 2: accentColor «un rojo vibrante/);
    assert.match(w, /Propuesta 2: imageFilter «sepia»/);
    assert.match(w, /Propuesta 2: dropCapStyle «gigante»/);
    assert.match(w, /devolvió 4 propuestas: se usan las 3 primeras/);
    assert.equal(r.proposals[2].palette.paperTheme, 'navy');
});

test('Prompt JSON · una respuesta cortada se recupera con lo que llegó y lo dice', () => {
    const r = adm.parseExternalArtDirectionReply(fixture('ad-cortada.txt'), analysis());
    assert.equal(r.ok, true, JSON.stringify(r.errors));
    assert.equal(r.proposals.length, 3);
    assert.ok(r.warnings.some(w => /respuesta cortada/.test(w)), JSON.stringify(r.warnings));
    assert.ok(r.warnings.some(w => /imageFilter «duo»/.test(w)), 'el valor que quedó a medias se avisa, no se acepta');
});

test('Prompt JSON · la puntuación sale de la afinidad real de la retícula con el contenido, no de un número fijo', () => {
    const r = adm.parseExternalArtDirectionReply(fixture('ad-chat-envuelto.txt'), analysis());
    const scores = r.proposals.map(p => p.score);
    assert.ok(scores.every(s => s >= 35 && s <= 99), scores.join());
    assert.notDeepEqual(scores, [92, 88, 84], 'ya no son los números de relleno');
});

test('Prompt JSON · otras formas habituales: lista suelta, una sola propuesta y claves en español', () => {
    const a = analysis();
    assert.equal(adm.parseExternalArtDirectionReply('[{"name":"X","gridFamily":"modular"},{"name":"Y"}]', a).proposals.length, 2);
    assert.equal(adm.parseExternalArtDirectionReply('{"propuesta":{"name":"Solo","paperTheme":"cream"}}', a).proposals[0].palette.paperTheme, 'cream');
    assert.equal(adm.parseExternalArtDirectionReply('{"propuestas":[{"name":"P","density":"denso"}]}', a).proposals[0].density, 'dense');
    const bad = adm.parseExternalArtDirectionReply('{"foo":1}', a);
    assert.equal(bad.ok, false);
    assert.match(bad.errors[0], /proposals/);
});

test('Sesión de estudio · respuesta de chat: sinónimos en español, coma final y envoltorio markdown', () => {
    const r = vr.parseStudyReply(fixture('estudio-chat.txt'), { topic: 'Estilo Tipográfico Internacional (suizo)' });
    assert.equal(r.ok, true, JSON.stringify(r.errors));
    assert.equal(r.references.length, 2);
    const [a, b] = r.references;
    assert.equal(a.pattern.gridFamily, 'modular');
    assert.equal(a.pattern.density, 'balanced');
    assert.equal(a.pattern.hierarchy, 'two_tier');
    assert.equal(a.analysis.imageTreatment, 'bw_high_contrast');
    assert.equal(a.publicationType, 'magazine');
    assert.equal(b.publicationType, 'poster');
    assert.equal(b.pattern.gridFamily, 'asymmetric_column');
    assert.equal(b.pattern.density, 'airy');
    assert.equal(b.analysis.imageTreatment, 'bw_high_contrast');
    assert.ok(r.repairs.some(x => /comas finales/.test(x)), JSON.stringify(r.repairs));
    assert.ok(r.corrections.some(c => /«Suizo» se entendió como «modular»/.test(c)), JSON.stringify(r.corrections));
    assert.ok(r.references.every(x => x.study.status === 'pending'), 'sigue pendiente de aprobación manual');
});
