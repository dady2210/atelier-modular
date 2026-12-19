const test = require('node:test');
const assert = require('node:assert/strict');
const {
    parseCssColor, PDF_FONT_FAMILIES, firstFamily, matchWeight, pickFontFace, fontFileUrl,
    roundedRectPath, rotationAbout, applyMatrix, splitWordByLines, characterSpacingFor,
    mmToPt, ptToMm, normalizePdfOptions, bleedLayout, touchesEdges, extendBox, rgbToCmyk, rgbaToCmykBytes
} = require('../js/lib/pdf-utils.js');

test('parseCssColor entiende rgb, rgba (coma y espacio), hex y transparent', () => {
    assert.deepEqual(parseCssColor('rgb(245, 158, 11)'), { r: 245, g: 158, b: 11, a: 1 });
    assert.deepEqual(parseCssColor('rgba(9, 9, 11, 0.5)'), { r: 9, g: 9, b: 11, a: 0.5 });
    assert.deepEqual(parseCssColor('rgb(10 20 30 / 25%)'), { r: 10, g: 20, b: 30, a: 0.25 });
    assert.deepEqual(parseCssColor('#f59e0b'), { r: 245, g: 158, b: 11, a: 1 });
    assert.deepEqual(parseCssColor('#fff'), { r: 255, g: 255, b: 255, a: 1 });
    assert.equal(parseCssColor('transparent').a, 0);
    assert.equal(parseCssColor('rgba(0, 0, 0, 0)').a, 0);
    assert.equal(parseCssColor('').a, 0);
});

test('parseCssColor acota canales fuera de rango', () => {
    const c = parseCssColor('rgb(300, -5, 12)');
    assert.deepEqual([c.r, c.g, c.b], [255, 0, 12]);
});

test('firstFamily toma la primera familia sin comillas', () => {
    assert.equal(firstFamily('"Cormorant Garamond", "Playfair Display", serif'), 'cormorant garamond');
    assert.equal(firstFamily("'Space Grotesk', sans-serif"), 'space grotesk');
    assert.equal(firstFamily(''), '');
});

test('matchWeight sigue las reglas de coincidencia de CSS', () => {
    const jb = [400, 500];
    assert.equal(matchWeight(jb, 400), 400);
    assert.equal(matchWeight(jb, 700), 500, '700 sin 700 ni más pesado → la más pesada disponible');
    assert.equal(matchWeight(jb, 800), 500);
    assert.equal(matchWeight(jb, 300), 400, '300 sin ligeras → la siguiente más pesada');
    const inter = [300, 400, 500, 600, 700];
    assert.equal(matchWeight(inter, 800), 700);
    assert.equal(matchWeight(inter, 900), 700);
    assert.equal(matchWeight(inter, 450), 500, 'entre 400 y 500 se prefiere subir hasta 500');
    assert.equal(matchWeight([400, 700], 500), 400, '500 sin 500: primero la inferior (400) antes que la superior');
    assert.equal(matchWeight([600], 400), 600, 'una sola cara disponible');
    assert.equal(matchWeight([], 400), null);
});

test('pickFontFace: caras reales, cursiva real y cursiva sintética', () => {
    assert.deepEqual(pickFontFace('"Cormorant Garamond", serif', '400', 'italic'), { id: 'cormorant-garamond', weight: 400, style: 'italic', faux: false });
    assert.deepEqual(pickFontFace('Anton, sans-serif', '800', 'normal'), { id: 'anton', weight: 400, style: 'normal', faux: false });
    // JetBrains Mono no tiene cursiva cargada: cara normal + inclinación sintética
    assert.deepEqual(pickFontFace('"JetBrains Mono", monospace', '400', 'italic'), { id: 'jetbrains-mono', weight: 400, style: 'normal', faux: true });
    assert.deepEqual(pickFontFace('Inter', 'bold', 'normal'), { id: 'inter', weight: 700, style: 'normal', faux: false });
    assert.equal(pickFontFace('Comic Sans MS', '400', 'normal'), null);
});

test('toda cara que pickFontFace pueda devolver para los pesos de la app tiene una URL válida', () => {
    for (const [name, entry] of Object.entries(PDF_FONT_FAMILIES)) {
        for (const style of ['normal', 'italic']) {
            for (const w of [100, 300, 400, 500, 600, 700, 800, 900]) {
                const face = pickFontFace(name, String(w), style);
                assert.ok(face && face.weight, `${name} ${w} ${style}`);
                const list = face.style === 'italic' ? entry.italic : entry.normal;
                assert.ok(list.includes(face.weight), `${name}: ${face.weight}/${face.style} no está entre los pesos cargados`);
                assert.match(fontFileUrl(face), /^https:\/\/cdn\.jsdelivr\.net\/npm\/@fontsource\/[a-z-]+@5\/files\/[a-z-]+-latin-\d{3}-(normal|italic)\.woff$/);
            }
        }
    }
});

test('los pesos declarados coinciden con los que carga la página (Grilla.html)', () => {
    const html = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'Grilla.html'), 'utf8');
    const link = html.match(/fonts\.googleapis\.com\/css2\?([^"]+)"/)[1];
    for (const fam of link.split('&family=').map(s => s.replace(/^family=/, ''))) {
        const name = decodeURIComponent(fam.split(':')[0]).replace(/\+/g, ' ').toLowerCase().replace(/&display=swap$/, '');
        assert.ok(PDF_FONT_FAMILIES[name], `familia "${name}" cargada en la página pero sin equivalente PDF`);
    }
    assert.equal(Object.keys(PDF_FONT_FAMILIES).length, link.split('&family=').length);
});

test('roundedRectPath produce un trazado cerrado y acota el radio', () => {
    assert.equal(roundedRectPath(10, 6, 0), 'M0 0H10V6H0Z');
    const p = roundedRectPath(100, 20, 999); // radio mayor que media altura → pastilla
    assert.ok(p.startsWith('M10 0H90A10 10'), p);
    assert.ok(p.endsWith('Z'));
    assert.equal((p.match(/A/g) || []).length, 4);
});

test('rotationAbout gira alrededor de un punto y conserva ese punto', () => {
    const m = rotationAbout(100, 200, 30);
    const c = applyMatrix(m, 100, 200);
    assert.ok(Math.abs(c.x - 100) < 1e-9 && Math.abs(c.y - 200) < 1e-9);
    // 90° horario en pantalla (y hacia arriba): el punto a la derecha del centro pasa a estar debajo
    const r = applyMatrix(rotationAbout(0, 0, 90), 10, 0);
    assert.ok(Math.abs(r.x) < 1e-9 && Math.abs(r.y + 10) < 1e-9, JSON.stringify(r));
    // -10° (antihorario, como el eje constructivista): el punto a la derecha sube
    const up = applyMatrix(rotationAbout(0, 0, -10), 100, 0);
    assert.ok(up.y > 0 && Math.abs(Math.hypot(up.x, up.y) - 100) < 1e-9);
});

test('rotationAbout con ángulo 0 es la identidad', () => {
    const m = rotationAbout(55, 66, 0);
    [1, 0, 0, 1, 0, 0].forEach((v, i) => assert.ok(Math.abs(m[i] - v) < 1e-9, `m[${i}]=${m[i]}`));
});

const ch = (c, top, left, width = 6) => ({ ch: c, top, left, right: left + width, width });

test('splitWordByLines: palabra en una sola línea', () => {
    const segs = splitWordByLines([ch('h', 10, 0), ch('o', 10, 6), ch('l', 10, 12), ch('a', 10, 18)]);
    assert.equal(segs.length, 1);
    assert.deepEqual([segs[0].text, segs[0].left, segs[0].right], ['hola', 0, 24]);
});

test('splitWordByLines: corte con guion blando visible añade el guion en la primera línea', () => {
    const segs = splitWordByLines([
        ch('t', 10, 100), ch('i', 10, 106), ch('­', 10, 112, 4),
        ch('p', 30, 0), ch('o', 30, 6)
    ]);
    assert.equal(segs.length, 2);
    assert.equal(segs[0].text, 'ti-');
    assert.equal(segs[0].hyphen, true);
    assert.equal(segs[1].text, 'po');
});

test('splitWordByLines: un guion blando sin anchura (invisible) se descarta', () => {
    const segs = splitWordByLines([ch('a', 10, 0), ch('­', 10, 6, 0), ch('b', 10, 6)]);
    assert.equal(segs.length, 1);
    assert.equal(segs[0].text, 'ab');
});

test('splitWordByLines tolera diferencias pequeñas de altura en la misma línea', () => {
    const segs = splitWordByLines([ch('a', 10, 0), ch('b', 11.2, 6), ch('c', 9.4, 12)]);
    assert.equal(segs.length, 1);
});

test('characterSpacingFor reparte la diferencia de ancho y descarta ajustes absurdos', () => {
    assert.equal(characterSpacingFor(50, 56, 7, 12), 1);
    assert.equal(characterSpacingFor(50, 44, 7, 12), -1);
    assert.equal(characterSpacingFor(50, 50, 7, 12), 0);
    assert.equal(characterSpacingFor(50, 50, 1, 12), 0, 'una sola letra: sin espaciado');
    assert.equal(characterSpacingFor(10, 200, 4, 12), 0, 'ajuste desproporcionado: se ignora');
});

// ---- Opciones de impresión ------------------------------------------------------------------------------------------

test('mmToPt y ptToMm son inversas y 25,4 mm = 72 pt', () => {
    assert.ok(Math.abs(mmToPt(25.4) - 72) < 1e-9);
    assert.ok(Math.abs(ptToMm(mmToPt(3)) - 3) < 1e-9);
    assert.ok(Math.abs(mmToPt(210) - 595.28) < 0.01, 'A4 = 595,28 pt');
});

test('normalizePdfOptions acepta lo válido y corrige lo inválido', () => {
    assert.deepEqual(normalizePdfOptions({ bleedMm: 3, marks: true, color: 'cmyk' }), { bleedMm: 3, marks: true, color: 'cmyk' });
    assert.deepEqual(normalizePdfOptions(undefined), { bleedMm: 0, marks: false, color: 'rgb' });
    assert.deepEqual(normalizePdfOptions(null), { bleedMm: 0, marks: false, color: 'rgb' });
    assert.deepEqual(normalizePdfOptions('x'), { bleedMm: 0, marks: false, color: 'rgb' });
    assert.equal(normalizePdfOptions({ bleedMm: -4 }).bleedMm, 0);
    assert.equal(normalizePdfOptions({ bleedMm: 99 }).bleedMm, 10);
    assert.equal(normalizePdfOptions({ bleedMm: 'tres' }).bleedMm, 0);
    assert.equal(normalizePdfOptions({ bleedMm: 3.3 }).bleedMm, 3.5, 'medio milímetro');
    assert.equal(normalizePdfOptions({ marks: 'sí' }).marks, false, 'solo true activa las marcas');
    assert.equal(normalizePdfOptions({ color: 'pantone' }).color, 'rgb');
});

test('bleedLayout sin sangrado ni marcas deja la página igual que el corte', () => {
    const l = bleedLayout(595, 842, 0, false);
    assert.deepEqual([l.pageW, l.pageH, l.margin], [595, 842, 0]);
    assert.deepEqual(l.trimBox, [0, 0, 595, 842]);
    assert.deepEqual(l.bleedBox, [0, 0, 595, 842]);
    assert.equal(l.markLines.length, 0);
});

test('bleedLayout con sangrado: la página crece por los cuatro lados y el corte queda centrado', () => {
    const bleed = mmToPt(3);
    const l = bleedLayout(595, 842, bleed, false);
    assert.ok(Math.abs(l.pageW - (595 + 2 * bleed)) < 1e-9 && Math.abs(l.pageH - (842 + 2 * bleed)) < 1e-9);
    assert.deepEqual(l.trimBox, [bleed, bleed, 595, 842]);
    assert.ok(Math.abs(l.bleedBox[0]) < 1e-9 && Math.abs(l.bleedBox[1]) < 1e-9, 'el sangrado empieza en el borde de la página');
    assert.ok(Math.abs(l.bleedBox[2] - l.pageW) < 1e-9 && Math.abs(l.bleedBox[3] - l.pageH) < 1e-9, 'y la cubre entera');
    assert.equal(l.markLines.length, 0);
});

test('bleedLayout con marcas: 8 trazos fuera del sangrado, en las cuatro esquinas', () => {
    for (const bleedMm of [0, 3, 5]) {
        const bleed = mmToPt(bleedMm);
        const l = bleedLayout(595, 842, bleed, true);
        assert.equal(l.markLines.length, 8, 'dos trazos por esquina');
        const [tx, ty, tw, th] = l.trimBox;
        const gapNeeded = Math.max(bleed, mmToPt(3));
        for (const [x1, y1, x2, y2] of l.markLines) {
            const horizontal = Math.abs(y1 - y2) < 1e-9;
            // el trazo está sobre una línea de corte y nunca invade el sangrado ni sale de la página
            for (const [x, y] of [[x1, y1], [x2, y2]]) {
                assert.ok(x >= -1e-9 && x <= l.pageW + 1e-9 && y >= -1e-9 && y <= l.pageH + 1e-9, 'dentro de la página');
                const dx = Math.max(tx - x, 0, x - (tx + tw));
                const dy = Math.max(ty - y, 0, y - (ty + th));
                const outside = horizontal ? dx : dy;
                assert.ok(outside >= gapNeeded - 1e-9, `el trazo debe empezar al menos a ${gapNeeded.toFixed(1)} pt del corte (${outside.toFixed(2)})`);
            }
            if (horizontal) assert.ok([ty, ty + th].some(v => Math.abs(v - y1) < 1e-9), 'horizontal sobre un borde de corte');
            else assert.ok([tx, tx + tw].some(v => Math.abs(v - x1) < 1e-9), 'vertical sobre un borde de corte');
        }
        assert.ok(Math.abs(l.pageW - (595 + 2 * (gapNeeded + mmToPt(5)))) < 1e-9);
    }
});

test('las marcas miden 5 mm y están separadas al menos 3 mm del corte (aunque no haya sangrado)', () => {
    const l = bleedLayout(595, 842, 0, true);
    assert.ok(Math.abs(l.gap - mmToPt(3)) < 1e-9);
    const [x1, , x2] = l.markLines.find(m => Math.abs(m[1] - m[3]) < 1e-9);
    assert.ok(Math.abs(Math.abs(x2 - x1) - mmToPt(5)) < 1e-9);
});

test('touchesEdges y extendBox: solo los bordes tocados se extienden', () => {
    const W = 595, H = 842;
    assert.deepEqual(touchesEdges({ x: 0, y: 0, w: 595, h: 842 }, W, H), { l: true, t: true, r: true, b: true });
    assert.deepEqual(touchesEdges({ x: 22, y: 22, w: 551, h: 798 }, W, H), { l: false, t: false, r: false, b: false });
    assert.deepEqual(touchesEdges({ x: 0, y: 100, w: 300, h: 200 }, W, H), { l: true, t: false, r: false, b: false });
    assert.deepEqual(touchesEdges({ x: 0.5, y: 0.2, w: 594.4, h: 841.9 }, W, H), { l: true, t: true, r: true, b: true }, 'tolerancia de medio punto');
    const box = { x: 0, y: 100, w: 300, h: 200 };
    assert.deepEqual(extendBox(box, { l: true, t: false, r: false, b: false }, 8), { x: -8, y: 100, w: 308, h: 200 });
    assert.deepEqual(extendBox({ x: 0, y: 0, w: 595, h: 842 }, { l: true, t: true, r: true, b: true }, 8.5), { x: -8.5, y: -8.5, w: 612, h: 859 });
    assert.deepEqual(extendBox(box, { l: false, t: false, r: false, b: false }, 8), box);
});

test('rgbToCmyk: blanco, negro y grises usan solo la tinta negra', () => {
    assert.deepEqual(rgbToCmyk(255, 255, 255), { c: 0, m: 0, y: 0, k: 0 });
    assert.deepEqual(rgbToCmyk(0, 0, 0), { c: 0, m: 0, y: 0, k: 1 });
    const darkText = rgbToCmyk(9, 9, 11); // el negro del texto de la aplicación
    assert.deepEqual(darkText, { c: 0, m: 0, y: 0, k: 1 }, 'el texto negro sale en K=100 % puro');
    const gray = rgbToCmyk(128, 128, 128);
    assert.ok(gray.c === 0 && gray.m === 0 && gray.y === 0 && Math.abs(gray.k - 0.498) < 0.01);
});

test('rgbToCmyk: colores primarios y valores siempre en 0..1', () => {
    const red = rgbToCmyk(255, 0, 0);
    assert.ok(Math.abs(red.m - 1) < 1e-9 && Math.abs(red.y - 1) < 1e-9 && red.c === 0 && red.k === 0);
    const amber = rgbToCmyk(245, 158, 11); // tinta ámbar de la app
    assert.ok(amber.k < 0.1 && amber.y > 0.9 && amber.m > 0.3 && amber.c === 0, JSON.stringify(amber));
    for (const [r, g, b] of [[0, 0, 255], [11, 20, 38], [245, 239, 227], [251, 231, 227], [227, 234, 220], [37, 99, 235], [139, 92, 246], [225, 29, 72]]) {
        const c = rgbToCmyk(r, g, b);
        for (const v of [c.c, c.m, c.y, c.k]) assert.ok(v >= -1e-9 && v <= 1 + 1e-9, `${[r, g, b]} → ${JSON.stringify(c)}`);
    }
});

test('rgbToCmyk: la conversión es coherente (volver a RGB da el color original)', () => {
    for (const [r, g, b] of [[245, 158, 11], [37, 99, 235], [139, 92, 246], [225, 29, 72], [5, 150, 105], [11, 20, 38]]) {
        const c = rgbToCmyk(r, g, b);
        const back = [255 * (1 - c.c) * (1 - c.k), 255 * (1 - c.m) * (1 - c.k), 255 * (1 - c.y) * (1 - c.k)];
        [r, g, b].forEach((v, i) => assert.ok(Math.abs(back[i] - v) < 1, `${[r, g, b]} → ${back.map(Math.round)}`));
    }
});

test('rgbaToCmykBytes: 4 bytes por píxel, mismos resultados que rgbToCmyk y neutros solo en K', () => {
    const px = new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255, 245, 158, 11, 255, 128, 128, 128, 255, 9, 9, 11, 255]);
    const out = rgbaToCmykBytes(px);
    assert.equal(out.length, 20);
    assert.deepEqual(Array.from(out.slice(0, 4)), [0, 0, 0, 0], 'blanco');
    assert.deepEqual(Array.from(out.slice(4, 8)), [0, 0, 0, 255], 'negro');
    const amber = rgbToCmyk(245, 158, 11);
    [amber.c, amber.m, amber.y, amber.k].forEach((v, i) => assert.ok(Math.abs(out[8 + i] - Math.round(v * 255)) <= 1, 'ámbar canal ' + i));
    assert.deepEqual(Array.from(out.slice(12, 16)).slice(0, 3), [0, 0, 0], 'gris sin color');
    assert.ok(Math.abs(out[15] - 127) <= 1);
    assert.deepEqual(Array.from(out.slice(16, 20)), [0, 0, 0, 255], 'negro del texto = K 100 %');
});
