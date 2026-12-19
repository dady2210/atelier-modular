const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {
    ZINE_IMPOSITION, ZINE_PAGE_COUNT, ZINE_POSTER_INDEX,
    zineCellForPage, zinePlacement, zineOuterEdges, zineGuides, zineChecks, zineRole, zineDefaultTemplateIndex, zinePanelLabel, planZineTexts
} = require('../js/lib/zine.js');
const { sanitizeProject, extractDesign, sanitizeDesign } = require('../js/lib/project.js');

const root = path.join(__dirname, '..');
const ctxLayouts = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(root, 'js/data/layouts.js'), 'utf8') + '\n;this.OUT = { PAPER_FORMATS, ZINE_TEMPLATES, ZINE_POSTER_TEMPLATES, ZINE_METRICS, GRID_FAMILIES };', ctxLayouts);
const { PAPER_FORMATS, ZINE_TEMPLATES, ZINE_POSTER_TEMPLATES, ZINE_METRICS, GRID_FAMILIES } = JSON.parse(JSON.stringify(ctxLayouts.OUT));
const ctxThemes = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(root, 'js/data/themes.js'), 'utf8') + '\n;this.T = EDITORIAL_THEMES;', ctxThemes);
const THEMES = JSON.parse(JSON.stringify(ctxThemes.T));

// ---- Imposición -------------------------------------------------------------------------------------------------
test('la tabla de imposición cubre las 8 páginas y las 8 casillas una sola vez', () => {
    assert.equal(ZINE_IMPOSITION.length, 8);
    assert.deepEqual([...ZINE_IMPOSITION.map(c => c.page)].sort(), [1, 2, 3, 4, 5, 6, 7, 8]);
    const slots = new Set(ZINE_IMPOSITION.map(c => c.row + ',' + c.col));
    assert.equal(slots.size, 8);
});

test('la fila superior va boca abajo (5 4 3 2) y la inferior del derecho (6 7 8 1)', () => {
    const row = (r) => ZINE_IMPOSITION.filter(c => c.row === r).sort((a, b) => a.col - b.col);
    assert.deepEqual(row(0).map(c => c.page), [5, 4, 3, 2]);
    assert.deepEqual(row(1).map(c => c.page), [6, 7, 8, 1]);
    assert.ok(row(0).every(c => c.rot === 180));
    assert.ok(row(1).every(c => c.rot === 0));
});

test('las páginas consecutivas son vecinas y el corte central no separa ninguna pareja', () => {
    assert.deepEqual(zineChecks(), []);
});

test('zineChecks detecta una tabla mal hecha', () => {
    const broken = ZINE_IMPOSITION.map(c => ({ ...c }));
    broken.find(c => c.page === 4).page = 7; // dos 7 y ningún 4
    assert.ok(zineChecks(broken).length > 0);
    const swapped = ZINE_IMPOSITION.map(c => ({ ...c, page: c.page === 3 ? 8 : c.page === 8 ? 3 : c.page }));
    assert.ok(zineChecks(swapped).length > 0, 'cambiar 3 y 8 rompe la cadena de pliegues');
});

test('zineCellForPage devuelve la casilla de cada página', () => {
    assert.deepEqual(zineCellForPage(1), { row: 1, col: 3, page: 1, rot: 0 });
    assert.equal(zineCellForPage(5).rot, 180);
    assert.equal(zineCellForPage(9), null);
});

// ---- Geometría ----------------------------------------------------------------------------------------------------
const SHEET = { x: 10, y: 20, w: 800, h: 400 };
const DESIGN = { w: 200, h: 200 };

test('zinePlacement: casilla sin giro (esquina inferior derecha = portada)', () => {
    const p = zinePlacement({ row: 1, col: 3, rot: 0 }, SHEET, DESIGN);
    assert.deepEqual([p.x, p.y, p.w, p.h], [610, 20, 200, 200]);
    assert.deepEqual(p.matrix, [1, 0, 0, 1, 610, 20]);
});

test('zinePlacement: la fila superior queda arriba (y PDF mayor) y el giro de 180° lleva el origen a la esquina opuesta', () => {
    const p = zinePlacement({ row: 0, col: 0, rot: 180 }, SHEET, DESIGN);
    assert.deepEqual([p.x, p.y], [10, 220]);
    assert.deepEqual(p.matrix, [-1, 0, 0, -1, 210, 420]);
    const apply = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
    assert.deepEqual(apply(p.matrix, 0, 0), [210, 420]);   // origen del panel → esquina superior derecha de la casilla
    assert.deepEqual(apply(p.matrix, 200, 200), [10, 220]); // esquina opuesta → inferior izquierda
});

test('zinePlacement escala el diseño al tamaño de la casilla', () => {
    const p = zinePlacement({ row: 1, col: 0, rot: 0 }, SHEET, { w: 100, h: 400 });
    assert.deepEqual([p.matrix[0], p.matrix[3]], [2, 0.5]);
});

test('zineOuterEdges: bordes del panel que coinciden con el borde de la hoja, en el sistema del panel', () => {
    assert.deepEqual(zineOuterEdges({ row: 1, col: 3, rot: 0 }), { l: false, r: true, t: false, b: true });
    assert.deepEqual(zineOuterEdges({ row: 1, col: 1, rot: 0 }), { l: false, r: false, t: false, b: true });
    // casilla superior izquierda girada 180°: su borde izquierdo de hoja es el derecho del panel; su borde superior es el inferior
    assert.deepEqual(zineOuterEdges({ row: 0, col: 0, rot: 180 }), { l: false, r: true, t: false, b: true });
    // los paneles centrales de la fila superior solo tocan el borde superior de la hoja (= su borde inferior, giro 180°)
    assert.deepEqual(zineOuterEdges({ row: 0, col: 1, rot: 180 }), { l: false, r: false, t: false, b: true });
});

test('zineGuides: 4 pliegues y un corte en el tramo central de la línea horizontal', () => {
    const g = zineGuides({ x: 0, y: 0, w: 400, h: 200 });
    assert.equal(g.folds.length, 5);
    assert.deepEqual(g.cut, [100, 100, 300, 100]);
    assert.ok(g.folds.some(f => f[0] === 100 && f[2] === 100 && f[1] === 0 && f[3] === 200), 'pliegue vertical entero');
    assert.ok(!g.folds.some(f => f[1] === 100 && f[3] === 100 && f[0] < 300 && f[2] > 100), 'el pliegue horizontal no pisa el corte');
});

// ---- Paneles y textos ------------------------------------------------------------------------------------------------
test('roles de panel y plantillas por defecto', () => {
    assert.deepEqual([0, 1, 4, 7, 8].map(zineRole), ['cover', 'inner', 'inner', 'back', 'poster']);
    assert.equal(zineDefaultTemplateIndex(0, 4), 0);
    assert.equal(zineDefaultTemplateIndex(7, 4), 3);
    assert.deepEqual([1, 2, 3, 4].map(i => zineDefaultTemplateIndex(i, 4)), [1, 2, 1, 2]);
    assert.equal(zineDefaultTemplateIndex(3, 1), 0, 'una sola plantilla');
    assert.equal(zinePanelLabel(0), 'Página 1');
    assert.equal(zinePanelLabel(ZINE_POSTER_INDEX), 'Reverso');
});

test('planZineTexts: 9 paneles con titulares distintos entre sí y una bajada con su número de página', () => {
    for (const theme of Object.values(THEMES)) {
        const plan = planZineTexts(theme, () => 0);
        assert.equal(plan.length, 9);
        const heads = plan.slice(0, 6).map(p => p.headline.text);
        assert.equal(new Set(heads).size, 6, 'los seis primeros titulares no se repiten');
        assert.equal(plan[0].deck.kicker, 'PÁG. 01 / 08');
        assert.equal(plan[7].deck.kicker, 'PÁG. 08 / 08');
        assert.equal(plan[8].deck.kicker, 'REVERSO · CARTEL');
        plan.forEach(p => { assert.ok(p.body1.text.length > 40); assert.ok(p.quote.text && p.colophon.title && p.masthead.pub); });
        assert.equal(new Set(plan.slice(0, 8).map(p => p.body1.text)).size, 6, 'con 6 frases hay 6 combinaciones de tres distintas');
    }
});

test('planZineTexts es determinista con rng fijo y cambia con otro', () => {
    const theme = THEMES.architecture;
    assert.deepEqual(planZineTexts(theme, () => 0), planZineTexts(theme, () => 0));
    assert.notDeepEqual(planZineTexts(theme, () => 0.5)[0].headline, planZineTexts(theme, () => 0)[0].headline);
});

// ---- Datos: formatos y plantillas ----------------------------------------------------------------------------------------
test('formatos del fanzine: A7 conserva la proporción del A4 y el reverso es un A4 apaisado', () => {
    const a7 = PAPER_FORMATS.a7, a4 = PAPER_FORMATS.a4, a4l = PAPER_FORMATS.a4l;
    assert.ok(Math.abs(a7.hMm / a7.wMm - a4.hMm / a4.wMm) < 0.01, 'misma proporción √2');
    assert.equal(a7.wMm * 4, a4l.wMm, '4 columnas de A7 = ancho de la hoja');
    assert.equal(a7.hMm * 2, a4l.hMm, '2 filas de A7 = alto de la hoja');
});

test('plantillas del fanzine: cada familia tiene 4, caben en la retícula 4×6 y no se pisan', () => {
    const overlap = (a, b) => a.c < b.c + b.cs && b.c < a.c + a.cs && a.r < b.r + b.rs && b.r < a.r + a.rs;
    const lists = { ...ZINE_TEMPLATES, poster: ZINE_POSTER_TEMPLATES };
    assert.deepEqual(Object.keys(ZINE_TEMPLATES).sort(), Object.keys(GRID_FAMILIES).sort());
    for (const [family, templates] of Object.entries(lists)) {
        if (family !== 'poster') assert.equal(templates.length, 4, family);
        for (const t of templates) {
            const keys = Object.keys(t.slots);
            assert.ok(keys.length >= 2 && keys.length <= 5, `${family}/${t.name}: pocos módulos por página`);
            keys.forEach(k => {
                const s = t.slots[k];
                assert.ok(s.c >= 1 && s.c + s.cs - 1 <= 4 && s.r >= 1 && s.r + s.rs - 1 <= 6, `${family}/${t.name}/${k} fuera de la retícula`);
            });
            for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
                assert.ok(!overlap(t.slots[keys[i]], t.slots[keys[j]]), `${family}/${t.name}: ${keys[i]} pisa a ${keys[j]}`);
            }
        }
    }
    // la portada siempre lleva titular e imagen; la contraportada, colofón
    for (const family of Object.keys(ZINE_TEMPLATES)) {
        assert.ok(ZINE_TEMPLATES[family][0].slots.headline && ZINE_TEMPLATES[family][0].slots.heroImg, family + ' portada');
    }
    assert.ok(ZINE_METRICS.panel.baselineStep >= 8 && ZINE_METRICS.poster.paperFormat === 'a4l');
});

// ---- Validación del proyecto con fanzine ----------------------------------------------------------------------------------
const CTX = { paperFormats: Object.keys(PAPER_FORMATS), gridFamilies: Object.keys(GRID_FAMILIES), themes: ['architecture'], paperTones: ['white'] };
const page = (extra = {}) => ({ modules: { headline: { text: 'Hola' } }, currentSlots: { headline: { c: 1, cs: 4, r: 1, rs: 1 } }, currentTemplateIndex: 1, mirrorHorizontal: false, ...extra });

test('sanitizeProject: zine null se conserva (para poder salir del modo con deshacer)', () => {
    const r = sanitizeProject({ zine: null, gap: 6 }, CTX);
    assert.equal(r.ok, true);
    assert.equal(r.state.zine, null);
});

test('sanitizeProject: valida el panel activo, los ajustes guardados y los paneles', () => {
    const panels = Array(9).fill(null);
    panels[2] = page();
    panels[3] = { modules: { headline: { text: 'x'.repeat(30000) } } };
    const r = sanitizeProject({
        paperFormat: 'a7', gap: 6,
        zine: { cur: 0, saved: { paperFormat: 'a4', baselineStep: 18, margin: 22, gap: 10, cols: 4, rows: 6, viewMode: 'spread', page: page() }, panels }
    }, CTX);
    assert.equal(r.ok, true);
    const z = r.state.zine;
    assert.equal(z.cur, 0);
    assert.equal(z.saved.paperFormat, 'a4');
    assert.equal(z.saved.viewMode, 'spread');
    assert.equal(z.saved.page.currentTemplateIndex, 1);
    assert.equal(z.panels.length, 9);
    assert.equal(z.panels[2].modules.headline.text, 'Hola');
    assert.equal(z.panels[3].modules.headline.text.length, 20000, 'se recorta el texto desmedido');
    assert.equal(z.panels[0], null, 'el panel activo no se guarda aparte');
});

test('sanitizeProject: descarta valores inválidos del fanzine sin tumbar el resto', () => {
    const r = sanitizeProject({
        zine: { cur: 99, saved: { paperFormat: 'papiro', baselineStep: 5000, margin: 'x', gap: -3, cols: 5, rows: 5, viewMode: 'raro', page: 'no' }, panels: ['mal', 7, page({ currentSlots: { headline: { c: 3, cs: 9, r: 1, rs: 1 } } })] }
    }, CTX);
    assert.equal(r.ok, true);
    const z = r.state.zine;
    assert.equal(z.cur, 0);
    assert.deepEqual(z.saved, {});
    assert.equal(z.panels[0], null);
    assert.equal(z.panels[1], null);
    assert.equal(z.panels[2].currentSlots, undefined, 'una ranura fuera de la retícula se descarta');
    assert.ok(r.warnings.length >= 5);
    assert.equal(sanitizeProject({ zine: 5, gap: 4 }, CTX).state.zine, undefined, 'un zine que no es objeto se ignora');
});

test('sanitizeProject: la foto del banco puede venir sin píxeles (solo bankId)', () => {
    const r = sanitizeProject({ zine: { cur: 1, panels: [{ modules: { heroImg: { bankId: 'arc-brutalist' } } }] } }, CTX);
    assert.equal(r.state.zine.panels[0].modules.heroImg.bankId, 'arc-brutalist');
    assert.equal(r.state.zine.panels[0].modules.heroImg.url, undefined);
});

test('ZINE_PAGE_COUNT es 8 y el reverso es el panel 8', () => {
    assert.equal(ZINE_PAGE_COUNT, 8);
    assert.equal(ZINE_POSTER_INDEX, 8);
});

test('extractDesign y sanitizeDesign conservan diseño del fanzine sin textos ni saved', () => {
    const payload = {
        paperFormat: 'a7',
        gridFamily: 'collage',
        fontPair: 'avant',
        paperTheme: 'cream',
        currentTemplateIndex: 0,
        mirrorHorizontal: false,
        modules: { headline: { text: 'No guardar' }, heroImg: { url: 'data:image/png;base64,AAA' } },
        currentSlots: { headline: { c: 1, cs: 4, r: 1, rs: 2 } },
        zine: {
            cur: 0,
            saved: { paperFormat: 'a4', baselineStep: 18, margin: 22, gap: 10, cols: 4, rows: 6, viewMode: 'single', page: page() },
            panels: [
                null,
                page({ modules: { headline: { text: 'Texto secreto' } } }),
                null, null, null, null, null, null,
                page({ currentTemplateIndex: 1 })
            ]
        }
    };
    const rawDesign = extractDesign(payload);
    assert.ok(rawDesign.zine);
    assert.equal(rawDesign.modules, undefined);
    assert.equal(rawDesign.zine.saved, undefined);
    assert.equal(rawDesign.zine.panels[1].modules, undefined);

    const san = sanitizeDesign(rawDesign, CTX);
    assert.equal(san.ok, true);
    assert.equal(san.design.gridFamily, 'collage');
    assert.equal(san.design.zine.cur, 0);
    assert.equal(san.design.zine.panels[1].currentTemplateIndex, 1);
    assert.equal(san.design.zine.panels[1].modules, undefined);
    assert.equal(san.design.zine.panels[8].currentTemplateIndex, 1);
});
