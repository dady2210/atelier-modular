// Análisis tipográfico puro (sin DOM): a partir de las líneas medidas de un bloque de texto detecta
// huérfanas, viudas, palabras sueltas, ríos, escaleras de guiones y líneas fuera de la rejilla base.
//
// Entrada común: líneas ordenadas en orden de lectura (columna y luego posición vertical):
//   { col, y, words: [{ x1, x2, len, cont }] }   cont = la palabra continúa en la línea siguiente (guion final)
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    } else {
        Object.assign(root, api);
    }
})(typeof self !== 'undefined' ? self : globalThis, function () {

    const DEFAULTS = {
        em: 10,              // tamaño del cuerpo en px: las holguras se miden en em
        minGapEm: 0.2,       // ignora espacios más estrechos que esto (uniones sin espacio entre tramos)
        riverMinRun: 3,      // líneas consecutivas con huecos alineados
        riverWideEm: 0.4,    // un hueco ancho convierte 3 líneas en río
        riverLongRun: 5,     // 5 líneas alineadas son río aunque los huecos sean normales
        ladderRun: 3,        // líneas seguidas terminadas en guion
        looseLastRatio: 0.35 // palabra final suelta: más corta que esta fracción de la línea más larga
    };

    /**
     * Agrupa fragmentos de palabra (rectángulos de línea) en líneas de lectura.
     * frag: { x1, x2, top, len, cont }.  colOf(x1) → índice de columna. Tolerancia vertical en px.
     */
    function groupLines(frags, colOf, tolerance) {
        const withCol = frags.map(f => ({ ...f, col: colOf(f.x1) }));
        withCol.sort((a, b) => a.col - b.col || a.top - b.top || a.x1 - b.x1);
        const lines = [];
        for (const f of withCol) {
            const last = lines[lines.length - 1];
            if (last && last.col === f.col && Math.abs(f.top - last.y) <= tolerance) {
                last.words.push({ x1: f.x1, x2: f.x2, len: f.len, cont: f.cont, ref: f.ref });
            } else {
                lines.push({ col: f.col, y: f.top, words: [{ x1: f.x1, x2: f.x2, len: f.len, cont: f.cont, ref: f.ref }] });
            }
        }
        lines.forEach(l => l.words.sort((a, b) => a.x1 - b.x1));
        return lines;
    }

    function gapsOf(line, minGap) {
        const gaps = [];
        for (let i = 0; i < line.words.length - 1; i++) {
            const x1 = line.words[i].x2;
            const x2 = line.words[i + 1].x1;
            if (x2 - x1 >= minGap) gaps.push({ x1, x2, w: x2 - x1 });
        }
        return gaps;
    }

    /** Ríos: huecos entre palabras que se alinean verticalmente a lo largo de varias líneas seguidas de una columna. */
    function findRivers(linesInColumn, opts) {
        const minGap = opts.minGapEm * opts.em;
        const gaps = linesInColumn.map(l => gapsOf(l, minGap));
        const runs = gaps.map(g => g.map(() => ({ len: 1, widthSum: 0, from: 0 })));
        const extended = gaps.map(g => g.map(() => false));

        gaps.forEach((row, li) => row.forEach((g, gi) => { runs[li][gi].widthSum = g.w; runs[li][gi].from = li; }));

        for (let li = 1; li < gaps.length; li++) {
            gaps[li].forEach((g, gi) => {
                let best = null;
                gaps[li - 1].forEach((p, pi) => {
                    const overlap = Math.min(g.x2, p.x2) - Math.max(g.x1, p.x1);
                    if (overlap >= 0.5 * Math.min(g.w, p.w) && overlap > 0.5) {
                        if (!best || runs[li - 1][pi].len > runs[li - 1][best.pi].len) best = { pi };
                    }
                });
                if (best) {
                    const prev = runs[li - 1][best.pi];
                    runs[li][gi] = { len: prev.len + 1, widthSum: prev.widthSum + g.w, from: prev.from };
                    extended[li - 1][best.pi] = true;
                }
            });
        }

        const rivers = [];
        runs.forEach((row, li) => row.forEach((r, gi) => {
            if (extended[li][gi]) return; // solo se cuenta el final de cada cadena
            const wide = r.widthSum / r.len >= opts.riverWideEm * opts.em;
            if ((r.len >= opts.riverMinRun && wide) || r.len >= opts.riverLongRun) {
                rivers.push({ from: r.from, to: li, len: r.len });
            }
        }));
        return rivers;
    }

    /**
     * Analiza un bloque. Devuelve contadores y los detalles necesarios para mostrar el informe.
     *  - orphans: la primera línea del bloque queda sola al pie de su columna.
     *  - widows:  la última línea del bloque queda sola al inicio de una columna.
     *  - looseLast: la última línea tiene una sola palabra y es mucho más corta que el resto.
     *  - rivers, ladders: ver cabecera.
     */
    /**
     * Medida de línea de un bloque: mediana de caracteres por línea, sin contar la última línea de cada columna (suele quedar corta).
     * Devuelve { median, count } o null si hay menos de 3 líneas completas.
     */
    function lineMeasureOf(byCol) {
        const counts = [];
        byCol.forEach(colLines => colLines.slice(0, -1).forEach(l => {
            counts.push(l.words.reduce((n, w) => n + (w.len || 0), 0) + Math.max(0, l.words.length - 1));
        }));
        if (counts.length < 3) return null;
        counts.sort((a, b) => a - b);
        const mid = counts.length >> 1;
        return { median: counts.length % 2 ? counts[mid] : Math.round((counts[mid - 1] + counts[mid]) / 2), count: counts.length };
    }

    function analyzeBlock(lines, options = {}) {
        const opts = { ...DEFAULTS, ...options };
        const result = { lines: lines.length, orphans: 0, widows: 0, looseLast: 0, rivers: [], ladders: [], maxHyphenRun: 0, measure: null };
        if (!lines.length) return result;

        const columns = [...new Set(lines.map(l => l.col))].sort((a, b) => a - b);
        const byCol = columns.map(c => lines.filter(l => l.col === c));
        result.measure = lineMeasureOf(byCol);

        if (columns.length > 1) {
            if (byCol[0].length === 1) result.orphans = 1;
            if (byCol[byCol.length - 1].length === 1) result.widows = 1;
        }

        if (lines.length >= 2) {
            const last = lines[lines.length - 1];
            const widest = Math.max(...lines.map(l => l.words[l.words.length - 1].x2 - l.words[0].x1));
            const lastWidth = last.words[last.words.length - 1].x2 - last.words[0].x1;
            if (last.words.length === 1 && lastWidth < opts.looseLastRatio * widest) result.looseLast = 1;
        }

        byCol.forEach((colLines, ci) => {
            findRivers(colLines, opts).forEach(r => result.rivers.push({ ...r, col: columns[ci] }));

            let run = 0;
            colLines.forEach((l, li) => {
                const endsWithHyphen = l.words.length > 0 && l.words[l.words.length - 1].cont;
                run = endsWithHyphen ? run + 1 : 0;
                result.maxHyphenRun = Math.max(result.maxHyphenRun, run);
                const nextEnds = colLines[li + 1] && colLines[li + 1].words[colLines[li + 1].words.length - 1].cont;
                if (run >= opts.ladderRun && !nextEnds) result.ladders.push({ to: li, len: run, col: columns[ci] });
            });
        });
        return result;
    }

    /** Líneas cuya base no cae en la rejilla (origin + k·step) dentro de la tolerancia. */
    function misalignedBaselines(baselines, step, origin, tol = 1) {
        let off = 0;
        let maxDev = 0;
        for (const b of baselines) {
            let d = (b - origin) % step;
            if (d < 0) d += step;
            const dev = Math.min(d, step - d);
            if (dev > tol) off++;
            if (dev > maxDev) maxDev = dev;
        }
        return { total: baselines.length, off, maxDev };
    }

    /** Desplazamiento (≥0, <step) que hay que añadir para que una línea base caiga en la rejilla. */
    function baselineShift(baseline, step, origin) {
        let d = (origin - baseline) % step;
        if (d < 0) d += step;
        return d <= 1e-9 || d >= step - 1e-6 ? 0 : d;
    }

    /**
     * Puntuación de una medición (menor = mejor) para comparar dos composiciones del mismo texto.
     * Pesa más lo que más se nota: texto cortado ≫ huérfanas/viudas/palabras sueltas > ríos > escaleras > línea base.
     * totals: { overflow, orphansWidows, rivers, ladders, baselineOff }.
     */
    function qualityScore(totals) {
        const t = totals || {};
        return (t.overflow || 0) * 100 + (t.orphansWidows || 0) * 10 + (t.rivers || 0) * 4 + (t.ladders || 0) * 2 + (t.baselineOff || 0);
    }

    return { DEFAULTS, lineMeasureOf, groupLines, analyzeBlock, misalignedBaselines, baselineShift, qualityScore };
});
