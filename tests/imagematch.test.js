const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { normalize, stem, termCounts, scoreImages, pickImages } = require('../js/lib/imagematch.js');

// ---- Banco real (los archivos de datos son scripts del navegador: se evalúan aislados) ----------------------------------
const root = path.join(__dirname, '..');
const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(root, 'js/data/image-bank.js'), 'utf8') + '\n;this.BANK = IMAGE_BANK; this.DATA = IMAGE_DATA;', ctx);
const BANK = JSON.parse(JSON.stringify(ctx.BANK)); // mismo prototipo que el resto de la prueba
const THEMES = ['architecture', 'fashion', 'music', 'technology', 'art'];
for (const t of THEMES) vm.runInContext(fs.readFileSync(path.join(root, 'js/data/images', t + '.js'), 'utf8'), ctx);
const DATA = ctx.DATA;

const synthetic = () => [
    { id: 'a', theme: 'x', title: 'Fachada de cristal', tags: ['fachada', 'cristal', 'edificio'] },
    { id: 'b', theme: 'x', title: 'Guitarra eléctrica', tags: ['guitarra', 'rock', 'edificio'] },
    { id: 'c', theme: 'y', title: 'Vestido de noche', tags: ['vestido', 'noche', 'gala'] },
    { id: 'd', theme: 'y', title: 'Sombrero', tags: ['sombrero', 'moda'] }
];

test('normalize quita acentos, mayúsculas y signos', () => {
    assert.equal(normalize('  ¡Tipografía, ARQUITECTÓNICA!  '), 'tipografia arquitectonica');
    assert.equal(normalize(null), '');
    assert.equal(normalize('N.º 42 — Otoño'), 'n 42 otono'.replace('otono', 'otono'));
});

test('stem une plurales y familias de palabras', () => {
    assert.equal(stem('guitarras'), stem('guitarra'));
    assert.equal(stem('arquitectura'), stem('arquitectonico'));
    assert.equal(stem('espacio'), stem('espacial'));
    assert.equal(stem('fachadas'), stem('fachada'));
    assert.equal(stem('luces'), 'luc');
    assert.notEqual(stem('musica'), stem('moda'));
});

test('termCounts ignora palabras vacías, números y palabras muy cortas, y cuenta repeticiones', () => {
    const t = termCounts('La guitarra y la guitarra del año 2026 en un concierto');
    assert.equal(t.get(stem('guitarra')), 2);
    assert.ok(t.has(stem('concierto')));
    for (const bad of ['la', 'del', 'un', 'en', '2026', 'y']) assert.equal(t.has(bad), false, bad);
});

test('scoreImages: gana la imagen cuyas etiquetas coinciden con el texto', () => {
    const [best] = scoreImages('Una fachada de cristal frente al parque', synthetic());
    assert.equal(best.image.id, 'a');
    assert.ok(best.textScore > 0 && best.matched.length >= 2);
    assert.equal(scoreImages('guitarras y rock', synthetic())[0].image.id, 'b');
});

test('scoreImages: una etiqueta rara pesa más que una común', () => {
    // "edificio" aparece en 2 imágenes (común); "gala" en 1 (rara)
    const common = scoreImages('edificio', synthetic()).find(s => s.image.id === 'a').textScore;
    const rare = scoreImages('gala', synthetic()).find(s => s.image.id === 'c').textScore;
    assert.ok(rare > common, `${rare} debería superar a ${common}`);
});

test('scoreImages: el título cuenta menos que las etiquetas', () => {
    const bank = [
        { id: 'tag', theme: 'x', title: 'Otra cosa', tags: ['nube'] },
        { id: 'title', theme: 'x', title: 'Una nube', tags: ['otra'] }
    ];
    const s = scoreImages('nube', bank);
    assert.equal(s[0].image.id, 'tag');
    assert.ok(s[0].textScore > s[1].textScore && s[1].textScore > 0);
});

test('scoreImages: la temática activa suma una bonificación, sin tapar una coincidencia fuerte', () => {
    const weak = scoreImages('algo sin relación', synthetic(), { theme: 'y' });
    assert.ok(weak[0].image.theme === 'y', 'sin coincidencias manda la temática');
    const strong = scoreImages('guitarra rock edificio', synthetic(), { theme: 'y', themeBonus: 1.5 });
    assert.equal(strong[0].image.id, 'b', 'una coincidencia fuerte supera a la bonificación');
});

test('pickImages devuelve imágenes distintas, respeta exclude y count', () => {
    const picks = pickImages('guitarra y vestido de noche', synthetic(), { count: 2, rng: () => 0.5 });
    assert.equal(picks.length, 2);
    assert.notEqual(picks[0].image.id, picks[1].image.id);
    const ex = pickImages('guitarra', synthetic(), { count: 2, exclude: ['b'], rng: () => 0.5 });
    assert.ok(ex.every(p => p.image.id !== 'b'));
    assert.equal(pickImages('x', synthetic(), { count: 0 }).length, 0);
    assert.equal(pickImages('x', [], { count: 2 }).length, 0);
    assert.equal(pickImages('guitarra', synthetic(), { count: 10, rng: () => 0.5 }).length, 4, 'no más que las disponibles');
});

test('pickImages es determinista con rng fijo y varía con otro rng sin romper el orden de las claras ganadoras', () => {
    const a = pickImages('fachada de cristal', synthetic(), { count: 2, rng: () => 0.5 }).map(p => p.image.id);
    const b = pickImages('fachada de cristal', synthetic(), { count: 2, rng: () => 0.5 }).map(p => p.image.id);
    assert.deepEqual(a, b);
    for (let i = 0; i < 20; i++) {
        assert.equal(pickImages('fachada de cristal', synthetic(), { count: 1, rng: Math.random })[0].image.id, 'a', 'una coincidencia clara siempre gana');
    }
});

test('pickImages sin coincidencias elige entre las imágenes de la temática activa', () => {
    const seen = new Set();
    for (let i = 0; i < 40; i++) {
        const p = pickImages('lorem ipsum dolor sit amet', synthetic(), { theme: 'y', count: 1, rng: Math.random })[0];
        assert.equal(p.image.theme, 'y');
        seen.add(p.image.id);
    }
    assert.equal(seen.size, 2, 'las dos imágenes de la temática salen alguna vez (hay variedad)');
});

// ---- Con el banco real ----------------------------------------------------------------------------------------------

const top = (text, theme = null, n = 1) => pickImages(text, BANK, { theme, count: n, rng: () => 0.5 }).map(p => p.image);

test('banco real: un texto de cada ámbito trae imágenes de ese ámbito', () => {
    assert.equal(top('El violín, la guitarra y el piano en un concierto de jazz')[0].theme, 'music');
    assert.equal(top('Telescopio espacial, cohetes y satélites de la NASA')[0].theme, 'technology');
    assert.equal(top('Moda: vestido de alta costura, encaje y tejidos de noche')[0].theme, 'fashion');
    assert.equal(top('Rascacielos de hormigón, brutalismo y fachadas de vidrio')[0].theme, 'architecture');
    assert.equal(top('Pintura abstracta sobre lienzo: color, gesto y expresionismo')[0].theme, 'art');
});

test('banco real: el texto manda sobre la temática activa cuando la coincidencia es clara', () => {
    assert.equal(top('guitarra jazz vinilo concierto', 'architecture')[0].theme, 'music');
    assert.equal(top('telescopio cohete galaxias', 'fashion')[0].theme, 'technology');
});

test('banco real: sin coincidencias, la temática activa decide', () => {
    for (const theme of THEMES) {
        const imgs = pickImages('zzz qqq vvv', BANK, { theme, count: 2, rng: Math.random }).map(p => p.image);
        assert.ok(imgs.every(i => i.theme === theme), theme);
    }
});

test('banco real: los textos de ejemplo de cada temática eligen imágenes de su temática', () => {
    const themesData = fs.readFileSync(path.join(root, 'js/data/themes.js'), 'utf8');
    const tctx = vm.createContext({});
    vm.runInContext(themesData + '\n;this.T = EDITORIAL_THEMES;', tctx);
    for (const [id, theme] of Object.entries(tctx.T)) {
        const text = [theme.headlines[0], theme.decks[0], theme.quotes[0].text, theme.bodySentences.slice(0, 4).join(' ')].join(' ');
        const imgs = pickImages(text, BANK, { theme: id, count: 2, rng: () => 0.5 }).map(p => p.image);
        assert.equal(imgs.length, 2);
        assert.ok(imgs.some(i => i.theme === id), `${id}: ${imgs.map(i => i.id).join(', ')}`);
    }
});

// ---- Integridad de los datos del banco ----------------------------------------------------------------------------------

test('banco: 10 imágenes por temática, ids únicos y estructura completa', () => {
    assert.equal(BANK.length, 50);
    assert.equal(new Set(BANK.map(i => i.id)).size, 50, 'ids repetidos');
    for (const t of THEMES) assert.equal(BANK.filter(i => i.theme === t).length, 10, t);
    for (const i of BANK) {
        assert.match(i.id, /^[a-z0-9-]+$/);
        assert.ok(THEMES.includes(i.theme), i.id);
        assert.ok(i.title && i.title.length > 5, i.id);
        assert.ok(i.w > 0 && i.h > 0 && Math.max(i.w, i.h) <= 1000, `${i.id} tamaño`);
        assert.ok(i.author && i.author.length > 1, `${i.id} autoría`);
    }
});

test('banco: solo licencias sin obligación de atribución y enlace de origen verificable', () => {
    for (const i of BANK) {
        assert.ok(['CC0', 'Dominio público'].includes(i.license), `${i.id}: ${i.license}`);
        assert.match(i.source, /^https:\/\/commons\.wikimedia\.org\/wiki\/File:/, i.id);
    }
});

test('banco: etiquetas útiles (8+), normalizadas y sin palabras vacías', () => {
    for (const i of BANK) {
        assert.ok(i.tags.length >= 8, `${i.id}: ${i.tags.length} etiquetas`);
        for (const t of i.tags) {
            assert.equal(t, normalize(t), `${i.id}: etiqueta sin normalizar "${t}"`);
            assert.ok(t.length >= 3, `${i.id}: "${t}" demasiado corta`);
        }
        assert.equal(new Set(i.tags).size, i.tags.length, `${i.id}: etiquetas repetidas`);
    }
});

test('banco: cada imagen tiene datos JPEG incrustados, de tamaño razonable', () => {
    for (const i of BANK) {
        const url = DATA[i.id];
        assert.ok(url, `${i.id}: sin datos`);
        assert.match(url, /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/, i.id);
        const bytes = Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
        assert.equal(bytes[0], 0xFF); assert.equal(bytes[1], 0xD8); // cabecera JPEG
        assert.ok(bytes.length > 15000 && bytes.length < 260000, `${i.id}: ${bytes.length} bytes`);
    }
    assert.equal(Object.keys(DATA).length, BANK.length, 'datos sin metadatos o al revés');
});

test('banco: el JPEG tiene las dimensiones declaradas', () => {
    const dims = (buf) => { // busca el marcador SOF0/SOF2
        let p = 2;
        while (p < buf.length) {
            if (buf[p] !== 0xFF) { p++; continue; }
            const m = buf[p + 1];
            if (m >= 0xC0 && m <= 0xC2) return { h: buf.readUInt16BE(p + 5), w: buf.readUInt16BE(p + 7) };
            p += 2 + buf.readUInt16BE(p + 2);
        }
        return null;
    };
    for (const i of BANK) {
        const buf = Buffer.from(DATA[i.id].slice(DATA[i.id].indexOf(',') + 1), 'base64');
        const d = dims(buf);
        assert.deepEqual(d, { w: i.w, h: i.h }, i.id);
    }
});
