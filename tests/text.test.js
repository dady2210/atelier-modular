const test = require('node:test');
const assert = require('node:assert/strict');
const {
    escapeHtml, safeUrl, attrUrl, normalizeText, normalizeEditableText,
    syllabifySpanishWord, applySpanishSyllabification, preventOrphans, formatExperimentalHeadline,
    DROP_CAP_STYLES, resolveDropCapStyle, findLeadInEnd, dropCapHtml, unquote
} = require('../js/lib/text.js');

const SHY = '­';
const NBSP = ' ';

test('escapeHtml neutraliza los cinco caracteres peligrosos y tolera null', () => {
    assert.equal(escapeHtml(`<img src=x onerror="alert('x')">&`), '&lt;img src=x onerror=&quot;alert(&#39;x&#39;)&quot;&gt;&amp;');
    assert.equal(escapeHtml(null), '');
    assert.equal(escapeHtml(undefined), '');
    assert.equal(escapeHtml(42), '42');
});

test('safeUrl admite http(s), blob y data:image; descarta el resto', () => {
    assert.equal(safeUrl('https://images.unsplash.com/a.jpg?w=1'), 'https://images.unsplash.com/a.jpg?w=1');
    assert.equal(safeUrl('  http://x.test/a.png '), 'http://x.test/a.png');
    assert.equal(safeUrl('data:image/webp;base64,AAAA'), 'data:image/webp;base64,AAAA');
    assert.equal(safeUrl('blob:https://x.test/abc'), 'blob:https://x.test/abc');
    for (const bad of ['javascript:alert(1)', 'data:text/html;base64,AAAA', 'data:image/svg+xml;base64,AAAA', 'file:///etc/passwd', '//evil.test/x.png', 'https://x.test/a" onerror="x', '', null, 42]) {
        assert.equal(safeUrl(bad), '', `debería rechazar: ${bad}`);
    }
});

test('attrUrl devuelve cadena vacía para URLs no permitidas', () => {
    assert.equal(attrUrl('javascript:alert(1)'), '');
    assert.equal(attrUrl('https://x.test/a.png?a=1&b=2'), 'https://x.test/a.png?a=1&amp;b=2');
});

test('normalizeText elimina guiones blandos y espacios duros y colapsa blancos', () => {
    assert.equal(normalizeText(`  ho${SHY}la${NBSP}mun\n\n do  `), 'hola mun do');
    assert.equal(normalizeText(null), '');
});

test('syllabifySpanishWord respeta longitud mínima y palabras en mayúsculas', () => {
    assert.equal(syllabifySpanishWord('casa'), 'casa');
    assert.equal(syllabifySpanishWord('TIPOGRAFÍA'), 'TIPOGRAFÍA');
});

test('syllabifySpanishWord inserta guiones blandos con al menos 2 letras a cada lado', () => {
    const out = syllabifySpanishWord('tipografía');
    assert.ok(out.includes(SHY), 'debe haber al menos un corte');
    for (const part of out.split(SHY)) assert.ok(part.length >= 2, `fragmento demasiado corto: ${part}`);
    assert.equal(out.replace(new RegExp(SHY, 'g'), ''), 'tipografía');
});

test('syllabifySpanishWord no corta los grupos indivisibles (tr, bl, ch…)', () => {
    for (const word of ['matrices', 'patrones', 'cables', 'muchacho']) {
        const out = syllabifySpanishWord(word);
        for (const group of ['tr', 'bl', 'ch']) {
            assert.ok(!out.includes(group[0] + SHY + group[1]), `${word}: no debe separar "${group}" → ${out}`);
        }
        assert.equal(out.replace(new RegExp(SHY, 'g'), ''), word);
    }
});

test('syllabifySpanishWord conserva la puntuación alrededor de la palabra', () => {
    const out = syllabifySpanishWord('«tipografía»,');
    assert.ok(out.startsWith('«') && out.endsWith('»,'));
});

test('applySpanishSyllabification con enabled=false elimina guiones blandos', () => {
    assert.equal(applySpanishSyllabification(`ti${SHY}pografía`, false), 'tipografía');
});

test('preventOrphans enlaza preposiciones con la palabra siguiente', () => {
    const out = preventOrphans('el orden de la retícula', true);
    assert.ok(out.includes(`el${NBSP}orden`));
    assert.ok(out.includes(`de${NBSP}la${NBSP}`));
});

test('preventOrphans une las dos últimas palabras para evitar huérfanas', () => {
    assert.equal(preventOrphans('uno dos tres cuatro', true), `uno dos tres${NBSP}cuatro`);
    assert.equal(preventOrphans('uno dos', true), `uno${NBSP}dos`);
    assert.equal(preventOrphans('uno', true), 'uno');
});

test('preventOrphans no enlaza una "a" que forma parte de otra palabra acentuada', () => {
    // "está" termina en á, pero no es la preposición "a": solo la "a" aislada se enlaza.
    const out = preventOrphans('está a casa hoy', true);
    assert.ok(out.includes(`a${NBSP}casa`), 'la preposición se enlaza');
    assert.ok(!out.includes(`está${NBSP}a`), 'está no se enlaza con la preposición por ser palabra de contenido');
    assert.ok(!out.includes(`est${NBSP}`), 'no se parte "está"');
});

test('preventOrphans enlaza abreviaturas con punto (N.º, FIG.)', () => {
    const out = preventOrphans('FIG. 01 y N.º 42 del archivo', true);
    assert.ok(out.includes(`FIG.${NBSP}01`));
    assert.ok(out.includes(`N.º${NBSP}42`));
});

test('preventOrphans con balance=false solo normaliza', () => {
    assert.equal(preventOrphans('uno  dos tres', true, { balance: false }), 'uno dos tres');
});

test('preventOrphans solo silabea el cuerpo, no los titulares', () => {
    const text = 'La tipografía contemporánea requiere disciplina permanente';
    assert.ok(!preventOrphans(text, true).includes(SHY));
    assert.ok(preventOrphans(text, false).includes(SHY));
    assert.ok(!preventOrphans(text, false, { hyphens: false }).includes(SHY));
});

test('preventOrphans es idempotente sobre su propia salida', () => {
    const once = preventOrphans('Un texto con varias palabras de enlace en la frase', true);
    assert.equal(preventOrphans(once, true), once);
});

test('formatExperimentalHeadline escapa HTML en todos los estilos', () => {
    const payload = '<img src=x onerror=alert(1)> "titular" & más';
    for (const style of ['highcontrast', 'brutalist_exp', 'hybrid_max', 'classic']) {
        const html = formatExperimentalHeadline(payload, style, { edition: 2 });
        assert.ok(!/<img/i.test(html), `${style}: no debe quedar una etiqueta img sin escapar`);
        assert.ok(html.includes('&lt;img'), `${style}: debe contener el texto escapado`);
    }
});

test('formatExperimentalHeadline hybrid_max usa el número de edición recibido', () => {
    assert.ok(formatExperimentalHeadline('uno dos tres', 'hybrid_max', { edition: 3 }).includes('ED.03'));
});

test('dropCapHtml envuelve la primera letra en un span y escapa el resto', () => {
    assert.equal(dropCapHtml('La casa'), '<span class="ed-dropcap-char">L</span>a casa');
    assert.equal(dropCapHtml('<b>x'), '<span class="ed-dropcap-char">&lt;</span>b&gt;x');
    assert.equal(dropCapHtml(''), '');
    assert.equal(dropCapHtml(null), '');
});

test('unquote quita comillas envolventes sin tocar las interiores', () => {
    assert.equal(unquote('«El ruido no es silencio.»'), 'El ruido no es silencio.');
    assert.equal(unquote('  "Hola" '), 'Hola');
    assert.equal(unquote('Dijo «hola» ayer'), 'Dijo «hola» ayer');
    assert.equal(unquote(null), '');
});

test('normalizeEditableText conserva saltos de línea y limpia blancos horizontales y SHY/NBSP', () => {
    assert.equal(normalizeEditableText(`  ho${SHY}la${NBSP}  mundo \r\n\r\n\r\n  línea   dos  `), 'hola mundo\n\nlínea dos');
    assert.equal(normalizeEditableText('\n\nprimera\nsegunda\n\n'), 'primera\nsegunda');
    assert.equal(normalizeEditableText(null), '');
});

test('preventOrphans, dropCapHtml y formatExperimentalHeadline preservan líneas', () => {
    const multi = preventOrphans('el diseño gráfico\nuna buena idea', true);
    assert.equal(multi.split('\n').length, 2);
    assert.ok(multi.split('\n')[0].includes(`el${NBSP}diseño`));
    assert.ok(multi.split('\n')[1].includes(`buena${NBSP}idea`));

    assert.equal(dropCapHtml('\nLa casa\nsegunda'), '<span class="ed-dropcap-char">L</span>a casa\nsegunda');

    for (const style of ['highcontrast', 'brutalist_exp', 'hybrid_max', 'swiss']) {
        const html = formatExperimentalHeadline('uno dos\ntres cuatro', style, { edition: 2 });
        assert.equal(html.split('\n').length, 2, `${style}: debe conservar el salto de línea`);
    }
    const maxHtml = formatExperimentalHeadline('uno dos\ntres cuatro', 'hybrid_max', { edition: 2 });
    assert.equal((maxHtml.match(/maximalist-pill/g) || []).length, 1, 'ED.02 solo debe aparecer una vez');
});

test('resolveDropCapStyle aplica criterio editorial automático y respeta selección manual', () => {
    assert.ok(DROP_CAP_STYLES.includes('auto') && DROP_CAP_STYLES.includes('leadin'));
    // Desactivado / manual
    assert.equal(resolveDropCapStyle({ dropCap: false, fontPair: 'classic' }).effective, 'none');
    assert.equal(resolveDropCapStyle({ dropCap: true, dropCapStyle: 'none', fontPair: 'classic' }).effective, 'none');
    assert.equal(resolveDropCapStyle({ dropCap: true, dropCapStyle: 'box', gridFamily: 'riot' }).effective, 'box');
    assert.equal(resolveDropCapStyle({ dropCap: true, dropCapStyle: 'leadin', fontPair: 'swiss' }).effective, 'leadin');
    // Automático por modo/formato
    assert.equal(resolveDropCapStyle({ dropCapStyle: 'auto', mode: 'social', fontPair: 'classic' }).effective, 'none');
    assert.equal(resolveDropCapStyle({ dropCapStyle: 'auto', mode: 'infographic', fontPair: 'classic' }).effective, 'none');
    assert.equal(resolveDropCapStyle({ dropCapStyle: 'auto', mode: 'zine', fontPair: 'classic' }).effective, 'none');
    assert.equal(resolveDropCapStyle({ dropCapStyle: 'auto', paperFormat: 'a7', fontPair: 'classic' }).effective, 'none');
    // Automático por retícula y estilo
    assert.equal(resolveDropCapStyle({ dropCapStyle: 'auto', gridFamily: 'riot', fontPair: 'classic' }).effective, 'none');
    assert.equal(resolveDropCapStyle({ dropCapStyle: 'auto', gridFamily: 'brockmann', fontPair: 'classic' }).effective, 'none');
    assert.equal(resolveDropCapStyle({ dropCapStyle: 'auto', gridFamily: 'vandegraaf', fontPair: 'swiss' }).effective, '3line');
    assert.equal(resolveDropCapStyle({ dropCapStyle: 'auto', gridFamily: 'asymmetric_column', fontPair: 'swiss' }).effective, 'leadin');
    assert.equal(resolveDropCapStyle({ dropCapStyle: 'auto', gridFamily: 'asymmetric_column', fontPair: 'classic' }).effective, '2line');
    assert.equal(resolveDropCapStyle({ dropCapStyle: 'auto', gridFamily: 'modular', fontPair: 'classic' }).effective, '2line');
    assert.equal(resolveDropCapStyle({ dropCapStyle: 'auto', gridFamily: 'modular', fontPair: 'swiss' }).effective, 'none');
    assert.equal(resolveDropCapStyle({ dropCapStyle: 'auto', gridFamily: 'modular', fontPair: 'highcontrast' }).effective, 'none');
});

test('findLeadInEnd y dropCapHtml soportan variantes 2line, 3line, box, leadin y none', () => {
    assert.equal('La casa azul grande'.slice(0, findLeadInEnd('La casa azul grande')), 'La casa azul');
    assert.equal('Hola. Mundo editorial'.slice(0, findLeadInEnd('Hola. Mundo editorial')), 'Hola.');
    assert.equal('Dos palabras\nsegunda'.slice(0, findLeadInEnd('Dos palabras\nsegunda')), 'Dos palabras');
    assert.equal(dropCapHtml('La casa', 'none'), 'La casa');
    assert.equal(dropCapHtml('La casa', '2line'), '<span class="ed-dropcap-char ed-dc-2line">L</span>a casa');
    assert.equal(dropCapHtml('La casa', '3line'), '<span class="ed-dropcap-char ed-dc-3line">L</span>a casa');
    assert.equal(dropCapHtml('La casa', 'box'), '<span class="ed-dropcap-char ed-dc-box">L</span>a casa');
    assert.equal(dropCapHtml('La casa azul verde', 'leadin'), '<span class="ed-leadin-words">La casa azul</span> verde');
    assert.equal(dropCapHtml('<b>Uno dos</b> tres cuatro', 'leadin'), '<span class="ed-leadin-words">&lt;b&gt;Uno dos&lt;/b&gt; tres</span> cuatro');
    const longFirst = 'Electroencefalografista editorial moderno';
    assert.equal(longFirst.slice(0, findLeadInEnd(longFirst)), 'Electroencefalografista');
    const withShy = `La${SHY}bor${SHY}atorio editorial hoy`;
    assert.ok(findLeadInEnd(withShy) > 10, 'no debe contar SHY en el largo visible');
});
