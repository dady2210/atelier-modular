// Lógica pura del modo revista multipágina (4, 8 o 12 páginas en el formato activo) y su imposición
// a caballete (saddle-stitch) para impresión a doble cara. Sin DOM; se prueba con Node.
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    } else {
        Object.assign(root, api);
    }
})(typeof self !== 'undefined' ? self : globalThis, function () {

    const MAGAZINE_MIN_PAGES = 2;
    const MAGAZINE_MAX_PAGES = 16;
    const MAGAZINE_PAGE_COUNTS = [4, 8, 12];
    const MAGAZINE_PRESET_COUNTS = [4, 6, 8, 9, 12, 16];

    function normalizeMagazineCount(n) {
        return Number.isInteger(n) && n >= MAGAZINE_MIN_PAGES && n <= MAGAZINE_MAX_PAGES ? n : 4;
    }

    /** Papel editorial de cada página (0-based): 'cover', 'inner' o 'back'. */
    function magazinePageRole(index, pageCount) {
        const total = normalizeMagazineCount(pageCount);
        if (index === 0) return 'cover';
        if (index === total - 1) return 'back';
        return 'inner';
    }

    /**
     * Lista de pliegos en orden de lectura para un editor de páginas enfrentadas (soporta 2..16 páginas, pares o impares):
     *   · Pliego 0: Portada (solo hoja derecha, índice 0)
     *   · Pliegos interiores: [2–3], [4–5]… (izquierda + derecha)
     *   · Si N es par: último pliego es Contraportada sola (hoja derecha, índice N-1)
     *   · Si N es impar: el último par [N-1–N] cierra el pliego como "(Cierre)"
     */
    function magazineSpreads(pageCount) {
        const n = normalizeMagazineCount(pageCount);
        const spreads = [{ index: 0, label: 'Portada (1)', left: null, right: 0 }];
        for (let p = 1; p < n - 1; p += 2) {
            const isOddClosing = p + 1 === n - 1;
            const label = isOddClosing ? `${p + 1}–${p + 2} (Cierre)` : `${p + 1}–${p + 2}`;
            spreads.push({ index: spreads.length, label, left: p, right: p + 1 });
        }
        if (n % 2 === 0) {
            spreads.push({ index: spreads.length, label: `Contraportada (${n})`, left: null, right: n - 1 });
        }
        return spreads;
    }

    /**
     * Caras físicas impuestas para encuadernación grapada a caballete (saddle-stitch) a doble cara.
     * Cuando N no es múltiplo de 4, rellena al múltiplo de 4 siguiente con páginas de cortesía en blanco (`null`).
     * Devuelve [{ sheet (1-based), side: 'front' | 'back', left (0-based|null), right (0-based|null) }].
     * Ejemplo para 8 páginas: pliego 1 [8|1] y [2|7]; pliego 2 [6|3] y [4|5].
     */
    function saddleStitchSheets(pageCount) {
        const n = normalizeMagazineCount(pageCount);
        const imposed = Math.ceil(n / 4) * 4;
        const sheets = imposed / 4;
        const mapIdx = (idx) => (idx < n ? idx : null);
        const out = [];
        for (let s = 0; s < sheets; s++) {
            out.push({ sheet: s + 1, side: 'front', left: mapIdx(imposed - 1 - 2 * s), right: mapIdx(2 * s) });
            out.push({ sheet: s + 1, side: 'back', left: mapIdx(2 * s + 1), right: mapIdx(imposed - 2 - 2 * s) });
        }
        return out;
    }

    /**
     * Reparte textos de una temática a lo largo de las N páginas de una revista, con foliación PÁG. 01..NN.
     * Devuelve un array de longitud pageCount de parches { módulo: { campos } }.
     */
    function planMagazineTexts(theme, pageCount = 4, rng = Math.random) {
        const n = normalizeMagazineCount(pageCount);
        const at = (arr, i) => (Array.isArray(arr) && arr.length ? arr[((i % arr.length) + arr.length) % arr.length] : null);
        const start = Math.floor(rng() * 1000);
        const sentences = theme.bodySentences || [];
        const out = [];
        for (let i = 0; i < n; i++) {
            const role = magazinePageRole(i, n);
            const patch = {};
            const k = start + i;
            const folio = 'PÁG. ' + String(i + 1).padStart(2, '0');
            const totalStr = String(n).padStart(2, '0');
            const m = at(theme.mastheads, k);
            if (m) patch.masthead = { pub: m.pub, issue: m.issue, date: m.date, meta: `${folio} / ${totalStr}` };
            const h = at(theme.headlines, k);
            if (h) patch.headline = { text: h };
            const d = at(theme.decks, k);
            const kicker = role === 'cover' ? `PORTADA · ${folio}` : role === 'back' ? `CONTRAPORTADA · ${folio}` : `${folio} / ${totalStr}`;
            patch.deck = Object.assign({}, d ? { text: d } : {}, { kicker });
            const q = at(theme.quotes, k);
            if (q) patch.quote = { text: q.text, author: q.author };
            const c = at(theme.colophons, k);
            if (c) patch.colophon = { title: c.title, text: c.text };
            if (sentences.length) {
                const count = Math.min(6, sentences.length);
                const parts = [];
                for (let j = 0; j < count; j++) parts.push(at(sentences, start + i * 2 + j));
                patch.body1 = { text: parts.join(' ') };
            }
            out.push(patch);
        }
        return out;
    }

    return {
        MAGAZINE_MIN_PAGES,
        MAGAZINE_MAX_PAGES,
        MAGAZINE_PAGE_COUNTS,
        MAGAZINE_PRESET_COUNTS,
        normalizeMagazineCount,
        magazinePageRole,
        magazineSpreads,
        saddleStitchSheets,
        planMagazineTexts
    };
});
