const test = require('node:test');
const assert = require('node:assert/strict');
const nc = require('../js/lib/narrative-continuity.js');
const comp = require('../js/lib/composition-engine.js');
const ad = require('../js/lib/art-director.js');
const ds = require('../js/lib/design-spec.js');

const ROLES9 = ['cover', 'opener', 'data_spread', 'feature', 'photo_essay', 'quote_feature', 'rest', 'closing', 'back'];
const plan = (roles) => roles.map((role, i) => ({ page: i + 1, role }));
const TEXT = ('La arquitectura moderna redefine la ciudad. «El espacio es el lenguaje de la forma», afirma el arquitecto. '
    + 'En 2019 se completó el 42% de las obras; en 2022, el 68%. Madera: 35%\n\nHormigón: 45%\n\nAcero: 20%\n\n'
    + '1920 — fundación.\n\n1950 — expansión.\n\n1990 — renovación.\n\n2020 — digitalización. ').repeat(6);
const analysis = (pages, mode, fmt) => ad.analyzeEditorialContent({ title: 'Arquitectura del siglo XXI', rawText: TEXT, pageCount: pages, mode, paperFormat: fmt });
const overlap = (a, b) => a.c < b.c + b.cs && a.c + a.cs > b.c && a.r < b.r + b.rs && a.r + a.rs > b.r;

test('el arco narrativo tiene gancho, un único clímax, descansos serenos y cierre, y es reproducible', () => {
    const arc = nc.buildNarrativeArc(plan(ROLES9));
    assert.equal(arc.length, 9);
    assert.equal(arc[0].beat, 'hook');
    assert.ok(arc[0].tension >= 0.82);
    assert.equal(arc[8].beat, 'close');
    assert.equal(arc.filter(a => a.climax).length, 1);
    assert.equal(arc.find(a => a.climax).beat, 'climax');
    arc.filter(a => a.role === 'rest').forEach(a => { assert.ok(a.tension <= 0.22); assert.equal(a.density, 'airy'); assert.equal(a.beat, 'rest'); });
    arc.forEach(a => assert.ok(a.tension >= 0.1 && a.tension <= 1));
    assert.deepEqual(nc.buildNarrativeArc(plan(ROLES9)), arc);
});

test('nunca hay más de tres páginas seguidas con la misma densidad', () => {
    for (const density of ['airy', 'balanced', 'dense', 'monumental']) {
        const roles = ['cover', 'opener', 'feature', 'feature', 'feature', 'feature', 'feature', 'feature', 'feature', 'feature', 'closing', 'back'];
        const arc = nc.buildNarrativeArc(plan(roles), { density });
        let run = 1, longest = 1;
        for (let i = 1; i < arc.length; i++) { run = arc[i].density === arc[i - 1].density ? run + 1 : 1; longest = Math.max(longest, run); }
        assert.ok(longest <= 3, `${density}: racha ${longest}`);
    }
});

test('tras dos páginas intensas seguidas la siguiente respira', () => {
    const arc = nc.buildNarrativeArc(plan(['cover', 'photo_essay', 'feature', 'feature', 'feature', 'feature', 'feature', 'closing', 'back']));
    for (let i = 3; i < arc.length - 2; i++) {
        assert.ok(!(arc[i].tension >= 0.7 && arc[i - 1].tension >= 0.7 && arc[i - 2].tension >= 0.7), `páginas ${i - 1}-${i + 1} sin respiro`);
    }
});

test('ensureRestPages añade descansos solo donde hace falta y sin tocar portada, apertura, datos ni cierres', () => {
    const short = nc.ensureRestPages(plan(['cover', 'feature', 'feature', 'back']));
    assert.deepEqual(short.changed, []);
    const nine = nc.ensureRestPages(plan(['cover', 'opener', 'data_spread', 'feature', 'photo_essay', 'quote_feature', 'feature', 'closing', 'back']));
    assert.equal(nine.changed.length, 1);
    assert.equal(nine.plan[nine.changed[0]].role, 'rest');
    const twelve = nc.ensureRestPages(plan(['cover', 'opener', 'feature', 'photo_essay', 'data_spread', 'feature', 'quote_feature', 'feature', 'photo_essay', 'feature', 'closing', 'back']));
    const rests = twelve.plan.map((e, i) => e.role === 'rest' ? i : -1).filter(i => i >= 0);
    assert.equal(rests.length, 2);
    assert.ok(Math.abs(rests[0] - rests[1]) >= 3, 'descansos separados');
    ['cover', 'opener', 'closing', 'back'].forEach(role => assert.ok(twelve.plan.some(e => e.role === role)));
    const already = nc.ensureRestPages(plan(ROLES9));
    assert.deepEqual(already.changed, []);
});

test('folios: la portada no lleva; en revista van a las esquinas exteriores según verso/recto; en redes, contador', () => {
    const mag = nc.buildFolioSystem('magazine', 9, { accent: '#112233' });
    assert.equal(mag[0], null);
    mag.slice(1).forEach((f, i) => {
        const number = i + 2;
        assert.equal(f.overprintKind, 'folio');
        assert.equal(f.text, String(number).padStart(2, '0'));
        assert.equal(f.position.x, number % 2 === 0 ? 0.09 : 0.91, `página ${number}`);
        assert.equal(f.color, '#112233');
    });
    const soc = nc.buildFolioSystem('social', 6);
    assert.equal(soc[0], null);
    assert.equal(soc[2].text, '03/06');
    assert.ok(soc.slice(1).every(f => f.position.x === 0.86 && f.position.y === 0.055));
});

test('el motivo viaja de izquierda a derecha, crece con la tensión y se mantiene circular', () => {
    const tensions = [0.9, 0.3, 0.5, 0.9, 0.2];
    const a4 = nc.buildMotifPath(5, tensions, { accent: '#e11d48', paperFormat: 'a4' });
    assert.equal(a4.length, 5);
    for (let i = 1; i < 5; i++) assert.ok(a4[i].position.x > a4[i - 1].position.x);
    assert.ok(a4[0].size.w > a4[1].size.w, 'la página más intensa lleva el motivo mayor');
    assert.deepEqual(a4.map(m => m.outline), [false, true, false, true, false]);
    // El diámetro en puntos coincide en ancho y alto: w·ancho = h·alto  ⇒  h = w / (alto/ancho)
    const aspect = nc.PAPER_ASPECT.a4;
    assert.ok(Math.abs(a4[0].size.h - a4[0].size.w / aspect) < 0.002);
    const sq = nc.buildMotifPath(2, [0.5, 0.5], { paperFormat: 'square' });
    assert.equal(sq[0].size.h, sq[0].size.w);
});

test('puentes de pliego: solo pliegos enfrentados, de mayor tensión, no contiguos', () => {
    const tensions = nc.buildNarrativeArc(plan(ROLES9)).map(a => a.tension);
    const bridges = nc.planSpreadBridges(9, tensions);
    assert.ok(bridges.length >= 1 && bridges.length <= 2);
    bridges.forEach(b => { assert.equal(b.right, b.left + 1); assert.ok(b.left >= 1, 'la portada no es pliego'); });
    for (let i = 1; i < bridges.length; i++) assert.ok(bridges[i].left - bridges[i - 1].left >= 4, 'no contiguos');
    assert.deepEqual(nc.planSpreadBridges(2, [0.8, 0.8]), []);
    assert.deepEqual(nc.planSpreadBridges(3, [0.8, 0.8, 0.8]), []);
});

test('un puente de pliego se alinea exactamente a ambos lados del lomo', () => {
    const band = nc.spreadBridgeElements({ left: 3, right: 4, kind: 'band', y: 0.34 }, { accent: '#112233' });
    assert.equal(band.left.position.y, band.right.position.y);
    assert.equal(band.left.size.h, band.right.size.h);
    assert.ok(Math.abs(band.left.position.x + band.left.size.w / 2 - 1) < 1e-6, 'la franja izquierda acaba en el borde derecho');
    assert.ok(Math.abs(band.right.position.x - band.right.size.w / 2) < 1e-6, 'la derecha empieza en el borde izquierdo');
    assert.equal(band.left.bridge, 'spread-3-4');
    const circle = nc.spreadBridgeElements({ left: 7, right: 8, kind: 'circle', y: 0.66, tension: 0.8 }, { paperFormat: 'a4' });
    assert.equal(circle.left.position.x, 1);
    assert.equal(circle.right.position.x, 0);
    assert.deepEqual(circle.left.size, circle.right.size);
    assert.ok(circle.left.size.w >= 0.28 && circle.left.size.w <= 0.52);
});

test('coreografía de carrusel: la primera costura siempre, sin saturar y el resto oculto', () => {
    assert.deepEqual(nc.planCarouselBridges(1, [0.5]), { bridgeOverrides: {}, seams: [] });
    for (const count of [2, 3, 5, 6, 9, 10]) {
        const tensions = nc.buildNarrativeArc(plan(['cover', ...Array(count - 2).fill('feature'), 'closing'].slice(0, count))).map(a => a.tension);
        const res = nc.planCarouselBridges(count, tensions);
        assert.ok(res.seams.includes(0), `${count}: la costura 0 es el gancho`);
        assert.ok(res.seams.length <= Math.ceil(count / 2), `${count}: sin saturar`);
        assert.equal(Object.keys(res.bridgeOverrides).length, count - 1);
        for (let i = 0; i < count - 1; i++) {
            const o = res.bridgeOverrides[`bridge-${i}`];
            if (res.seams.includes(i)) { assert.equal(o.hidden, false); assert.ok(o.r >= 1 && o.r + o.rs <= 7); }
            else assert.deepEqual(o, { hidden: true });
        }
        for (let i = 2; i < res.seams.length; i++) assert.ok(!(res.seams[i] - res.seams[i - 1] === 1 && res.seams[i - 1] - res.seams[i - 2] === 1), 'tres seguidas');
    }
});

test('las zonas del carrusel coinciden con las costuras elegidas', () => {
    const tensions = [0.9, 0.6, 0.8, 0.5, 0.4, 0.3];
    const res = nc.planCarouselBridges(6, tensions);
    const zones = nc.carouselZones(6, res.bridgeOverrides);
    assert.equal(zones.length, 6);
    res.seams.forEach(s => { assert.ok(zones[s].length >= 1, `placa ${s} sale del puente`); assert.ok(zones[s + 1].length >= 1, `placa ${s + 1} recibe el puente`); });
    const hiddenOnly = zones.map((z, i) => z.length ? i : -1).filter(i => i >= 0);
    const expected = new Set(res.seams.flatMap(s => [s, s + 1]));
    assert.deepEqual(hiddenOnly, [...expected].sort((a, b) => a - b));
});

test('en un carrusel continuo los módulos esquivan la foto puente', () => {
    const a = analysis(6, 'social', 'ig_portrait');
    const prop = ad.proposeArtDirections(a)[0];
    const res = comp.composePublication({ analysis: a, proposal: prop, plan: prop.pageBehavior, mode: 'social', paperFormat: 'ig_portrait', seed: 2 });
    const zones = nc.carouselZones(6, res.continuity.bridgeOverrides);
    res.pages.forEach((pg, i) => {
        const slots = pg.elements.filter(e => e.type !== 'overprint' && e.slot);
        zones[i].forEach(z => slots.forEach(e => {
            if (e.type === 'heroImg' || e.type === 'secondaryImg') return;
            assert.ok(!overlap(e.slot, z), `placa ${i + 1}: ${e.type} pisa la foto puente`);
        }));
    });
    const arrows = res.pages.filter(pg => pg.elements.some(e => e.overprintKind === 'arrow')).length;
    assert.equal(arrows, res.continuity.bridgeSeams.length, 'cada costura con puente anuncia la siguiente placa');
});

test('auditContinuity puntúa la continuidad y señala lo que falta', () => {
    const a = analysis(9, 'magazine', 'a4');
    const prop = ad.proposeArtDirections(a)[0];
    const good = comp.composePublication({ analysis: a, proposal: prop, plan: prop.pageBehavior, mode: 'magazine', paperFormat: 'a4', seed: 1 });
    assert.ok(good.continuity.audit.score >= 85, `score ${good.continuity.audit.score}: ${good.continuity.audit.issues.join(' | ')}`);
    const mk = (over) => good.pages.map((p, i) => Object.assign({}, p, over(p, i)));
    const flat = nc.auditContinuity(mk(() => ({ variantId: 'x', signature: 's', density: 'dense', tension: 0.5 })), { mode: 'magazine' });
    assert.ok(flat.score < good.continuity.audit.score);
    ['variety', 'densityRun', 'tension'].forEach(id => assert.equal(flat.checks.find(c => c.id === id).ok, false, id));
    assert.ok(flat.issues.length >= 3);
    const mixedFolios = nc.auditContinuity(mk((p, i) => ({ elements: p.elements.map(e => (e.overprintKind === 'folio' ? Object.assign({}, e, { text: i % 2 ? '03/09' : '03' }) : e)) })), { mode: 'magazine' });
    assert.equal(mixedFolios.checks.find(c => c.id === 'folioFormat').ok, false);
    const twoAccents = nc.auditContinuity(mk((p, i) => ({ elements: p.elements.map(e => (e.overprintKind === 'shape' && i % 2 ? Object.assign({}, e, { color: '#00ff00' }) : e)) })), { mode: 'magazine' });
    assert.equal(twoAccents.checks.find(c => c.id === 'accent').ok, false);
    assert.equal(nc.auditContinuity([{ role: 'cover' }]).score, 100);
});

test('las tres direcciones de una revista de 9 y de un carrusel de 6 superan la auditoría', () => {
    for (const [pages, mode, fmt] of [[9, 'magazine', 'a4'], [6, 'social', 'ig_portrait'], [12, 'magazine', 'a4']]) {
        const a = analysis(pages, mode, fmt);
        for (const prop of ad.proposeArtDirections(a)) {
            const r = ad.buildDesignSpecFromDirection(a, prop, { pageCount: pages, mode, paperFormat: fmt });
            assert.equal(r.ok, true, JSON.stringify(r.errors));
            assert.deepEqual(r.warnings, []);
            assert.ok(r.continuity.audit.score >= 85, `${mode} ${pages} ${prop.schoolId}: ${r.continuity.audit.score} ${r.continuity.audit.issues.join(' | ')}`);
        }
    }
});

test('el rol de descanso se refleja en el DesignSpec y las revistas largas llevan puentes de pliego', () => {
    const a = analysis(12, 'magazine', 'a4');
    const prop = ad.proposeArtDirections(a)[0];
    const r = ad.buildDesignSpecFromDirection(a, prop, { pageCount: 12, mode: 'magazine', paperFormat: 'a4' });
    assert.ok(r.spec.pages.filter(p => p.role === 'rest').length >= 1);
    assert.ok(r.continuity.spreadBridges.length >= 1);
    const bridged = r.spec.pages.flatMap(p => p.elements.filter(e => e.type === 'overprint' && e.overprint && (e.overprintKind === 'band' || e.overprintKind === 'shape')));
    assert.ok(bridged.length >= 2);
});

test('DesignSpec: bridgeOverrides se valida y se compila a la coreografía del carrusel', () => {
    const a = analysis(5, 'social', 'ig_portrait');
    const prop = ad.proposeArtDirections(a)[0];
    const r = ad.buildDesignSpecFromDirection(a, prop, { pageCount: 5, mode: 'social', paperFormat: 'ig_portrait' });
    assert.ok(r.spec.document.bridgeOverrides && r.spec.document.bridgeOverrides['bridge-0']);
    assert.deepEqual(r.compiled.payload.social.bridgeOverrides, r.spec.document.bridgeOverrides);

    const raw = JSON.parse(JSON.stringify(r.spec));
    raw.document.bridgeOverrides = { 'bridge-0': { r: 99, rs: 99, leftCols: 'x', rightCols: 9 }, 'bridge-1': { hidden: true }, evil: { r: 1 }, '__proto__': { hidden: true }, 'bridge-77': { r: 1 } };
    const v = ds.validateDesignSpec(raw);
    assert.equal(v.ok, true);
    const bo = v.spec.document.bridgeOverrides;
    assert.deepEqual(Object.keys(bo).sort(), ['bridge-0', 'bridge-1']);
    assert.deepEqual(bo['bridge-1'], { hidden: true });
    assert.ok(bo['bridge-0'].r <= 6 && bo['bridge-0'].r + bo['bridge-0'].rs <= 7);
    assert.equal(bo['bridge-0'].leftCols, 2);
    assert.equal(bo['bridge-0'].rightCols, 4);
    const nonSocial = ad.buildDesignSpecFromDirection(analysis(4, 'magazine', 'a4'), prop, { pageCount: 4, mode: 'magazine', paperFormat: 'a4' });
    assert.equal(nonSocial.spec.document.bridgeOverrides, undefined);
});
