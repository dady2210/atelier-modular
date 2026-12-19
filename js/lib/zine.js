// Lógica pura del fanzine de una hoja: 8 páginas A7 en una hoja A4 apaisada (4 columnas × 2 filas), impresa por una cara,
// con un único corte en el centro; el reverso queda libre para un cartel. Sin DOM: se prueba con Node.
//
// Geometría: la hoja se divide en 4×2 paneles. La fila superior se imprime boca abajo para que, al plegar, todas las
// páginas queden del derecho. La tabla de imposición es un dato (ZINE_IMPOSITION): si una impresión de prueba mostrara
// otra numeración, solo hay que cambiar esa tabla.
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    } else {
        Object.assign(root, api);
    }
})(typeof self !== 'undefined' ? self : globalThis, function () {

    const ZINE_COLS = 4;
    const ZINE_ROWS = 2;
    const ZINE_PAGE_COUNT = 8;
    const ZINE_POSTER_INDEX = 8; // índice del reverso (cartel) dentro de la lista de paneles

    /**
     * Casilla de la hoja (fila 0 = arriba, columna 0 = izquierda) → página lógica (1 = portada, 8 = contraportada)
     * y giro. Fila superior boca abajo: 5 4 3 2; fila inferior del derecho: 6 7 8 1.
     * El corte va por la línea central horizontal entre las columnas 2 y 3 (4|7 y 3|8 no son vecinas en el fanzine).
     */
    const ZINE_IMPOSITION = [
        { row: 0, col: 0, page: 5, rot: 180 },
        { row: 0, col: 1, page: 4, rot: 180 },
        { row: 0, col: 2, page: 3, rot: 180 },
        { row: 0, col: 3, page: 2, rot: 180 },
        { row: 1, col: 0, page: 6, rot: 0 },
        { row: 1, col: 1, page: 7, rot: 0 },
        { row: 1, col: 2, page: 8, rot: 0 },
        { row: 1, col: 3, page: 1, rot: 0 }
    ];

    /** Casilla donde va una página lógica (1..8). */
    function zineCellForPage(page, imposition = ZINE_IMPOSITION) {
        return imposition.find(c => c.page === page) || null;
    }

    /**
     * Dónde cae un panel en la hoja y la matriz PDF [a b c d e f] que lleva su sistema de diseño
     * (origen abajo a la izquierda, y hacia arriba, medidas en puntos de diseño) a la hoja, con el giro de la casilla.
     * sheet: { x, y, w, h } — rectángulo de la hoja (corte) en puntos PDF; design: { w, h } — tamaño de diseño del panel.
     */
    function zinePlacement(cell, sheet, design) {
        const w = sheet.w / ZINE_COLS;
        const h = sheet.h / ZINE_ROWS;
        const x = sheet.x + cell.col * w;
        const y = sheet.y + (ZINE_ROWS - 1 - cell.row) * h; // y PDF crece hacia arriba
        const sx = w / design.w;
        const sy = h / design.h;
        const matrix = cell.rot === 180 ? [-sx, 0, 0, -sy, x + w, y + h] : [sx, 0, 0, sy, x, y];
        return { x, y, w, h, matrix };
    }

    /**
     * Bordes de un panel (en el sistema del propio panel, ya con el giro aplicado) que coinciden con el borde de la hoja.
     * Solo ahí tiene sentido extender el sangrado; en los bordes interiores empujaría el color sobre el panel vecino.
     */
    function zineOuterEdges(cell) {
        const outerL = cell.col === 0, outerR = cell.col === ZINE_COLS - 1;
        const outerT = cell.row === 0, outerB = cell.row === ZINE_ROWS - 1;
        return cell.rot === 180
            ? { l: outerR, r: outerL, t: outerB, b: outerT }
            : { l: outerL, r: outerR, t: outerT, b: outerB };
    }

    /**
     * Pliegues y corte sobre la hoja (puntos PDF, origen abajo a la izquierda).
     * Pliegues: 3 verticales y 1 horizontal central. Corte: tramo central de la horizontal (columnas 2 y 3).
     */
    function zineGuides(sheet) {
        const colW = sheet.w / ZINE_COLS;
        const midY = sheet.y + sheet.h / 2;
        const folds = [];
        for (let i = 1; i < ZINE_COLS; i++) folds.push([sheet.x + i * colW, sheet.y, sheet.x + i * colW, sheet.y + sheet.h]);
        folds.push([sheet.x, midY, sheet.x + colW, midY], [sheet.x + 3 * colW, midY, sheet.x + sheet.w, midY]);
        const cut = [sheet.x + colW, midY, sheet.x + 3 * colW, midY];
        return { folds, cut };
    }

    /** ¿Las páginas consecutivas (1-2, 2-3 … 7-8) son vecinas por un lado que no atraviesa el corte? */
    function zineChecks(imposition = ZINE_IMPOSITION) {
        const problems = [];
        const cells = new Map(imposition.map(c => [c.page, c]));
        if (cells.size !== ZINE_PAGE_COUNT) problems.push('faltan páginas o hay repetidas');
        const cutBetween = (a, b) => a.col === b.col && a.row !== b.row && (a.col === 1 || a.col === 2);
        for (let p = 1; p < ZINE_PAGE_COUNT; p++) {
            const a = cells.get(p), b = cells.get(p + 1);
            if (!a || !b) continue;
            const dr = Math.abs(a.row - b.row), dc = Math.abs(a.col - b.col);
            if (dr + dc !== 1) problems.push(`las páginas ${p} y ${p + 1} no son vecinas`);
            else if (cutBetween(a, b)) problems.push(`el corte separa las páginas ${p} y ${p + 1}`);
            else if (a.rot !== b.rot && dr === 0) problems.push(`las páginas ${p} y ${p + 1} tienen distinto giro en la misma fila`);
        }
        return problems;
    }

    // ---- Paneles -------------------------------------------------------------------------------------------
    /** 'cover' (portada), 'inner' (páginas 2 a 7), 'back' (contraportada) o 'poster' (reverso). Índice 0..8. */
    function zineRole(index) {
        if (index === ZINE_POSTER_INDEX) return 'poster';
        if (index === 0) return 'cover';
        if (index === ZINE_PAGE_COUNT - 1) return 'back';
        return 'inner';
    }

    /** Qué plantilla de las del fanzine usa cada panel por defecto: 0 portada, 1/2 interiores alternas, 3 contraportada. */
    function zineDefaultTemplateIndex(index, templateCount) {
        const role = zineRole(index);
        const wanted = role === 'cover' ? 0 : role === 'back' ? 3 : role === 'poster' ? 0 : (index % 2 === 1 ? 1 : 2);
        return templateCount > 0 ? wanted % templateCount : 0;
    }

    /**
     * Índices de plantilla que puede usar un panel: la portada solo la de portada, los interiores las dos interiores,
     * la contraportada la suya y el cartel cualquiera. Así cada página conserva su papel al repartir al azar.
     */
    function zineAllowedTemplates(index, count) {
        const all = Array.from({ length: count }, (_, i) => i);
        const role = zineRole(index);
        if (role === 'poster') return all;
        const wanted = role === 'cover' ? [0] : role === 'back' ? [3] : [1, 2];
        const ok = wanted.filter(i => i < count);
        return ok.length ? ok : all;
    }

    function zinePanelLabel(index) {
        return index === ZINE_POSTER_INDEX ? 'Reverso' : 'Página ' + (index + 1);
    }

    /**
     * Textos de cada panel a partir de una temática: un solo tema que se desarrolla a lo largo de las 8 páginas
     * (y el cartel), cada panel con su titular, bajada, cita y cuerpo. rng() ∈ [0,1): con () => 0 es determinista.
     * Devuelve una lista de 9 parches { módulo: { campos } } (índices 0..8).
     */
    function planZineTexts(theme, rng = Math.random, count = ZINE_PAGE_COUNT + 1) {
        const at = (arr, i) => (Array.isArray(arr) && arr.length ? arr[((i % arr.length) + arr.length) % arr.length] : null);
        const start = Math.floor(rng() * 1000);
        const sentences = theme.bodySentences || [];
        const out = [];
        for (let i = 0; i < count; i++) {
            const poster = i === ZINE_POSTER_INDEX;
            const patch = {};
            const k = start + i;
            const m = at(theme.mastheads, k);
            if (m) patch.masthead = { pub: m.pub, issue: m.issue, date: m.date, meta: m.price };
            const h = at(theme.headlines, k);
            if (h) patch.headline = { text: h };
            const d = at(theme.decks, k);
            patch.deck = Object.assign({}, d ? { text: d } : {}, { kicker: poster ? 'REVERSO · CARTEL' : 'PÁG. ' + String(i + 1).padStart(2, '0') + ' / 0' + ZINE_PAGE_COUNT });
            const q = at(theme.quotes, k);
            if (q) patch.quote = { text: q.text, author: q.author };
            const c = at(theme.colophons, k);
            if (c) patch.colophon = { title: c.title, text: c.text };
            if (sentences.length) {
                const n = poster ? Math.min(5, sentences.length) : Math.min(3, sentences.length);
                const parts = [];
                for (let j = 0; j < n; j++) parts.push(at(sentences, start + i * 2 + Math.floor(i / 3) + j));
                patch.body1 = { text: parts.join(' ') };
            }
            out.push(patch);
        }
        return out;
    }

    return {
        ZINE_COLS, ZINE_ROWS, ZINE_PAGE_COUNT, ZINE_POSTER_INDEX, ZINE_IMPOSITION,
        zineCellForPage, zinePlacement, zineOuterEdges, zineGuides, zineChecks,
        zineRole, zineDefaultTemplateIndex, zineAllowedTemplates, zinePanelLabel, planZineTexts
    };
});
