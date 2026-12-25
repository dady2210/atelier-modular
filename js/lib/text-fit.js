// Text Fit. Puro: sin DOM; se prueba con Node.
//
// Reparte el texto de una publicación según lo que CABE en cada caja, en vez de colocarlo y cortar después:
//   · CAPACIDAD      · cuántos caracteres admite una caja (cuerpo, bajada, cita, colofón, titular) según el formato de papel y la retícula.
//                      Calibrada midiendo la app real (A4, A7 fanzine y Redes 4:5): nunca sobreestima en el cuerpo de texto.
//   · REPARTO        · el artículo entero, en orden y sin repetir, repartido entre las cajas de cuerpo de todas las páginas.
//   · AJUSTE         · acortar un texto a su caja por frases completas o por palabras, sin dejar medias frases.
//   · ENSANCHAR      · candidatos para ampliar una caja hacia celdas libres antes de resignarse a cortar.
// Es una ESTIMACIÓN: la pasada de medición real en el navegador (autofix.js) cierra lo que el modelo no acierte.
(function (root, factory) {
    const isNode = typeof module === 'object' && module.exports;
    const api = factory(isNode ? require('./brockmann.js') : root);
    if (isNode) module.exports = api;
    else root.TextFit = api; // un solo global: nombres como capacity o boxOf son demasiado genéricos
})(typeof self !== 'undefined' ? self : globalThis, function (brock) {
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

    /** Tamaño de la hoja en px de diseño (puntos; las redes, la mitad de sus píxeles). */
    const PAPER_PT = {
        a4: [595, 842], a3: [842, 1191], a5: [420, 595], a7: [210, 298], letter: [612, 792], tabloid: [792, 1224], square: [595, 595],
        ig_portrait: [540, 675], ig_story: [540, 960], a4l: [842, 595], a3l: [1191, 842], infog_tall: [595, 974], infog_wide: [974, 595]
    };
    /** Caracteres por px² a A4, con margen de seguridad (medidos en la app: ver tests/text-fit.test.js). */
    const BASE_DENSITY = { body1: 0.0118, deck: 0.0125, quote: 0.0080, colophon: 0.0120, headline: 0.0042 };
    /** Relleno propio de cada módulo (borde, sangría): se resta de la caja antes de calcular. */
    const PADDING = { body1: [2, 2], deck: [8, 8], quote: [14, 4], colophon: [4, 8], headline: [10, 8] };
    /** Ancho mínimo (px de diseño) por debajo del cual titulares, bajadas y citas no caben ni en una palabra larga. */
    const MIN_TEXT_WIDTH = 85;
    const WIDTH_SENSITIVE = ['headline', 'deck', 'quote'];
    /** Línea base con la que se calibró cada formato (la nativa del modo): el texto se asienta sobre ella, así que una mayor da menos líneas. */
    const NATIVE_BASELINE = { a7: 10, ig_story: 20 };

    const sheetSize = (paperFormat) => PAPER_PT[paperFormat] || PAPER_PT.a4;

    /**
     * Geometría real de la retícula según la familia: Van de Graaf deja 1/9 y 2/9 de la hoja de margen, Brockmann ajusta las filas a
     * la línea base y su canal es la propia línea base, el brutalismo no deja margen. Cualquier otra usa el margen uniforme.
     */
    function gridGeometry(ds) {
        const [W, H] = sheetSize(ds && ds.paperFormat);
        const cols = (ds && ds.cols) || 4, rows = (ds && ds.rows) || 6;
        const margin = Number.isFinite(ds && ds.margin) ? ds.margin : 22;
        const gap = Number.isFinite(ds && ds.gap) ? ds.gap : 10;
        const fam = ds && ds.gridFamily;
        if (fam === 'brockmann' && brock && brock.deriveBrockmannGrid && Number.isFinite(ds.baselineStep) && ds.baselineStep > 0) {
            const g = brock.deriveBrockmannGrid({ sheetW: W, sheetH: H, step: ds.baselineStep, cols, rows, margin });
            return { W, colW: g.colW, rowH: g.fieldH, gapX: g.gap, gapY: g.gap };
        }
        let top = margin, bottom = margin, left = margin, right = margin, g = gap;
        if (fam === 'vandegraaf') { top = H / 9; bottom = (2 * H) / 9; left = W / 9; right = (2 * W) / 9; }
        else if (fam === 'brutalist') { top = bottom = left = right = 0; g = 2; }
        return { W, colW: (W - left - right - (cols - 1) * g) / cols, rowH: (H - top - bottom - (rows - 1) * g) / rows, gapX: g, gapY: g };
    }

    /** Margen (px de diseño) entre cada borde de la hoja y la retícula: { t, r, b, l }. */
    function edgeMargins(ds) {
        const [W, H] = sheetSize(ds && ds.paperFormat);
        const margin = Number.isFinite(ds && ds.margin) ? ds.margin : 22;
        const fam = ds && ds.gridFamily;
        if (fam === 'vandegraaf') return { t: Math.round(H / 9), r: Math.round((2 * W) / 9), b: Math.round((2 * H) / 9), l: Math.round(W / 9) };
        if (fam === 'brutalist') return { t: 0, r: 0, b: 0, l: 0 };
        return { t: margin, r: margin, b: margin, l: margin };
    }

    /**
     * Cuánto debe sobresalir una caja para llegar al borde de la hoja por los lados en que ya toca el borde de la retícula
     * (sangrado a hoja completa). null si no toca ninguno o el margen es 0.
     */
    function bleedOverhang(slot, ds) {
        if (!slot) return null;
        const cols = (ds && ds.cols) || 4, rows = (ds && ds.rows) || 6;
        const m = edgeMargins(ds);
        const out = {};
        if (slot.r === 1 && m.t > 0) out.t = m.t;
        if (slot.r + slot.rs - 1 === rows && m.b > 0) out.b = m.b;
        if (slot.c === 1 && m.l > 0) out.l = m.l;
        if (slot.c + slot.cs - 1 === cols && m.r > 0) out.r = m.r;
        return Object.keys(out).length ? out : null;
    }

    /** Caja (px de diseño) de una ranura de la retícula. ds = { paperFormat, cols, rows, margin, gap, gridFamily, baselineStep }. */
    function boxOf(slot, ds) {
        const g = gridGeometry(ds);
        return {
            w: slot.cs * g.colW + (slot.cs - 1) * g.gapX,
            h: slot.rs * g.rowH + (slot.rs - 1) * g.gapY,
            sheetW: g.W
        };
    }

    /** Caracteres que admite una caja de ese tipo de módulo (0 si es demasiado estrecha para su texto). */
    function capacity(type, slot, ds) {
        const base = BASE_DENSITY[type];
        if (!base || !slot) return 0;
        const b = boxOf(slot, ds);
        if (WIDTH_SENSITIVE.includes(type) && b.w < MIN_TEXT_WIDTH) return 0;
        const nativeStep = NATIVE_BASELINE[ds && ds.paperFormat] || 18;
        const stepFactor = ds && Number.isFinite(ds.baselineStep) && ds.baselineStep > 0 ? clamp(nativeStep / ds.baselineStep, 0.4, 1.1) : 1;
        const dens = base * Math.pow(595 / b.sheetW, 0.41) * stepFactor;
        const [pw, ph] = PADDING[type];
        return Math.max(0, Math.floor(dens * Math.max(0, b.w - pw) * Math.max(0, b.h - ph)));
    }

    // ---- Frases y recortes ---------------------------------------------------------------------------------------------
    const ABBREVIATIONS = /\b(?:EE\. ?UU\.|Sr\.|Sra\.|Srta\.|Dr\.|Dra\.|Lic\.|Ing\.|Prof\.|núm\.|pág\.|págs\.|ej\.|aprox\.|vs\.|p\. ?ej\.|a\. ?m\.|p\. ?m\.)|\b[A-ZÁÉÍÓÚÑ]\.(?= ?[A-ZÁÉÍÓÚÑ]\.?)/g;
    const MONTH_ABBR = /\b(?:ene|feb|mar|abr|jun|jul|ago|sep|sept|oct|nov|dic)\.(?= ?\d)/gi;
    function splitSentences(text) {
        const value = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
        if (!value) return [];
        // Las abreviaturas («EE. UU.», «Dr.», «jun. 2026», iniciales) no cierran frase.
        const guarded = value.replace(ABBREVIATIONS, (m) => m.replace(/\./g, '\u0001')).replace(MONTH_ABBR, (m) => m.replace('.', '\u0001'));
        return (guarded.match(/[^.!?…]+[.!?…]+["»”)]*\s*|[^.!?…]+$/g) || [guarded]).map(s => s.replace(/\u0001/g, '.').trim()).filter(Boolean);
    }

    /** Corta en el último espacio antes de `max`, sin dejar una palabra a medias. */
    function cutAtWord(text, max, ellipsis = true) {
        const t = String(text || '').trim();
        if (t.length <= max) return t;
        if (max <= 1) return '';
        const cut = t.slice(0, max - (ellipsis ? 1 : 0));
        const sp = cut.lastIndexOf(' ');
        const base = (sp > cut.length * 0.5 ? cut.slice(0, sp) : cut).replace(/[\s,;:·—–-]+$/, '');
        return ellipsis ? base + '…' : base;
    }

    /** Deja las frases completas que caben en `maxChars`; si ni la primera cabe, corta por palabras. */
    function trimToSentences(text, maxChars) {
        const t = String(text == null ? '' : text);
        if (t.length <= maxChars) return t;
        const sentences = splitSentences(t);
        let out = '';
        for (const s of sentences) {
            const next = out ? out + ' ' + s : s;
            if (next.length > maxChars) break;
            out = next;
        }
        if (out.length >= Math.min(40, maxChars * 0.4)) return out;
        return cutAtWord(t, maxChars);
    }

    // ---- Reparto del artículo ------------------------------------------------------------------------------------------
    /** Unidades de reparto: frases; una frase más larga que la mayor caja se parte en palabras para poder colocarla. */
    function unitsOf(sections, maxUnit) {
        const units = [];
        (Array.isArray(sections) ? sections : [sections]).forEach(sec => {
            splitSentences(sec).forEach(s => {
                if (s.length <= maxUnit) { units.push(s); return; }
                let rest = s;
                while (rest.length > maxUnit) {
                    const head = cutAtWord(rest, maxUnit, false);
                    if (!head) break;
                    units.push(head);
                    rest = rest.slice(head.length).trim();
                }
                if (rest) units.push(rest);
            });
        });
        return units;
    }

    /**
     * Reparte el artículo entre las cajas de cuerpo de las páginas, en orden y sin repetir nada.
     *   - Si el texto cabe, se reparte en proporción a la capacidad de cada caja (todas las páginas con texto parecido).
     *   - Si no cabe, cada caja se llena y lo que sobra se devuelve en `leftover` (nunca se pierde en silencio).
     * `capacities[i]` = caracteres que admite el cuerpo de la página i (0 = sin cuerpo). Devuelve { texts, leftover, total, placed }.
     */
    function allocateArticle(sections, capacities) {
        const caps = (Array.isArray(capacities) ? capacities : []).map(c => Math.max(0, Math.floor(c || 0)));
        const maxCap = Math.max(0, ...caps);
        const texts = caps.map(() => '');
        // Sin ninguna caja de cuerpo no se puede colocar nada, pero el artículo existe: todo es sobrante.
        const units = unitsOf(sections, maxCap || Infinity);
        const total = units.reduce((n, u) => n + u.length + 1, 0);
        const totalCap = caps.reduce((n, c) => n + c, 0);
        let u = 0;
        let remainingText = total;
        let remainingCap = totalCap;
        const fits = total <= totalCap;
        for (let i = 0; i < caps.length && u < units.length; i++) {
            const cap = caps[i];
            if (!cap) continue;
            const target = fits ? Math.min(cap, Math.ceil(remainingText * cap / Math.max(1, remainingCap))) : cap;
            let used = '';
            while (u < units.length) {
                const next = used ? used + ' ' + units[u] : units[u];
                if (next.length > cap) break;
                // En el reparto proporcional se corta al llegar al objetivo (si ya hay algo y la frase lo pasa de largo).
                if (fits && used && next.length > target * 1.12 && i < caps.length - 1) break;
                used = next;
                u++;
            }
            texts[i] = used;
            remainingText -= used.length + 1;
            remainingCap -= cap;
        }
        const leftover = units.slice(u).join(' ');
        return { texts, leftover, total: units.join(' ').length, placed: texts.reduce((n, t) => n + t.length, 0) };
    }

    /** Elige, entre varias citas, la que mejor cabe (la más larga que quepa); si ninguna cabe, recorta la más corta. */
    function pickFittingText(candidates, max) {
        const list = (Array.isArray(candidates) ? candidates : []).filter(c => c && typeof c.text === 'string' && c.text.trim());
        if (!list.length) return null;
        const fitting = list.filter(c => c.text.length <= max).sort((a, b) => b.text.length - a.text.length);
        if (fitting.length) return { item: fitting[0], text: fitting[0].text, trimmed: false };
        const shortest = list.slice().sort((a, b) => a.text.length - b.text.length)[0];
        return { item: shortest, text: trimToSentences(shortest.text, max), trimmed: true };
    }

    // ---- Ensanchar una caja hacia celdas libres ------------------------------------------------------------------------
    const overlaps = (a, b) => a.c < b.c + b.cs && b.c < a.c + a.cs && a.r < b.r + b.rs && b.r < a.r + a.rs;

    /**
     * Ampliaciones posibles de `slot` (una fila o columna más por cada lado) que no pisan a ningún otro módulo ni salen de la
     * retícula, de menor a mayor aumento de área. Cada una se prueba con medición real antes de aceptarla.
     */
    function widerSlotCandidates(slot, otherSlots, cols, rows) {
        const others = (Array.isArray(otherSlots) ? otherSlots : []).filter(Boolean);
        const options = [
            { side: 'e', slot: { c: slot.c, cs: slot.cs + 1, r: slot.r, rs: slot.rs }, ok: slot.c + slot.cs <= cols },
            { side: 'w', slot: { c: slot.c - 1, cs: slot.cs + 1, r: slot.r, rs: slot.rs }, ok: slot.c > 1 },
            { side: 's', slot: { c: slot.c, cs: slot.cs, r: slot.r, rs: slot.rs + 1 }, ok: slot.r + slot.rs <= rows },
            { side: 'n', slot: { c: slot.c, cs: slot.cs, r: slot.r - 1, rs: slot.rs + 1 }, ok: slot.r > 1 }
        ];
        return options
            .filter(o => o.ok && !others.some(x => overlaps(o.slot, x)))
            .map(o => Object.assign(o, { gain: o.slot.cs * o.slot.rs - slot.cs * slot.rs }))
            .sort((a, b) => a.gain - b.gain || a.side.localeCompare(b.side));
    }

    return {
        PAPER_PT, BASE_DENSITY, MIN_TEXT_WIDTH, sheetSize, gridGeometry, edgeMargins, bleedOverhang, boxOf, capacity,
        splitSentences, cutAtWord, trimToSentences, allocateArticle, pickFittingText, widerSlotCandidates
    };
});
