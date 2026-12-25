// Narrative Continuity Engine (Fase 5). Puro: sin DOM; se prueba con Node.
//
// Convierte una publicación de N páginas en una obra con identidad común sin repetir composiciones:
//   · ARCO NARRATIVO   · curva de tensión y densidad (gancho → ascenso → clímax → descanso → resolución) con alternancia de descansos
//   · FOLIOS           · un único sistema de numeración (esquinas exteriores en revista, contador en carrusel/serie)
//   · MOTIVO RECURRENTE· una forma geométrica que viaja por las páginas y crece con la tensión
//   · PUENTES DE PLIEGO· elementos que cruzan el lomo entre dos páginas enfrentadas de una revista, con coordenadas alineadas
//   · PUENTES DE CARRUSEL · coreografía de fotos puente entre placas contiguas, a partir de la tensión y sin saturar
//   · AUDITORÍA        · mide variedad, continuidad y ritmo, y señala lo que falta
// Todo son datos (ElementSpec de overprint y sobrescrituras de puentes) que compila el motor determinista existente.
(function (root, factory) {
    const isNode = typeof module === 'object' && module.exports;
    const api = factory(isNode ? require('./social.js') : root, isNode ? require('./magazine.js') : root);
    if (isNode) module.exports = api;
    else Object.assign(root, api);
})(typeof self !== 'undefined' ? self : globalThis, function (socialLib, magLib) {
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const round2 = (n) => Math.round(n * 100) / 100;
    const round3 = (n) => Math.round(n * 1000) / 1000;
    const pad2 = (n) => String(n).padStart(2, '0');

    /** Relación alto/ancho de cada formato (para que un círculo siga siendo círculo al expresar su caja en % de la hoja). */
    const PAPER_ASPECT = {
        a4: 297 / 210, a3: 420 / 297, a5: 210 / 148, a7: 297 / 210, letter: 279.4 / 215.9, tabloid: 431.8 / 279.4, square: 1,
        ig_portrait: 5 / 4, ig_story: 16 / 9, a4l: 210 / 297, a3l: 297 / 420, infog_tall: 2, infog_wide: 0.5
    };
    const aspectOf = (paperFormat) => PAPER_ASPECT[paperFormat] || PAPER_ASPECT.a4;

    // ---- Arco narrativo ---------------------------------------------------------------------------------------------
    const BEATS = ['hook', 'rise', 'climax', 'rest', 'resolution', 'close'];

    /**
     * Curva de tensión (0–1) y densidad por página. El clímax cae hacia el 65 % del recorrido; los roles de descanso bajan
     * la tensión y, en publicaciones largas, se garantiza al menos un descanso intermedio por cada 6 páginas.
     * plan: [{ page, role }]. Devuelve [{ page, role, tension, beat, density, rest }].
     */
    function buildNarrativeArc(plan, opts = {}) {
        const entries = Array.isArray(plan) && plan.length ? plan : [{ page: 1, role: 'cover' }];
        const n = entries.length;
        const climaxAt = n <= 2 ? n - 1 : Math.round((n - 1) * 0.65);
        const baseDensity = ['airy', 'balanced', 'dense', 'monumental'].includes(opts.density) ? opts.density : 'balanced';
        const arc = entries.map((entry, i) => {
            const t = n <= 1 ? 1 : i / (n - 1);
            // Subida suave hasta el clímax y descenso posterior; la portada arranca alta (gancho).
            const rise = i <= climaxAt ? 0.4 + 0.55 * (climaxAt === 0 ? 1 : i / climaxAt) : 0.95 - 0.55 * ((i - climaxAt) / Math.max(1, n - 1 - climaxAt));
            let v = rise;
            if (entry.role === 'cover') v = Math.max(v, 0.82);
            if (entry.role === 'rest') v = Math.min(v, 0.22);
            if (entry.role === 'data_spread' || entry.role === 'manifesto') v = Math.max(v, 0.68);
            if (entry.role === 'back') v = Math.min(v, 0.28);
            if (entry.role === 'closing') v = Math.min(v, 0.45);
            return { page: i + 1, role: entry.role, tension: round2(clamp(v, 0.1, 1)), t: round3(t) };
        });
        // Descansos: tras dos páginas seguidas de alta tensión la siguiente respira (salvo cierre y contraportada).
        for (let i = 2; i < n - 2; i++) {
            if (arc[i - 1].tension >= 0.7 && arc[i - 2].tension >= 0.7 && arc[i].tension >= 0.7 && !['cover', 'data_spread', 'manifesto', 'rest'].includes(arc[i].role)) {
                arc[i].tension = round2(Math.min(arc[i].tension, 0.5));
                arc[i].softened = true;
            }
        }
        let peak = 0;
        arc.forEach((a, i) => { if (a.tension > arc[peak].tension) peak = i; });
        const mapped = arc.map((a, i) => {
            let beat = 'rise';
            if (i === 0) beat = 'hook';
            else if (i === n - 1) beat = 'close';
            else if (a.role === 'rest' || a.tension <= 0.3) beat = 'rest';
            else if (i === peak) beat = 'climax';
            else if (i > peak) beat = 'resolution';
            const tension = a.tension;
            const density = a.role === 'rest' ? 'airy'
                : tension >= 0.85 ? (baseDensity === 'airy' ? 'balanced' : 'monumental')
                : tension >= 0.6 ? (baseDensity === 'airy' ? 'balanced' : (baseDensity === 'monumental' ? 'dense' : baseDensity))
                : tension >= 0.35 ? (baseDensity === 'monumental' ? 'balanced' : baseDensity)
                : 'airy';
            return { page: a.page, role: a.role, tension, beat, density, rest: beat === 'rest', climax: i === peak };
        });
        // Nunca más de tres páginas seguidas con la misma densidad: la cuarta se baja un nivel (o se sube si ya es aireada).
        const LEVELS = ['airy', 'balanced', 'dense', 'monumental'];
        let run = 1;
        for (let i = 1; i < mapped.length; i++) {
            run = mapped[i].density === mapped[i - 1].density ? run + 1 : 1;
            if (run > 3) {
                const k = LEVELS.indexOf(mapped[i].density);
                mapped[i].density = LEVELS[k > 0 ? k - 1 : k + 1];
                mapped[i].densityShifted = true;
                run = 1;
            }
        }
        return mapped;
    }

    /**
     * Garantiza respiro en publicaciones largas: con 6 o más páginas debe haber al menos un descanso intermedio (dos a partir de 10),
     * separados entre sí. Convierte en «rest» la página de contenido más cercana al 62 % del recorrido que no sea portada, apertura,
     * datos, manifiesto, cierre ni contraportada. Devuelve un plan nuevo y los índices modificados.
     */
    function ensureRestPages(plan) {
        const out = plan.map(e => Object.assign({}, e));
        const n = out.length;
        const changed = [];
        if (n < 6) return { plan: out, changed };
        const want = n >= 10 ? 2 : 1;
        const convertible = (i) => i > 1 && i < n - 2 && ['feature', 'editorial_mix', 'photo_essay', 'quote_feature'].includes(out[i].role);
        const have = () => out.filter(e => e.role === 'rest').length;
        const targets = want === 2 ? [0.4, 0.75] : [0.62];
        for (const frac of targets) {
            if (have() >= want) break;
            const center = Math.round((n - 1) * frac);
            let best = -1;
            for (let d = 0; d < n && best < 0; d++) {
                for (const i of [center - d, center + d]) {
                    if (i >= 0 && i < n && convertible(i) && !out.some((e, j) => e.role === 'rest' && Math.abs(j - i) < 3)) { best = i; break; }
                }
            }
            if (best >= 0) { out[best].role = 'rest'; out[best].intent = 'Descanso visual con amplio espacio negativo'; changed.push(best); }
        }
        return { plan: out, changed };
    }

    // ---- Folios -----------------------------------------------------------------------------------------------------
    /**
     * Sistema de folios único para toda la publicación.
     *   · magazine: esquinas exteriores (verso a la izquierda, recto a la derecha) en el pie, número de dos cifras.
     *   · social/zine/otros: contador «03 / 09» arriba a la derecha, que no compite con el contenido.
     * La portada no lleva folio. Devuelve un ElementSpec de overprint por página (o null).
     */
    function buildFolioSystem(mode, total, opts = {}) {
        const accent = opts.accent || null;
        return Array.from({ length: total }, (_, i) => {
            if (i === 0) return null;
            const number = i + 1;
            const tension = clamp(opts.tensions && opts.tensions[i] !== undefined ? opts.tensions[i] : 0.5, 0, 1);
            if (mode === 'magazine' || mode === 'editorial') {
                // Página 1 = portada (recto). Las pares (2, 4…) son verso: izquierda; las impares, recto: derecha.
                const verso = number % 2 === 0;
                return { type: 'overprint', overprintKind: 'folio', text: pad2(number), position: { x: verso ? 0.09 : 0.91, y: 0.945 }, scale: round2(0.9 + 0.4 * tension), color: accent, opacity: 0.92 };
            }
            return { type: 'overprint', overprintKind: 'folio', text: `${pad2(number)}/${pad2(total)}`, position: { x: 0.86, y: 0.055 }, scale: 0.75, color: accent, opacity: 0.92 };
        });
    }

    // ---- Motivo recurrente ------------------------------------------------------------------------------------------
    /**
     * Trayectoria del motivo geométrico: recorre la publicación de izquierda a derecha, alterna el borde superior e inferior
     * y su tamaño crece con la tensión. Devuelve un ElementSpec de overprint (forma) por página, sin cabida en la portada de 1 página.
     */
    function buildMotifPath(total, tensions, opts = {}) {
        const accent = opts.accent || null;
        const aspect = aspectOf(opts.paperFormat);
        return Array.from({ length: total }, (_, i) => {
            const t = total <= 1 ? 0.5 : i / (total - 1);
            const tension = clamp(tensions && tensions[i] !== undefined ? tensions[i] : 0.5, 0, 1);
            const wPct = round2(5 + 8 * tension);
            const outline = i % 2 === 1;
            return {
                type: 'overprint', overprintKind: 'shape', shape: 'circle', outline,
                position: { x: round2(0.1 + 0.8 * t), y: i % 2 === 0 ? 0.93 : 0.07 },
                size: { w: round3(wPct / 100), h: round3(wPct / 100 / aspect) },
                layer: 'back', color: accent, opacity: 0.85
            };
        });
    }

    // ---- Puentes de pliego (revista) ---------------------------------------------------------------------------------
    /**
     * Elige los pliegos interiores (izquierda+derecha enfrentadas) que llevan un elemento que cruza el lomo: los de mayor
     * tensión, sin dos seguidos y como máximo uno de cada dos. Devuelve [{ left, right, kind, y }] con índices 0-based.
     */
    function planSpreadBridges(total, tensions, opts = {}) {
        const spreads = magLib && magLib.magazineSpreads ? magLib.magazineSpreads(total).filter(s => s.left !== null && s.right !== null) : [];
        if (spreads.length < 2) return [];
        const scored = spreads.map((s, idx) => ({ s, idx, v: ((tensions[s.left] || 0) + (tensions[s.right] || 0)) / 2 }))
            .sort((a, b) => b.v - a.v || a.idx - b.idx);
        const chosen = [];
        const maxCount = Math.max(1, Math.floor(spreads.length / 2));
        for (const cand of scored) {
            if (chosen.length >= maxCount) break;
            if (cand.v < 0.35) continue;
            if (chosen.some(c => Math.abs(c.idx - cand.idx) < 2)) continue;
            chosen.push(cand);
        }
        chosen.sort((a, b) => a.idx - b.idx);
        return chosen.map((c, k) => ({
            left: c.s.left,
            right: c.s.right,
            kind: k % 2 === 0 ? 'band' : 'circle',
            y: [0.34, 0.66, 0.5][k % 3],
            tension: round2(c.v)
        }));
    }

    /**
     * Dos ElementSpec alineados que, vistos como pliego, forman una sola pieza cruzando el lomo.
     *   band   · franja horizontal: la mitad izquierda acaba en el borde derecho de la página izquierda y la derecha empieza en el borde izquierdo.
     *   circle · círculo centrado en el lomo: media forma en cada página (la hoja recorta el resto).
     */
    function spreadBridgeElements(bridge, opts = {}) {
        const accent = opts.accent || null;
        const aspect = aspectOf(opts.paperFormat);
        if (bridge.kind === 'circle') {
            const wPct = round2(clamp(26 + 30 * (bridge.tension || 0.5), 28, 52));
            const size = { w: round3(wPct / 100), h: round3(wPct / 100 / aspect) };
            return {
                left: { type: 'overprint', overprintKind: 'shape', shape: 'circle', outline: false, position: { x: 1, y: bridge.y }, size, layer: 'back', color: accent, opacity: 0.9, bridge: `spread-${bridge.left}-${bridge.right}` },
                right: { type: 'overprint', overprintKind: 'shape', shape: 'circle', outline: false, position: { x: 0, y: bridge.y }, size, layer: 'back', color: accent, opacity: 0.9, bridge: `spread-${bridge.left}-${bridge.right}` }
            };
        }
        const w = 0.46;
        const h = 0.05;
        return {
            left: { type: 'overprint', overprintKind: 'band', text: '', position: { x: round3(1 - w / 2), y: bridge.y }, size: { w, h }, layer: 'back', color: accent, opacity: 0.95, bridge: `spread-${bridge.left}-${bridge.right}` },
            right: { type: 'overprint', overprintKind: 'band', text: '', position: { x: round3(w / 2), y: bridge.y }, size: { w, h }, layer: 'back', color: accent, opacity: 0.95, bridge: `spread-${bridge.left}-${bridge.right}` }
        };
    }

    // ---- Puentes de carrusel (redes) ---------------------------------------------------------------------------------
    const SEAM_BANDS = [
        { r: 4, rs: 3, leftCols: 2, rightCols: 2 }, // abajo
        { r: 1, rs: 3, leftCols: 4, rightCols: 2 }, // arriba, panorámica
        { r: 2, rs: 3, leftCols: 3, rightCols: 3 }  // centro
    ];

    /**
     * Coreografía de fotos puente para un carrusel de `count` placas: se puentean las costuras de mayor tensión media (y siempre la
     * primera, como gancho), nunca más de dos seguidas, alternando abajo / arriba / centro. Las demás costuras se ocultan.
     * Devuelve { bridgeOverrides: { 'bridge-i': { r, rs, leftCols, rightCols, hidden } }, seams: [i…] }.
     */
    function planCarouselBridges(count, tensions) {
        const n = clamp(parseInt(count, 10) || 1, 1, 10);
        if (n < 2) return { bridgeOverrides: {}, seams: [] };
        const seamTension = Array.from({ length: n - 1 }, (_, i) => ((tensions[i] || 0.5) + (tensions[i + 1] || 0.5)) / 2);
        const wanted = n <= 3 ? 1 : n <= 6 ? 2 : 3;
        const chosen = new Set([0]);
        const order = seamTension.map((v, i) => ({ v, i })).sort((a, b) => b.v - a.v || a.i - b.i);
        for (const { i } of order) {
            if (chosen.size >= wanted) break;
            if (chosen.has(i)) continue;
            // no más de dos costuras consecutivas: la tercera dejaría la tira sin respiro
            const run = (j) => (chosen.has(j - 1) ? 1 : 0) + (chosen.has(j + 1) ? 1 : 0);
            if (run(i) >= 2) continue;
            chosen.add(i);
        }
        const seams = [...chosen].sort((a, b) => a - b);
        const overrides = {};
        for (let i = 0; i < n - 1; i++) {
            const id = `bridge-${i}`;
            if (!chosen.has(i)) { overrides[id] = { hidden: true }; continue; }
            const band = SEAM_BANDS[seams.indexOf(i) % SEAM_BANDS.length];
            overrides[id] = { r: band.r, rs: band.rs, leftCols: band.leftCols, rightCols: band.rightCols, hidden: false };
        }
        return { bridgeOverrides: overrides, seams };
    }

    /** Sin fotos puente: todas las costuras ocultas (cada placa lleva su propia composición completa). */
    function noCarouselBridges(count) {
        const n = clamp(parseInt(count, 10) || 1, 1, 10);
        const overrides = {};
        for (let i = 0; i < n - 1; i++) overrides[`bridge-${i}`] = { hidden: true };
        return { bridgeOverrides: overrides, seams: [] };
    }

    /** Zonas (campos de retícula) que ocupa la foto puente en cada placa, para que la composición las respete. */
    function carouselZones(count, bridgeOverrides, kind = 'carousel') {
        const n = clamp(parseInt(count, 10) || 1, 1, 10);
        const out = Array.from({ length: n }, () => []);
        if (!socialLib || !socialLib.socialBridgeGridSlots) return out;
        for (let i = 0; i < n; i++) out[i] = socialLib.socialBridgeGridSlots(i, n, kind, true, bridgeOverrides);
        return out;
    }

    /** Reubica los módulos de una página para que no pisen la foto puente (usa el adaptador del modo redes). */
    function adaptSlotsToZones(slots, zones, cols = 4, rows = 6) {
        if (!socialLib || !socialLib.adaptSlotsToAvoidZones || !zones || !zones.length) return { slots, adapted: false };
        return socialLib.adaptSlotsToAvoidZones(slots, zones, cols, rows);
    }

    // ---- Relación entre páginas -------------------------------------------------------------------------------------
    /** Texto de enlace con la página siguiente («SIGUE 04 →») y cadena de capítulos para volantas. */
    function buildTransitions(arc, opts = {}) {
        return arc.map((a, i) => ({
            page: a.page,
            chapter: `${pad2(a.page)} — ${String(opts.labels && opts.labels[i] ? opts.labels[i] : a.role).toUpperCase().slice(0, 24)}`,
            next: i < arc.length - 1 ? `SIGUE ${pad2(a.page + 1)} →` : '',
            beat: a.beat
        }));
    }

    // ---- Plan completo -----------------------------------------------------------------------------------------------
    /**
     * Plan de continuidad de una publicación.
     * opts: { plan, mode, paperFormat, accent, density, labels, socialKind, noBridges }
     * Devuelve { arc, tensions, folios[], motifs[], spreadBridges[], spreadElements: {pageIndex: [ElementSpec]}, carousel, transitions }.
     */
    function planContinuity(opts = {}) {
        const rawPlan = Array.isArray(opts.plan) && opts.plan.length ? opts.plan : [{ page: 1, role: 'cover' }];
        // En Redes una placa de «descanso» es una placa casi vacía que se desliza sin leer: no se fuerza.
        const rest = opts.mode === 'social' ? { plan: rawPlan.map(e => Object.assign({}, e)), changed: [] } : ensureRestPages(rawPlan);
        const plan = rest.plan;
        const mode = opts.mode || 'magazine';
        const total = plan.length;
        const arc = buildNarrativeArc(plan, { density: opts.density });
        const tensions = arc.map(a => a.tension);
        const folios = buildFolioSystem(mode, total, { accent: opts.accent, tensions });
        const motifs = buildMotifPath(total, tensions, { accent: opts.accent, paperFormat: opts.paperFormat });
        const spreadBridges = (mode === 'magazine' && total >= 4) ? planSpreadBridges(total, tensions) : [];
        const spreadElements = {};
        spreadBridges.forEach(b => {
            const pair = spreadBridgeElements(b, { accent: opts.accent, paperFormat: opts.paperFormat });
            (spreadElements[b.left] = spreadElements[b.left] || []).push(pair.left);
            (spreadElements[b.right] = spreadElements[b.right] || []).push(pair.right);
        });
        const carousel = (mode === 'social' && (opts.socialKind || 'carousel') === 'carousel' && total >= 2)
            ? Object.assign(opts.noBridges ? noCarouselBridges(total) : planCarouselBridges(total, tensions), {})
            : null;
        if (carousel) carousel.zones = carouselZones(total, carousel.bridgeOverrides, 'carousel');
        return { mode, total, plan, restInserted: rest.changed, arc, tensions, folios, motifs, spreadBridges, spreadElements, carousel, transitions: buildTransitions(arc, { labels: opts.labels }) };
    }

    // ---- Auditoría de continuidad -----------------------------------------------------------------------------------
    /**
     * Evalúa una publicación compuesta. pages: [{ role, variantId, signature, tension, density, elements }].
     * Devuelve { score (0–100), checks: [{ id, label, ok, value, detail }], issues: [string] }.
     */
    function auditContinuity(pages, ctx = {}) {
        const list = Array.isArray(pages) ? pages : [];
        const n = list.length;
        const mode = ctx.mode || 'magazine';
        const checks = [];
        const add = (id, label, ok, value, detail, weight = 1) => checks.push({ id, label, ok: !!ok, value, detail, weight });
        if (n < 2) {
            return { score: 100, checks: [{ id: 'single', label: 'Pieza única', ok: true, value: 1, detail: 'No hay continuidad entre páginas que medir', weight: 1 }], issues: [] };
        }
        const overprints = (p) => (p.elements || []).filter(e => e.type === 'overprint');
        const kindsOf = (p) => overprints(p).map(e => e.overprintKind);

        // 1. Variedad: sin repetir composición ni esquema en páginas consecutivas
        const consecutive = list.filter((p, i) => i > 0 && p.variantId && p.variantId === list[i - 1].variantId).length;
        const sigRepeats = list.filter((p, i) => i > 0 && p.signature && p.signature === list[i - 1].signature).length;
        add('variety', 'Sin composiciones repetidas seguidas', consecutive === 0 && sigRepeats === 0, consecutive + sigRepeats, consecutive + sigRepeats === 0 ? 'Cada página difiere de la anterior' : `${consecutive} variante(s) y ${sigRepeats} esquema(s) repetidos`, 2);
        const distinct = new Set(list.map(p => p.variantId)).size;
        add('distinct', 'Riqueza compositiva', distinct >= Math.min(n, Math.max(3, Math.round(n * 0.6))), distinct, `${distinct} composiciones distintas en ${n} páginas`);

        // 2. Identidad común: motivo y folio presentes
        const expect = Object.assign({ motif: true, folio: true }, ctx.expect || {});
        const withMotif = list.filter(p => kindsOf(p).includes('shape')).length;
        if (expect.motif) add('motif', 'Motivo geométrico recurrente', withMotif >= Math.ceil(n * (ctx.mode === 'social' ? 0.4 : 0.6)), withMotif, `${withMotif}/${n} páginas llevan el motivo`);
        const folioNeeded = n - 1;
        const withFolio = list.filter((p, i) => i > 0 && kindsOf(p).includes('folio')).length;
        if (expect.folio) add('folio', 'Sistema de folios', withFolio >= Math.ceil(folioNeeded * 0.8), withFolio, `${withFolio}/${folioNeeded} páginas interiores con folio`);
        // folios coherentes: mismo formato
        const folioTexts = list.flatMap((p, i) => (i > 0 ? overprints(p).filter(e => e.overprintKind === 'folio').map(e => e.text) : []));
        const formats = new Set(folioTexts.map(t => String(t).replace(/\d/g, '9')));
        add('folioFormat', 'Folios con un único formato', formats.size <= 1, formats.size, formats.size <= 1 ? 'Formato uniforme' : 'Hay folios con formatos distintos');

        // 3. Color: un solo acento en el lenguaje gráfico
        const accents = new Set(list.flatMap(p => overprints(p).filter(e => ['shape', 'folio', 'rule', 'band'].includes(e.overprintKind)).map(e => (e.color || '').toLowerCase()).filter(Boolean)));
        add('accent', 'Un único color de acento', accents.size <= 1, accents.size, accents.size <= 1 ? 'Paleta gráfica coherente' : `${accents.size} acentos distintos`);

        // 4. Ritmo: variedad de tensión, descansos y densidades
        const tensions = list.map(p => (Number.isFinite(p.tension) ? p.tension : 0.5));
        const range = Math.max(...tensions) - Math.min(...tensions);
        add('tension', 'Curva de tensión con contraste', range >= 0.35, round2(range), `Rango de tensión ${round2(range)}`);
        const restCount = list.filter(p => p.role === 'rest').length;
        add('rest', 'Páginas de descanso', n < 6 || ctx.mode === 'social' || restCount >= (n >= 10 ? 2 : 1), restCount, n < 6 ? 'Publicación corta' : `${restCount} página(s) de descanso visual`);
        let longestSameDensity = 1, run = 1;
        for (let i = 1; i < n; i++) { run = list[i].density && list[i].density === list[i - 1].density ? run + 1 : 1; longestSameDensity = Math.max(longestSameDensity, run); }
        add('densityRun', 'Densidad alternada', longestSameDensity <= 3, longestSameDensity, `Racha máxima de la misma densidad: ${longestSameDensity}`);

        // 5. Puentes entre páginas
        if (mode === 'magazine' && n >= 6) {
            const bridged = new Set(list.flatMap(p => overprints(p).filter(e => e.bridge).map(e => e.bridge)));
            add('bridges', 'Puentes que cruzan el lomo', bridged.size >= 1, bridged.size, `${bridged.size} puente(s) de pliego`);
        }
        if (mode === 'social' && ctx.carousel) {
            const seams = (ctx.carousel.seams || []).length;
            add('bridges', 'Fotos puente entre placas', seams >= 1 && seams <= Math.ceil(n / 2), seams, `${seams} costura(s) con foto puente`);
        }

        const totalWeight = checks.reduce((s, c) => s + c.weight, 0);
        const score = Math.round(100 * checks.reduce((s, c) => s + (c.ok ? c.weight : 0), 0) / totalWeight);
        const issues = checks.filter(c => !c.ok).map(c => `${c.label}: ${c.detail}`);
        return { score, checks: checks.map(({ weight, ...rest }) => rest), issues };
    }

    return {
        PAPER_ASPECT,
        BEATS,
        buildNarrativeArc,
        ensureRestPages,
        buildFolioSystem,
        buildMotifPath,
        planSpreadBridges,
        spreadBridgeElements,
        planCarouselBridges,
        carouselZones,
        adaptSlotsToZones,
        buildTransitions,
        planContinuity,
        auditContinuity
    };
});
