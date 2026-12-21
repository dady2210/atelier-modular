const test = require('node:test');
const assert = require('node:assert/strict');
const qr = require('../js/lib/quality-reviewer.js');
const ad = require('../js/lib/art-director.js');
const ds = require('../js/lib/design-spec.js');
const chameleon = require('../js/lib/chameleon.js');

const DS = { cols: 4, rows: 6, paperTheme: 'white', paperFormat: 'a4', accentColor: '#e11d48', margin: 22, gap: 10, photoTextShield: 'frosted', decoratives: [] };
const el = (type, slot, style = {}, content = {}, extra = {}) => Object.assign({ type, slot, style, content, locked: false }, extra);
const page = (number, elements, overprints = [], role = 'feature') => ({ number, role, density: null, variantId: null, elements, overprints });
const review = (pages, opts = {}) => qr.reviewPages(pages, Object.assign({ designSystem: DS, mode: 'magazine' }, opts));
const find = (rep, re) => rep.issues.filter(i => re.test(i.message));
const TEXT = ('La arquitectura moderna redefine la ciudad. «El espacio es el lenguaje de la forma», afirma el arquitecto. En 2019 se completó el 42% de las obras. Madera: 35%\n\nHormigón: 45%\n\nAcero: 20%\n\n1920 — fundación.\n\n1950 — expansión.\n\n1990 — renovación. ').repeat(6);

const goodPage = (n = 1) => page(n, [
    el('headline', { c: 1, cs: 4, r: 1, rs: 2 }, {}, { text: 'Titular' }),
    el('heroImg', { c: 1, cs: 2, r: 3, rs: 3 }, {}, { url: 'https://example.com/a.jpg' }),
    el('body1', { c: 3, cs: 2, r: 3, rs: 3 }, {}, { text: 'Un texto breve.' })
]);

test('una página limpia obtiene una puntuación alta y ningún error', () => {
    const rep = review([goodPage()]);
    assert.equal(rep.summary.errors, 0);
    assert.ok(rep.score >= 90, `score ${rep.score}`);
    assert.equal(rep.categories.length, 8);
    assert.ok(Math.abs(rep.categories.reduce((s, c) => s + c.weight, 0) - 1) < 1e-9, 'pesos que suman 1');
    rep.categories.forEach(c => assert.ok(c.score >= 0 && c.score <= 100));
});

test('texto sobre foto sin fondo de legibilidad: error con corrección automática', () => {
    const p = page(1, [
        el('heroImg', { c: 1, cs: 4, r: 1, rs: 6 }, {}, { url: 'x' }),
        el('headline', { c: 1, cs: 4, r: 4, rs: 2 }, { backdrop: 'none' }, { text: 'Titular' })
    ]);
    const rep = review([p]);
    const iss = find(rep, /sin fondo de legibilidad/)[0];
    assert.equal(iss.severity, 'error');
    const fix = rep.fixes.find(f => f.id === iss.fixId);
    assert.deepEqual([fix.type, fix.element, fix.patch.backdrop, fix.auto], ['style', 'headline', 'frosted', true]);
    // con el escudo del documento activo no hay problema; con «ninguno» a nivel de documento, sí
    const ok = qr.reviewPages([Object.assign({}, p, { elements: [p.elements[0], el('headline', { c: 1, cs: 4, r: 4, rs: 2 }, {}, { text: 'T' })] })], { designSystem: DS, mode: 'magazine' });
    assert.equal(find(ok, /sin fondo de legibilidad/).length, 0);
    const none = qr.reviewPages([Object.assign({}, p, { elements: [p.elements[0], el('headline', { c: 1, cs: 4, r: 4, rs: 2 }, {}, { text: 'T' })] })], { designSystem: Object.assign({}, DS, { photoTextShield: 'none' }), mode: 'magazine' });
    assert.equal(find(none, /sin fondo de legibilidad/).length, 1);
});

test('contraste insuficiente y texto minúsculo se corrigen conservando el tono', () => {
    const p = page(1, [
        el('headline', { c: 1, cs: 4, r: 1, rs: 2 }, {}, { text: 'T' }),
        el('deck', { c: 1, cs: 2, r: 3, rs: 1 }, { fg: '#e8e8e8', size: 5 }, { text: 'Bajada' }),
        el('body1', { c: 1, cs: 4, r: 4, rs: 3 }, { fg: '#f5efe3', bg: '#ffffff' }, { text: 'Cuerpo' })
    ]);
    const rep = review([p]);
    const contrast = find(rep, /deck.*contraste/)[0];
    assert.equal(contrast.severity, 'error');
    const fix = rep.fixes.find(f => f.id === contrast.fixId);
    assert.ok(chameleon.contrastRatioHex(fix.patch.fg, '#ffffff') >= 4.5, 'el color propuesto cumple AA');
    assert.ok(fix.auto);
    assert.equal(find(rep, /5 pt/).length, 1);
    assert.deepEqual(rep.fixes.find(f => f.patch && f.patch.size).patch, { size: 7 });
    assert.equal(find(rep, /body1.*contraste/).length, 1);
    // propiedades de adjustForContrast
    const adj = qr.adjustForContrast('#fbbf24', '#ffffff', 4.5);
    assert.ok(chameleon.contrastRatioHex(adj, '#ffffff') >= 4.5);
    assert.ok(parseInt(adj.slice(1, 3), 16) > parseInt(adj.slice(5, 7), 16), 'sigue siendo cálido (rojo > azul)');
    assert.equal(qr.adjustForContrast('#222222', '#09090b', 4.5).length, 7);
    const dark = qr.adjustForContrast('#222222', '#09090b', 4.5);
    assert.ok(chameleon.contrastRatioHex(dark, '#09090b') >= 4.5, 'sobre fondo oscuro se aclara');
});

test('acento con poco contraste sobre el papel: corrección de la paleta', () => {
    const rep = qr.reviewPages([goodPage()], { designSystem: Object.assign({}, DS, { accentColor: '#fde68a' }) });
    const f = rep.fixes.find(x => x.type === 'accent');
    assert.ok(f && f.auto);
    assert.ok(chameleon.contrastRatioHex(f.color, '#ffffff') >= 4.5);
});

test('colisiones: texto sobre texto se resuelve moviendo el módulo de menor prioridad a un campo libre', () => {
    const p = page(1, [
        el('headline', { c: 1, cs: 4, r: 1, rs: 2 }, {}, { text: 'T' }),
        el('body1', { c: 1, cs: 2, r: 3, rs: 3 }, {}, { text: 'x' }),
        el('colophon', { c: 1, cs: 2, r: 3, rs: 1 }, {}, { text: 'y' })
    ]);
    const rep = review([p]);
    const iss = find(rep, /pisa a/)[0];
    assert.equal(iss.severity, 'error');
    assert.equal(iss.element, 'colophon', 'se mueve el de menor prioridad');
    const fix = rep.fixes.find(f => f.id === iss.fixId);
    assert.equal(fix.type, 'slot');
    const others = p.elements.filter(e => e.type !== 'colophon').map(e => e.slot);
    others.forEach(o => assert.ok(!(fix.slot.c < o.c + o.cs && fix.slot.c + fix.slot.cs > o.c && fix.slot.r < o.r + o.rs && fix.slot.r + fix.slot.rs > o.r), 'el nuevo campo está libre'));
    const locked = review([page(1, [p.elements[0], p.elements[1], Object.assign({}, p.elements[2], { locked: true })])]);
    assert.equal(locked.fixes.find(f => f.type === 'slot').auto, false, 'un módulo bloqueado no se mueve solo');
});

test('fotos: el solape parcial es un aviso; una foto dentro de otra es un recuadro intencionado', () => {
    const partial = review([page(1, [el('heroImg', { c: 1, cs: 2, r: 1, rs: 3 }), el('secondaryImg', { c: 2, cs: 2, r: 2, rs: 3 })])]);
    assert.equal(find(partial, /fotografías se solapan/).length, 1);
    const inset = review([page(1, [el('heroImg', { c: 1, cs: 4, r: 1, rs: 6 }), el('secondaryImg', { c: 4, cs: 1, r: 2, rs: 2 })])]);
    assert.equal(find(inset, /fotografías se solapan/).length, 0);
});

test('elementos delante del texto: una incidencia por elemento y corrección «detrás»', () => {
    const p = page(1, [
        el('headline', { c: 1, cs: 4, r: 1, rs: 2 }, {}, { text: 'T' }),
        el('body1', { c: 1, cs: 4, r: 3, rs: 3 }, {}, { text: 'x' })
    ], [
        { id: 'a', kind: 'band', x: 50, y: 50, w: 100, h: 60, layer: 'front', color: '#e11d48' },
        { id: 'b', kind: 'band', x: 50, y: 50, w: 100, h: 60, layer: 'back', color: '#e11d48' },
        { id: 'c', kind: 'rule', x: 50, y: 20, w: 90, h: 0.4, layer: 'front', color: '#e11d48' },
        { id: 'd', kind: 'image', x: 50, y: 50, w: 80, h: 50, layer: 'front', imgUrl: 'data:image/png;base64,AAAA' }
    ]);
    const rep = review([p]);
    const covers = find(rep, /delante cubre/);
    assert.equal(covers.length, 2, 'la banda y el recuadro de foto delante; el filete y la capa trasera no');
    covers.forEach(c => { const f = rep.fixes.find(x => x.id === c.fixId); assert.deepEqual([f.type, f.patch.layer, f.auto], ['overprintPatch', 'back', true]); });
});

test('coherencia: los elementos gráficos con otro color se pasan al acento', () => {
    const rep = review([goodPage()].map(p => Object.assign({}, p, { overprints: [
        { id: 's1', kind: 'shape', x: 50, y: 90, w: 8, h: 5, layer: 'back', color: '#00ff00' },
        { id: 's2', kind: 'band', x: 50, y: 95, w: 100, h: 5, layer: 'back', color: '#E11D48' },
        { id: 's3', kind: 'sticker', x: 80, y: 80, color: '#00ff00' }
    ] })));
    const issues = find(rep, /distinto del acento/);
    assert.equal(issues.length, 1, 'solo el shape: el band ya usa el acento y el sticker no es lenguaje gráfico');
    assert.equal(rep.fixes.find(f => f.id === issues[0].fixId).patch.color, '#e11d48');
});

test('saturación: demasiados elementos decorativos y módulos', () => {
    const decor = ['sticker', 'tape', 'serial', 'scrap', 'marker', 'barcode', 'target'].map((kind, i) => ({ id: 'o' + i, kind, x: 10 + i * 10, y: 10 }));
    const rep = review([page(1, [el('headline', { c: 1, cs: 4, r: 1, rs: 2 }), el('body1', { c: 1, cs: 4, r: 3, rs: 3 })], decor)]);
    const iss = find(rep, /demasiado ornamento/)[0];
    const fix = rep.fixes.find(f => f.id === iss.fixId);
    assert.equal(fix.type, 'overprintRemove');
    assert.equal(fix.id, 'o0', 'se quita primero el sticker');
    const crowded = review([page(1, ['masthead', 'headline', 'deck', 'heroImg', 'secondaryImg', 'body1', 'quote', 'colophon', 'kpiStrip'].map((t, i) => el(t, { c: (i % 4) + 1, cs: 1, r: Math.floor(i / 4) * 2 + 1, rs: 2 })))]);
    assert.equal(find(crowded, /saturada/).length, 1);
    const empty = review([page(2, [el('headline', { c: 1, cs: 1, r: 1, rs: 1 })])]);
    assert.equal(find(empty, /casi vacía/).length, 1);
});

test('equilibrio: peso descompensado propone reflejar la página (solo manual)', () => {
    const p = page(1, [
        el('headline', { c: 1, cs: 1, r: 1, rs: 2 }), el('heroImg', { c: 1, cs: 1, r: 3, rs: 4 }), el('body1', { c: 2, cs: 1, r: 1, rs: 2 })
    ]);
    const rep = review([p]);
    const iss = find(rep, /peso gráfico se concentra/)[0];
    assert.ok(iss);
    const fix = rep.fixes.find(f => f.id === iss.fixId);
    assert.deepEqual([fix.type, fix.auto], ['mirror', false]);
    assert.equal(find(review([p], { mode: 'social' }), /peso gráfico/).length, 1);
    assert.equal(rep.fixes.filter(f => f.type === 'mirror' && f.auto).length, 0);
});

test('estimación de texto: riesgo de desborde con recorte por frases (manual) y marcador de foto', () => {
    const long = review([page(1, [el('headline', { c: 1, cs: 4, r: 1, rs: 2 }), el('body1', { c: 1, cs: 1, r: 3, rs: 1 }, {}, { text: TEXT })])]);
    const iss = find(long, /riesgo de texto cortado/)[0];
    const fix = long.fixes.find(f => f.id === iss.fixId);
    assert.equal(fix.type, 'content');
    assert.equal(fix.auto, false);
    assert.ok(fix.text.length < TEXT.length && /[.!?…]$/.test(fix.text), 'termina en frase completa');
    assert.equal(find(review([goodPage()]), /riesgo de texto cortado/).length, 0);
    const noPhoto = review([page(1, [el('heroImg', { c: 1, cs: 2, r: 1, rs: 2 }, {}, {})])]);
    assert.equal(find(noPhoto, /marcador de posición/)[0].severity, 'info');
    assert.ok(qr.estimateTextCapacity({ c: 1, cs: 4, r: 1, rs: 4 }, DS) > qr.estimateTextCapacity({ c: 1, cs: 2, r: 1, rs: 2 }, DS));
    assert.ok(qr.estimateTextCapacity({ c: 1, cs: 2, r: 1, rs: 2 }, DS, 8) > qr.estimateTextCapacity({ c: 1, cs: 2, r: 1, rs: 2 }, DS, 12));
});

test('findFreeSlot respeta los campos ocupados, reduce si hace falta y devuelve null si no cabe', () => {
    const others = [{ c: 1, cs: 4, r: 1, rs: 2 }, { c: 1, cs: 2, r: 3, rs: 4 }];
    const free = qr.findFreeSlot({ c: 1, cs: 2, r: 1, rs: 2 }, others, 4, 6);
    assert.ok(free.c >= 3 && free.r >= 3);
    const full = [{ c: 1, cs: 4, r: 1, rs: 6 }];
    assert.equal(qr.findFreeSlot({ c: 1, cs: 1, r: 1, rs: 1 }, full, 4, 6), null);
});

test('las mediciones reales del navegador se integran con su página y su corrección', () => {
    const measured = [
        { kind: 'corte', key: 'body1', pageKey: 'right', pageLabel: 'Pág. 3', magPage: 2, text: 'Cuerpo 3: el texto no cabe y queda cortado' },
        { kind: 'corte', key: 'deck', pageKey: 'right', pageLabel: 'Pág. 4', magPage: 3, text: 'Bajada 4: el texto no cabe y queda cortado' },
        { kind: 'ppp', key: 'heroImg', pageKey: 'right', pageLabel: 'Placa 2', socSlide: 1, text: 'Foto: 90 ppp' },
        { kind: 'contraste', key: 'deck', pageKey: 'right', pageLabel: 'Hoja', text: 'Bajada: contraste bajo' },
        { kind: 'fuera-hoja', key: 'quote', pageKey: 'right', pageLabel: 'Hoja', text: 'se sale' },
        { kind: 'desconocido', key: 'x', text: 'ignorado' }
    ];
    const pages = [1, 2, 3, 4].map(n => goodPage(n));
    pages[1].elements[1] = Object.assign({}, pages[1].elements[1], { crop: { x: 50, y: 50, zoom: 2 } });
    const rep = review(pages, { measured });
    const cortes = rep.issues.filter(i => /no cabe/.test(i.message));
    assert.deepEqual(cortes.map(i => i.page), [3, 4]);
    const delegates = rep.fixes.filter(f => f.type === 'delegate');
    assert.equal(delegates.length, 1, 'una sola corrección delegada para todos los textos cortados');
    assert.equal(delegates[0].name, 'autoFixOverflowEverywhere');
    const ppp = rep.issues.find(i => /90 ppp/.test(i.message));
    assert.equal(ppp.page, 2);
    assert.equal(ppp.severity, 'error');
    assert.deepEqual(rep.fixes.find(f => f.id === ppp.fixId).patch, { zoom: 1 });
    assert.ok(rep.issues.some(i => /contraste bajo/.test(i.message) && i.category === 'legibility'));
    assert.ok(!rep.issues.some(i => /ignorado/.test(i.message)));
    assert.equal(qr.measuredPageNumber({ pageKey: 'right', pageLabel: 'Hoja derecha' }), 2);
    assert.equal(qr.measuredPageNumber({ pageKey: 'left', pageLabel: 'Hoja izquierda' }), 1);
    assert.equal(qr.measuredPageNumber({ panel: 4 }), 5);
});

test('la puntuación baja con los defectos y las tres direcciones generadas la superan', () => {
    const bad = review([page(1, [el('heroImg', { c: 1, cs: 4, r: 1, rs: 6 }), el('headline', { c: 1, cs: 4, r: 4, rs: 2 }, { backdrop: 'none', fg: '#eeeeee', size: 5 }, { text: 'T' }), el('body1', { c: 1, cs: 4, r: 4, rs: 1 }, {}, { text: 'x' })])]);
    assert.ok(bad.score < review([goodPage()]).score - 15);
    assert.ok(['mejorable', 'insuficiente', 'buena'].includes(bad.grade));
    for (const [pages, mode] of [[9, 'magazine'], [6, 'social']]) {
        const a = ad.analyzeEditorialContent({ title: 'Arquitectura', rawText: TEXT, pageCount: pages, mode });
        for (const p of ad.proposeArtDirections(a)) {
            const r = ad.buildDesignSpecFromDirection(a, p, { pageCount: pages, mode });
            const rep = qr.reviewSpec(r.spec);
            assert.equal(rep.summary.errors, 0, `${mode} ${p.schoolId}: ${rep.issues.filter(i => i.severity === 'error').map(i => i.message).join(' | ')}`);
            assert.ok(rep.score >= 85, `${mode} ${p.schoolId}: ${rep.score}`);
        }
    }
});

test('applyFixesToSpec: copia inmutable, solo automáticas por defecto, delegadas omitidas y el resultado vuelve a compilar', () => {
    const a = ad.analyzeEditorialContent({ title: 'Arquitectura', rawText: TEXT, pageCount: 6, mode: 'magazine' });
    const prop = ad.proposeArtDirections(a)[0];
    const spec = ad.buildDesignSpecFromDirection(a, prop, { pageCount: 6, mode: 'magazine' }).spec;
    const broken = JSON.parse(JSON.stringify(spec));
    const pg = broken.pages[1];
    const hero = pg.elements.find(e => e.type === 'heroImg') || pg.elements.find(e => e.slot);
    const headline = pg.elements.find(e => e.type === 'headline');
    if (headline) headline.style = Object.assign({}, headline.style, { backdrop: 'none' });
    pg.elements.push({ id: 'bad', type: 'overprint', overprintKind: 'band', overprint: { id: 'bad', kind: 'band', x: 50, y: 40, w: 100, h: 40, layer: 'front', color: '#00ff00', scale: 1, rot: 0, text: '', url: '', opacity: 1 }, position: { x: 0.5, y: 0.4 } });
    const before = qr.reviewSpec(broken);
    assert.ok(before.autoFixes.length >= 2);
    const snapshot = JSON.stringify(broken);
    const res = qr.applyFixesToSpec(broken, before.fixes);
    assert.equal(JSON.stringify(broken), snapshot, 'no modifica el original');
    assert.equal(res.applied.length, before.autoFixes.filter(f => f.type !== 'delegate').length);
    assert.ok(res.skipped.every(f => !f.auto || f.type === 'delegate'));
    const compiled = ds.compileDesignSpecToProjectPatch(res.spec, {});
    assert.equal(compiled.ok, true, JSON.stringify(compiled.errors));
    const after = qr.reviewSpec(compiled.spec);
    assert.ok(after.score > before.score, `${before.score} → ${after.score}`);
    const band = compiled.spec.pages[1].elements.find(e => e.overprint && e.overprint.id === 'bad');
    assert.equal(band.overprint.layer, 'back');
    assert.equal(band.overprint.w, 100, 'el tamaño sobrevive a recompilar');
    assert.equal(band.overprint.h, 40);
    const all = qr.applyFixesToSpec(broken, before.fixes, { all: true });
    assert.ok(all.applied.length >= res.applied.length);
    assert.equal(qr.applyFixesToSpec(broken, [{ type: 'style', page: 99, element: 'x', patch: {}, auto: true }]).applied.length, 0);
});

test('documentos del editor: registros por modo y correcciones aplicadas a la página correcta', () => {
    const rec = (extra = {}) => Object.assign({ modules: { headline: { text: 'T' }, body1: { text: 'x' } }, currentSlots: { headline: { c: 1, cs: 4, r: 1, rs: 2 }, body1: { c: 1, cs: 4, r: 3, rs: 3 } }, overprints: [] }, extra);
    const mag = Object.assign(rec(), { cols: 4, rows: 6, magazine: { count: 4, pages: [null, rec({ overprints: [{ id: 'p2', kind: 'band', x: 50, y: 50, w: 100, h: 60, layer: 'front', color: '#e11d48' }] }), rec(), rec()] } });
    const recs = qr.resolvePageRecords(mag);
    assert.equal(recs.length, 4);
    assert.equal(recs[0].record, mag, 'la portada es la raíz');
    assert.equal(recs[1].record, mag.magazine.pages[1]);
    const rep = qr.reviewDocument(mag);
    const iss = rep.issues.find(i => /delante cubre/.test(i.message));
    assert.equal(iss.page, 2);
    const res = qr.applyFixesToDocument(mag, rep.fixes);
    assert.equal(res.doc.magazine.pages[1].overprints[0].layer, 'back');
    assert.equal(mag.magazine.pages[1].overprints[0].layer, 'front', 'el original no cambia');
    assert.equal(qr.resolvePageRecords({ social: { count: 3, cur: 1, slides: [null, null, null] } }).length, 3);
    assert.equal(qr.resolvePageRecords({ zine: { cur: 0, panels: [] } }).length, 9);
    assert.equal(qr.resolvePageRecords({ viewMode: 'spread', left: rec() }).length, 2);
    assert.equal(qr.resolvePageRecords({}).length, 1);
    // espejo sobre un registro
    const mirrored = qr.applyFixesToDocument(rec(), [{ type: 'mirror', page: 1, cols: 4, auto: true }]);
    assert.equal(mirrored.doc.currentSlots.headline.c, 1);
    const asym = rec({ currentSlots: { headline: { c: 1, cs: 2, r: 1, rs: 2 }, body1: { c: 3, cs: 2, r: 3, rs: 3 } } });
    const m2 = qr.applyFixesToDocument(asym, [{ type: 'mirror', page: 1, cols: 4, auto: true }]);
    assert.deepEqual([m2.doc.currentSlots.headline.c, m2.doc.currentSlots.body1.c], [3, 1]);
    // accent y estilos
    const acc = qr.applyFixesToDocument(rec({ accentColor: '#fde68a' }), [{ type: 'accent', color: '#8a6914', page: 1, auto: true }, { type: 'style', element: 'headline', page: 1, patch: { backdrop: 'frosted' }, auto: true }]);
    assert.equal(acc.doc.accentColor, '#8a6914');
    assert.equal(acc.doc.modules.headline.style.backdrop, 'frosted');
});

test('contraste medido: con los colores reales del texto y del fondo se propone el color exacto', () => {
    const p = page(1, [el('headline', { c: 1, cs: 4, r: 1, rs: 2 }, {}, { text: 'T' }), el('deck', { c: 1, cs: 2, r: 3, rs: 1 }, {}, { text: 'Bajada' })]);
    const measured = [{ kind: 'contraste', key: 'deck', pageKey: 'right', pageLabel: 'Hoja', text: 'Bajada: contraste bajo 4,2:1', ratio: 4.2, minRatio: 4.5, field: 'text', fgHex: '#777777', bgHex: '#ffffff' }];
    const rep = review([p], { measured });
    const iss = rep.issues.find(i => /contraste bajo/.test(i.message));
    const fix = rep.fixes.find(f => f.id === iss.fixId);
    assert.deepEqual([fix.type, fix.element, fix.auto], ['style', 'deck', true]);
    assert.ok(chameleon.contrastRatioHex(fix.patch.fg, '#ffffff') >= 4.5);
    // un subcampo (p. ej. la volanta) o un fondo propio no se corrigen solos
    const field = review([p], { measured: [Object.assign({}, measured[0], { field: 'kicker' })] });
    assert.equal(field.fixes.length, 0);
    const withBg = review([page(1, [el('deck', { c: 1, cs: 2, r: 3, rs: 1 }, { bg: '#222222' }, { text: 'x' })])], { measured });
    assert.equal(withBg.fixes.filter(f => f.type === 'style' && f.patch.fg).length, 0);
});

test('contraste medido sobre un velo gris medio: se oscurece el fondo en vez de forzar el texto', () => {
    const p = page(1, [el('headline', { c: 1, cs: 4, r: 1, rs: 2 }, {}, { text: 'T' }), el('colophon', { c: 1, cs: 4, r: 6, rs: 1 }, { backdrop: 'scrim' }, { text: 'Colofón' })]);
    const measured = [{ kind: 'contraste', key: 'colophon', pageKey: 'right', pageLabel: 'Hoja', text: 'Colofón: contraste bajo', ratio: 4.4, minRatio: 4.5, field: 'text', fgHex: '#ffffff', bgHex: '#767678' }];
    const rep = review([p], { measured });
    const fix = rep.fixes.find(f => f.element === 'colophon');
    assert.deepEqual(fix.patch, { fg: '#fafafa', backdrop: 'scrim', backdropOpacity: 0.85 });
    assert.ok(fix.auto);
});
