const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const {
    SOCIAL_KINDS,
    SOCIAL_KIND_IDS,
    SOCIAL_METRICS,
    MAX_SOCIAL_SLIDES,
    SOCIAL_CONTINUITY_STYLES,
    SOCIAL_CONTINUITY_STYLE_IDS,
    SOCIAL_BRIDGE_CHOREOGRAPHIES,
    SOCIAL_BRIDGE_CHOREOGRAPHY_IDS,
    normalizeSocialKind,
    normalizeSocialCount,
    normalizeContinuityStyle,
    defaultContinuousFor,
    socialSupportsContinuity,
    socialSlideRole,
    socialContinuousRole,
    resolveSocialBridgeSpecs,
    buildBridgeChoreography,
    planRandomSocialBridges,
    socialBridgeGridSlots,
    adaptSlotsToAvoidZones,
    socialSafeZoneRects,
    socialContinuityPlan,
    socialContinuityForSlide,
    planSocialTexts,
    wcagContrastRatio,
    evaluateSocialAudit
} = require('../js/lib/social.js');
const { sanitizeProject, findTextImageOverlaps } = require('../js/lib/project.js');

const root = path.join(__dirname, '..');
const ctxLayouts = vm.createContext({});
vm.runInContext(
    fs.readFileSync(path.join(root, 'js/data/layouts.js'), 'utf8')
    + '\n;this.OUT = { PAPER_FORMATS, GRID_FAMILIES, PALETTES, SOCIAL_BASE_TEMPLATES, SOCIAL_TEMPLATES, SOCIAL_CONTINUOUS_TEMPLATES }; this.socialTemplatesFor = socialTemplatesFor;',
    ctxLayouts
);
const { PAPER_FORMATS, GRID_FAMILIES, PALETTES, SOCIAL_BASE_TEMPLATES, SOCIAL_TEMPLATES, SOCIAL_CONTINUOUS_TEMPLATES } = JSON.parse(JSON.stringify(ctxLayouts.OUT));
const socialTemplatesFor = ctxLayouts.socialTemplatesFor;

const ctxThemes = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(root, 'js/data/themes.js'), 'utf8') + '\n;this.T = EDITORIAL_THEMES;', ctxThemes);
const THEMES = JSON.parse(JSON.stringify(ctxThemes.T));

// ---- Formatos, catálogo y constantes ------------------------------------------------------------------------------
test('formatos IG tienen relación exacta 4:5 (1080×1350) y 9:16 (1080×1920) a escala 0.5×', () => {
    const pt = (mm) => Math.round((mm / 25.4) * 72);
    assert.deepEqual([pt(PAPER_FORMATS.ig_portrait.wMm), pt(PAPER_FORMATS.ig_portrait.hMm)], [540, 675]);
    assert.deepEqual([pt(PAPER_FORMATS.ig_story.wMm), pt(PAPER_FORMATS.ig_story.hMm)], [540, 960]);
    assert.equal(PAPER_FORMATS.ig_portrait.pxW, 1080);
    assert.equal(PAPER_FORMATS.ig_portrait.pxH, 1350);
    assert.equal(PAPER_FORMATS.ig_story.pxW, 1080);
    assert.equal(PAPER_FORMATS.ig_story.pxH, 1920);
    assert.equal(PALETTES.length, 10);
});

test('SOCIAL_KINDS y SOCIAL_METRICS definen los 4 formatos sociales', () => {
    assert.deepEqual(SOCIAL_KIND_IDS, ['carousel', 'story_single', 'story_series', 'reel']);
    assert.equal(MAX_SOCIAL_SLIDES, 10);
    assert.equal(normalizeSocialKind('reel'), 'reel');
    assert.equal(normalizeSocialKind('desconocido'), 'carousel');
    assert.equal(normalizeSocialCount('story_single', 5), 1);
    assert.equal(normalizeSocialCount('carousel', 99), 10);
    assert.equal(normalizeSocialCount('carousel', 'abc'), SOCIAL_KINDS.carousel.defaultCount);
    assert.deepEqual(SOCIAL_METRICS.reel.safeInsets, { top: 135, right: 75, bottom: 335, left: 28 });
    assert.deepEqual(SOCIAL_METRICS.story_series.safeInsets, { top: 125, right: 28, bottom: 170, left: 28 });
});

// ---- Geometría de zonas seguras -----------------------------------------------------------------------------------
test('carrusel 4:5 respeta área segura de perfil 3:4 (1012×1350 px = 34 px = 17 pt por lado)', () => {
    const z = socialSafeZoneRects('carousel', 540, 675);
    assert.deepEqual(
        { x: z.profileCropBox.x, y: z.profileCropBox.y, w: z.profileCropBox.w, h: z.profileCropBox.h },
        { x: 17, y: 0, w: 506, h: 675 }
    );
    assert.equal(z.profileCropBox.w * 2, 1012);
    assert.equal(z.dangerZones.length, 2);
    assert.equal(z.dangerZones[0].w, 17);
    assert.equal(z.dangerZones[1].x, 523);
    assert.ok(z.safeBox.x >= 17 && z.safeBox.x + z.safeBox.w <= 523, 'safeBox queda dentro del recorte 3:4');
});

test('historia 9:16 y serie marcan franjas de UI superior (250 px) e inferior (340 px)', () => {
    const z = socialSafeZoneRects('story_single', 540, 960);
    assert.equal(z.profileCropBox, null);
    assert.equal(z.dangerZones[0].h, 125);
    assert.equal(z.dangerZones[1].h, 170);
    assert.deepEqual(z.safeBox, { x: 28, y: 125, w: 540 - 56, h: 960 - 125 - 170 });
});

test('reel 9:16 protege barra sup. 14% (270 px), caption inf. 35% (670 px), rail der. (150 px) y portada 3:4', () => {
    const z = socialSafeZoneRects('reel', 540, 960);
    assert.ok(z.profileCropBox);
    assert.deepEqual([z.profileCropBox.w, z.profileCropBox.h], [506, 675]);
    assert.equal(z.dangerZones[0].h, 135);
    assert.equal(z.dangerZones[1].h, 335);
    assert.equal(z.dangerZones[2].w, 75);
    assert.equal(z.safeBox.w, 540 - 28 - 75);
    assert.equal(z.safeBox.h, 960 - 135 - 335);
});

// ---- Roles narrativos y reparto de textos -------------------------------------------------------------------------
test('socialSlideRole y planSocialTexts estructuran gancho → desarrollo → CTA', () => {
    assert.equal(socialSlideRole(0, 1, 'story_single'), 'hero');
    assert.equal(socialSlideRole(0, 5, 'carousel'), 'hook');
    assert.equal(socialSlideRole(1, 5, 'carousel'), 'editorial');
    assert.equal(socialSlideRole(2, 5, 'carousel'), 'visual');
    assert.equal(socialSlideRole(3, 5, 'carousel'), 'quote');
    assert.equal(socialSlideRole(4, 5, 'carousel'), 'cta');

    const themeKey = Object.keys(THEMES)[0];
    const patches = planSocialTexts(THEMES[themeKey], 'carousel', 5, () => 0.1);
    assert.equal(patches.length, 5);
    assert.match(patches[0].deck.kicker, /DESLIZÁ/);
    assert.match(patches[0].masthead.issue, /01\/05/);
    assert.match(patches[4].deck.kicker, /CIERRE/);
    assert.match(patches[4].colophon.title, /LLAMADO/);
    assert.ok(patches[1].body1.text.length > 10 && patches[1].body1.text.length <= 320);

    const story = planSocialTexts(THEMES[themeKey], 'story_single', 5, () => 0.2);
    assert.equal(story.length, 1);
});

// ---- Auditoría WCAG y Social Media QA -----------------------------------------------------------------------------
test('wcagContrastRatio y evaluateSocialAudit detectan contraste, invasión de zona segura, escala y densidad', () => {
    assert.ok(wcagContrastRatio('#111111', '#ffffff') > 18);
    assert.ok(wcagContrastRatio('#999999', '#ffffff') < 4.5);

    const clean = evaluateSocialAudit({
        kind: 'carousel',
        contrast: 12.5,
        intrusions: [],
        minBodyPx1080: 26,
        minHeadlinePx1080: 64,
        wordCount: 28,
        isFirstSlide: true
    });
    assert.equal(clean.score, 100);
    assert.ok(clean.checks.every(c => c.ok));

    const broken = evaluateSocialAudit({
        kind: 'reel',
        contrast: 2.8,
        intrusions: ['Caption y audio · 35% (670 px)'],
        minBodyPx1080: 18,
        minHeadlinePx1080: 24,
        wordCount: 45,
        isFirstSlide: true
    });
    assert.equal(broken.score, 0);
    assert.ok(broken.checks.every(c => !c.ok));
});

// ---- Plantillas sociales en 4×6 sin solapamientos -----------------------------------------------------------------
test('SOCIAL_TEMPLATES y socialTemplatesFor producen slots 4×6 válidos y sin solapamientos', () => {
    assert.equal(SOCIAL_BASE_TEMPLATES.length, 5);
    ['modular', 'constructivist', 'collage', 'streetwear', 'riot'].forEach(fam => {
        ['carousel', 'story_single', 'story_series', 'reel'].forEach(kind => {
            const list = socialTemplatesFor(kind, fam);
            assert.equal(list.length, SOCIAL_TEMPLATES.portrait.length);
            list.forEach(tpl => {
                const rects = Object.entries(tpl.slots).map(([id, s]) => ({ id, ...s }));
                rects.forEach(r => {
                    assert.ok(r.c >= 1 && r.c + r.cs - 1 <= 4, `${fam}/${kind}/${tpl.name}.${r.id} fuera de columnas`);
                    assert.ok(r.r >= 1 && r.r + r.rs - 1 <= 6, `${fam}/${kind}/${tpl.name}.${r.id} fuera de filas`);
                    assert.ok(r.cs >= 1 && r.rs >= 1);
                });
                for (let i = 0; i < rects.length; i++) {
                    for (let j = i + 1; j < rects.length; j++) {
                        const a = rects[i], b = rects[j];
                        const overlap = !(a.c + a.cs <= b.c || b.c + b.cs <= a.c || a.r + a.rs <= b.r || b.r + b.rs <= a.r);
                        assert.equal(overlap, false, `${fam}/${kind}/${tpl.name}: solapamiento ${a.id} y ${b.id}`);
                    }
                }
            });
        });
    });
});

// ---- Sanitización de proyectos con social -------------------------------------------------------------------------
test('sanitizeProject valida estado social y excluye coexistencia con zine/magazine', () => {
    const ctx = {
        paperFormats: Object.keys(PAPER_FORMATS),
        gridFamilies: Object.keys(GRID_FAMILIES),
        themes: Object.keys(THEMES),
        paperTones: ['paper-white', 'paper-cream']
    };

    const okRes = sanitizeProject({
        paperFormat: 'ig_portrait',
        gridFamily: 'modular',
        theme: Object.keys(THEMES)[0],
        social: {
            kind: 'reel',
            count: 3,
            cur: 1,
            showSafeZones: true,
            respectSafeZones: true,
            saved: { paperFormat: 'a4', gap: 10 },
            slides: [{ currentTemplateIndex: 0, mirrorHorizontal: true }, null, { currentTemplateIndex: 4 }]
        }
    }, ctx);
    assert.equal(okRes.ok, true);
    assert.ok(okRes.state.social);
    assert.equal(okRes.state.social.kind, 'reel');
    assert.equal(okRes.state.social.count, 3);
    assert.equal(okRes.state.social.cur, 1);
    assert.equal(okRes.state.social.slides.length, 3);
    assert.equal(okRes.state.social.slides[0].mirrorHorizontal, true);
    assert.equal(okRes.state.social.slides[1], null);
    assert.equal(okRes.state.social.slides[2].currentTemplateIndex, 4);
    assert.equal(okRes.state.paperFormat, 'ig_portrait');

    const fallback = sanitizeProject({
        social: { kind: 'desconocido', count: 99, cur: 50, slides: [] }
    }, ctx);
    assert.equal(fallback.state.social.kind, 'carousel');
    assert.equal(fallback.state.social.count, 5);
    assert.equal(fallback.state.social.cur, 0);
    assert.ok(fallback.warnings.length >= 2);

    const maxValid = sanitizeProject({
        social: { kind: 'carousel', count: 10, cur: 9, slides: [] }
    }, ctx);
    assert.equal(maxValid.state.social.count, 10);
    assert.equal(maxValid.state.social.cur, 9);

    const conflict = sanitizeProject({
        zine: { cur: 0, pages: [] },
        social: { kind: 'carousel', count: 3, cur: 0, slides: [] }
    }, ctx);
    assert.equal(conflict.state.social, undefined);
    assert.ok(conflict.warnings.length > 0);

    // Persistencia de continuous y continuityStyle
    const contRes = sanitizeProject({
        paperFormat: 'ig_portrait',
        social: {
            kind: 'carousel',
            count: 5,
            cur: 0,
            continuous: false,
            continuityStyle: 'typo_bridge',
            slides: []
        }
    }, ctx);
    assert.equal(contRes.state.social.continuous, false);
    assert.equal(contRes.state.social.continuityStyle, 'typo_bridge');

    const badStyle = sanitizeProject({
        paperFormat: 'ig_story',
        social: { kind: 'story_series', count: 5, cur: 0, continuityStyle: 'inventado', slides: [] }
    }, ctx);
    assert.equal(badStyle.state.social.continuous, true);
    assert.equal(badStyle.state.social.continuityStyle, 'swiss_flow');
    assert.ok(badStyle.warnings.some(w => w.includes('continuityStyle')));
});

// ---- Continuidad editorial sin costuras (Carrusel 4:5 y Serie de Historias) -----------------------------------
test('estilos, valores por defecto y roles coreografiados nunca dejan puentes abiertos hacia el CTA', () => {
    assert.deepEqual(SOCIAL_CONTINUITY_STYLE_IDS, ['swiss_flow', 'editorial_ribbon', 'diagonal_vanguard', 'typo_bridge']);
    assert.equal(Object.keys(SOCIAL_CONTINUITY_STYLES).length, 4);
    assert.equal(normalizeContinuityStyle('typo_bridge'), 'typo_bridge');
    assert.equal(normalizeContinuityStyle('otro'), 'swiss_flow');

    assert.equal(defaultContinuousFor('carousel'), true);
    assert.equal(defaultContinuousFor('story_series'), true);
    assert.equal(defaultContinuousFor('story_single'), false);
    assert.equal(defaultContinuousFor('reel'), false);

    assert.equal(socialSupportsContinuity('story_single', 1), false);
    assert.equal(socialSupportsContinuity('carousel', 1), false);
    assert.equal(socialSupportsContinuity('carousel', 5), true);

    [2, 3, 4, 5, 7, 10].forEach(count => {
        const roles = Array.from({ length: count }, (_, i) => socialContinuousRole(i, count, 'carousel'));
        assert.equal(roles[count - 1], 'cta', `última placa de count=${count} es CTA`);
        const penultimate = roles[count - 2];
        assert.ok(penultimate !== 'hook' && penultimate !== 'panorama_left', `placa ${count - 2} en count=${count} no abre puente hacia CTA`);
    });
});

test('socialContinuityPlan alinea fotos puente al píxel entre costuras y sin solapar módulos de plantilla', () => {
    const plan = socialContinuityPlan({ kind: 'carousel', count: 5, style: 'editorial_ribbon', designW: 540, designH: 675 });
    assert.equal(plan.active, true);
    assert.equal(plan.totalW, 2700);
    assert.deepEqual(plan.seams, [540, 1080, 1620, 2160]);
    assert.equal(plan.bridges.length, 2);

    // Puente 0↔1 (abajo) y puente 2↔3 (arriba): desplazamiento exacto -540 pt
    const s0 = socialContinuityForSlide(plan, 0);
    const s1 = socialContinuityForSlide(plan, 1);
    assert.equal(s0.bridges.length, 1);
    assert.equal(s1.bridges.length, 1);
    assert.equal(s0.bridges[0].x - 540, s1.bridges[0].x);
    assert.equal(s0.bridges[0].w, s1.bridges[0].w);
    assert.equal(s0.bridges[0].y, s1.bridges[0].y);

    const s2 = socialContinuityForSlide(plan, 2);
    const s3 = socialContinuityForSlide(plan, 3);
    assert.equal(s2.bridges[0].x - 540, s3.bridges[0].x);
    assert.equal(s2.bridges[0].w, s3.bridges[0].w);

    // Cero solapamientos entre las zonas de foto puente y los slots de las 5 plantillas continuas
    const tplRoleMap = { hook: 0, spread_right: 1, panorama_left: 2, rhythm_break: 3, cta: 4 };
    const bridgeCells = (role) => {
        if (role === 'hook') return { c: 3, cs: 2, r: 4, rs: 3 };
        if (role === 'spread_right') return { c: 1, cs: 2, r: 4, rs: 3 };
        if (role === 'panorama_left') return { c: 1, cs: 4, r: 1, rs: 3 };
        if (role === 'rhythm_break') return { c: 1, cs: 2, r: 1, rs: 3 };
        return null;
    };
    ['hook', 'spread_right', 'panorama_left', 'rhythm_break', 'cta'].forEach(role => {
        const tpl = SOCIAL_CONTINUOUS_TEMPLATES[tplRoleMap[role]];
        const rects = Object.entries(tpl.slots).map(([id, r]) => ({ id, ...r }));
        rects.forEach(r => {
            assert.ok(r.c >= 1 && r.c + r.cs - 1 <= 4);
            assert.ok(r.r >= 1 && r.r + r.rs - 1 <= 6);
        });
        for (let i = 0; i < rects.length; i++) {
            for (let j = i + 1; j < rects.length; j++) {
                const a = rects[i], b = rects[j];
                const overlap = !(a.c + a.cs <= b.c || b.c + b.cs <= a.c || a.r + a.rs <= b.r || b.r + b.rs <= a.r);
                assert.equal(overlap, false, `${tpl.name}: solapamiento entre ${a.id} y ${b.id}`);
            }
        }
        const bz = bridgeCells(role);
        if (bz) {
            rects.forEach(a => {
                const hit = !(a.c + a.cs <= bz.c || bz.c + bz.cs <= a.c || a.r + a.rs <= bz.r || bz.r + bz.rs <= a.r);
                assert.equal(hit, false, `${tpl.name}.${a.id} invade zona puente (${role})`);
            });
        }
    });

    // Serie de historias continua y watermark tipográfico
    const stPlan = socialContinuityPlan({ kind: 'story_series', count: 5, style: 'typo_bridge', designW: 540, designH: 960 });
    assert.equal(stPlan.active, true);
    assert.equal(stPlan.bridges.length, 0);
    assert.equal(stPlan.seams.length, 4);
    assert.ok(stPlan.watermark && stPlan.bands.length >= 2);
    const stSlice1 = socialContinuityForSlide(stPlan, 1);
    assert.equal(stSlice1.watermark.offsetX, -540);
});

test('SOCIAL_CONTINUOUS_TEMPLATES y narrativa continua cumplen todas las familias y open loops', () => {
    ['modular', 'constructivist', 'collage', 'streetwear', 'riot'].forEach(fam => {
        const list = socialTemplatesFor('carousel', fam, true);
        assert.equal(list.length, 5);
    });
    const theme = THEMES[Object.keys(THEMES)[0]];
    const contTexts = planSocialTexts(theme, 'carousel', 5, () => 0.1, { continuous: true });
    assert.match(contTexts[0].deck.kicker, /DESLIZÁ/);
    assert.match(contTexts[0].deck.text, /Deslizá para recorrer/);
    assert.match(contTexts[1].deck.kicker, /CONTEXTO/);
    assert.match(contTexts[2].deck.kicker, /CLAVE VISUAL/);
    assert.match(contTexts[3].deck.kicker, /MANIFIESTO/);
    assert.match(contTexts[4].deck.kicker, /CIERRE/);
});

test('auto-adaptación en carrusel continuo evita fotos puente y QA detecta texto sobre imagen', () => {
    // Zonas puente en carrusel continuo de 5 placas
    assert.deepEqual(socialBridgeGridSlots(0, 5, 'carousel', true), [{ c: 3, cs: 2, r: 4, rs: 3 }]);
    assert.deepEqual(socialBridgeGridSlots(1, 5, 'carousel', true), [{ c: 1, cs: 2, r: 4, rs: 3 }]);
    assert.deepEqual(socialBridgeGridSlots(2, 5, 'carousel', true), [{ c: 1, cs: 4, r: 1, rs: 3 }]);
    assert.deepEqual(socialBridgeGridSlots(3, 5, 'carousel', true), [{ c: 1, cs: 2, r: 1, rs: 3 }]);
    assert.deepEqual(socialBridgeGridSlots(4, 5, 'carousel', true), []);
    assert.deepEqual(socialBridgeGridSlots(0, 5, 'carousel', false), []);

    // Todas las 25 combinaciones (5 plantillas × 5 placas) quedan sin colisión con fotos puente ni entre módulos
    for (let slideIdx = 0; slideIdx < 5; slideIdx++) {
        const zones = socialBridgeGridSlots(slideIdx, 5, 'carousel', true);
        SOCIAL_CONTINUOUS_TEMPLATES.forEach(tpl => {
            const res = adaptSlotsToAvoidZones(tpl.slots, zones, 4, 6);
            assert.deepEqual(
                findTextImageOverlaps(res.slots, zones),
                [],
                `Placa ${slideIdx + 1} + ${tpl.name} no debe solapar con foto puente`
            );
            const keys = Object.keys(res.slots);
            for (let i = 0; i < keys.length; i++) {
                for (let j = i + 1; j < keys.length; j++) {
                    const a = res.slots[keys[i]], b = res.slots[keys[j]];
                    const ov = a.c < b.c + b.cs && a.c + a.cs > b.c && a.r < b.r + b.rs && a.r + a.rs > b.r;
                    assert.equal(ov, false, `Placa ${slideIdx + 1} + ${tpl.name}: solape ${keys[i]}/${keys[j]}`);
                }
            }
        });
    }

    // Caso exacto de la captura: Placa 1 + "Pliego Editorial (Continuación)" espeja body1 a col 1
    const adaptedP1 = adaptSlotsToAvoidZones(SOCIAL_CONTINUOUS_TEMPLATES[1].slots, socialBridgeGridSlots(0, 5, 'carousel', true), 4, 6);
    assert.equal(adaptedP1.adapted, true);
    assert.deepEqual(adaptedP1.slots.body1, { c: 1, cs: 2, r: 4, rs: 3 });

    // findTextImageOverlaps detecta texto sobre heroImg y sobre zona puente
    assert.deepEqual(
        findTextImageOverlaps({ heroImg: { c: 1, cs: 2, r: 1, rs: 3 }, body1: { c: 2, cs: 2, r: 2, rs: 2 }, deck: { c: 3, cs: 2, r: 1, rs: 1 } }),
        ['body1']
    );
    assert.deepEqual(
        findTextImageOverlaps({ body1: { c: 3, cs: 2, r: 4, rs: 3 } }, [{ c: 3, cs: 2, r: 4, rs: 3 }]),
        ['body1']
    );

    // evaluateSocialAudit agrega photoOverlap solo cuando hay superposición
    const auditClean = evaluateSocialAudit({ kind: 'carousel', contrast: 12, wordCount: 20 });
    assert.equal(auditClean.checks.some(c => c.id === 'photoOverlap'), false);
    const auditWarn = evaluateSocialAudit({ kind: 'carousel', contrast: 12, wordCount: 20, photoOverlaps: [{ key: 'body1', label: 'Cuerpo de Texto' }] });
    const check = auditWarn.checks.find(c => c.id === 'photoOverlap');
    assert.ok(check && check.ok === false);
    assert.ok(auditWarn.score < 100);
});

test('fotos puente editables: bridgeOverrides, clamping, ocultamiento, costura -designW y sanitizeProject', () => {
    const customOv = {
        'bridge-0': { r: 1, rs: 3, leftCols: 3, rightCols: 3, hidden: false },
        'bridge-2': { hidden: true }
    };
    const plan = socialContinuityPlan({ kind: 'carousel', count: 5, designW: 540, designH: 675, bridgeOverrides: customOv });
    assert.equal(plan.bridges.length, 1, 'bridge-2 oculto se excluye por defecto');
    const b0 = plan.bridges[0];
    assert.equal(b0.id, 'bridge-0');
    assert.equal(b0.r, 1);
    assert.equal(b0.rs, 3);
    assert.equal(b0.leftCols, 3);
    assert.equal(b0.rightCols, 3);
    assert.deepEqual(b0.fromSlot, { c: 2, cs: 3, r: 1, rs: 3 });
    assert.deepEqual(b0.toSlot, { c: 1, cs: 3, r: 1, rs: 3 });

    const s0 = socialContinuityForSlide(plan, 0);
    const s1 = socialContinuityForSlide(plan, 1);
    assert.equal(s0.bridges.length, 1);
    assert.equal(s1.bridges.length, 1);
    assert.equal(s0.bridges[0].x - s1.bridges[0].x, 540, 'costura exacta entre placa 1 y placa 2');
    assert.equal(s0.bridges[0].w, s1.bridges[0].w);

    // includeHidden conserva el puente oculto para poder editarlo o volver a mostrarlo
    const planAll = socialContinuityPlan({ kind: 'carousel', count: 5, designW: 540, designH: 675, bridgeOverrides: customOv, includeHidden: true });
    assert.equal(planAll.bridges.length, 2);
    assert.equal(planAll.bridges[1].hidden, true);

    // socialBridgeGridSlots usa la misma geometría y omite puentes ocultos
    assert.deepEqual(socialBridgeGridSlots(0, 5, 'carousel', true, customOv), [{ c: 2, cs: 3, r: 1, rs: 3 }]);
    assert.deepEqual(socialBridgeGridSlots(1, 5, 'carousel', true, customOv), [{ c: 1, cs: 3, r: 1, rs: 3 }]);
    assert.deepEqual(socialBridgeGridSlots(2, 5, 'carousel', true, customOv), []);
    assert.deepEqual(socialBridgeGridSlots(3, 5, 'carousel', true, customOv), []);

    // Clamping de fila + alto fuera de la retícula 6 filas
    const clamped = socialContinuityPlan({ kind: 'carousel', count: 5, designW: 540, designH: 675, bridgeOverrides: { 'bridge-0': { r: 5, rs: 5, leftCols: 9, rightCols: 0 } } });
    assert.equal(clamped.bridges[0].r, 5);
    assert.equal(clamped.bridges[0].rs, 2);
    assert.equal(clamped.bridges[0].leftCols, 4);
    assert.equal(clamped.bridges[0].rightCols, 1);

    // sanitizeProject valida social.bridgeOverrides y descarta valores inválidos
    const res = sanitizeProject({
        paperFormat: 'ig_portrait',
        gridFamily: 'modular',
        currentTheme: Object.keys(THEMES)[0],
        paperTheme: 'white',
        social: {
            kind: 'carousel',
            count: 5,
            cur: 0,
            continuous: true,
            bridgeOverrides: {
                'bridge-0': { r: 2, rs: 3, leftCols: 3, rightCols: 2, hidden: false },
                'bridge-2': { r: 99, rs: 1, leftCols: 5, hidden: 'no' },
                'invalid-key': { r: 1 }
            }
        }
    }, {
        paperFormats: Object.keys(PAPER_FORMATS),
        gridFamilies: Object.keys(GRID_FAMILIES),
        themes: Object.keys(THEMES),
        paperTones: ['white', 'cream', 'newsprint', 'slate', 'black', 'navy']
    });
    assert.equal(res.ok, true);
    assert.deepEqual(res.state.social.bridgeOverrides['bridge-0'], { r: 2, rs: 3, leftCols: 3, rightCols: 2, hidden: false });
    assert.deepEqual(res.state.social.bridgeOverrides['bridge-2'], { rs: 1 });
    assert.equal(res.state.social.bridgeOverrides['invalid-key'], undefined);
    assert.ok(res.warnings.length >= 3);
});

test('coreografías de puentes, costuras no por defecto, planRandomSocialBridges y adaptación centro/vertical', () => {
    // Costuras no por defecto (bridge-1, bridge-3) + ocultamiento de defaults
    const nonDef = resolveSocialBridgeSpecs(5, 'carousel', {
        'bridge-0': { hidden: true },
        'bridge-1': { r: 2, rs: 3, leftCols: 2, rightCols: 3, hidden: false },
        'bridge-2': { hidden: true },
        'bridge-3': { r: 4, rs: 3, leftCols: 3, rightCols: 2, hidden: false }
    });
    const visibleNonDef = nonDef.filter(b => !b.hidden);
    assert.deepEqual(visibleNonDef.map(b => b.id), ['bridge-1', 'bridge-3']);
    assert.deepEqual(visibleNonDef[0].fromSlot, { c: 3, cs: 2, r: 2, rs: 3 });
    assert.deepEqual(visibleNonDef[0].toSlot, { c: 1, cs: 3, r: 2, rs: 3 });

    // Todas las 6 coreografías en count=3, 5, 7 alinean al píxel y quedan sin solapes
    assert.equal(SOCIAL_BRIDGE_CHOREOGRAPHY_IDS.length, 6);
    for (const count of [3, 5, 7]) {
        for (const preset of SOCIAL_BRIDGE_CHOREOGRAPHY_IDS) {
            const ov = buildBridgeChoreography(preset, count, 'carousel');
            const plan = socialContinuityPlan({ kind: 'carousel', count, designW: 540, designH: 675, bridgeOverrides: ov });
            assert.ok(plan.bridges.length >= 1, `${preset} count=${count} debe incluir puentes visibles`);
            for (const b of plan.bridges) {
                const sA = socialContinuityForSlide(plan, b.fromSlide).bridges.find(x => x.id === b.id);
                const sB = socialContinuityForSlide(plan, b.toSlide).bridges.find(x => x.id === b.id);
                assert.equal(Math.round(sA.x - sB.x), 540, `${preset}/${count}/${b.id}: costura exacta -540`);
                assert.equal(sA.w, sB.w);
            }
            for (let i = 0; i < count; i++) {
                const zones = socialBridgeGridSlots(i, count, 'carousel', true, ov);
                const tpl = SOCIAL_CONTINUOUS_TEMPLATES[i % SOCIAL_CONTINUOUS_TEMPLATES.length];
                const adapted = adaptSlotsToAvoidZones(tpl.slots, zones, 4, 6);
                assert.deepEqual(findTextImageOverlaps(adapted.slots, zones), [], `${preset}/count=${count}/P${i + 1}: sin solapes`);
            }
        }
    }

    // planRandomSocialBridges siempre cambia respecto al estado actual y respeta lockedSlides
    const sigOf = (ov) => resolveSocialBridgeSpecs(5, 'carousel', ov)
        .filter(b => !b.hidden)
        .map(b => `${b.id}:${b.r}:${b.rs}:${b.leftCols}:${b.rightCols}`)
        .sort()
        .join('|');
    let curOv = {};
    let seed = 1;
    const rng = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    for (let step = 0; step < 5; step++) {
        const nextOv = planRandomSocialBridges(5, 'carousel', curOv, { rng });
        assert.notEqual(sigOf(nextOv), sigOf(curOv), `step ${step}: aleatorio debe producir puentes distintos`);
        curOv = nextOv;
    }

    const withLock = planRandomSocialBridges(5, 'carousel', {}, { rng, lockedSlides: [0] });
    const lockedSpec = resolveSocialBridgeSpecs(5, 'carousel', withLock).find(b => b.id === 'bridge-0');
    assert.ok(lockedSpec && !lockedSpec.hidden);
    assert.deepEqual([lockedSpec.r, lockedSpec.rs, lockedSpec.leftCols, lockedSpec.rightCols], [4, 3, 2, 2]);
    assert.equal(resolveSocialBridgeSpecs(5, 'carousel', withLock).some(b => b.id === 'bridge-1' && !b.hidden), false, 'no debe abrir costura adyacente a puente bloqueado');

    // adaptSlotsToAvoidZones con banda central (freeRows no contiguo: [1, 5, 6]) y puente vertical alto (freeCols: [3, 4])
    const centerRes = adaptSlotsToAvoidZones(
        { masthead: { c: 1, cs: 4, r: 1, rs: 1 }, headline: { c: 1, cs: 4, r: 2, rs: 2 }, deck: { c: 1, cs: 2, r: 4, rs: 3 } },
        [{ c: 1, cs: 4, r: 2, rs: 3 }],
        4, 6
    );
    assert.deepEqual(Object.keys(centerRes.slots).sort(), ['deck', 'headline', 'masthead']);
    assert.deepEqual(findTextImageOverlaps(centerRes.slots, [{ c: 1, cs: 4, r: 2, rs: 3 }]), []);

    const vertRes = adaptSlotsToAvoidZones(
        { masthead: { c: 1, cs: 4, r: 1, rs: 1 }, headline: { c: 1, cs: 4, r: 2, rs: 2 }, deck: { c: 1, cs: 2, r: 4, rs: 3 } },
        [{ c: 1, cs: 2, r: 1, rs: 6 }],
        4, 6
    );
    assert.deepEqual(Object.keys(vertRes.slots).sort(), ['deck', 'headline', 'masthead']);
    assert.deepEqual(findTextImageOverlaps(vertRes.slots, [{ c: 1, cs: 2, r: 1, rs: 6 }]), []);
});
