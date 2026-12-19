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
     * (rotando plantillas, paletas/tintas, familias vanguardistas o espejo horizontal).
     */
    function buildSequenceVariations(count = 6, opts = {}) {
        const n = Math.max(2, Math.min(12, Math.round(Number(count) || 6)));
        const mode = opts.mode || 'templates_inks';
        const families = ['modular', 'constructivist', 'collage', 'streetwear', 'riot'];
        const accents = ['#f59e0b', '#e11d48', '#2563eb', '#ea580c', '#059669', '#8b5cf6', '#FF48B0', '#00838A'];
        const out = [];

        for (let i = 0; i < n; i++) {
            if (mode === 'vanguard_families') {
                out.push({
                    index: i,
                    family: families[i % families.length],
                    templateOffset: i,
                    mirror: i % 2 === 1,
                    accent: accents[i % accents.length]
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
                    accent: accents[i % accents.length]
                });
            }
        }
        return out;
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
        computeBeatTension
    };
});
