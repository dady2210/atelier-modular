const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const { generateQrMatrix, encodeFormatBits } = require('../js/lib/qr.js');
const { encodeAnimatedGif, quantizeRgbaFrame, GLOBAL_PALETTE } = require('../js/lib/gif.js');
const { extractPaletteFromPixels, contrastRatioHex, closestRisoInkId } = require('../js/lib/chameleon.js');
const {
    RISO_INKS, RISO_INK_IDS, RISO_PRESETS, defaultRisoState,
    sanitizeRiso, separateRisoChannels, composeRisoOverprint, buildRisoGrayscalePlate
} = require('../js/lib/riso.js');
const {
    OVERPRINT_KINDS, OVERPRINT_KIND_IDS, MAX_OVERPRINTS,
    createOverprintItem, encodeCode39Bars, snapOverprintToCorners, sanitizeOverprints
} = require('../js/lib/overprint.js');
const {
    STUDIO3D_SURFACES, ZINE_FOLD_STAGES, ZINE_BOOKLET_SPREADS,
    zineFoldStageTransforms, zineBookletWingAngles, zinePosterTileForCell,
    computeZine3DMetrics, zineBookletCenterOffsetX, magazineSpineShading
} = require('../js/lib/studio3d.js');
const {
    bpmToDelayMs, bpmToGifCs, computeSequenceDimensions,
    computeSequenceCaptureScale, buildSequenceVariations,
    detectActiveSequencePreset, computeBeatTension
} = require('../js/lib/sequencer.js');
const { sanitizeProject } = require('../js/lib/project.js');

const root = path.join(__dirname, '..');
const ctxLayouts = vm.createContext({});
vm.runInContext(
    fs.readFileSync(path.join(root, 'js/data/layouts.js'), 'utf8') + '\n;this.OUT = { PAPER_FORMATS, GRID_FAMILIES };',
    ctxLayouts
);
const { PAPER_FORMATS, GRID_FAMILIES } = JSON.parse(JSON.stringify(ctxLayouts.OUT));
const ctxThemes = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(root, 'js/data/themes.js'), 'utf8') + '\n;this.T = EDITORIAL_THEMES;', ctxThemes);
const THEMES = JSON.parse(JSON.stringify(ctxThemes.T));

// ---- 1. QR Generator --------------------------------------------------------------------------------------------
test('generateQrMatrix genera matrices V1–V4 válidas con buscadores 7×7 y formato BCH', () => {
    assert.equal(encodeFormatBits(0), 0x77c4);

    const shortQr = generateQrMatrix('https://a.co/1');
    assert.equal(shortQr.version, 1);
    assert.equal(shortQr.size, 21);

    const medQr = generateQrMatrix('https://atelier-modular.studio/fanzine/edicion-01');
    assert.ok(medQr.version >= 2 && medQr.version <= 4);
    const sz = medQr.size;

    // Patrón buscador 7×7 en esquina superior izquierda
    for (let i = 0; i < 7; i++) {
        assert.equal(medQr.modules[0][i], true);
        assert.equal(medQr.modules[6][i], true);
        assert.equal(medQr.modules[0][sz - 7 + i], true);
        assert.equal(medQr.modules[sz - 7][i], true);
    }
    assert.equal(medQr.modules[3][3], true);
    assert.equal(medQr.modules[1][1], false);
    // Módulo oscuro fijo (4 * V + 9, 8)
    assert.equal(medQr.modules[4 * medQr.version + 9][8], true);

    // Determinista
    assert.deepEqual(generateQrMatrix('ATELIER').modules, generateQrMatrix('ATELIER').modules);
});

// ---- 2. GIF89a Animado ------------------------------------------------------------------------------------------
test('encodeAnimatedGif produce cabecera GIF89a, paleta 256, loop NETSCAPE2.0 y múltiples fotogramas', () => {
    assert.equal(GLOBAL_PALETTE.length, 256 * 3);
    const w = 16, h = 16;
    const makeFrame = (r, g, b) => {
        const buf = new Uint8ClampedArray(w * h * 4);
        for (let i = 0; i < w * h; i++) {
            buf[i * 4] = r; buf[i * 4 + 1] = g; buf[i * 4 + 2] = b; buf[i * 4 + 3] = 255;
        }
        return buf;
    };
    const f1 = makeFrame(255, 72, 176);
    const f2 = makeFrame(61, 85, 136);
    const f3 = makeFrame(255, 181, 17);
    const idx1 = quantizeRgbaFrame(f1, w, h);
    assert.equal(idx1.length, w * h);

    const gif = encodeAnimatedGif([f1, f2, f3], w, h, { delayCs: 45, loop: 0 });
    assert.equal(String.fromCharCode(...gif.slice(0, 6)), 'GIF89a');
    assert.ok(Buffer.from(gif).includes('NETSCAPE2.0'));
    assert.equal(gif[gif.length - 1], 0x3b, 'tráiler final GIF 0x3B');
    // 3 bloques Image Descriptor (0x2c)
    assert.ok(gif.length > 900);
});

// ---- 3. Camaleón Editorial --------------------------------------------------------------------------------------
test('extractPaletteFromPixels garantiza contraste WCAG y sugiere tipografía/riso coherente', () => {
    const w = 24, h = 24;
    const vividNeon = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
        const o = i * 4;
        if (i % 3 === 0) { vividNeon[o] = 250; vividNeon[o + 1] = 20; vividNeon[o + 2] = 150; }
        else { vividNeon[o] = 240; vividNeon[o + 1] = 235; vividNeon[o + 2] = 225; }
        vividNeon[o + 3] = 255;
    }
    const res1 = extractPaletteFromPixels(vividNeon, w, h);
    assert.ok(contrastRatioHex(res1.accent, res1.paperBg) >= 4.5);
    assert.ok(contrastRatioHex(res1.paperFg, res1.paperBg) >= 7.0);
    assert.equal(res1.paperTheme, 'white');
    assert.equal(res1.risoPair.length, 2);
    assert.ok(RISO_INKS[res1.risoPair[0]] && RISO_INKS[res1.risoPair[1]]);

    const darkDrama = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
        const o = i * 4;
        if (i % 5 === 0) { darkDrama[o] = 220; darkDrama[o + 1] = 35; darkDrama[o + 2] = 75; }
        else { darkDrama[o] = 22; darkDrama[o + 1] = 20; darkDrama[o + 2] = 28; }
        darkDrama[o + 3] = 255;
    }
    const res2 = extractPaletteFromPixels(darkDrama, w, h);
    assert.equal(res2.paperTheme, 'black');
    assert.ok(contrastRatioHex(res2.accent, res2.paperBg) >= 4.5);
    assert.ok(contrastRatioHex(res2.paperFg, res2.paperBg) >= 7.0);
    assert.equal(closestRisoInkId([255, 72, 176]), 'fluo_pink');
});

// ---- 4. Risografía 2–3 tintas y separación de placas ------------------------------------------------------------
test('riso separa canales, compone sobreimpresión con descalce y genera placas en grises', () => {
    assert.equal(RISO_INK_IDS.length, 10);
    assert.equal(RISO_PRESETS.length, 5);
    const def = defaultRisoState();
    assert.equal(def.enabled, false);
    assert.deepEqual(def.inks, ['fluo_pink', 'federal_blue']);

    const w = 12, h = 12;
    const img = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const o = (y * w + x) * 4;
            const dark = (x >= 3 && x <= 7 && y >= 3 && y <= 7) ? 30 : 255;
            img[o] = dark; img[o + 1] = dark; img[o + 2] = dark; img[o + 3] = 255;
        }
    }

    const { channels } = separateRisoChannels(img, w, h, ['fluo_pink', 'federal_blue']);
    assert.equal(channels.length, 2);
    assert.ok(channels[0][5 * w + 5] > 100 && channels[1][5 * w + 5] > 100);
    assert.equal(channels[0][0], 0);

    const aligned = composeRisoOverprint(img, w, h, ['fluo_pink', 'federal_blue'], { offsetXPx: 0, offsetYPx: 0, grain: false });
    const shifted = composeRisoOverprint(img, w, h, ['fluo_pink', 'federal_blue'], { offsetXPx: 3, offsetYPx: 2, grain: false });
    // Con descalce X=3,Y=2 la segunda tinta invade (x=9, y=7) fuera del cuadrado original 3..7
    assert.ok(shifted[(7 * w + 9) * 4] < aligned[(7 * w + 9) * 4], 'descalce mueve placa 2 hacia (9,7)');

    const plate0 = buildRisoGrayscalePlate(img, w, h, ['fluo_pink', 'federal_blue'], 0);
    for (let i = 0; i < w * h; i++) {
        const o = i * 4;
        assert.equal(plate0[o], plate0[o + 1]);
        assert.equal(plate0[o], plate0[o + 2]);
        assert.equal(plate0[o + 3], 255);
    }

    const san = sanitizeRiso({ enabled: true, inks: ['sunflower', 'teal', 'inventada'], offsetXMm: 99, opacity: 0.9 });
    assert.deepEqual(san.inks, ['sunflower', 'teal']);
    assert.equal(san.offsetXMm, 3);
});

// ---- 5. Overprint Layer, Code-39, Imán y saneamiento en project.js ----------------------------------------------
test('overprint codifica Code-39, aplica imán a esquinas y persiste en sanitizeProject', () => {
    assert.equal(OVERPRINT_KIND_IDS.length, 15);
    const bars = encodeCode39Bars('TEST-01');
    assert.ok(bars.length > 30);
    assert.equal(bars[0].dark, true);

    const item = createOverprintItem('qr', { x: 25, y: 30, rot: 15, url: 'https://example.org/ok' });
    assert.equal(item.kind, 'qr');
    assert.equal(item.rot, 15);

    const corners = [{ key: 'headline', left: 20, top: 20, width: 200, height: 100 }];
    const hit = snapOverprintToCorners(215, 114, corners, 16);
    assert.equal(hit.snapped, true);
    assert.deepEqual([hit.x, hit.y], [220, 120]);
    const miss = snapOverprintToCorners(100, 70, corners, 10);
    assert.equal(miss.snapped, false);

    const ovSan = sanitizeOverprints([
        item,
        { kind: 'qr', url: 'javascript:alert(1)' },
        { kind: 'invalido' },
        { kind: 'svg', iconId: 'fauna-paw', customSvg: { viewBox: '0 0 24 24', name: 'XSS', inner: '<script>alert(1)</script><circle cx="12" cy="12" r="8"/>' } }
    ]);
    assert.equal(ovSan.length, 3);
    assert.equal(ovSan[1].url, OVERPRINT_KINDS.qr.url);
    assert.equal(ovSan[2].kind, 'svg');
    assert.equal(ovSan[2].iconId, 'fauna-paw');
    assert.equal(ovSan[2].customSvg.inner.includes('script'), false);
    assert.match(ovSan[2].customSvg.inner, /<circle /);
    assert.ok(MAX_OVERPRINTS === 24);

    const ctx = {
        paperFormats: Object.keys(PAPER_FORMATS),
        gridFamilies: Object.keys(GRID_FAMILIES),
        themes: Object.keys(THEMES),
        paperTones: ['paper-white']
    };
    const res = sanitizeProject({
        paperFormat: 'a4',
        riso: { enabled: true, inks: ['fluo_pink', 'teal'], offsetXMm: 1.2, offsetYMm: -0.5 },
        overprints: [item]
    }, ctx);
    assert.equal(res.ok, true);
    assert.equal(res.state.riso.enabled, true);
    assert.deepEqual(res.state.riso.inks, ['fluo_pink', 'teal']);
    assert.equal(res.state.overprints.length, 1);
    assert.equal(res.state.overprints[0].kind, 'qr');
});

// ---- 6. Mesa 3D y Ritmo BPM / Secuenciador ----------------------------------------------------------------------
test('studio3d calcula los 8 pasos físicos de plegado A4→A7 y sequencer calcula HD + BPM', () => {
    assert.equal(Object.keys(STUDIO3D_SURFACES).length, 3);
    assert.equal(ZINE_FOLD_STAGES.length, 8);
    assert.equal(ZINE_BOOKLET_SPREADS.length, 5);
    assert.deepEqual(ZINE_BOOKLET_SPREADS[0], { index: 0, label: 'Portada (Pág. 1)', left: null, right: 0 });
    assert.deepEqual(ZINE_BOOKLET_SPREADS[4], { index: 4, label: 'Contraportada (Pág. 8)', left: 7, right: null });

    const peaks = [0, 19, 32, 45, 60, 72, 89, 100];
    peaks.forEach((p, idx) => {
        const st = zineFoldStageTransforms(p);
        assert.equal(st.stageIndex, idx, `progress ${p} debe corresponder al paso ${idx}`);
        assert.equal(st.totalStages, 8);
    });

    assert.equal(zineFoldStageTransforms(0).vFoldDeg, 0);
    assert.ok(zineFoldStageTransforms(19).vFoldDeg > 150, 'paso 2 pliega verticalmente');
    assert.equal(zineFoldStageTransforms(25).vFoldDeg, 0, 'paso 2 se vuelve a abrir');
    assert.ok(zineFoldStageTransforms(32).hFoldDeg > 150, 'paso 3 pliega horizontalmente tinta afuera');
    assert.ok(zineFoldStageTransforms(45).wingFoldDeg > 140, 'paso 4 pliega extremos hacia el centro');
    assert.ok(zineFoldStageTransforms(60).vFoldDeg < -150, 'paso 5 dobla verticalmente para corte');
    assert.ok(zineFoldStageTransforms(60).slitCutFrac > 0, 'paso 5 corta las columnas centrales');
    assert.equal(zineFoldStageTransforms(72).slitCutFrac, 1);
    assert.ok(zineFoldStageTransforms(72).slitOpenFrac > 0, 'paso 6 abre ventana central');
    assert.equal(zineFoldStageTransforms(89).hFoldDeg, 180, 'paso 7 mantiene pliegue horizontal');
    assert.ok(zineFoldStageTransforms(89).crossAngleDeg > 80, 'paso 7 abre cruz/rombo 3D');
    assert.equal(zineFoldStageTransforms(100).bookletReady, true);
    assert.equal(zineFoldStageTransforms(100).bookletCloseFrac, 1);
    assert.match(zineFoldStageTransforms(100).stageName, /Libreto A7/);

    // Aletas del libreto: estrictamente crecientes durante el cierre y correctas en lectura 0..4
    const closing = zineBookletWingAngles(0.5, 0);
    assert.ok(closing.angles[0] < closing.angles[1] && closing.angles[1] < closing.angles[2] && closing.angles[2] < closing.angles[3]);
    assert.deepEqual(zineBookletWingAngles(1, 0).angles, [0, 0, 0, 0]);
    assert.deepEqual(zineBookletWingAngles(1, 4).angles, [-177, -178, -179, -180]);
    const sp1 = zineBookletWingAngles(1, 1);
    assert.ok(sp1.angles[0] < -150 && sp1.angles[1] > -20, 'Págs. 2-3 abren solo la primera aleta');
    assert.ok(magazineSpineShading(0.5).creaseOpacity > magazineSpineShading(0).creaseOpacity);

    // Mapeo dúplex del reverso (cartel A4 apaisado 2x4)
    assert.deepEqual(zinePosterTileForCell(0, 3, false), { posterRow: 0, posterCol: 0, rotDeg: 0 });
    assert.deepEqual(zinePosterTileForCell(1, 0, false), { posterRow: 1, posterCol: 3, rotDeg: 0 });
    assert.deepEqual(zinePosterTileForCell(0, 2, true), { posterRow: 0, posterCol: 1, rotDeg: 180 });
    assert.deepEqual(zinePosterTileForCell(1, 2, true), { posterRow: 1, posterCol: 1, rotDeg: 0 });

    // Dimensiones responsivas y centrado automático del libreto 3D
    const m3d = computeZine3DMetrics(1120, 600);
    assert.ok(m3d.cellW >= 140, `cellW esperado >= 140 (obtuvo ${m3d.cellW})`);
    assert.ok(m3d.bookW >= 290, `bookW esperado >= 290 (obtuvo ${m3d.bookW})`);
    assert.ok(Math.abs(m3d.bookH / m3d.bookW - 297 / 210) < 0.02);
    assert.equal(zineBookletCenterOffsetX(300, 1, 0), -150);
    assert.equal(zineBookletCenterOffsetX(300, 1, 1), 0);
    assert.equal(zineBookletCenterOffsetX(300, 1, 4), 150);

    // Dimensiones HD pares y escala sobremuestreada del secuenciador
    assert.deepEqual(computeSequenceDimensions('reel'), { w: 1080, h: 1920 });
    assert.deepEqual(computeSequenceDimensions('portrait'), { w: 1080, h: 1350 });
    const act = computeSequenceDimensions('actual', 540, 764);
    assert.equal(act.w % 2, 0);
    assert.equal(act.h % 2, 0);
    assert.equal(Math.max(act.w, act.h), 1440);
    assert.ok(computeSequenceCaptureScale(540, 764, 1080, 1920) >= 2);
    assert.ok(computeSequenceCaptureScale(540, 764, 1080, 1920) <= 4);

    assert.equal(bpmToDelayMs(120), 500);
    assert.equal(bpmToGifCs(120), 50);
    const vars = buildSequenceVariations(6, { mode: 'vanguard_families' });
    assert.equal(vars.length, 6);
    assert.equal(vars[2].family, 'collage');
    const tension = computeBeatTension(0.8, 0.05);
    assert.ok(tension.scale > 1);
});

test('sequencer soporta configuración actual (current_exact / current_templates / preserveInks / hasta 16) y detección de contexto', () => {
    const exact9 = buildSequenceVariations(9, { mode: 'current_exact' });
    assert.equal(exact9.length, 9);
    assert.equal(exact9[0].pulseScale, 1);
    assert.ok(exact9[1].pulseScale > 1);
    assert.ok(exact9.every(v => v.accent === null && v.family === null && v.preserveCurrent === true && v.templateOffset === 0 && v.mirror === false));

    const exact16 = buildSequenceVariations(16, { mode: 'current_exact' });
    assert.equal(exact16.length, 16);
    assert.equal(exact16[15].slideIndex, 15);
    assert.equal(buildSequenceVariations(25, { mode: 'current_exact' }).length, 16);

    const curTpl = buildSequenceVariations(5, { mode: 'current_templates' });
    assert.equal(curTpl.length, 5);
    assert.ok(curTpl.every(v => v.accent === null && v.family === null && v.preserveStyle === true));
    assert.equal(curTpl[0].mirror, false);
    assert.equal(curTpl[1].mirror, true);
    assert.equal(curTpl[3].templateOffset, 3);

    const keptInks = buildSequenceVariations(4, { mode: 'templates_inks', preserveInks: true });
    assert.ok(keptInks.every(v => v.accent === null));

    const pSocial = detectActiveSequencePreset({ socialActive: true, socialKind: 'carousel', socialCount: 9 });
    assert.equal(pSocial.kind, 'social');
    assert.equal(pSocial.docCount, 9);
    assert.equal(pSocial.recommendedMode, 'current_exact');
    assert.equal(pSocial.recommendedCount, 'auto');
    assert.equal(pSocial.recommendedAspect, 'portrait');
    assert.match(pSocial.sourceLabel, /Carrusel 4:5 · 9 placas/);

    const pSeries = detectActiveSequencePreset({ socialActive: true, socialKind: 'story_series', socialCount: 5 });
    assert.equal(pSeries.recommendedAspect, 'reel');
    assert.equal(pSeries.unitLabel, 'historias');
    assert.equal(pSeries.docCount, 5);

    const pMag = detectActiveSequencePreset({ magazineActive: true, magazineSpreadCount: 6, magazinePageCount: 10 });
    assert.equal(pMag.kind, 'magazine');
    assert.equal(pMag.docCount, 6);
    assert.equal(pMag.recommendedAspect, 'actual');
    assert.match(pMag.sourceLabel, /10 págs\. \(6 pliegos\)/);

    const pZine = detectActiveSequencePreset({ zineActive: true, zineCount: 8 });
    assert.equal(pZine.kind, 'zine');
    assert.equal(pZine.docCount, 8);
    assert.equal(pZine.recommendedAspect, 'actual');

    const pInfog = detectActiveSequencePreset({ infographicActive: true, infographicCount: 4, paperFormat: 'IG_45' });
    assert.equal(pInfog.kind, 'infographic');
    assert.equal(pInfog.docCount, 4);
    assert.equal(pInfog.recommendedAspect, 'portrait');

    const pSingle = detectActiveSequencePreset({ paperFormat: 'A4', viewMode: 'single' });
    assert.equal(pSingle.kind, 'single');
    assert.equal(pSingle.docCount, 1);
    assert.equal(pSingle.recommendedCount, 4);
    assert.equal(pSingle.recommendedAspect, 'actual');
});

// ---- Fotos libres (overprint tipo imagen) ------------------------------------------------------------------
test('overprint image: valores por defecto, límites y rechazo de URLs peligrosas', () => {
    const { isSafeImageUrl } = require('../js/lib/overprint.js');
    const png = 'data:image/png;base64,iVBORw0KGgo=';
    assert.equal(isSafeImageUrl(png), true);
    assert.equal(isSafeImageUrl('https://example.com/a.jpg'), true);
    assert.equal(isSafeImageUrl('javascript:alert(1)'), false);
    assert.equal(isSafeImageUrl('data:text/html;base64,PGI+'), false);
    assert.equal(isSafeImageUrl('data:image/svg+xml;base64,PHN2Zz4='), false);

    const it = createOverprintItem('image', { imgUrl: png, x: 150, y: -5, w: 500, h: 1, cropZoom: 9, radius: 99, filter: 'x', blend: 'x', layer: 'back' });
    assert.equal(it.kind, 'image');
    assert.equal(it.x, 100);
    assert.equal(it.y, 0);
    assert.equal(it.w, 100);
    assert.equal(it.h, 6);
    assert.equal(it.cropZoom, 3);
    assert.equal(it.radius, 50);
    assert.equal(it.filter, 'inherit');
    assert.equal(it.blend, 'normal');
    assert.equal(it.layer, 'back');
    assert.equal(it.fit, 'cover');
    assert.equal(createOverprintItem('image', { imgUrl: 'javascript:alert(1)' }).imgUrl, '');
});

test('sanitizeOverprints y sanitizeProject descartan fotos libres sin imagen segura y conservan las válidas', () => {
    const png = 'data:image/png;base64,iVBORw0KGgo=';
    const good = { kind: 'image', imgUrl: png, x: 30, y: 40, w: 25, h: 20, fit: 'contain', layer: 'back', shadow: true };
    const bad = { kind: 'image', imgUrl: 'javascript:alert(1)' };
    const out = sanitizeOverprints([good, bad]);
    assert.equal(out.length, 1);
    assert.equal(out[0].fit, 'contain');
    assert.equal(out[0].layer, 'back');
    assert.equal(out[0].shadow, true);

    const { sanitizeProject } = require('../js/lib/project.js');
    const res = sanitizeProject({ cols: 4, rows: 6, overprints: [good, bad] }, { paperFormats: [], gridFamilies: [], themes: [], paperTones: [] });
    assert.equal(res.ok, true);
    assert.equal(res.state.overprints.length, 1);
    assert.equal(res.state.overprints[0].imgUrl, png);
});

test('containRect centra sin recortar y respeta el zoom', () => {
    const { containRect } = require('../js/lib/image.js');
    const r = containRect(200, 100, 100, 100);
    assert.deepEqual(r, { dx: 0, dy: 25, dw: 100, dh: 50 });
    const z = containRect(200, 100, 100, 100, 2);
    assert.equal(z.dw, 200);
    assert.equal(z.dx, -50);
});

// ---- Escudos de legibilidad y columnas por bloque -----------------------------------------------------------
test('computeShieldStyle: cada escudo devuelve su estilo y los valores se acotan', () => {
    const { computeShieldStyle, PHOTO_TEXT_SHIELDS } = require('../js/lib/project.js');
    assert.equal(computeShieldStyle('none'), null);
    assert.equal(computeShieldStyle('nope'), null);
    const frosted = computeShieldStyle('frosted', { paper: [250, 250, 250], ink: [10, 10, 10], opacity: 5, blur: 99 });
    assert.match(frosted.bg, /^rgba\(250, 250, 250, 0\.98\)$/);
    assert.match(frosted.blur, /^blur\(20px\)/);
    assert.equal(computeShieldStyle('frosted', { blur: 0 }).blur, null);
    const scrim = computeShieldStyle('scrim');
    assert.equal(scrim.fg, '#fafafa');
    assert.match(scrim.bg, /^rgba\(10, 10, 12,/);
    const grad = computeShieldStyle('gradient');
    assert.match(grad.image, /^linear-gradient\(to top/);
    assert.ok(grad.pdfBg, 'el degradado trae relleno plano para el PDF');
    const knock = computeShieldStyle('knockout', { paper: [255, 255, 255] });
    assert.equal(knock.bg, null);
    assert.match(knock.textShadow, /rgba\(255, 255, 255/);
    assert.equal(knock.pad, false);
    for (const k of PHOTO_TEXT_SHIELDS.filter(x => x !== 'none')) assert.ok(computeShieldStyle(k), k);
});

test('sanitizeProject valida columns, backdrop y photoTextShield', () => {
    const { sanitizeProject } = require('../js/lib/project.js');
    const ctx = { paperFormats: [], gridFamilies: [], themes: [], paperTones: [] };
    const ok = sanitizeProject({
        cols: 4, rows: 6, photoTextShield: 'scrim',
        modules: { body1: { text: 'x', style: { columns: 3, columnGap: 20, backdrop: 'frosted', backdropOpacity: 0.5, backdropBlur: 6 } } }
    }, ctx);
    assert.equal(ok.state.photoTextShield, 'scrim');
    assert.deepEqual(ok.state.modules.body1.style, { columns: 3, columnGap: 20, backdrop: 'frosted', backdropOpacity: 0.5, backdropBlur: 6 });
    const bad = sanitizeProject({
        cols: 4, rows: 6, photoTextShield: 'raro',
        modules: { body1: { text: 'x', style: { columns: 4, backdrop: 'neon' } } }
    }, ctx);
    assert.equal(bad.state.photoTextShield, undefined);
    assert.equal(bad.state.modules.body1.style, undefined);
    assert.ok(bad.warnings.some(w => /columns/.test(w)));
    assert.ok(bad.warnings.some(w => /backdrop/.test(w)));
});

test('Riso sobre papel negro: la foto no se ennegrece, se imprime sobre soporte claro', () => {
    const { risoStockFor } = require('../js/lib/riso.js');
    const w = 8, h = 8;
    const img = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) { img[i * 4] = 200; img[i * 4 + 1] = 120; img[i * 4 + 2] = 90; img[i * 4 + 3] = 255; }
    const lum = (a) => { let s = 0; for (let i = 0; i < w * h; i++) s += a[i * 4] + a[i * 4 + 1] + a[i * 4 + 2]; return s / (w * h * 3); };
    const opts = { offsetXPx: 0, offsetYPx: 0, grain: false, opacity: 0.88 };
    const onBlack = composeRisoOverprint(img, w, h, ['fluo_pink', 'federal_blue'], Object.assign({ paperRgb: [10, 10, 10] }, opts));
    const onWhite = composeRisoOverprint(img, w, h, ['fluo_pink', 'federal_blue'], Object.assign({ paperRgb: [255, 255, 255] }, opts));
    assert.ok(lum(onBlack) > 40, 'sobre papel negro la foto sigue siendo visible: ' + lum(onBlack));
    assert.ok(lum(onWhite) > lum(onBlack) * 0.7, 'y se parece a la impresión sobre papel claro');
    assert.deepEqual(risoStockFor([255, 255, 255]), [255, 255, 255]);
    assert.deepEqual(risoStockFor([245, 240, 225]), [245, 240, 225], 'un papel claro no se toca');
    assert.notDeepEqual(risoStockFor([0, 0, 0]), [0, 0, 0]);
    assert.deepEqual(risoStockFor(undefined), [255, 255, 255]);
});
