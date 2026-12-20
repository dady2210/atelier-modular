// Motor puro de "Ritmo y Tensión" (BPM / Audio-Reactivo) y variaciones de secuenciador animado.
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else Object.assign(root, api);
})(typeof self !== 'undefined' ? self : globalThis, function () {

    function clampBpm(bpm) {
        const n = Number(bpm);
        if (!Number.isFinite(n)) return 120;
        return Math.max(40, Math.min(240, Math.round(n)));
    }

    function bpmToDelayMs(bpm) {
        return Math.round(60000 / clampBpm(bpm));
    }

    function bpmToGifCs(bpm) {
        return Math.max(8, Math.round(bpmToDelayMs(bpm) / 10));
    }

    function roundEven(v) {
        return Math.max(2, Math.round(v / 2) * 2);
    }

    /** Dimensiones de salida en alta definición (pares para compatibilidad VP8/VP9). */
    function computeSequenceDimensions(aspect, sheetW = 540, sheetH = 764) {
        if (aspect === 'reel') return { w: 1080, h: 1920 };      // 9:16 Full HD
        if (aspect === 'portrait') return { w: 1080, h: 1350 };  // 4:5 Instagram HD
        const sw = Math.max(1, Number(sheetW) || 540);
        const sh = Math.max(1, Number(sheetH) || 764);
        const s = 1440 / Math.max(sw, sh);
        return { w: roundEven(sw * s), h: roundEven(sh * s) };
    }

    /** Escala de captura sobremuestreada para evitar reescalado al alza desde canvas pequeños. */
    function computeSequenceCaptureScale(stageW, stageH, targetW, targetH) {
        const fitRatio = Math.min(targetW / Math.max(1, stageW), targetH / Math.max(1, stageH));
        return Math.max(2, Math.min(4, Number((fitRatio * 1.15).toFixed(2))));
    }

    /**
     * Genera N variaciones secuenciales deterministas para capturar fotogramas en movimiento
     * (fiel al diseño actual, plantillas con la paleta actual, tintas o familias vanguardistas).
     */
    function buildSequenceVariations(count = 6, opts = {}) {
        const n = Math.max(2, Math.min(16, Math.round(Number(count) || 6)));
        const mode = opts.mode || 'templates_inks';
        const preserveInks = opts.preserveInks === true;
        const families = ['modular', 'constructivist', 'collage', 'streetwear', 'riot'];
        const accents = ['#f59e0b', '#e11d48', '#2563eb', '#ea580c', '#059669', '#8b5cf6', '#FF48B0', '#00838A'];
        const out = [];

        for (let i = 0; i < n; i++) {
            if (mode === 'current_exact') {
                const pulseScale = i === 0
                    ? 1
                    : Number((1 + (i % 2 === 1 ? 0.028 : 0.012) + ((i % 4) * 0.004)).toFixed(4));
                out.push({
                    index: i,
                    slideIndex: i,
                    family: null,
                    templateOffset: 0,
                    mirror: false,
                    accent: null,
                    preserveCurrent: true,
                    pulseScale
                });
            } else if (mode === 'current_templates') {
                out.push({
                    index: i,
                    family: null,
                    templateOffset: i,
                    mirror: i % 2 === 1,
                    accent: null,
                    preserveStyle: true
                });
            } else if (mode === 'vanguard_families') {
                out.push({
                    index: i,
                    family: families[i % families.length],
                    templateOffset: i,
                    mirror: i % 2 === 1,
                    accent: preserveInks ? null : accents[i % accents.length]
                });
            } else if (mode === 'slides') {
                out.push({
                    index: i,
                    slideIndex: i,
                    templateOffset: 0,
                    mirror: false,
                    accent: null
                });
            } else {
                out.push({
                    index: i,
                    family: null,
                    templateOffset: i,
                    mirror: i % 2 === 1,
                    accent: preserveInks ? null : accents[i % accents.length]
                });
            }
        }
        return out;
    }

    /** Detecta la configuración recomendada del secuenciador a partir del documento activo. */
    function detectActiveSequencePreset(ctx = {}) {
        const paperFormat = ctx.paperFormat || 'A4';
        const viewMode = ctx.viewMode || 'single';

        if (ctx.socialActive) {
            const kind = ctx.socialKind || 'carousel';
            const sc = Math.max(1, Math.round(Number(ctx.socialCount) || 1));
            const aspect = kind === 'carousel' ? 'portrait' : 'reel';
            if (sc > 1) {
                const unitLabel = kind === 'story_series' ? 'historias' : 'placas';
                const clamped = Math.min(16, sc);
                return {
                    kind: 'social',
                    docCount: clamped,
                    unitLabel,
                    sourceLabel: `${kind === 'carousel' ? 'Carrusel 4:5' : 'Serie Historias 9:16'} · ${sc} ${unitLabel}`,
                    recommendedMode: 'current_exact',
                    recommendedCount: 'auto',
                    resolvedAutoCount: clamped,
                    recommendedAspect: aspect
                };
            }
            const labelKind = kind === 'carousel'
                ? 'Post 4:5'
                : (kind === 'reel_cover' ? 'Portada Reel 9:16' : 'Historia 9:16');
            return {
                kind: 'social_single',
                docCount: 1,
                unitLabel: 'tomas',
                sourceLabel: `${labelKind} · 1 placa`,
                recommendedMode: 'current_exact',
                recommendedCount: 4,
                resolvedAutoCount: 4,
                recommendedAspect: aspect
            };
        }

        if (ctx.infographicActive) {
            const ic = Math.max(1, Math.round(Number(ctx.infographicCount) || 1));
            const aspect = paperFormat === 'IG_45' ? 'portrait' : (paperFormat === 'IG_916' ? 'reel' : 'actual');
            if (ic > 1) {
                const clamped = Math.min(16, ic);
                return {
                    kind: 'infographic',
                    docCount: clamped,
                    unitLabel: 'placas',
                    sourceLabel: `Infografía · ${ic} placas`,
                    recommendedMode: 'current_exact',
                    recommendedCount: 'auto',
                    resolvedAutoCount: clamped,
                    recommendedAspect: aspect
                };
            }
            return {
                kind: 'infographic_single',
                docCount: 1,
                unitLabel: 'tomas',
                sourceLabel: `Infografía (${paperFormat})`,
                recommendedMode: 'current_exact',
                recommendedCount: 4,
                resolvedAutoCount: 4,
                recommendedAspect: aspect
            };
        }

        if (ctx.magazineActive) {
            const sp = Math.max(2, Math.min(16, Math.round(Number(ctx.magazineSpreadCount) || 2)));
            const pageCount = ctx.magazinePageCount || sp;
            return {
                kind: 'magazine',
                docCount: sp,
                unitLabel: 'pliegos',
                sourceLabel: `Revista · ${pageCount} págs. (${sp} pliegos)`,
                recommendedMode: 'current_exact',
                recommendedCount: 'auto',
                resolvedAutoCount: sp,
                recommendedAspect: 'actual'
            };
        }

        if (ctx.zineActive) {
            const zc = Math.max(2, Math.min(16, Math.round(Number(ctx.zineCount) || 8)));
            return {
                kind: 'zine',
                docCount: zc,
                unitLabel: 'páginas',
                sourceLabel: `Fanzine · ${zc} páginas`,
                recommendedMode: 'current_exact',
                recommendedCount: 'auto',
                resolvedAutoCount: zc,
                recommendedAspect: 'actual'
            };
        }

        const kind = viewMode === 'spread' ? 'spread' : 'single';
        const aspect = paperFormat === 'IG_45' ? 'portrait' : (paperFormat === 'IG_916' ? 'reel' : 'actual');
        return {
            kind,
            docCount: 1,
            unitLabel: 'tomas',
            sourceLabel: `${viewMode === 'spread' ? 'Doble pliego' : 'Página actual'} (${paperFormat})`,
            recommendedMode: 'current_exact',
            recommendedCount: 4,
            resolvedAutoCount: 4,
            recommendedAspect: aspect
        };
    }

    /** Modulación visual sutil en tiempo real según energía sonora [0..1] y fase de pulso [0..1]. */
    function computeBeatTension(energy01 = 0.5, phase01 = 0) {
        const e = Math.max(0, Math.min(1, Number(energy01) || 0));
        const p = Math.max(0, Math.min(1, Number(phase01) || 0));
        const env = Math.pow(Math.max(0, 1 - p), 2.2);
        const pulse = Number((env * (0.35 + e * 0.65)).toFixed(3));
        return {
            pulse,
            scale: Number((1 + pulse * 0.022).toFixed(4)),
            tiltDeg: Number(((pulse - 0.15) * (e > 0.5 ? 0.9 : -0.6)).toFixed(3)),
            trackingEm: Number((pulse * 0.02).toFixed(4))
        };
    }

    return {
        clampBpm,
        bpmToDelayMs,
        bpmToGifCs,
        computeSequenceDimensions,
        computeSequenceCaptureScale,
        buildSequenceVariations,
        detectActiveSequencePreset,
        computeBeatTension
    };
});
