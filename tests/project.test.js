const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {
    MODULE_KEYS, sanitizeProject, createHistory, buildThemeTexts, normalizeHex, computeTemplateSlots,
    DESIGN_KEYS, extractDesign, sanitizeDesign, stableStringify, sanitizeFavorites,
    trackAt, trackSpan, moveSlot, resizeSlot, slotsOverlap, slotsEqual, countDesignCombinations, FONT_PAIRS,
    sanitizeOverhang, normalizeOverhang, overhangAmount
} = require('../js/lib/project.js');

// Los archivos de datos son scripts del navegador (const globales): se evalúan en un contexto aislado.
function loadDataGlobals() {
    const ctx = vm.createContext({});
    const read = (f) => fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8');
    vm.runInContext(read('data/themes.js') + '\n;this.EDITORIAL_THEMES = EDITORIAL_THEMES;', ctx);
    vm.runInContext(read('data/layouts.js') + '\n;this.LAYOUTS = { FULL_PAGE_TEMPLATES_4X6, PAPER_FORMATS, GRID_FAMILIES, STYLE_DESCRIPTIONS, PAPER_TONES, PALETTES };', ctx);
    return { themes: ctx.EDITORIAL_THEMES, layouts: ctx.LAYOUTS };
}
const { themes, layouts } = loadDataGlobals();

const CTX = {
    paperFormats: Object.keys(layouts.PAPER_FORMATS),
    gridFamilies: Object.keys(layouts.GRID_FAMILIES),
    themes: Object.keys(themes),
    paperTones: Object.keys(layouts.PAPER_TONES)
};

const validDoc = () => ({
    cols: 4, rows: 6, gap: 10, margin: 22, paperTheme: 'white', fontPair: 'swiss',
    tracking: 0.02, leading: 1.4, wordSpacing: 0, bodyAlign: 'justify', hyphens: true,
    baselineStep: 18, paperFormat: 'a3', gridFamily: 'brutalist', currentTheme: 'fashion',
    accentColor: '#E11D48', imageFilter: 'bw', viewMode: 'spread',
    modules: {
        headline: { id: 'x', label: 'x', text: 'Hola', locked: true },
        heroImg: { url: 'https://images.unsplash.com/a.jpg', caption: 'FIG. 01' }
    },
    currentSlots: { headline: { c: 1, cs: 4, r: 1, rs: 1 }, heroImg: { c: 1, cs: 2, r: 2, rs: 3 } }
});

// ---- sanitizeProject -------------------------------------------------------------------------------

test('sanitizeProject acepta un documento válido y normaliza el color', () => {
    const r = sanitizeProject(validDoc(), CTX);
    assert.equal(r.ok, true);
    assert.deepEqual(r.warnings, []);
    assert.equal(r.state.accentColor, '#e11d48');
    assert.equal(r.state.paperFormat, 'a3');
    assert.equal(r.state.modules.headline.locked, true);
    assert.equal(r.state.modules.headline.id, undefined, 'solo campos conocidos');
    assert.deepEqual(r.state.currentSlots.heroImg, { c: 1, cs: 2, r: 2, rs: 3 });
});

test('sanitizeProject acepta el envoltorio {state} de exportProjectJSON', () => {
    const r = sanitizeProject({ generator: 'x', version: '3.0', state: validDoc() }, CTX);
    assert.equal(r.ok, true);
    assert.equal(r.state.currentTheme, 'fashion');
});

test('sanitizeProject rechaza entradas que no son proyectos', () => {
    for (const bad of [null, undefined, 42, 'texto', [], [1, 2], {}, { foo: 1 }]) {
        assert.equal(sanitizeProject(bad, CTX).ok, false, `debería rechazar ${JSON.stringify(bad)}`);
    }
});

test('sanitizeProject descarta URLs peligrosas en imágenes', () => {
    const doc = validDoc();
    doc.modules.heroImg.url = 'javascript:alert(1)';
    doc.modules.secondaryImg = { url: 'data:image/svg+xml;base64,PHN2Zz4=' };
    const r = sanitizeProject(doc, CTX);
    assert.equal(r.state.modules.heroImg.url, undefined);
    assert.equal(r.state.modules.secondaryImg.url, undefined);
    assert.ok(r.warnings.some(w => w.includes('heroImg.url')));
});

test('sanitizeProject descarta enumeraciones y rangos inválidos sin tumbar el resto', () => {
    const doc = validDoc();
    doc.paperFormat = 'a0';
    doc.gridFamily = '<script>';
    doc.gap = 9999;
    doc.margin = 'mucho';
    doc.leading = NaN;
    doc.viewMode = 'triple';
    doc.hyphens = 'sí';
    const r = sanitizeProject(doc, CTX);
    assert.equal(r.ok, true);
    for (const k of ['paperFormat', 'gridFamily', 'gap', 'margin', 'leading', 'viewMode', 'hyphens']) {
        assert.equal(k in r.state, false, `${k} no debería pasar`);
    }
    assert.equal(r.state.fontPair, 'swiss');
    assert.equal(r.warnings.length, 7);
});

test('sanitizeProject exige un par cols/rows soportado', () => {
    const ok = sanitizeProject({ cols: 6, rows: 8, gap: 4 }, CTX);
    assert.equal(ok.state.cols, 6);
    const bad = sanitizeProject({ cols: 5, rows: 8, gap: 4 }, CTX);
    assert.equal('cols' in bad.state, false);
    assert.equal('rows' in bad.state, false);
});

test('sanitizeProject descarta currentSlots que se salen de la matriz', () => {
    const doc = validDoc();
    doc.currentSlots.heroImg = { c: 4, cs: 2, r: 1, rs: 1 };
    const r = sanitizeProject(doc, CTX);
    assert.equal('currentSlots' in r.state, false);
    // en 6×8 la misma posición sí cabe
    doc.cols = 6; doc.rows = 8;
    assert.ok(sanitizeProject(doc, CTX).state.currentSlots);
});

test('sanitizeProject ignora módulos desconocidos y no contamina prototipos', () => {
    const doc = JSON.parse('{"modules":{"__proto__":{"polluted":true},"evil":{"text":"x"},"headline":{"text":"ok","__proto__":{"polluted":true}}},"currentSlots":{"__proto__":{"c":1,"cs":1,"r":1,"rs":1}},"gap":4}');
    const r = sanitizeProject(doc, CTX);
    assert.equal(({}).polluted, undefined);
    assert.deepEqual(Object.keys(r.state.modules), ['headline']);
    assert.equal(Object.prototype.hasOwnProperty.call(r.state.modules.headline, 'polluted'), false);
});

test('sanitizeProject recorta textos excesivos y rechaza tipos incorrectos en campos de texto', () => {
    const doc = validDoc();
    doc.modules.headline.text = 'a'.repeat(50000);
    doc.modules.quote = { text: { evil: true }, author: 'Autor' };
    const r = sanitizeProject(doc, CTX);
    assert.equal(r.state.modules.headline.text.length, 20000);
    assert.equal(r.state.modules.quote.text, undefined);
    assert.equal(r.state.modules.quote.author, 'Autor');
});

test('sanitizeProject no deja pasar HTML escapado de forma distinta: el texto se conserva literal', () => {
    const doc = validDoc();
    doc.modules.headline.text = '<img src=x onerror=alert(1)>';
    assert.equal(sanitizeProject(doc, CTX).state.modules.headline.text, '<img src=x onerror=alert(1)>');
});

test('normalizeHex expande #abc y rechaza valores no hexadecimales', () => {
    assert.equal(normalizeHex('#ABC'), '#aabbcc');
    assert.equal(normalizeHex('#12345'), null);
    assert.equal(normalizeHex('red'), null);
    assert.equal(normalizeHex(null), null);
});

// ---- Historial ---------------------------------------------------------------------------------------

test('createHistory: deshacer y rehacer recorren las entradas', () => {
    const h = createHistory();
    h.push('a'); h.push('b'); h.push('c');
    assert.equal(h.canUndo(), true);
    assert.equal(h.undo(), 'b');
    assert.equal(h.undo(), 'a');
    assert.equal(h.undo(), null);
    assert.equal(h.canUndo(), false);
    assert.equal(h.redo(), 'b');
    assert.equal(h.redo(), 'c');
    assert.equal(h.redo(), null);
});

test('createHistory: un cambio nuevo tras deshacer descarta el futuro', () => {
    const h = createHistory();
    h.push(1); h.push(2); h.push(3);
    h.undo(); h.undo();
    h.push(9);
    assert.equal(h.canRedo(), false);
    assert.equal(h.undo(), 1);
    assert.equal(h.redo(), 9);
});

test('createHistory: respeta el límite descartando lo más antiguo', () => {
    const h = createHistory(3);
    [1, 2, 3, 4, 5].forEach(n => h.push(n));
    assert.equal(h.size(), 3);
    assert.equal(h.undo(), 4);
    assert.equal(h.undo(), 3);
    assert.equal(h.undo(), null);
});

test('createHistory: vacío no permite deshacer ni rehacer', () => {
    const h = createHistory();
    assert.equal(h.canUndo(), false);
    assert.equal(h.canRedo(), false);
    assert.equal(h.current(), null);
});

// ---- Textos por temática (regresión del bug de claves) --------------------------------------------------

test('cada temática define todas las claves que el motor necesita', () => {
    for (const [id, theme] of Object.entries(themes)) {
        for (const k of ['name', 'badge', 'accent', 'accentName', 'headlines', 'mastheads', 'decks', 'quotes', 'colophons', 'bodySentences']) {
            assert.ok(theme[k], `${id} no define "${k}"`);
        }
        assert.equal('Sidebars' in theme, false, `${id} conserva la clave antigua "Sidebars"`);
        assert.ok(normalizeHex(theme.accent), `${id}: acento inválido`);
    }
});

test('buildThemeTexts devuelve un parche para los seis módulos de texto en todas las temáticas', () => {
    for (const [id, theme] of Object.entries(themes)) {
        const patch = buildThemeTexts(theme, () => 0);
        assert.deepEqual(Object.keys(patch).sort(), ['body1', 'colophon', 'deck', 'headline', 'masthead', 'quote'], id);
        assert.ok(patch.masthead.pub && patch.masthead.meta, `${id}: masthead incompleto`);
        assert.ok(patch.colophon.title && patch.colophon.text, `${id}: colofón incompleto`);
        assert.ok(patch.quote.author, `${id}: cita sin autor`);
        assert.ok(patch.body1.text.length > 20, `${id}: cuerpo vacío`);
    }
});

test('buildThemeTexts usa el generador recibido y puede mezclar el cuerpo', () => {
    const theme = themes.architecture;
    assert.equal(buildThemeTexts(theme, () => 0).headline.text, theme.headlines[0]);
    assert.equal(buildThemeTexts(theme, () => 0.999).headline.text, theme.headlines[theme.headlines.length - 1]);

    const ordered = buildThemeTexts(theme, () => 0).body1.text;
    assert.equal(ordered, theme.bodySentences.slice(0, 6).join(' '));

    let n = 0;
    const shuffled = buildThemeTexts(theme, () => ((n++ * 0.37) % 1), { shuffleBody: true }).body1.text;
    assert.deepEqual(shuffled.split(' ').sort(), theme.bodySentences.join(' ').split(' ').sort(), 'misma bolsa de palabras');
});

test('buildThemeTexts omite los módulos para los que la temática no tiene datos', () => {
    assert.deepEqual(buildThemeTexts({ headlines: ['Solo titular'] }, () => 0), { headline: { text: 'Solo titular' } });
});

// ---- Datos de maquetación ----------------------------------------------------------------------------------

test('todas las plantillas ocupan módulos dentro de la retícula 4×6 y definen los 8 módulos', () => {
    const all = [layouts.FULL_PAGE_TEMPLATES_4X6, ...Object.values(layouts.GRID_FAMILIES).map(f => f.templates)].flat().filter(t => !t.native); // las nativas (Brockmann) se prueban aparte
    assert.ok(all.length >= 10);
    for (const tpl of all) {
        assert.deepEqual(Object.keys(tpl.slots).sort(), [...MODULE_KEYS].sort(), tpl.name);
        for (const [key, s] of Object.entries(tpl.slots)) {
            assert.ok(s.c >= 1 && s.c + s.cs - 1 <= 4, `${tpl.name}/${key}: columnas fuera de rango`);
            assert.ok(s.r >= 1 && s.r + s.rs - 1 <= 6, `${tpl.name}/${key}: filas fuera de rango`);
        }
    }
});

test('cada familia de retícula declara plantillas y descripción', () => {
    for (const [id, fam] of Object.entries(layouts.GRID_FAMILIES)) {
        assert.equal(fam.id, id);
        assert.ok(fam.templates.length > 0 && fam.desc && fam.tag, id);
    }
});

// ---- Página izquierda del doble pliego -------------------------------------------------------------------------

test('sanitizeProject valida la página izquierda con las mismas reglas que la derecha', () => {
    const doc = validDoc();
    doc.left = {
        currentTemplateIndex: 1,
        mirrorHorizontal: true,
        modules: { headline: { text: 'Titular izquierdo', locked: true }, heroImg: { url: 'javascript:alert(1)' } },
        currentSlots: { headline: { c: 1, cs: 4, r: 1, rs: 1 } }
    };
    const r = sanitizeProject(doc, CTX);
    assert.equal(r.ok, true);
    assert.equal(r.state.left.currentTemplateIndex, 1);
    assert.equal(r.state.left.mirrorHorizontal, true);
    assert.equal(r.state.left.modules.headline.text, 'Titular izquierdo');
    assert.equal(r.state.left.modules.heroImg.url, undefined, 'URL peligrosa descartada también a la izquierda');
    assert.ok(r.warnings.some(w => w.startsWith('left: ')), 'los avisos indican la página');
});

test('sanitizeProject descarta una página izquierda mal formada sin tumbar el resto', () => {
    for (const bad of ['texto', 42, [], null]) {
        const doc = validDoc();
        doc.left = bad;
        const r = sanitizeProject(doc, CTX);
        assert.equal(r.ok, true);
        assert.equal('left' in r.state, false);
    }
    const doc = validDoc();
    doc.left = { currentTemplateIndex: -3, mirrorHorizontal: 'sí', currentSlots: { headline: { c: 9, cs: 1, r: 1, rs: 1 } } };
    const r = sanitizeProject(doc, CTX);
    assert.equal('left' in r.state, false);
});

test('sanitizeProject no deja que left contamine prototipos', () => {
    const doc = JSON.parse('{"gap":4,"left":{"modules":{"__proto__":{"polluted":true},"headline":{"text":"x"}}}}');
    const r = sanitizeProject(doc, CTX);
    assert.equal(({}).polluted, undefined);
    assert.deepEqual(Object.keys(r.state.left.modules), ['headline']);
});

// ---- computeTemplateSlots ----------------------------------------------------------------------------------------

const TPL = JSON.parse(JSON.stringify(layouts.FULL_PAGE_TEMPLATES_4X6[0].slots)); // fuera del contexto vm: mismo prototipo

test('computeTemplateSlots en 4×6 sin espejo reproduce la plantilla', () => {
    assert.deepEqual(computeTemplateSlots(TPL, { cols: 4, rows: 6, mirror: false }), TPL);
});

test('computeTemplateSlots espeja horizontalmente conservando anchos y filas', () => {
    const m = computeTemplateSlots(TPL, { cols: 4, rows: 6, mirror: true });
    for (const [key, s] of Object.entries(TPL)) {
        assert.equal(m[key].cs, s.cs);
        assert.equal(m[key].r, s.r);
        assert.equal(m[key].c, 4 - (s.c + s.cs - 1) + 1, key);
        assert.ok(m[key].c >= 1 && m[key].c + m[key].cs - 1 <= 4, key);
    }
    // espejar dos veces devuelve el original
    const twice = computeTemplateSlots(m, { cols: 4, rows: 6, mirror: true });
    assert.deepEqual(twice, TPL);
});

test('computeTemplateSlots reescala a 6×8 sin salirse de la matriz', () => {
    for (const mirror of [false, true]) {
        const s = computeTemplateSlots(TPL, { cols: 6, rows: 8, mirror });
        for (const [key, v] of Object.entries(s)) {
            assert.ok(v.c >= 1 && v.c + v.cs - 1 <= 6, `${key} columnas`);
            assert.ok(v.r >= 1 && v.r + v.rs - 1 <= 8, `${key} filas`);
            assert.ok(v.cs >= 1 && v.rs >= 1);
        }
    }
});

test('computeTemplateSlots respeta los módulos bloqueados y los reescala si cambia la matriz', () => {
    const prev = { headline: { c: 2, cs: 2, r: 3, rs: 1 } };
    const locked = (k) => k === 'headline';
    const same = computeTemplateSlots(TPL, { cols: 4, rows: 6, mirror: false, isLocked: locked, prevSlots: prev });
    assert.deepEqual(same.headline, prev.headline);
    assert.deepEqual(same.heroImg, TPL.heroImg);
    const scaled = computeTemplateSlots(TPL, { cols: 6, rows: 8, mirror: false, isLocked: locked, prevSlots: prev, prevCols: 4, prevRows: 6 });
    assert.ok(scaled.headline.c + scaled.headline.cs - 1 <= 6 && scaled.headline.r + scaled.headline.rs - 1 <= 8);
    assert.ok(scaled.headline.cs >= 2, 'el ancho crece con la matriz');
});

test('computeTemplateSlots: un bloqueado sin posición previa se coloca como el resto', () => {
    const s = computeTemplateSlots(TPL, { cols: 4, rows: 6, mirror: false, isLocked: () => true, prevSlots: {} });
    assert.deepEqual(s, TPL);
});

// ---- buildThemeTexts con avoid ----------------------------------------------------------------------------------

test('buildThemeTexts evita repetir el texto de la otra página', () => {
    const theme = themes.architecture;
    const right = buildThemeTexts(theme, () => 0);
    const left = buildThemeTexts(theme, () => 0, { avoid: right });
    assert.notEqual(left.headline.text, right.headline.text);
    assert.notEqual(left.deck.text, right.deck.text);
    assert.notEqual(left.quote.text, right.quote.text);
    assert.notEqual(left.colophon.title, right.colophon.title);
    assert.notEqual(left.masthead.pub, right.masthead.pub);
});

test('buildThemeTexts con una sola opción no se bloquea al evitar', () => {
    const theme = { headlines: ['Único'] };
    const right = buildThemeTexts(theme, () => 0);
    assert.equal(buildThemeTexts(theme, () => 0, { avoid: right }).headline.text, 'Único');
});

// ---- Retículas -------------------------------------------------------------------------------------------------------

test('las plantillas de marginalia declaran su columna de servicio', () => {
    for (const tpl of layouts.GRID_FAMILIES.asymmetric_column.templates) {
        assert.ok([1, 4].includes(tpl.marginalCol), tpl.name);
    }
});

test('las plantillas constructivistas declaran eje e inclinación coherentes', () => {
    for (const tpl of layouts.GRID_FAMILIES.constructivist.templates) {
        assert.equal(typeof tpl.axis, 'number', tpl.name);
        assert.ok(Math.abs(tpl.axis) <= 20, 'un eje legible: no más de 20°');
        assert.ok(Array.isArray(tpl.tilt) && tpl.tilt.every(k => MODULE_KEYS.includes(k)), tpl.name);
    }
});

// ---- Papeles y paletas ---------------------------------------------------------------------------------------------

const luminance = (hex) => {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

test('cada papel declara colores válidos y un indicador claro/oscuro coherente con su luminosidad', () => {
    for (const [id, tone] of Object.entries(layouts.PAPER_TONES)) {
        assert.equal(tone.id, id);
        assert.ok(normalizeHex(tone.bg) && normalizeHex(tone.fg), id);
        assert.equal(tone.light, luminance(tone.bg) > 0.5, `${id}: "light" no coincide con la luminosidad del fondo`);
        assert.equal(luminance(tone.fg) > 0.5, !tone.light, `${id}: el texto debe contrastar con el fondo`);
    }
});

test('las paletas usan papeles existentes, tintas válidas, filtros válidos y nombres únicos', () => {
    assert.ok(layouts.PALETTES.length >= 8);
    const names = new Set();
    for (const p of layouts.PALETTES) {
        assert.ok(layouts.PAPER_TONES[p.paper], `${p.name}: papel inexistente`);
        assert.ok(normalizeHex(p.accent), `${p.name}: tinta inválida`);
        assert.ok(['normal', 'bw', 'duotone'].includes(p.filter), `${p.name}: filtro inválido`);
        assert.ok(!names.has(p.name), `nombre repetido: ${p.name}`);
        names.add(p.name);
    }
});

test('las tintas de las paletas contrastan con su papel (≥ 0,25 de diferencia de luminosidad)', () => {
    for (const p of layouts.PALETTES) {
        const diff = Math.abs(luminance(p.accent) - luminance(layouts.PAPER_TONES[p.paper].bg));
        assert.ok(diff >= 0.25, `${p.name}: tinta casi del color del papel (${diff.toFixed(2)})`);
    }
});

test('sanitizeProject acepta los papeles definidos y rechaza otros', () => {
    for (const id of Object.keys(layouts.PAPER_TONES)) {
        assert.equal(sanitizeProject({ gap: 4, paperTheme: id }, CTX).state.paperTheme, id);
    }
    assert.equal('paperTheme' in sanitizeProject({ gap: 4, paperTheme: 'purple' }, CTX).state, false);
});

// ---- Diseños favoritos ---------------------------------------------------------------------------------------------

const fullDoc = () => {
    const d = validDoc();
    d.left = { currentTemplateIndex: 1, mirrorHorizontal: true, modules: { headline: { text: 'No debe viajar' } }, currentSlots: { headline: { c: 1, cs: 4, r: 1, rs: 1 } } };
    return d;
};

test('extractDesign conserva estilo y posiciones, y excluye textos, fotos y ayudas de vista', () => {
    const design = extractDesign({ ...fullDoc(), showRulers: true, showGridGuides: true, viewMode: 'spread' });
    assert.equal(design.fontPair, 'swiss');
    assert.equal(design.accentColor, '#E11D48');
    assert.deepEqual(design.currentSlots.heroImg, { c: 1, cs: 2, r: 2, rs: 3 });
    assert.equal(design.left.currentTemplateIndex, 1);
    assert.equal('modules' in design, false);
    assert.equal('modules' in design.left, false);
    for (const k of ['showRulers', 'showGridGuides', 'viewMode']) assert.equal(k in design, false, k + ' es una ayuda de vista, no de diseño');
});

test('extractDesign devuelve una copia independiente', () => {
    const doc = fullDoc();
    const design = extractDesign(doc);
    design.currentSlots.headline.c = 4;
    assert.equal(doc.currentSlots.headline.c, 1);
});

test('sanitizeDesign valida con las reglas del proyecto y descarta módulos', () => {
    const r = sanitizeDesign(fullDoc(), CTX);
    assert.equal(r.ok, true);
    assert.equal(r.design.paperFormat, 'a3');
    assert.equal(r.design.accentColor, '#e11d48');
    assert.equal('modules' in r.design, false);
    assert.equal('modules' in r.design.left, false);
    assert.equal(r.design.left.mirrorHorizontal, true);
});

test('sanitizeDesign rechaza diseños vacíos o corruptos y limpia valores inválidos', () => {
    assert.equal(sanitizeDesign(null, CTX).ok, false);
    assert.equal(sanitizeDesign({ modules: { headline: { text: 'solo texto' } } }, CTX).ok, false, 'sin datos de diseño no es un diseño');
    const r = sanitizeDesign({ fontPair: 'comic-sans', gap: 12, paperTheme: 'purple' }, CTX);
    assert.equal(r.ok, true);
    assert.deepEqual(Object.keys(r.design), ['gap']);
});

test('stableStringify no depende del orden de las claves', () => {
    assert.equal(stableStringify({ b: 1, a: { d: [1, { y: 1, x: 2 }], c: null } }), stableStringify({ a: { c: null, d: [1, { x: 2, y: 1 }] }, b: 1 }));
    assert.notEqual(stableStringify({ a: 1 }), stableStringify({ a: 2 }));
    assert.notEqual(stableStringify([1, 2]), stableStringify([2, 1]));
});

test('dos diseños iguales con propiedades en otro orden tienen la misma firma', () => {
    const a = extractDesign(fullDoc());
    const doc = fullDoc();
    doc.currentSlots = { heroImg: doc.currentSlots.heroImg, headline: doc.currentSlots.headline };
    assert.equal(stableStringify(extractDesign(doc)), stableStringify(a));
});

const goodFav = (id = 'fav_1') => ({ id, name: ' Mi diseño ', created: 1700000000000, design: extractDesign(fullDoc()), thumb: 'data:image/jpeg;base64,/9j/4AAQ' });

test('sanitizeFavorites conserva favoritos válidos y normaliza el nombre', () => {
    const [f] = sanitizeFavorites([goodFav()], CTX);
    assert.equal(f.id, 'fav_1');
    assert.equal(f.name, 'Mi diseño');
    assert.ok(f.thumb.startsWith('data:image/jpeg'));
    assert.equal(f.design.paperFormat, 'a3');
});

test('sanitizeFavorites descarta entradas corruptas sin tumbar la lista', () => {
    const list = sanitizeFavorites([
        goodFav('ok_1'),
        null, 42, 'x', [],
        { id: '../../etc', design: extractDesign(fullDoc()) },
        { id: 'sin_diseno' },
        { id: 'diseno_vacio', design: {} },
        goodFav('ok_1'),
        goodFav('ok_2')
    ], CTX);
    assert.deepEqual(list.map(f => f.id), ['ok_1', 'ok_2']);
});

test('sanitizeFavorites rechaza miniaturas peligrosas o enormes y nombres vacíos', () => {
    const bad = (thumb) => sanitizeFavorites([{ ...goodFav(), thumb }], CTX)[0].thumb;
    assert.equal(bad('javascript:alert(1)'), null);
    assert.equal(bad('data:image/svg+xml;base64,AAAA'), null);
    assert.equal(bad('https://x.test/a.png'), null);
    assert.equal(bad('data:image/jpeg;base64,' + 'A'.repeat(130 * 1024)), null);
    assert.equal(sanitizeFavorites([{ ...goodFav(), name: '   ' }], CTX)[0].name, 'Favorito');
    assert.equal(sanitizeFavorites([{ ...goodFav(), name: 'x'.repeat(200) }], CTX)[0].name.length, 60);
});

test('sanitizeFavorites respeta el límite y tolera entradas que no son listas', () => {
    const many = Array.from({ length: 60 }, (_, i) => goodFav('f' + i));
    assert.equal(sanitizeFavorites(many, CTX).length, 40);
    assert.equal(sanitizeFavorites(many, CTX, 5).length, 5);
    for (const bad of [null, undefined, {}, 'x', 7]) assert.deepEqual(sanitizeFavorites(bad, CTX), []);
});

test('DESIGN_KEYS solo contiene claves que el proyecto sabe validar', () => {
    const r = sanitizeProject(Object.fromEntries([
        ['cols', 4], ['rows', 6], ['gap', 10], ['margin', 22], ['paperTheme', 'white'], ['fontPair', 'swiss'], ['tracking', 0], ['leading', 1.4],
        ['wordSpacing', 0], ['bodyAlign', 'left'], ['hyphens', true], ['balance', true], ['dropCap', true], ['dropCapStyle', 'auto'], ['photoTextShield', 'frosted'], ['accentColor', '#112233'], ['accentName', 'x'],
        ['imageFilter', 'bw'], ['paperFormat', 'a4'], ['baselineStep', 18], ['showBaselineSubgrid', true], ['snapToBaseline', true],
        ['gridFamily', 'modular'], ['currentTemplateIndex', 0], ['mirrorHorizontal', false]
    ]), CTX);
    assert.deepEqual(r.warnings, []);
    for (const k of DESIGN_KEYS) assert.ok(k in r.state, k + ' no se valida ni se conserva');

    const bad = sanitizeProject({ cols: 4, rows: 6, dropCapStyle: 'gigante' }, CTX);
    assert.equal(bad.ok, true);
    assert.equal(bad.state.dropCapStyle, undefined);
    assert.ok(bad.warnings.some(w => /dropCapStyle/.test(w)));
});

// ---- Edición libre: geometría de la retícula ----------------------------------------------------------------------

const TRACKS = [100, 100, 100, 100]; // 4 columnas de 100 px con canal de 10 px: 0-100, 110-210, 220-320, 330-430

test('trackAt devuelve la pista (1-based) y reparte el canal entre las vecinas', () => {
    assert.equal(trackAt(TRACKS, 10, 0), 1);
    assert.equal(trackAt(TRACKS, 10, 99), 1);
    assert.equal(trackAt(TRACKS, 10, 104), 1, 'primera mitad del canal');
    assert.equal(trackAt(TRACKS, 10, 106), 2, 'segunda mitad del canal');
    assert.equal(trackAt(TRACKS, 10, 213), 2);
    assert.equal(trackAt(TRACKS, 10, 330), 4);
});

test('trackAt satura fuera de la retícula', () => {
    assert.equal(trackAt(TRACKS, 10, -50), 1);
    assert.equal(trackAt(TRACKS, 10, 9999), 4);
    assert.equal(trackAt([], 10, 5), 0);
});

test('trackAt funciona con pistas desiguales (marginalia 3+1)', () => {
    const t = [120, 120, 120, 100];
    assert.equal(trackAt(t, 0, 359), 3);
    assert.equal(trackAt(t, 0, 361), 4);
});

test('trackSpan da posición y tamaño incluyendo los canales internos', () => {
    assert.deepEqual(trackSpan(TRACKS, 10, 1, 1), { offset: 0, size: 100 });
    assert.deepEqual(trackSpan(TRACKS, 10, 2, 1), { offset: 110, size: 100 });
    assert.deepEqual(trackSpan(TRACKS, 10, 2, 2), { offset: 110, size: 210 });
    assert.deepEqual(trackSpan(TRACKS, 10, 1, 4), { offset: 0, size: 430 });
});

test('moveSlot mueve sin cambiar el tamaño y respeta el punto de agarre', () => {
    const slot = { c: 2, cs: 2, r: 3, rs: 1 };
    // agarrado por la segunda columna del módulo (grab.col = 1) y soltado sobre la columna 3 → c = 2
    assert.deepEqual(moveSlot(slot, { col: 3, row: 3 }, { col: 1, row: 0 }, 4, 6), { c: 2, cs: 2, r: 3, rs: 1 });
    assert.deepEqual(moveSlot(slot, { col: 1, row: 5 }, { col: 0, row: 0 }, 4, 6), { c: 1, cs: 2, r: 5, rs: 1 });
});

test('moveSlot no deja salir el módulo de la retícula', () => {
    const slot = { c: 1, cs: 3, r: 1, rs: 2 };
    assert.deepEqual(moveSlot(slot, { col: 4, row: 6 }, { col: 0, row: 0 }, 4, 6), { c: 2, cs: 3, r: 5, rs: 2 });
    assert.deepEqual(moveSlot(slot, { col: -3, row: -3 }, { col: 0, row: 0 }, 4, 6), { c: 1, cs: 3, r: 1, rs: 2 });
    // un módulo tan ancho como la retícula solo se mueve en vertical
    assert.equal(moveSlot({ c: 1, cs: 4, r: 1, rs: 1 }, { col: 4, row: 3 }, { col: 0, row: 0 }, 4, 6).c, 1);
});

test('resizeSlot: esquina sureste, bordes este y sur', () => {
    const slot = { c: 2, cs: 1, r: 2, rs: 1 };
    assert.deepEqual(resizeSlot(slot, 'se', { col: 4, row: 5 }, 4, 6), { c: 2, cs: 3, r: 2, rs: 4 });
    assert.deepEqual(resizeSlot(slot, 'e', { col: 3, row: 6 }, 4, 6), { c: 2, cs: 2, r: 2, rs: 1 });
    assert.deepEqual(resizeSlot(slot, 's', { col: 1, row: 4 }, 4, 6), { c: 2, cs: 1, r: 2, rs: 3 });
});

test('resizeSlot: bordes oeste y norte mueven el origen y mantienen el borde opuesto', () => {
    const slot = { c: 3, cs: 2, r: 4, rs: 2 }; // columnas 3-4, filas 4-5
    assert.deepEqual(resizeSlot(slot, 'w', { col: 1, row: 4 }, 4, 6), { c: 1, cs: 4, r: 4, rs: 2 });
    assert.deepEqual(resizeSlot(slot, 'n', { col: 3, row: 2 }, 4, 6), { c: 3, cs: 2, r: 2, rs: 4 });
    assert.deepEqual(resizeSlot(slot, 'nw', { col: 2, row: 1 }, 4, 6), { c: 2, cs: 3, r: 1, rs: 5 });
});

test('resizeSlot nunca cruza el borde opuesto ni baja de 1×1 ni sale de la retícula', () => {
    const slot = { c: 2, cs: 2, r: 2, rs: 2 }; // columnas 2-3, filas 2-3
    assert.deepEqual(resizeSlot(slot, 'se', { col: 1, row: 1 }, 4, 6), { c: 2, cs: 1, r: 2, rs: 1 });
    assert.deepEqual(resizeSlot(slot, 'nw', { col: 4, row: 6 }, 4, 6), { c: 3, cs: 1, r: 3, rs: 1 });
    assert.deepEqual(resizeSlot(slot, 'se', { col: 99, row: 99 }, 4, 6), { c: 2, cs: 3, r: 2, rs: 5 });
});

test('resizeSlot ignora los ejes que el asa no controla', () => {
    const slot = { c: 2, cs: 2, r: 2, rs: 2 };
    assert.deepEqual(resizeSlot(slot, 'e', { col: 4, row: 6 }, 4, 6), { c: 2, cs: 3, r: 2, rs: 2 });
    assert.deepEqual(resizeSlot(slot, 's', { col: 4, row: 6 }, 4, 6), { c: 2, cs: 2, r: 2, rs: 5 });
});

test('slotsOverlap y slotsEqual', () => {
    const a = { c: 1, cs: 2, r: 1, rs: 2 };
    assert.equal(slotsOverlap(a, { c: 2, cs: 2, r: 2, rs: 2 }), true);
    assert.equal(slotsOverlap(a, { c: 3, cs: 2, r: 1, rs: 2 }), false, 'contiguos no se solapan');
    assert.equal(slotsOverlap(a, { c: 1, cs: 2, r: 3, rs: 1 }), false);
    assert.equal(slotsOverlap(a, a), true);
    assert.equal(slotsEqual(a, { ...a }), true);
    assert.equal(slotsEqual(a, { ...a, cs: 3 }), false);
});

test('resultado de mover o redimensionar siempre es un slot válido para sanitizeProject', () => {
    for (let c = 1; c <= 4; c++) for (let r = 1; r <= 6; r++) {
        const slot = { c, cs: Math.min(2, 5 - c), r, rs: Math.min(2, 7 - r) };
        for (const at of [{ col: 1, row: 1 }, { col: 4, row: 6 }, { col: 2, row: 3 }, { col: 99, row: -9 }]) {
            const moved = moveSlot(slot, at, { col: 0, row: 0 }, 4, 6);
            const resized = ['se', 'nw', 'e', 's', 'n', 'w', 'ne', 'sw'].map(h => resizeSlot(slot, h, at, 4, 6));
            for (const m of [moved, ...resized]) {
                assert.ok(m.cs >= 1 && m.rs >= 1 && m.c >= 1 && m.r >= 1 && m.c + m.cs - 1 <= 4 && m.r + m.rs - 1 <= 6, JSON.stringify({ slot, at, m }));
            }
        }
    }
});

// ---- Recuento de combinaciones del modo aleatorio ----------------------------------------------------------------------

const comboInput = () => ({
    fonts: FONT_PAIRS.length,
    palettes: layouts.PALETTES.length,
    templatesPerFamily: Object.values(layouts.GRID_FAMILIES).map(f => f.templates.length)
});

test('countDesignCombinations: casos pequeños calculados a mano', () => {
    // 1 estilo × 1 paleta × una familia de 3 plantillas: 3 plantillas × 2 espejos = 6
    assert.equal(countDesignCombinations({ fonts: 1, palettes: 1, templatesPerFamily: [3] }).total, 6);
    // en pliego la izquierda elige entre las otras 2 plantillas: 3 × 2 × 2 = 12
    assert.equal(countDesignCombinations({ fonts: 1, palettes: 1, templatesPerFamily: [3] }, true).total, 12);
    // una familia con una sola plantilla: 1 × 2 espejos, y la izquierda no tiene alternativa (1)
    assert.equal(countDesignCombinations({ fonts: 1, palettes: 1, templatesPerFamily: [1] }, true).total, 2);
    assert.equal(countDesignCombinations({ fonts: 2, palettes: 3, templatesPerFamily: [1, 2] }).total, 2 * 3 * (2 + 4));
});

test('countDesignCombinations con los datos reales: página simple y pliego', () => {
    const single = countDesignCombinations(comboInput(), false);
    const spread = countDesignCombinations(comboInput(), true);
    assert.equal(single.fonts, 8);
    assert.equal(single.palettes, 10);
    assert.equal(single.layouts, 48, '24 plantillas × 2 espejos');
    assert.equal(single.total, 3840);
    assert.equal(spread.layouts, 102);
    assert.equal(spread.total, 8160);
    assert.ok(spread.total > single.total);
});

test('las 9 familias de retícula (incluidas collage, streetwear y riot) no tienen solapamientos y pasan sanitizeProject', () => {
    const overlap = (a, b) => a.c < b.c + b.cs && b.c < a.c + a.cs && a.r < b.r + b.rs && b.r < a.r + a.rs;
    for (const familyId of ['collage', 'streetwear', 'riot']) {
        assert.ok(layouts.GRID_FAMILIES[familyId], 'falta familia ' + familyId);
        for (const tpl of layouts.GRID_FAMILIES[familyId].templates) {
            const keys = Object.keys(tpl.slots);
            for (let i = 0; i < keys.length; i++) {
                for (let j = i + 1; j < keys.length; j++) {
                    assert.ok(!overlap(tpl.slots[keys[i]], tpl.slots[keys[j]]), `${familyId}/${tpl.name}: ${keys[i]} pisa a ${keys[j]}`);
                }
            }
        }
        const doc = validDoc();
        doc.gridFamily = familyId;
        const res = sanitizeProject(doc, CTX);
        assert.equal(res.ok, true);
        assert.equal(res.state.gridFamily, familyId);
    }
});

// ---- Marca de foto del banco ------------------------------------------------------------------------------------------

test('sanitizeProject conserva bankId válido en las fotos y descarta el inválido o el de otros módulos', () => {
    const doc = validDoc();
    doc.modules.heroImg.bankId = 'mus-django';
    doc.modules.secondaryImg = { url: 'https://x.test/a.png', bankId: '../../x' };
    doc.modules.headline.bankId = 'mus-django';
    const r = sanitizeProject(doc, CTX);
    assert.equal(r.state.modules.heroImg.bankId, 'mus-django');
    assert.equal(r.state.modules.secondaryImg.bankId, undefined);
    assert.equal(r.state.modules.headline.bankId, undefined, 'solo las fotos admiten bankId');
    assert.ok(r.warnings.some(w => w.includes('bankId')));
});

test('bankId no admite tipos que no sean texto ni identificadores largos', () => {
    for (const bad of [42, null, { a: 1 }, 'x'.repeat(41), 'Mayúscula', '']) {
        const doc = validDoc();
        doc.modules.heroImg.bankId = bad;
        assert.equal(sanitizeProject(doc, CTX).state.modules.heroImg.bankId, undefined, JSON.stringify(bad));
    }
});

// ---- Módulos estirados hasta el borde de la hoja (overhang) ------------------------------------------------------------

test('sanitizeOverhang: enteros no negativos por lado, acotados, y null si no invade nada', () => {
    assert.deepEqual(sanitizeOverhang({ b: 28.4, t: 0 }), { b: 28 });
    assert.equal(sanitizeOverhang({ b: 0 }), null);
    assert.equal(sanitizeOverhang({}), null);
    assert.equal(sanitizeOverhang(null), null);
    assert.equal(sanitizeOverhang({ b: -5 }), null);
    assert.equal(sanitizeOverhang({ b: '10' }), null);
    assert.equal(sanitizeOverhang({ b: 99999 }).b, 600);
    assert.equal(sanitizeOverhang([1, 2]), null);
});

test('normalizeOverhang: solo se invade el margen por los lados que tocan el borde de la retícula', () => {
    const last = { c: 1, cs: 4, r: 6, rs: 1 };
    assert.deepEqual(normalizeOverhang(last, { b: 30, t: 10, l: 5, r: 7 }, 4, 6), { b: 30, l: 5, r: 7 });
    assert.equal(normalizeOverhang({ c: 1, cs: 4, r: 5, rs: 1 }, { b: 30 }, 4, 6), null, 'ya no llega a la última fila');
    assert.deepEqual(normalizeOverhang({ c: 2, cs: 1, r: 1, rs: 2 }, { t: 12, b: 8 }, 4, 6), { t: 12 });
    assert.deepEqual(normalizeOverhang({ c: 1, cs: 4, r: 3, rs: 4 }, { b: 9 }, 4, 6), { b: 9 }, 'rs que llega a la fila 6');
    assert.equal(normalizeOverhang(last, null, 4, 6), null);
});

test('overhangAmount: distancia pasada del borde, acotada por la holgura hasta el borde de la hoja', () => {
    assert.equal(overhangAmount(250, 230, 48, 1), 20);
    assert.equal(overhangAmount(500, 230, 48, 1), 48, 'no pasa del borde de la hoja');
    assert.equal(overhangAmount(200, 230, 48, 1), 0, 'dentro de la retícula no invade');
    assert.equal(overhangAmount(5, 20, 20, -1), 15, 'hacia arriba');
    assert.equal(overhangAmount(-30, 20, 20, -1), 20);
    assert.equal(overhangAmount(NaN, 20, 20, 1), 0);
});

test('sanitizeProject conserva overhang válido y descarta el inválido con aviso', () => {
    const doc = validDoc();
    doc.modules.headline.overhang = { b: 20 };
    doc.modules.heroImg.overhang = { b: -3 };
    const r = sanitizeProject(doc, CTX);
    assert.deepEqual(r.state.modules.headline.overhang, { b: 20 });
    assert.equal(r.state.modules.heroImg.overhang, undefined);
    assert.ok(r.warnings.some(w => w.includes('overhang')));
    const again = sanitizeProject(JSON.parse(JSON.stringify({ ...doc, modules: r.state.modules })), CTX);
    assert.deepEqual(again.state.modules.headline.overhang, { b: 20 }, 'estable al repetir el ciclo');
});
