// Capa libre de gráfica editorial ("Overprint Layer"): sellos, código de barras Code-39, QR, rasgados y pegatinas.
(function (root, factory) {
    const isNode = typeof module === 'object' && module.exports;
    const api = factory(isNode ? require('./svg-library.js') : root);
    if (isNode) module.exports = api;
    else Object.assign(root, api);
})(typeof self !== 'undefined' ? self : globalThis, function (svgLib) {
    const sanitizeSvgMarkup = svgLib && svgLib.sanitizeSvgMarkup;

    const OVERPRINT_KINDS = {
        serial:  { id: 'serial',  label: 'N.º Serie',       text: 'N.º 0042 / ARCHIVO VIVO', url: '', scale: 1, rot: -2 },
        barcode: { id: 'barcode', label: 'Cód. Barras',     text: 'ATELIER-2026',          url: '', scale: 1, rot: 0  },
        qr:      { id: 'qr',      label: 'Código QR',       text: 'ESCANEA LA EDICIÓN',    url: 'https://atelier.studio/edicion', scale: 1, rot: 0 },
        target:  { id: 'target',  label: 'Diana Registro',  text: 'REG // 300DPI',         url: '', scale: 1, rot: 0  },
        arrow:   { id: 'arrow',   label: 'Flecha Brutal',   text: 'SIGUE →',               url: '', scale: 1, rot: -8 },
        tape:    { id: 'tape',    label: 'Cinta Montaje',   text: '',                      url: '', scale: 1, rot: -6 },
        scrap:   { id: 'scrap',   label: 'Recorte Rasgado', text: 'MANIFIESTO PUNKS',      url: '', scale: 1, rot: 3  },
        marker:  { id: 'marker',  label: 'Rotulador',       text: 'REVISIÓN 01!',          url: '', scale: 1, rot: -4 },
        sticker: { id: 'sticker', label: 'Sticker Edición', text: 'RIOT / PRINT',          url: '', scale: 1, rot: 12 },
        svg:     { id: 'svg',     label: 'Icono / SVG',     text: '',                      url: '', scale: 1.1, rot: 0 }
    };

    const OVERPRINT_KIND_IDS = Object.keys(OVERPRINT_KINDS);
    const MAX_OVERPRINTS = 24;

    function sanitizeCustomSvg(raw) {
        if (!raw || typeof raw !== 'object' || typeof raw.inner !== 'string') return null;
        const vb = typeof raw.viewBox === 'string' ? raw.viewBox.trim() : '0 0 24 24';
        if (sanitizeSvgMarkup) {
            const safe = sanitizeSvgMarkup(`<svg viewBox="${vb.replace(/"/g, '')}">${raw.inner}</svg>`);
            if (!safe.ok) return null;
            return { viewBox: safe.viewBox, inner: safe.inner, name: typeof raw.name === 'string' ? raw.name.slice(0, 60) : 'SVG' };
        }
        return { viewBox: vb, inner: raw.inner.slice(0, 24000), name: typeof raw.name === 'string' ? raw.name.slice(0, 60) : 'SVG' };
    }

    function createOverprintItem(kind, opts = {}) {
        const spec = OVERPRINT_KINDS[kind] || OVERPRINT_KINDS.serial;
        const id = typeof opts.id === 'string' && opts.id.trim()
            ? opts.id.trim().slice(0, 32)
            : 'ov_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
        const clamp = (v, lo, hi, fb) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : fb);
        const out = {
            id,
            kind: spec.id,
            x: clamp(opts.x, 4, 96, 50),
            y: clamp(opts.y, 4, 96, 50),
            scale: clamp(opts.scale, 0.4, 2.5, spec.scale),
            rot: clamp(opts.rot, -180, 180, spec.rot),
            text: typeof opts.text === 'string' ? opts.text.slice(0, 80) : spec.text,
            url: typeof opts.url === 'string' ? opts.url.slice(0, 160) : spec.url,
            color: typeof opts.color === 'string' && /^#[0-9a-f]{6}$/i.test(opts.color) ? opts.color.toLowerCase() : null,
            opacity: clamp(opts.opacity, 0.15, 1, 0.96)
        };
        if (typeof opts.iconId === 'string' && /^[a-z0-9_-]{1,40}$/i.test(opts.iconId)) out.iconId = opts.iconId;
        const customSvg = sanitizeCustomSvg(opts.customSvg);
        if (customSvg) out.customSvg = customSvg;
        return out;
    }

    // Tabla Code-39 estándar (n = estrecha 1, w = ancha 3)
    const CODE39_MAP = {
        '0': 'nnnwwnwnn', '1': 'wnnwnnnnw', '2': 'nnwwnnnnw', '3': 'wnwwnnnnn', '4': 'nnnwwnnnw',
        '5': 'wnnwwnnnn', '6': 'nnwwwnnnn', '7': 'nnnwnnwnw', '8': 'wnnwnnwnn', '9': 'nnwwnnwnn',
        'A': 'wnnnnwnnw', 'B': 'nnwnnwnnw', 'C': 'wnwnnwnnn', 'D': 'nnnnwwnnw', 'E': 'wnnnwwnnn',
        'F': 'nnwnwwnnn', 'G': 'nnnnnwwnw', 'H': 'wnnnnwwnn', 'I': 'nnwnnwwnn', 'J': 'nnnnwwwnn',
        'K': 'wnnnnnnww', 'L': 'nnwnnnnww', 'M': 'wnwnnnnwn', 'N': 'nnnnwnnww', 'O': 'wnnnwnnwn',
        'P': 'nnwnwnnwn', 'Q': 'nnnnnnwww', 'R': 'wnnnnnwwn', 'S': 'nnwnnnwwn', 'T': 'nnnnwnwwn',
        'U': 'wwnnnnnnw', 'V': 'nwwnnnnnw', 'W': 'wwwnnnnnn', 'X': 'nwnnwnnnw', 'Y': 'wwnnwnnnn',
        'Z': 'nwwnwnnnn', '-': 'nwnnnnwnw', '.': 'wwnnnnwnn', ' ': 'nwwnnnwnn', '$': 'nwnwnwnnn',
        '/': 'nwnwnnnwn', '+': 'nwnnnwnwn', '%': 'nnnwnwnwn', '*': 'nwnnwnwnn'
    };

    /** Codifica una cadena en secuencia binaria de barras Code-39 ({ dark, width }). */
    function encodeCode39Bars(text) {
        const clean = String(text || 'ATELIER')
            .toUpperCase()
            .replace(/[^0-9A-Z\-. $/+%]/g, '-')
            .slice(0, 18) || 'ATELIER';
        const seq = `*${clean}*`;
        const bars = [];
        for (let ci = 0; ci < seq.length; ci++) {
            const pat = CODE39_MAP[seq[ci]] || CODE39_MAP['-'];
            for (let i = 0; i < pat.length; i++) {
                bars.push({ dark: i % 2 === 0, width: pat[i] === 'w' ? 3 : 1 });
            }
            if (ci < seq.length - 1) bars.push({ dark: false, width: 1 });
        }
        return bars;
    }

    /** Imán opcional: ajusta coordenadas (xPt, yPt) a la esquina más cercana de los módulos dentro del umbral. */
    function snapOverprintToCorners(xPt, yPt, moduleRects, thresholdPt = 16) {
        if (!Array.isArray(moduleRects) || !moduleRects.length) return { x: xPt, y: yPt, snapped: false, corner: null };
        let best = null;
        let bestDist = thresholdPt;
        for (const r of moduleRects) {
            const corners = [
                { key: r.key, edge: 'tl', x: r.left, y: r.top },
                { key: r.key, edge: 'tr', x: r.left + r.width, y: r.top },
                { key: r.key, edge: 'bl', x: r.left, y: r.top + r.height },
                { key: r.key, edge: 'br', x: r.left + r.width, y: r.top + r.height }
            ];
            for (const c of corners) {
                const d = Math.hypot(c.x - xPt, c.y - yPt);
                if (d <= bestDist) {
                    bestDist = d;
                    best = c;
                }
            }
        }
        if (!best) return { x: xPt, y: yPt, snapped: false, corner: null };
        return { x: best.x, y: best.y, snapped: true, corner: best };
    }

    function sanitizeOverprints(raw) {
        if (!Array.isArray(raw)) return [];
        const out = [];
        for (const item of raw) {
            if (out.length >= MAX_OVERPRINTS) break;
            if (!item || typeof item !== 'object' || !OVERPRINT_KINDS[item.kind]) continue;
            const urlOk = typeof item.url === 'string' && /^https?:\/\//i.test(item.url.trim());
            out.push(createOverprintItem(item.kind, {
                id: item.id,
                x: item.x,
                y: item.y,
                scale: item.scale,
                rot: item.rot,
                text: item.text,
                url: urlOk ? item.url.trim() : OVERPRINT_KINDS[item.kind].url,
                color: item.color,
                opacity: item.opacity,
                iconId: item.iconId,
                customSvg: item.customSvg
            }));
        }
        return out;
    }

    return {
        OVERPRINT_KINDS,
        OVERPRINT_KIND_IDS,
        MAX_OVERPRINTS,
        createOverprintItem,
        encodeCode39Bars,
        snapOverprintToCorners,
        sanitizeOverprints
    };
});
