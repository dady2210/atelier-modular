// Simulador de Risografía (2–3 tintas planas con sobreimpresión real multiply, descalce X/Y y separación de placas).
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else Object.assign(root, api);
})(typeof self !== 'undefined' ? self : globalThis, function () {

    const RISO_INKS = {
        fluo_pink:    { id: 'fluo_pink',    name: 'Fluorescent Pink', hex: '#FF48B0', rgb: [255, 72, 176], angle: 15 },
        federal_blue: { id: 'federal_blue', name: 'Federal Blue',     hex: '#3D5588', rgb: [61, 85, 136],  angle: 75 },
        sunflower:    { id: 'sunflower',    name: 'Sunflower Yellow', hex: '#FFB511', rgb: [255, 181, 17], angle: 0  },
        teal:         { id: 'teal',         name: 'Teal',             hex: '#00838A', rgb: [0, 131, 138],  angle: 45 },
        bright_red:   { id: 'bright_red',   name: 'Bright Red',       hex: '#F15060', rgb: [241, 80, 96],  angle: 15 },
        kelly_green:  { id: 'kelly_green',  name: 'Kelly Green',      hex: '#67B346', rgb: [103, 179, 70], angle: 75 },
        violet:       { id: 'violet',       name: 'Violet',           hex: '#765BA7', rgb: [118, 91, 167], angle: 45 },
        fluo_orange:  { id: 'fluo_orange',  name: 'Fluorescent Orange', hex: '#FF6C2F', rgb: [255, 108, 47], angle: 15 },
        mint:         { id: 'mint',         name: 'Mint',             hex: '#82D8D5', rgb: [130, 216, 213], angle: 75 },
        black:        { id: 'black',        name: 'Black',            hex: '#161618', rgb: [22, 22, 24],   angle: 45 }
    };

    const RISO_INK_IDS = Object.keys(RISO_INKS);

    const RISO_PRESETS = [
        { id: 'pink_blue',   name: 'Pink + Federal Blue',      inks: ['fluo_pink', 'federal_blue'] },
        { id: 'sun_teal',    name: 'Sunflower + Teal',         inks: ['sunflower', 'teal'] },
        { id: 'red_black',   name: 'Bright Red + Black',       inks: ['bright_red', 'black'] },
        { id: 'orange_vio',  name: 'Fluo Orange + Violet',     inks: ['fluo_orange', 'violet'] },
        { id: 'tri_zines',   name: 'Tricromía Riso (Pink+Sun+Blue)', inks: ['fluo_pink', 'sunflower', 'federal_blue'] }
    ];

    function defaultRisoState() {
        return {
            enabled: false,
            inks: ['fluo_pink', 'federal_blue'],
            offsetXMm: 0.8,
            offsetYMm: 0.5,
            opacity: 0.88,
            grain: true
        };
    }

    function normalizeInkList(inks) {
        if (!Array.isArray(inks)) return ['fluo_pink', 'federal_blue'];
        const clean = [];
        for (const id of inks) {
            if (RISO_INKS[id] && !clean.includes(id)) clean.push(id);
            if (clean.length === 3) break;
        }
        if (clean.length < 2) {
            for (const def of ['fluo_pink', 'federal_blue']) {
                if (!clean.includes(def)) clean.push(def);
                if (clean.length === 2) break;
            }
        }
        return clean;
    }

    function sanitizeRiso(raw) {
        const def = defaultRisoState();
        if (!raw || typeof raw !== 'object') return def;
        const clamp = (v, lo, hi, fb) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : fb);
        return {
            enabled: typeof raw.enabled === 'boolean' ? raw.enabled : false,
            inks: normalizeInkList(raw.inks),
            offsetXMm: Math.round(clamp(raw.offsetXMm, -3, 3, def.offsetXMm) * 10) / 10,
            offsetYMm: Math.round(clamp(raw.offsetYMm, -3, 3, def.offsetYMm) * 10) / 10,
            opacity: Math.round(clamp(raw.opacity, 0.35, 1, def.opacity) * 100) / 100,
            grain: typeof raw.grain === 'boolean' ? raw.grain : true
        };
    }

    /**
     * Separa un buffer RGBA en 2 o 3 mapas de densidad [0..255] según afinidad cromática
     * a cada tinta risográfica y densidad de tono (highlights → shadows).
     */
    function separateRisoChannels(rgba, width, height, inkIds) {
        const list = normalizeInkList(inkIds);
        const inks = list.map(id => RISO_INKS[id]);
        const n = width * height;
        const channels = inks.map(() => new Uint8Array(n));

        for (let i = 0; i < n; i++) {
            const o = i * 4;
            const a = rgba[o + 3] / 255;
            if (a < 0.05) continue;
            const r = rgba[o] * a + 255 * (1 - a);
            const g = rgba[o + 1] * a + 255 * (1 - a);
            const b = rgba[o + 2] * a + 255 * (1 - a);
            const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
            const darkness = 1 - lum;
            if (darkness < 0.03) continue;

            if (inks.length === 2) {
                const d0 = Math.hypot(r - inks[0].rgb[0], g - inks[0].rgb[1], b - inks[0].rgb[2]) + 1;
                const d1 = Math.hypot(r - inks[1].rgb[0], g - inks[1].rgb[1], b - inks[1].rgb[2]) + 1;
                const w0 = (1 / d0);
                const w1 = (1 / d1);
                const norm = w0 + w1;
                const share0 = w0 / norm;
                const share1 = w1 / norm;
                // La tinta primaria lleva los tonos medios/coloreados; la segunda aporta sombra y cuerpo
                channels[0][i] = Math.min(255, Math.round(Math.min(1, darkness * (0.55 + share0 * 0.95)) * 255));
                channels[1][i] = Math.min(255, Math.round(Math.min(1, Math.pow(darkness, 1.15) * (0.35 + share1 * 1.1)) * 255));
            } else {
                const scores = inks.map(ink => 1 / (Math.hypot(r - ink.rgb[0], g - ink.rgb[1], b - ink.rgb[2]) + 25));
                const sum = scores[0] + scores[1] + scores[2];
                for (let c = 0; c < 3; c++) {
                    const affinity = scores[c] / sum;
                    const density = Math.min(1, darkness * (0.35 + affinity * 1.45));
                    channels[c][i] = Math.min(255, Math.round(density * 255));
                }
            }
        }
        return { inkIds: list, channels };
    }

    // Grano risográfico determinista rápido (hash de coordenadas)
    function pixelGrain(x, y) {
        let h = ((x * 374761393) ^ (y * 668265263)) >>> 0;
        h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
        return ((h >>> 24) / 255) - 0.5; // -0.5..0.5
    }

    const RISO_DARK_PAPER_LUMA = 90;
    const RISO_LIGHT_STOCK = [240, 236, 226];

    /**
     * Tintas multiply sobre papel oscuro dan negro: con papel negro (o muy oscuro) la foto se imprime sobre un
     * soporte claro, como una copia pegada, en lugar de ennegrecerse entera.
     */
    function risoStockFor(paperRgb) {
        const p = Array.isArray(paperRgb) && paperRgb.length >= 3 ? paperRgb : [255, 255, 255];
        const luma = 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2];
        return luma < RISO_DARK_PAPER_LUMA ? RISO_LIGHT_STOCK.slice() : p;
    }

    /**
     * Compone la simulación risográfica real sobre papel mediante mezcla sustractiva multiply
     * con desplazamiento de tambor (X/Y px) independiente entre placas.
     */
    function composeRisoOverprint(rgba, width, height, inkIds, opts = {}) {
        const {
            offsetXPx = 0,
            offsetYPx = 0,
            opacity = 0.88,
            grain = true,
            paperRgb = [255, 255, 255]
        } = opts;
        const { inkIds: list, channels } = separateRisoChannels(rgba, width, height, inkIds);
        const inks = list.map(id => RISO_INKS[id]);
        const out = new Uint8ClampedArray(width * height * 4);
        const stock = risoStockFor(paperRgb);
        const dx2 = Math.round(offsetXPx), dy2 = Math.round(offsetYPx);
        const dx3 = Math.round(-offsetXPx * 0.7), dy3 = Math.round(offsetYPx * 0.9);
        const offsets = [[0, 0], [dx2, dy2], [dx3, dy3]];
        const op = Math.max(0.2, Math.min(1, opacity));

        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                const idx = y * width + x;
                const o = idx * 4;
                if (rgba[o + 3] === 0) {
                    out[o] = out[o + 1] = out[o + 2] = out[o + 3] = 0;
                    continue;
                }
                let r = stock[0], g = stock[1], b = stock[2];
                const nJitter = grain ? pixelGrain(x, y) * 0.14 : 0;

                for (let c = 0; c < channels.length; c++) {
                    const sx = x - offsets[c][0];
                    const sy = y - offsets[c][1];
                    if (sx < 0 || sy < 0 || sx >= width || sy >= height) continue;
                    let cov = (channels[c][sy * width + sx] / 255) * op;
                    if (grain && cov > 0.02) cov = Math.max(0, Math.min(1, cov + nJitter * (0.4 + cov)));
                    const ink = inks[c].rgb;
                    // Mezcla sustractiva realista sobre papel (tinta transparente multiply)
                    const mR = 1 - cov * (1 - ink[0] / 255);
                    const mG = 1 - cov * (1 - ink[1] / 255);
                    const mB = 1 - cov * (1 - ink[2] / 255);
                    r *= mR;
                    g *= mG;
                    b *= mB;
                }
                out[o] = Math.round(r);
                out[o + 1] = Math.round(g);
                out[o + 2] = Math.round(b);
                out[o + 3] = rgba[o + 3];
            }
        }
        return out;
    }

    /** Genera una placa separada en escala de grises pura (0 = 100% tinta, 255 = blanco) lista para tambor/máster. */
    function buildRisoGrayscalePlate(rgba, width, height, inkIds, channelIndex = 0) {
        const { channels } = separateRisoChannels(rgba, width, height, inkIds);
        const ch = channels[Math.min(channels.length - 1, Math.max(0, channelIndex))];
        const out = new Uint8ClampedArray(width * height * 4);
        for (let i = 0; i < width * height; i++) {
            const v = 255 - ch[i];
            const o = i * 4;
            out[o] = out[o + 1] = out[o + 2] = v;
            out[o + 3] = 255;
        }
        return out;
    }

    return {
        RISO_INKS,
        RISO_INK_IDS,
        RISO_PRESETS,
        defaultRisoState,
        sanitizeRiso,
        separateRisoChannels,
        composeRisoOverprint,
        risoStockFor,
        buildRisoGrayscalePlate
    };
});
