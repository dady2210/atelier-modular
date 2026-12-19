// Camaleón Editorial: extracción determinista de paleta desde imagen + contraste WCAG + dirección tipográfica.
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else Object.assign(root, api);
})(typeof self !== 'undefined' ? self : globalThis, function () {

    const clamp = (v, lo, hi) => (v < lo ? lo : (v > hi ? hi : v));
    const toHexByte = (n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
    const rgbToHex = (r, g, b) => `#${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}`;

    function hexToRgb(hex) {
        if (typeof hex !== 'string') return [0, 0, 0];
        const m = hex.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
        if (!m) return [0, 0, 0];
        let h = m[1];
        if (h.length === 3) h = h.split('').map(c => c + c).join('');
        const n = parseInt(h, 16);
        return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }

    function relLum([r, g, b]) {
        const ch = (v) => {
            const c = v / 255;
            return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
        };
        return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
    }

    function contrastRatioHex(hexA, hexB) {
        const l1 = relLum(hexToRgb(hexA));
        const l2 = relLum(hexToRgb(hexB));
        return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    }

    function rgbToHsl(r, g, b) {
        const rn = r / 255, gn = g / 255, bn = b / 255;
        const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
        const l = (max + min) / 2;
        if (max === min) return [0, 0, l];
        const d = max - min;
        const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        let h = 0;
        if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
        else if (max === gn) h = (bn - rn) / d + 2;
        else h = (rn - gn) / d + 4;
        return [h / 6, s, l];
    }

    function hslToRgb(h, s, l) {
        if (s <= 0) {
            const v = Math.round(l * 255);
            return [v, v, v];
        }
        const hue2rgb = (p, q, t) => {
            let tn = t;
            if (tn < 0) tn += 1;
            if (tn > 1) tn -= 1;
            if (tn < 1 / 6) return p + (q - p) * 6 * tn;
            if (tn < 1 / 2) return q;
            if (tn < 2 / 3) return p + (q - p) * (2 / 3 - tn) * 6;
            return p;
        };
        const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
        const p = 2 * l - q;
        return [
            Math.round(hue2rgb(p, q, h + 1 / 3) * 255),
            Math.round(hue2rgb(p, q, h) * 255),
            Math.round(hue2rgb(p, q, h - 1 / 3) * 255)
        ];
    }

    function ensureContrast(colorHex, bgHex, minRatio = 4.5, preferLighter = null) {
        if (contrastRatioHex(colorHex, bgHex) >= minRatio) return colorHex;
        const rgb = hexToRgb(colorHex);
        const [h, s] = rgbToHsl(rgb[0], rgb[1], rgb[2]);
        const bgLum = relLum(hexToRgb(bgHex));
        const goLight = preferLighter !== null ? preferLighter : bgLum < 0.35;
        let lo = goLight ? 0.5 : 0.05;
        let hi = goLight ? 0.96 : 0.55;
        let best = colorHex;
        for (let step = 0; step < 16; step++) {
            const mid = (lo + hi) / 2;
            const cand = rgbToHex(...hslToRgb(h, Math.max(s, 0.35), mid));
            const cr = contrastRatioHex(cand, bgHex);
            if (cr >= minRatio) {
                best = cand;
                if (goLight) hi = mid; else lo = mid;
            } else {
                if (goLight) lo = mid; else hi = mid;
            }
        }
        if (contrastRatioHex(best, bgHex) >= minRatio) return best;
        return goLight ? '#facc15' : '#b91c1c';
    }

    // Referencia compacta a tintas Riso estándar para emparejado cromático inmediato
    const RISO_REF = [
        { id: 'fluo_pink', rgb: [255, 72, 176] },
        { id: 'federal_blue', rgb: [61, 85, 136] },
        { id: 'sunflower', rgb: [255, 181, 17] },
        { id: 'teal', rgb: [0, 131, 138] },
        { id: 'bright_red', rgb: [241, 80, 96] },
        { id: 'kelly_green', rgb: [103, 179, 70] },
        { id: 'violet', rgb: [118, 91, 167] },
        { id: 'fluo_orange', rgb: [255, 108, 47] },
        { id: 'mint', rgb: [130, 216, 213] },
        { id: 'black', rgb: [22, 22, 24] }
    ];

    function closestRisoInkId(rgb, excludeId = null) {
        let bestId = RISO_REF[0].id;
        let bestDist = Infinity;
        for (const ink of RISO_REF) {
            if (ink.id === excludeId) continue;
            const dr = rgb[0] - ink.rgb[0];
            const dg = rgb[1] - ink.rgb[1];
            const db = rgb[2] - ink.rgb[2];
            const d = dr * dr + dg * dg + db * db;
            if (d < bestDist) { bestDist = d; bestId = ink.id; }
        }
        return bestId;
    }

    /**
     * Extrae de un buffer RGBA una paleta editorial (papel, tinta texto, acento, secundario, mood,
     * tipografía, familia vanguardista y pareja risográfica) garantizando contraste WCAG 2.1 ≥ 4.5:1.
     */
    function extractPaletteFromPixels(rgba, width, height) {
        const total = Math.max(1, width * height);
        const step = Math.max(1, Math.floor(total / 1800));
        const samples = [];
        for (let i = 0; i < total; i += step) {
            const o = i * 4;
            if (rgba[o + 3] < 120) continue;
            samples.push([rgba[o], rgba[o + 1], rgba[o + 2]]);
        }
        if (!samples.length) samples.push([245, 158, 11], [24, 24, 27], [250, 250, 249]);

        // Ordenar por luminancia para inicializar 5 centroides de manera determinista
        const sorted = samples.slice().sort((a, b) => (a[0] + a[1] + a[2]) - (b[0] + b[1] + b[2]));
        const k = Math.min(5, sorted.length);
        const centroids = Array.from({ length: k }, (_, idx) => {
            const s = sorted[Math.floor((idx * (sorted.length - 1)) / Math.max(1, k - 1))];
            return [s[0], s[1], s[2]];
        });

        let counts = new Array(k).fill(0);
        for (let iter = 0; iter < 6; iter++) {
            const sumR = new Array(k).fill(0), sumG = new Array(k).fill(0), sumB = new Array(k).fill(0);
            counts = new Array(k).fill(0);
            for (const p of samples) {
                let bestC = 0, bestD = Infinity;
                for (let c = 0; c < k; c++) {
                    const dr = p[0] - centroids[c][0], dg = p[1] - centroids[c][1], db = p[2] - centroids[c][2];
                    const d = dr * dr + dg * dg + db * db;
                    if (d < bestD) { bestD = d; bestC = c; }
                }
                sumR[bestC] += p[0]; sumG[bestC] += p[1]; sumB[bestC] += p[2];
                counts[bestC]++;
            }
            for (let c = 0; c < k; c++) {
                if (counts[c] > 0) {
                    centroids[c] = [sumR[c] / counts[c], sumG[c] / counts[c], sumB[c] / counts[c]];
                }
            }
        }

        const totalWeight = Math.max(1, samples.length);
        const clusters = centroids.map((rgb, idx) => {
            const [h, s, l] = rgbToHsl(rgb[0], rgb[1], rgb[2]);
            const weight = counts[idx] / totalWeight;
            return {
                rgb: [Math.round(rgb[0]), Math.round(rgb[1]), Math.round(rgb[2])],
                hex: rgbToHex(...rgb),
                h, s, l, weight,
                vividScore: s * 0.72 + Math.min(0.28, weight) + (l > 0.15 && l < 0.85 ? 0.12 : 0)
            };
        }).sort((a, b) => b.vividScore - a.vividScore);

        const avgLum = clusters.reduce((acc, c) => acc + c.l * c.weight, 0);
        const maxSat = Math.max(...clusters.map(c => c.s));
        const darkMood = avgLum < 0.34;

        const dominant = clusters[0];
        const secondaryCluster = clusters.find(c => {
            const dr = c.rgb[0] - dominant.rgb[0], dg = c.rgb[1] - dominant.rgb[1], db = c.rgb[2] - dominant.rgb[2];
            return (dr * dr + dg * dg + db * db) > 3600;
        }) || clusters[1] || dominant;

        // Papel editorial con tinte sutil (o papel oscuro si la foto es nocturna/dramática)
        const paperBg = darkMood
            ? rgbToHex(...hslToRgb(dominant.h, Math.min(0.22, dominant.s * 0.4), 0.08))
            : rgbToHex(...hslToRgb(dominant.h, Math.min(0.18, dominant.s * 0.35), 0.96));
        const paperFg = ensureContrast(darkMood ? '#f4f4f5' : '#141416', paperBg, 7.0, darkMood);
        const accent = ensureContrast(dominant.hex, paperBg, 4.5, darkMood);
        const secondary = ensureContrast(secondaryCluster.hex, paperBg, 4.5, darkMood);

        // Sugerencia editorial por atmósfera visual
        let fontPair = 'highcontrast';
        let gridFamily = 'streetwear';
        let mood = 'Editorial Contemporáneo';
        if (darkMood && maxSat >= 0.45) {
            fontPair = 'brutalist_exp';
            gridFamily = 'riot';
            mood = 'Swiss-Punk Escénico';
        } else if (darkMood) {
            fontPair = 'hybrid_max';
            gridFamily = 'streetwear';
            mood = 'Noir Brutalista';
        } else if (maxSat >= 0.55) {
            fontPair = 'avant';
            gridFamily = 'collage';
            mood = 'Pop / Collage Vibrante';
        } else if (maxSat < 0.22) {
            fontPair = 'swiss';
            gridFamily = 'modular';
            mood = 'Minimalismo Suizo';
        } else {
            fontPair = 'editorial';
            gridFamily = 'streetwear';
            mood = 'Revista Cultural';
        }

        const ink1 = closestRisoInkId(hexToRgb(accent));
        const ink2 = closestRisoInkId(hexToRgb(secondary), ink1);

        return {
            paperBg,
            paperFg,
            paperTheme: darkMood ? 'black' : 'white',
            accent,
            accentName: `Camaleón · ${mood.split(' ')[0]}`,
            secondary,
            fontPair,
            gridFamily,
            mood,
            contrastAccent: Number(contrastRatioHex(accent, paperBg).toFixed(2)),
            contrastText: Number(contrastRatioHex(paperFg, paperBg).toFixed(2)),
            swatches: clusters.slice(0, 4).map(c => c.hex),
            risoPair: [ink1, ink2]
        };
    }

    return {
        extractPaletteFromPixels,
        contrastRatioHex,
        closestRisoInkId,
        ensureContrast
    };
});
