const test = require('node:test');
const assert = require('node:assert/strict');
const adm = require('../js/lib/art-director.js');

const PARA1 = 'La desigualdad en la distribución del ingreso per cápita se acentuó durante el tercer trimestre de 2026. El coeficiente de Gini, un indicador clave utilizado por el Indec, alcanzó 0,435 en los 31 aglomerados urbanos relevados, marcando un incremento respecto al trimestre anterior (0,428) y al mismo período de 2025 (0,431).';
const PARA2 = 'La concentración de la riqueza se evidencia también en la masa total de ingresos: el 10% más rico acaparó el 24,4% del total, mientras que el 10% con menores recursos reunió apenas el 3,1%. El ingreso per cápita familiar promedio a nivel nacional fue de $795.463.';
const WEB = [
    'Ingreso per cápita: el 10% más rico gana 15 veces más que el sector más pobre',
    'El coeficiente de Gini subió y la desigualdad se acentuó en el tercer trimestre según datos del Indec.',
    '',
    'Diario de Cuyo | Redacción Diario de Cuyo',
    'Por Redacción Diario de Cuyo',
    'Compartir',
    'Audio nota',
    'Escuchá la nota completa',
    '1', '1.5', '10',
    'Powered by Thinkindot Audio',
    '',
    PARA1,
    '',
    'Leé además',
    'El Banco Central otorgó asueto bancario para el 31 de diciembre tras reclamo gremial.',
    'Por Redacción Diario de Cuyo',
    'La Inteligencia Artificial simplifica la búsqueda de productos financieros.',
    'Por Julián Sanclemente',
    PARA2,
    '',
    'Fuente: Indec',
    'Cómo se distribuye el ingreso per capita en Argentina',
    PARA1.replace('2026', '2027')
].join('\n');

test('cleanPastedWebText quita botones, reproductor, firmas, notas relacionadas y créditos', () => {
    const r = adm.cleanPastedWebText(WEB);
    ['Compartir', 'Audio nota', 'Powered by', 'Leé además', 'asueto', 'Inteligencia Artificial', 'Fuente: Indec', 'Diario de Cuyo |', '\n1.5\n']
        .forEach(t => assert.ok(!r.text.includes(t), 'sigue presente: ' + t));
    assert.ok(r.text.includes(PARA1.slice(0, 80)) && r.text.includes('$795.463'), 'el cuerpo queda intacto');
    assert.equal(r.author, 'Redacción Diario de Cuyo');
    assert.deepEqual(r.sources, ['Indec']);
    assert.ok(r.removed.length >= 12);
});

test('el cuerpo que viene tras «Leé además» sin línea en blanco no se pierde', () => {
    const r = adm.cleanPastedWebText(WEB);
    assert.ok(r.text.includes('La concentración de la riqueza'));
});

test('un intertítulo queda en su propio párrafo y no se pega al cuerpo', () => {
    const r = adm.cleanPastedWebText(WEB);
    assert.match(r.text, /\n\nCómo se distribuye el ingreso per capita en Argentina\n\n/);
});

test('texto limpio de verdad no se modifica ni informa de limpieza', () => {
    const clean = 'Título\n\n' + PARA1 + '\n\n' + PARA2;
    const r = adm.cleanPastedWebText(clean);
    assert.equal(r.text, clean);
    assert.equal(r.removed.length, 0);
});

test('líneas repetidas se conservan una sola vez', () => {
    const line = 'La desigualdad en el ingreso per cápita se acentuó en el tercer trimestre.';
    const r = adm.cleanPastedWebText('Titular\n' + line + '\n' + line + '\n' + PARA1);
    assert.equal(r.text.split(line).length - 1, 1);
});

test('el análisis usa el texto limpio: bajada propia, cifras de titular con su etiqueta y aviso de limpieza', () => {
    const a = adm.analyzeEditorialContent({ rawText: WEB, mode: 'magazine', pageCount: 6, paperFormat: 'a4' });
    assert.ok(a.cleanup.removedCount >= 12);
    assert.ok(!a.sections.some(s => /Compartir|Audio nota|asueto/.test(s)));
    assert.notEqual(a.subtitle, a.title, 'la bajada no repite el titular');
    const byValue = Object.fromEntries(a.metrics.map(m => [m.value, m.label]));
    assert.match(byValue['0,435'] || '', /Gini/);
    assert.ok(byValue['24,4%'] && byValue['3,1%'], JSON.stringify(a.metrics));
    assert.ok(a.metrics.every(m => !/\bde$/i.test(m.label) && m.label !== 'Dato clave'), JSON.stringify(a.metrics));
});

test('las cifras entre paréntesis y los años no son KPIs', () => {
    const a = adm.analyzeEditorialContent({ rawText: 'Informe\n\n' + PARA1, mode: 'magazine', pageCount: 4, paperFormat: 'a4' });
    assert.ok(!a.metrics.some(m => m.value === '0,428' || m.value === '0,431' || m.value === '2026'), JSON.stringify(a.metrics));
});

test('redes no sugiere más de 10 placas (límite del carrusel)', () => {
    const long = Array.from({ length: 12 }, () => PARA1 + '\n\n' + PARA2).join('\n\n');
    const a = adm.analyzeEditorialContent({ rawText: long, mode: 'social', pageCount: 4, paperFormat: 'ig_portrait' });
    const s = adm.suggestPublicationSize(a, adm.proposeArtDirections(a)[0], { mode: 'social', pageCount: 4, paperFormat: 'ig_portrait' });
    assert.ok(!s || s.options.every(o => o.apply.pageCount <= 10), JSON.stringify(s && s.options));
});

test('la misma cifra escrita con punto en una serie y con coma en el texto cuenta una sola vez', () => {
    const a = adm.analyzeEditorialContent({ rawText: 'Informe\n\nEl coeficiente de Gini alcanzó 0,435 en el trimestre, por encima del anterior según el organismo.\n\nGini: 0,435\nDesempleo: 8,3%', mode: 'social', pageCount: 4, paperFormat: 'ig_portrait' });
    assert.equal(a.metrics.filter(m => /^0[.,]435$/.test(m.value)).length, 1, JSON.stringify(a.metrics));
});
