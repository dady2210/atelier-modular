// Generación y evaluación de composiciones con las reglas de Müller-Brockmann. Puro: sin DOM; se prueba con Node.
//
// Evaluación (0–100): siete criterios que salen de sus textos y de su práctica, todos medibles sobre los campos de la retícula:
//   alineación  · pocos bordes distintos: los módulos comparten bordes izquierdos y superiores de campo
//   blanco      · entre un 15 y un 40 % de campos vacíos (el blanco es un elemento activo, no un resto)
//   jerarquía   · un elemento domina claramente; el titular está arriba y es ancho
//   equilibrio  · asimétrico pero equilibrado: el peso no está centrado ni cargado a un lado
//   proporciones· las imágenes ocupan campos con proporciones simples (1:1, 3:2, 4:3, 2:1 y sus inversas)
//   lectura     · el orden de lectura es el natural (cabecera → titular → bajada → texto)
//   cohesión    · el blanco forma pocas zonas continuas, no migas repartidas
//
// Generación: se construyen muchas composiciones al azar respetando tamaños razonables de cada módulo y se queda la mejor.
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    } else {
        Object.assign(root, api);
    }
})(typeof self !== 'undefined' ? self : globalThis, function () {

    const CRITERIA = [
        { id: 'alineacion', label: 'Alineación', weight: 0.22, hint: 'Los módulos comparten bordes de campo' },
        { id: 'blanco', label: 'Blanco activo', weight: 0.15, hint: 'Entre un 15 y un 40 % de campos vacíos' },
        { id: 'jerarquia', label: 'Jerarquía', weight: 0.22, hint: 'Un elemento domina; el titular arriba y ancho' },
        { id: 'equilibrio', label: 'Equilibrio asimétrico', weight: 0.13, hint: 'Ni centrado ni cargado a un lado' },
        { id: 'proporciones', label: 'Proporciones de imagen', weight: 0.13, hint: 'Imágenes en proporciones simples' },
        { id: 'lectura', label: 'Orden de lectura', weight: 0.10, hint: 'Cabecera, titular, bajada y texto en orden' },
        { id: 'cohesion', label: 'Cohesión del blanco', weight: 0.05, hint: 'El blanco forma zonas continuas' }
    ];

    const IMAGE_KEYS = ['heroImg', 'secondaryImg'];
    const ASPECT_TARGETS = [1 / 2, 2 / 3, 3 / 4, 1, 4 / 3, 3 / 2, 2];
    const clamp01 = (v) => Math.max(0, Math.min(1, v));

    /** Proporción (ancho / alto) real de un módulo sobre la retícula: grid = { colW, fieldH, gap } en pt. */
    function spanAspect(slot, grid) {
        const w = slot.cs * grid.colW + (slot.cs - 1) * grid.gap;
        const h = slot.rs * grid.fieldH + (slot.rs - 1) * grid.gap;
        return w / h;
    }

    function occupancy(slots, cols, rows) {
        const taken = Array.from({ length: rows }, () => new Array(cols).fill(false));
        Object.values(slots).forEach(s => {
            for (let r = s.r; r < s.r + s.rs; r++) for (let c = s.c; c < s.c + s.cs; c++) if (taken[r - 1] && taken[r - 1][c - 1] !== undefined) taken[r - 1][c - 1] = true;
        });
        return taken;
    }

    /** Zonas continuas de campos vacíos (vecindad de 4). */
    function emptyRegions(taken) {
        const rows = taken.length, cols = taken[0].length;
        const seen = taken.map(row => row.map(() => false));
        let regions = 0;
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
            if (taken[r][c] || seen[r][c]) continue;
            regions++;
            const stack = [[r, c]];
            seen[r][c] = true;
            while (stack.length) {
                const [y, x] = stack.pop();
                [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dy, dx]) => {
                    const ny = y + dy, nx = x + dx;
                    if (ny >= 0 && ny < rows && nx >= 0 && nx < cols && !taken[ny][nx] && !seen[ny][nx]) { seen[ny][nx] = true; stack.push([ny, nx]); }
                });
            }
        }
        return regions;
    }

    /**
     * Evalúa una composición. slots: { módulo: { c, cs, r, rs } }; grid: { colW, fieldH, gap } para las proporciones.
     * Devuelve { score (0–100), criteria: [{ id, label, value (0–1), hint }] }.
     */
    function scoreLayout(slots, cols, rows, grid, weights = null) {
        const keys = Object.keys(slots);
        const n = keys.length;
        const value = {};
        if (!n) {
            CRITERIA.forEach(c => { value[c.id] = 0; });
        } else {
            const total = cols * rows;
            const taken = occupancy(slots, cols, rows);
            const used = taken.flat().filter(Boolean).length;

            // alineación: bordes izquierdos y superiores distintos
            const lefts = new Set(keys.map(k => slots[k].c)).size;
            const tops = new Set(keys.map(k => slots[k].r)).size;
            const edges = (lefts + tops) / (2 * n);
            value.alineacion = n === 1 ? 1 : clamp01(1 - (edges - 1 / n) / (1 - 1 / n));

            // blanco activo
            const empty = (total - used) / total;
            const dist = empty < 0.15 ? 0.15 - empty : empty > 0.40 ? empty - 0.40 : 0;
            value.blanco = clamp01(1 - dist / 0.2);

            // jerarquía
            const areas = keys.map(k => slots[k].cs * slots[k].rs).sort((a, b) => b - a);
            const dominance = n > 1 ? clamp01((areas[0] / areas[1] - 1) / 0.6) : 1;
            const h = slots.headline;
            const headlineTop = h ? (h.r <= Math.ceil(rows / 3) ? 1 : 0.4) : 0.5;
            const headlineWide = h ? (h.cs >= Math.ceil(cols / 2) ? 1 : 0.5) : 0.5;
            value.jerarquia = clamp01(0.5 * dominance + 0.3 * headlineTop + 0.2 * headlineWide);

            // equilibrio: centro de masa de los campos ocupados
            let sx = 0, sy = 0;
            taken.forEach((row, y) => row.forEach((t, x) => { if (t) { sx += x + 0.5; sy += y + 0.5; } }));
            const dx = Math.abs(used ? sx / used / cols - 0.5 : 0);
            const dy = Math.abs(used ? sy / used / rows - 0.5 : 0);
            const horizontal = dx < 0.03 ? 0.75 : dx <= 0.18 ? 1 : clamp01(1 - (dx - 0.18) / 0.17);
            const vertical = dy <= 0.12 ? 1 : clamp01(1 - (dy - 0.12) / 0.18);
            value.equilibrio = clamp01(0.55 * horizontal + 0.45 * vertical);

            // proporciones de imagen
            const images = IMAGE_KEYS.filter(k => slots[k]);
            if (!images.length || !grid) value.proporciones = 0.8;
            else {
                const per = images.map(k => {
                    const a = Math.log(spanAspect(slots[k], grid));
                    const best = Math.min(...ASPECT_TARGETS.map(t => Math.abs(a - Math.log(t))));
                    return clamp01(1 - (best - 0.1) / 0.3);
                });
                value.proporciones = per.reduce((s, v) => s + v, 0) / per.length;
            }

            // orden de lectura
            const before = (a, b) => (slots[a] && slots[b]) ? [1, (slots[a].r < slots[b].r || (slots[a].r === slots[b].r && slots[a].c <= slots[b].c)) ? 1 : 0] : null;
            const pairs = [['masthead', 'headline'], ['headline', 'deck'], ['headline', 'body1'], ['deck', 'body1']].map(([a, b]) => before(a, b)).filter(Boolean);
            value.lectura = pairs.length ? pairs.reduce((s, p) => s + p[1], 0) / pairs.length : 1;

            // cohesión del blanco
            const regions = emptyRegions(taken);
            value.cohesion = regions <= 1 ? 1 : regions === 2 ? 0.8 : regions === 3 ? 0.5 : 0.2;
        }
        const criteria = CRITERIA.map(c => ({ id: c.id, label: c.label, hint: c.hint, value: value[c.id] }));
        // Los pesos por dirección artística se normalizan: solo cambian el reparto, nunca la escala 0–100.
        const w = (c) => (weights && Number.isFinite(weights[c.id]) && weights[c.id] >= 0 ? weights[c.id] : c.weight);
        const wTotal = CRITERIA.reduce((s, c) => s + w(c), 0) || 1;
        const score = Math.round(100 * CRITERIA.reduce((s, c) => s + (w(c) / wTotal) * value[c.id], 0));
        return { score, criteria };
    }

    // ---- Generación ------------------------------------------------------------------------------------------------
    /** Tamaños (columnas × filas de campos) razonables de cada módulo para una matriz. */
    function sizesFor(key, cols, rows) {
        const range = (a, b) => { const out = []; for (let i = Math.max(1, a); i <= Math.min(b, 99); i++) out.push(i); return out; };
        const half = Math.ceil(cols / 2);
        const spec = {
            masthead: [range(1, half), [1]],
            headline: [range(Math.max(2, half), cols), range(1, rows >= 8 ? 3 : 2)],
            deck: [range(1, half + 1), range(1, 2)],
            heroImg: [range(Math.max(2, half - 1), cols), range(Math.ceil(rows / 3), Math.ceil(rows * 0.75))],
            secondaryImg: [range(1, 2), range(1, Math.ceil(rows / 2))],
            body1: [range(2, Math.ceil(cols * 0.75)), range(2, Math.ceil(rows * 0.6))],
            quote: [range(1, 2), range(1, Math.ceil(rows / 2))],
            colophon: [range(1, 2), [1]],
            // Módulos de datos (infografía): tiras anchas, gráficos grandes y cronologías horizontales
            kpiStrip: [range(Math.max(2, half), cols), [1]],
            chartPrimary: [range(2, cols), range(2, Math.max(2, Math.ceil(rows * 0.7)))],
            chartSecondary: [range(1, half), range(2, Math.max(2, Math.ceil(rows / 2)))],
            dataTimeline: [range(Math.max(2, half), cols), range(1, Math.max(1, Math.ceil(rows / 3)))]
        }[key] || [[1], [1]];
        const out = [];
        spec[0].forEach(cs => spec[1].forEach(rs => { if (cs <= cols && rs <= rows) out.push([cs, rs]); }));
        return out;
    }

    const PLACEMENT_ORDER = ['headline', 'heroImg', 'body1', 'deck', 'quote', 'secondaryImg', 'masthead', 'colophon', 'kpiStrip', 'chartPrimary', 'chartSecondary', 'dataTimeline'];

    function fits(taken, c, r, cs, rs) {
        for (let y = r; y < r + rs; y++) for (let x = c; x < c + cs; x++) if (taken[y - 1][x - 1]) return false;
        return true;
    }

    function mark(taken, s) {
        for (let y = s.r; y < s.r + s.rs; y++) for (let x = s.c; x < s.c + s.cs; x++) taken[y - 1][x - 1] = true;
    }

    /** Preferencia local de una posición (mayor = mejor): bordes compartidos y sitio natural de cada módulo. */
    function preference(key, slot, placed, cols, rows) {
        let p = 1;
        const lefts = new Set(placed.map(s => s.c)), tops = new Set(placed.map(s => s.r));
        if (lefts.has(slot.c)) p += 1.5;
        if (tops.has(slot.r)) p += 1.2;
        if (slot.c === 1) p += 0.6;
        if (key === 'masthead') p += slot.r === 1 ? 4 : -0.8;
        if (key === 'colophon') p += slot.r + slot.rs - 1 === rows ? 3 : -0.5;
        if (key === 'headline') p += slot.r <= Math.ceil(rows / 3) ? 2.5 : -1;
        if (key === 'body1' || key === 'deck') p += slot.r >= 2 ? 0.6 : -0.6;
        if (key === 'kpiStrip') p += slot.r <= 2 ? 2 : -0.8;
        if (key === 'dataTimeline') p += slot.r + slot.rs - 1 === rows ? 2 : -0.4;
        return Math.max(0.05, p);
    }

    function pickWeighted(items, weights, rng) {
        const total = weights.reduce((s, w) => s + w, 0);
        let t = rng() * total;
        for (let i = 0; i < items.length; i++) { t -= weights[i]; if (t <= 0) return items[i]; }
        return items[items.length - 1];
    }

    /**
     * Perfiles de composición por escuela de dirección artística. Parametrizan la evaluación y la generación:
     *   criteria   · pesos de los siete criterios (se normalizan)
     *   sizeBias   · >0 favorece tamaños grandes del módulo, <0 pequeños
     *   optionalChance · probabilidad de incluir módulos opcionales (más bajo = más blanco)
     *   preferTags / avoidTags · etiquetas de arquetipo que el Composition Engine premia o penaliza
     */
    const LAYOUT_PROFILES = {
        swiss_international: { criteria: { alineacion: 0.32, blanco: 0.15, jerarquia: 0.2, equilibrio: 0.1, proporciones: 0.1, lectura: 0.08, cohesion: 0.05 }, sizeBias: { heroImg: 0.2 }, optionalChance: 0.7, preferTags: ['grid', 'swiss', 'classic'], avoidTags: ['giant', 'overlay'] },
        cultural_experimental: { criteria: { alineacion: 0.08, blanco: 0.12, jerarquia: 0.3, equilibrio: 0.2, proporciones: 0.1, lectura: 0.05, cohesion: 0.15 }, sizeBias: { heroImg: 0.8, headline: 0.6 }, optionalChance: 0.75, preferTags: ['asym', 'overlay', 'photo', 'cultural'], avoidTags: ['classic'] },
        scientific_atlas: { criteria: { alineacion: 0.28, blanco: 0.1, jerarquia: 0.18, equilibrio: 0.1, proporciones: 0.1, lectura: 0.14, cohesion: 0.1 }, sizeBias: { chartPrimary: 0.6, kpiStrip: 0.2 }, optionalChance: 0.85, preferTags: ['data', 'dense', 'scientific', 'grid'], avoidTags: ['giant'] },
        classic_monograph: { criteria: { alineacion: 0.25, blanco: 0.2, jerarquia: 0.17, equilibrio: 0.13, proporciones: 0.12, lectura: 0.08, cohesion: 0.05 }, sizeBias: { body1: 0.3 }, optionalChance: 0.65, preferTags: ['classic', 'editorial', 'text'], avoidTags: ['overlay', 'giant'] },
        riot_zine: { criteria: { alineacion: 0.05, blanco: 0.05, jerarquia: 0.35, equilibrio: 0.15, proporciones: 0.1, lectura: 0.05, cohesion: 0.25 }, sizeBias: { headline: 1, heroImg: 0.5 }, optionalChance: 0.9, preferTags: ['giant', 'overlay', 'bold', 'type', 'riot'], avoidTags: ['classic', 'swiss'] },
        urban_streetwear: { criteria: { alineacion: 0.12, blanco: 0.1, jerarquia: 0.28, equilibrio: 0.15, proporciones: 0.12, lectura: 0.08, cohesion: 0.15 }, sizeBias: { heroImg: 0.7, headline: 0.5 }, optionalChance: 0.8, preferTags: ['bold', 'photo', 'overlay', 'asym'], avoidTags: ['text'] }
    };
    const DEFAULT_PROFILE = { criteria: null, sizeBias: {}, optionalChance: 0.78, preferTags: [], avoidTags: [] };

    function layoutProfileFor(schoolId) {
        return Object.assign({}, DEFAULT_PROFILE, LAYOUT_PROFILES[schoolId] || {});
    }

    /**
     * Genera una composición. Opciones:
     *   cols, rows, grid { colW, fieldH, gap }
     *   modules: claves que se pueden usar; required: las que deben aparecer (si no caben, se descarta el intento)
     *   fixed: { módulo: slot } posiciones que no se tocan (módulos bloqueados)
     *   canHold(módulo, slot): ¿cabe el contenido del módulo en esa ranura? Las que no, no se consideran
     *   rng: () => [0,1) · tries: nº de composiciones que se prueban
     * Devuelve { slots, score, criteria } con la mejor, o null si ninguna cumple lo pedido.
     */
    function generateLayout({ cols, rows, grid, modules, required = ['headline', 'body1'], fixed = {}, canHold = null, rng = Math.random, tries = 160, optionalChance = 0.78, profile = null }) {
        const prof = profile || null;
        const chance = prof && Number.isFinite(prof.optionalChance) ? prof.optionalChance : optionalChance;
        const sizeBias = (prof && prof.sizeBias) || {};
        const weights = (prof && prof.criteria) || null;
        let best = null;
        for (let attempt = 0; attempt < tries; attempt++) {
            const taken = Array.from({ length: rows }, () => new Array(cols).fill(false));
            const slots = {};
            Object.keys(fixed).forEach(k => { slots[k] = Object.assign({}, fixed[k]); mark(taken, fixed[k]); });
            let ok = true;
            for (const key of PLACEMENT_ORDER) {
                if (!modules.includes(key) || slots[key]) continue;
                const isRequired = required.includes(key);
                if (!isRequired && rng() > chance) continue;
                const placed = Object.values(slots);
                const options = [];
                sizesFor(key, cols, rows).forEach(([cs, rs]) => {
                    for (let r = 1; r + rs - 1 <= rows; r++) for (let c = 1; c + cs - 1 <= cols; c++) {
                        if (fits(taken, c, r, cs, rs) && (!canHold || canHold(key, { c, cs, r, rs }))) options.push({ c, cs, r, rs });
                    }
                });
                if (!options.length) { if (isRequired) { ok = false; break; } continue; }
                const bias = Number.isFinite(sizeBias[key]) ? sizeBias[key] : 0;
                const choice = pickWeighted(options, options.map(o => preference(key, o, placed, cols, rows) * Math.pow(o.cs * o.rs, bias)), rng);
                slots[key] = choice;
                mark(taken, choice);
            }
            if (!ok) continue;
            const result = scoreLayout(slots, cols, rows, grid, weights);
            if (!best || result.score > best.score) best = { slots, score: result.score, criteria: result.criteria };
        }
        return best;
    }

    return { CRITERIA, LAYOUT_PROFILES, layoutProfileFor, spanAspect, emptyRegions, occupancy, scoreLayout, sizesFor, generateLayout, PLACEMENT_ORDER };
});
