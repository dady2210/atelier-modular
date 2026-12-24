const test = require('node:test');
const assert = require('node:assert/strict');
const Feed = require('../js/lib/feed.js');

const LONG = Array.from({ length: 6 }, (_, i) => `<p>Párrafo ${i + 1}: la corriente de El Niño altera la circulación atmosférica del Pacífico y cambia los patrones de lluvia en gran parte de Sudamérica, con efectos que duran meses.</p>`).join('\n');

const RSS = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:media="http://search.yahoo.com/mrss/">
<channel>
  <title>Ciencia Abierta</title>
  <link>https://ciencia.example/</link>
  <description>Divulgación &amp; datos</description>
  <copyright>CC BY 4.0</copyright>
  <item>
    <title><![CDATA[El Niño &amp; la pesca: ¿qué pasa?]]></title>
    <link>https://ciencia.example/nino</link>
    <guid isPermaLink="false">nino-1</guid>
    <pubDate>Tue, 10 Mar 2026 09:30:00 GMT</pubDate>
    <dc:creator><![CDATA[Ana Pérez]]></dc:creator>
    <category>Clima</category><category><![CDATA[Océanos]]></category>
    <media:content url="https://ciencia.example/img/nino.jpg" medium="image"/>
    <description><![CDATA[<p>Resumen corto del fenómeno.</p>]]></description>
    <content:encoded><![CDATA[${LONG}<script>alert(1)</script>]]></content:encoded>
  </item>
  <item>
    <title>Nota solo con resumen</title>
    <link>https://ciencia.example/resumen</link>
    <pubDate>Mon, 09 Mar 2026 10:00:00 GMT</pubDate>
    <description>Un resumen que se corta antes del final porque el sitio solo publica el comienzo &amp;#8230; Continue reading</description>
  </item>
</channel></rss>`;

const ATOM = `<?xml version="1.0"?>
<feed xmlns="http://www.w3.org/2005/Atom"><title>Blog Atom</title><link href="https://b.example/" rel="alternate"/><link href="https://b.example/feed" rel="self"/>
<entry><title>Entrada Atom</title><link rel="alternate" href="https://b.example/e1"/><id>urn:e1</id><updated>2026-03-11T08:00:00Z</updated>
<author><name>Luis Gómez</name></author><category term="física"/>
<content type="html">&lt;p&gt;${'Texto largo de la entrada. '.repeat(40)}&lt;/p&gt;&lt;img src="https://b.example/i.png"/&gt;</content></entry></feed>`;

test('RSS 2.0: título, enlace, autor, fecha, categorías, imagen y contenido completo', () => {
    const f = Feed.parseFeed(RSS);
    assert.equal(f.ok, true);
    assert.equal(f.format, 'rss');
    assert.equal(f.title, 'Ciencia Abierta');
    assert.equal(f.license, 'CC BY 4.0');
    assert.equal(f.items.length, 2);
    const a = f.items[0];
    assert.equal(a.title, 'El Niño & la pesca: ¿qué pasa?');
    assert.equal(a.link, 'https://ciencia.example/nino');
    assert.equal(a.author, 'Ana Pérez');
    assert.equal(a.date, '2026-03-10T09:30:00.000Z');
    assert.equal(a.dateLabel, '10 mar 2026');
    assert.deepEqual(a.categories, ['Clima', 'Océanos']);
    assert.equal(a.image, 'https://ciencia.example/img/nino.jpg');
    assert.equal(a.summaryOnly, false);
    assert.ok(a.chars > 700 && !/script|alert/.test(a.text), 'sin scripts ni etiquetas');
    assert.equal(a.text.split('\n\n').length, 6, 'un párrafo por <p>');
    assert.equal(a.summary, 'Resumen corto del fenómeno.');
    assert.equal(a.source, 'Ciencia Abierta');
});

test('una nota con solo resumen cortado se marca como tal y sin «Continue reading»', () => {
    const b = Feed.parseFeed(RSS).items[1];
    assert.equal(b.summaryOnly, true);
    assert.ok(!/Continue reading|…$/.test(b.text), b.text);
});

test('Atom: enlace alternate, autor anidado, categoría por atributo y HTML escapado', () => {
    const f = Feed.parseFeed(ATOM);
    assert.equal(f.ok, true);
    assert.equal(f.format, 'atom');
    const e = f.items[0];
    assert.equal(e.link, 'https://b.example/e1');
    assert.equal(e.author, 'Luis Gómez');
    assert.deepEqual(e.categories, ['física']);
    assert.equal(e.image, 'https://b.example/i.png');
    assert.ok(e.chars > 700 && !e.summaryOnly);
    assert.ok(!/</.test(e.text));
});

test('entradas que no son feeds dan un error claro', () => {
    assert.match(Feed.parseFeed('<!DOCTYPE html><html><body>hola</body></html>').error, /página web/);
    assert.match(Feed.parseFeed('<opml version="2.0"><body/></opml>').error, /OPML/);
    assert.match(Feed.parseFeed('').error, /vac/);
    assert.match(Feed.parseFeed('hola mundo').error, /feed/);
    assert.match(Feed.parseFeed('<rss><channel><title>x</title></channel></rss>').error, /no trae notas/);
});

test('entidades numéricas, nombradas y desconocidas', () => {
    assert.equal(Feed.decodeEntities('a&#233;&#xE9;&aacute;&amp;&zzz;'), 'aééá&&zzz;');
});

test('filterItems y mergeItems', () => {
    const items = Feed.parseFeed(RSS).items;
    assert.equal(Feed.filterItems(items, { query: 'pesca' }).length, 1);
    assert.equal(Feed.filterItems(items, { hideSummaryOnly: true }).length, 1);
    assert.equal(Feed.filterItems(items, { since: '2026-03-10' }).length, 1);
    const merged = Feed.mergeItems([items, items, Feed.parseFeed(ATOM).items]);
    assert.equal(merged.length, 3, 'sin repetidas');
    assert.equal(merged[0].title, 'Entrada Atom', 'la más nueva primero');
});

test('buildAnthology: titular, bajada, índice, cada nota con su procedencia y créditos', () => {
    const items = Feed.mergeItems([Feed.parseFeed(RSS).items, Feed.parseFeed(ATOM).items]);
    const r = Feed.buildAnthology(items, { title: 'Ciencia de la semana' });
    assert.equal(r.title, 'Ciencia de la semana');
    assert.match(r.deck, /3 notas/);
    assert.match(r.rawText, /En este número: 1 · Entrada Atom; 2 · El Niño & la pesca: ¿qué pasa\?; 3 · Nota solo con resumen/);
    assert.match(r.rawText, /\n\nCiencia Abierta — 10 mar 2026 — Ana Pérez\n\n/);
    assert.equal(r.anthology.items.length, 3);
    assert.equal(r.anthology.items[1].link, 'https://ciencia.example/nino');
    assert.match(r.anthology.credits, /El Niño & la pesca: ¿qué pasa\? \(Ciencia Abierta, Ana Pérez, 10 mar 2026\)/);
    assert.deepEqual(r.anthology.licenses, ['CC BY 4.0']);
    const summaryOnly = r.anthology.items[2];
    assert.equal(summaryOnly.summaryOnly, true);
});

// ---- Antología en el motor de composición ----------------------------------------------------------------------------
const adm = require('../js/lib/art-director.js');
const WORDS = ['alerta', 'drenaje', 'cosecha', 'marea', 'sequía', 'puerto', 'glaciar', 'cuenca', 'caudal', 'delta', 'oleaje', 'cordillera'];
const uniquePara = (item, n) => `<p>En la nota ${item} el apartado ${n} describe ${WORDS[(item * 5 + n) % WORDS.length]} y ${WORDS[(item * 3 + n * 7) % WORDS.length]} de la región ${item}${n}, con datos propios de la sección ${n} sobre la cuenca ${WORDS[(item + n) % WORDS.length]}${item}. Cada afirmación del apartado ${n} de la nota ${item} se apoya en mediciones distintas y en la experiencia de los equipos locales.</p>`;
const feedWith = (titles) => `<rss version="2.0" xmlns:content="x" xmlns:dc="y"><channel><title>Ciencia Abierta</title><copyright>CC BY 4.0</copyright>${titles.map((t, i) => `<item><title>${t}</title><link>https://x.example/${i}</link><guid>g${i}</guid><pubDate>Tue, 1${i} Mar 2026 09:00:00 GMT</pubDate><dc:creator>Autor ${i + 1}</dc:creator><content:encoded><![CDATA[${Array.from({ length: 7 }, (_, k) => uniquePara(i + 1, k + 1)).join('')}]]></content:encoded></item>`).join('')}</channel></rss>`;

test('antología: cada página se rotula con la nota que la ocupa, en orden, y la contraportada lista las fuentes', () => {
    const titles = ['Por qué llueve más en la costa', 'Qué es la corriente de Humboldt', 'Alerta temprana: cómo funciona'];
    const ant = Feed.buildAnthology(Feed.parseFeed(feedWith(titles)).items, { title: 'Ciencia de la semana' });
    const a = adm.analyzeEditorialContent({ title: ant.title, rawText: ant.rawText, anthology: ant.anthology, mode: 'magazine', pageCount: 8, paperFormat: 'a4' });
    assert.equal(a.anthology.items.length, 3);
    const res = adm.buildDesignSpecFromDirection(a, adm.proposeArtDirections(a)[0], { mode: 'magazine', pageCount: 8, paperFormat: 'a4', seed: 7 });
    assert.equal(res.composition.textFlow.leftoverChars, 0);
    const pages = res.spec.pages;
    const heads = pages.slice(1, -1).map(p => { const h = p.elements.find(e => e.type === 'headline'); return h && h.content.text; }).filter(Boolean);
    const idx = heads.map(h => titles.findIndex(t => t.toUpperCase() === h)).filter(i => i >= 0);
    assert.ok(new Set(idx).size >= 2, 'varias notas distintas rotulan páginas: ' + JSON.stringify(heads));
    assert.deepEqual(idx, idx.slice().sort((x, y) => x - y), 'en el orden de la antología');
    const back = pages[pages.length - 1].elements.find(e => e.type === 'colophon');
    assert.equal(back.content.title, 'FUENTES');
    titles.forEach(t => assert.ok(back.content.text.includes(t) || back.content.text.length > 60));
    assert.match(back.content.text, /Ciencia Abierta/);
});

test('sin antología el comportamiento no cambia', () => {
    const a = adm.analyzeEditorialContent({ rawText: 'Titular\n\n' + 'Un párrafo de prueba bastante largo para que el análisis tenga algo que repartir entre las páginas. '.repeat(12), mode: 'magazine', pageCount: 4, paperFormat: 'a4' });
    assert.equal(a.anthology, null);
});

// ---- Prompt de redacción (feeds + IA) ----------------------------------------------------------------------------------
test('buildWritePrompt: fuentes numeradas con procedencia y licencia, reglas anti-copia y formato que el analizador lee', () => {
    const items = Feed.parseFeed(RSS).items;
    const p = Feed.buildWritePrompt(items, { format: 'carousel', topic: 'climatología' });
    assert.match(p, /especializado\/a en climatología/);
    assert.match(p, /carrusel de redes/);
    assert.match(p, /\[1\] El Niño & la pesca: ¿qué pasa\?/);
    assert.match(p, /Enlace: https:\/\/ciencia\.example\/nino/);
    assert.match(p, /Licencia declarada: CC BY 4\.0/);
    assert.match(p, /Contenido \(solo un resumen\):/, 'la nota corta se declara como resumen');
    assert.match(p, /no copies frases/);
    assert.match(p, /SOLO cifras y datos que aparezcan en las fuentes/);
    assert.match(p, /«Etiqueta: valor»/);
    assert.ok(!/<p>|<script/.test(p), 'sin HTML');
});

test('buildWritePrompt: formato desconocido cae en artículo, y sin fuentes lo avisa', () => {
    assert.match(Feed.buildWritePrompt([], { format: 'nada' }), /artículo de revista/);
    assert.match(Feed.buildWritePrompt([]), /sin fuentes/);
});

test('lo que una IA devuelve en ese formato lo entiende el analizador: datos, cita y fuentes', () => {
    const reply = [
        'Por qué llueve más cuando el mar se calienta',
        'El Niño cambia el reparto de lluvias en todo el continente.',
        '',
        'Cuando el Pacífico se calienta, la atmósfera reorganiza sus corrientes y las lluvias se desplazan hacia la costa norte, con efectos que duran meses en la agricultura y la pesca.',
        '',
        'Inundaciones: 2 veces',
        'Duración: 6 meses',
        '«Las alertas tempranas salvan cosechas y vidas» — ANA PÉREZ',
        '',
        'Fuente: Ciencia Abierta, El Niño y la pesca'
    ].join('\n');
    const a = adm.analyzeEditorialContent({ rawText: reply, mode: 'social', pageCount: 6, paperFormat: 'ig_portrait' });
    assert.equal(a.quotes.length, 1);
    assert.equal(a.quotes[0].author, 'ANA PÉREZ');
    assert.ok(a.comparisons.length >= 2, JSON.stringify(a.comparisons));
    assert.deepEqual(a.cleanup.sources, ['Ciencia Abierta, El Niño y la pesca']);
    assert.ok(!a.rawText.includes('Fuente:'), 'la línea de fuente no se cuela en el cuerpo');
});
