// Composition Engine (Layout Architect + Graphic Designer). Puro: sin DOM; se prueba con Node.
//
// Convierte (análisis de contenido + dirección artística + plan de páginas) en los ElementSpec de cada página:
//   · Arquetipos narrativos por rol de página (portada, apertura, reportaje, gran dato, gran cita, manifiesto, descanso, cierre…)
//     con varias variantes compositivas cada uno: mosaico, imagen a sangre con titular encima, tipografía gigante, etc.
//   · Elección determinista de variante: puntúa cada candidata con layoutgen (siete criterios con los pesos de la escuela),
//     premia las etiquetas que la dirección prefiere y penaliza repetir variante, repetir esquema o abusar de una misma.
//   · Lenguaje gráfico: filetes, bandas, folios y un motivo geométrico recurrente (primitivas overprint) que unen las páginas.
//   · Reparto del texto por capacidad (Text Fit): el artículo se reparte entero y en orden entre las cajas de cuerpo según lo que
//     cabe en cada una, y titulares, bajadas y citas se ajustan a su caja, para que no salgan cortados.
// La IA decide el concepto; este módulo ejecuta la composición de forma reproducible (misma semilla ⇒ mismo resultado).
(function (root, factory) {
    const isNode = typeof module === 'object' && module.exports;
    const api = factory(isNode ? require('./layoutgen.js') : root, isNode ? require('./narrative-continuity.js') : root, isNode ? require('./text-fit.js') : root.TextFit);
    if (isNode) module.exports = api;
    else Object.assign(root, api);
})(typeof self !== 'undefined' ? self : globalThis, function (layoutLib, contLib, fitLib) {
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const round2 = (n) => Math.round(n * 100) / 100;

    /** Escala una ranura diseñada sobre base 4×6 a la matriz real (p. ej. 4×8 en Brockmann). */
    function scaleSlot(s, cols, rows) {
        const C = cols || 4;
        const R = rows || 6;
        const r = clamp(Math.round(((s.r - 1) / 6) * R) + 1, 1, R);
        const rEnd = clamp(Math.round(((s.r - 1 + s.rs) / 6) * R), r, R);
        const c = clamp(s.c, 1, C);
        const cs = clamp(s.cs, 1, C - c + 1);
        return { c, cs, r, rs: Math.max(1, rEnd - r + 1) };
    }

    function hashString(str) {
        let h = 2166136261;
        for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
        return h >>> 0;
    }

    function mulberry32(seed) {
        let a = seed >>> 0;
        return function () {
            a = (a + 0x6D2B79F5) >>> 0;
            let t = a;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    // ---- Arquetipos --------------------------------------------------------------------------------------------------
    // Cada variante: { id, tags, slots: { módulo: [c, cs, r, rs] } sobre 4×6, style: { módulo: estilo de bloque } }.
    // Las superposiciones son intencionadas: el texto sobre foto lleva escudo de legibilidad (style.backdrop).
    const V = (id, tags, slots, style = {}, extra = {}) => Object.assign({ id, tags, slots, style }, extra);

    const ARCHETYPES = {
        cover: [
            V('cover_classic', ['grid', 'swiss', 'classic'], { masthead: [1, 4, 1, 1], headline: [1, 4, 2, 1], heroImg: [1, 3, 3, 3], deck: [4, 1, 3, 2], colophon: [4, 1, 5, 2] }),
            V('cover_bleed', ['overlay', 'photo', 'bold', 'cultural'], { heroImg: [1, 4, 1, 6], masthead: [1, 4, 1, 1], headline: [1, 4, 4, 2], deck: [1, 3, 6, 1] }, { masthead: { backdrop: 'scrim' }, headline: { backdrop: 'gradient' }, deck: { backdrop: 'gradient' } }),
            V('cover_type_giant', ['type', 'giant', 'bold', 'riot'], { masthead: [1, 4, 1, 1], headline: [1, 4, 2, 3], heroImg: [2, 3, 5, 2], deck: [1, 1, 5, 2] }),
            V('cover_split', ['asym', 'photo', 'cultural'], { heroImg: [1, 2, 1, 6], masthead: [3, 2, 1, 1], headline: [3, 2, 2, 3], deck: [3, 2, 5, 1], colophon: [3, 2, 6, 1] })
        ],
        opener: [
            V('opener_classic', ['grid', 'swiss', 'classic'], { masthead: [1, 4, 1, 1], headline: [1, 3, 2, 2], deck: [4, 1, 2, 2], body1: [1, 2, 4, 3], heroImg: [3, 2, 4, 3] }),
            V('opener_wide_image', ['photo', 'editorial'], { heroImg: [1, 4, 1, 3], headline: [1, 3, 4, 1], deck: [4, 1, 4, 2], body1: [1, 3, 5, 2] }, { body1: { columns: 2 } }),
            V('opener_column', ['text', 'editorial', 'asym'], { masthead: [1, 4, 1, 1], headline: [1, 4, 2, 2], body1: [1, 2, 4, 3], quote: [3, 2, 4, 2], secondaryImg: [3, 2, 6, 1] }, { body1: { columns: 1 } })
        ],
        feature: [
            V('feature_image_left', ['grid', 'classic', 'editorial'], { masthead: [1, 4, 1, 1], headline: [1, 4, 2, 1], heroImg: [1, 2, 3, 2], body1: [3, 2, 3, 3], colophon: [1, 2, 5, 2] }),
            V('feature_image_right', ['grid', 'classic', 'editorial'], { masthead: [1, 4, 1, 1], headline: [1, 4, 2, 1], heroImg: [3, 2, 3, 2], body1: [1, 2, 3, 3], colophon: [3, 2, 5, 2] }),
            V('feature_two_col_wide', ['grid', 'swiss', 'dense', 'text'], { headline: [1, 3, 1, 2], secondaryImg: [4, 1, 1, 3], body1: [1, 3, 3, 4], quote: [4, 1, 4, 3] }, { body1: { columns: 2 } }),
            V('feature_image_band', ['photo', 'editorial'], { headline: [1, 4, 1, 1], heroImg: [1, 4, 2, 2], body1: [1, 2, 4, 3], quote: [3, 2, 4, 2], colophon: [3, 2, 6, 1] }),
            V('feature_three_col', ['dense', 'text', 'scientific', 'grid'], { masthead: [1, 4, 1, 1], headline: [1, 4, 2, 1], body1: [1, 4, 3, 2], heroImg: [1, 2, 5, 2], deck: [3, 2, 5, 2] }, { body1: { columns: 3 } }),
            V('feature_overlay_pull', ['overlay', 'asym', 'cultural', 'photo'], { heroImg: [1, 4, 1, 4], headline: [2, 3, 3, 2], body1: [1, 2, 5, 2], quote: [3, 2, 5, 2] }, { headline: { backdrop: 'frosted' } })
        ],
        photo_essay: [
            V('essay_hero_stack', ['photo', 'editorial', 'classic'], { heroImg: [1, 4, 1, 4], headline: [1, 2, 5, 2], body1: [3, 2, 5, 2] }),
            V('essay_mosaic', ['photo', 'asym', 'cultural'], { heroImg: [1, 3, 1, 4], secondaryImg: [4, 1, 1, 2], headline: [4, 1, 3, 2], body1: [1, 3, 5, 2] }, { body1: { columns: 2 } }),
            V('essay_full_overlay', ['overlay', 'photo', 'bold'], { heroImg: [1, 4, 1, 6], headline: [1, 3, 5, 2], secondaryImg: [4, 1, 2, 2] }, { headline: { backdrop: 'frosted' } })
        ],
        data_spread: [
            V('data_classic', ['data', 'grid', 'scientific', 'dense'], { masthead: [1, 4, 1, 1], kpiStrip: [1, 4, 2, 1], chartPrimary: [1, 2, 3, 3], dataTimeline: [3, 2, 3, 3], colophon: [1, 4, 6, 1] }, {}, { dataLayout: 'classic' }),
            V('data_chart_hero', ['data', 'bold', 'scientific'], { kpiStrip: [1, 4, 1, 1], chartPrimary: [1, 4, 2, 3], dataTimeline: [1, 4, 5, 2] }, {}, { dataLayout: 'hero' }),
            V('data_split', ['data', 'asym', 'editorial'], { headline: [1, 2, 1, 2], deck: [1, 2, 3, 2], chartPrimary: [3, 2, 1, 3], kpiStrip: [1, 4, 5, 1], colophon: [1, 4, 6, 1] }, {}, { dataLayout: 'split' })
        ],
        quote_feature: [
            V('quote_side_photo', ['editorial', 'classic', 'photo'], { masthead: [1, 4, 1, 1], quote: [1, 3, 2, 4], secondaryImg: [4, 1, 2, 4], colophon: [1, 4, 6, 1] }),
            V('quote_giant', ['type', 'giant', 'bold'], { quote: [1, 4, 1, 5], colophon: [1, 4, 6, 1] }),
            V('quote_over_image', ['overlay', 'photo', 'bold', 'cultural'], { heroImg: [1, 4, 1, 6], quote: [1, 3, 2, 3], colophon: [1, 4, 6, 1] }, { quote: { backdrop: 'scrim' }, colophon: { backdrop: 'scrim' } })
        ],
        manifesto: [
            V('manifesto_stack', ['type', 'bold', 'riot'], { masthead: [1, 4, 1, 1], headline: [1, 4, 2, 3], quote: [1, 2, 5, 2], body1: [3, 2, 5, 2] }),
            V('manifesto_wall', ['type', 'giant', 'riot'], { headline: [1, 4, 1, 4], body1: [1, 2, 5, 2], deck: [3, 2, 5, 2] }, { body1: { columns: 1 } }),
            V('manifesto_split', ['type', 'giant', 'asym'], { headline: [1, 3, 1, 6], body1: [4, 1, 1, 6] }, { body1: { columns: 1 } })
        ],
        rest: [
            V('rest_quote', ['airy', 'editorial', 'classic'], { quote: [2, 2, 2, 3], colophon: [1, 4, 6, 1] }),
            V('rest_image', ['airy', 'photo', 'asym'], { heroImg: [2, 2, 2, 3], colophon: [1, 4, 6, 1] }),
            V('rest_line', ['airy', 'type', 'swiss'], { deck: [2, 2, 3, 2], colophon: [1, 4, 6, 1] })
        ],
        closing: [
            V('closing_classic', ['grid', 'classic'], { masthead: [1, 4, 1, 1], headline: [1, 2, 2, 2], body1: [3, 2, 2, 3], quote: [1, 2, 4, 2], colophon: [1, 4, 6, 1] }),
            V('closing_minimal', ['airy', 'swiss', 'type'], { headline: [1, 3, 1, 2], body1: [1, 3, 3, 2], colophon: [1, 4, 6, 1] })
        ],
        back: [
            V('back_classic', ['grid', 'classic'], { masthead: [1, 4, 1, 1], headline: [1, 2, 2, 2], body1: [3, 2, 2, 3], quote: [1, 2, 4, 2], colophon: [1, 4, 6, 1] }),
            V('back_minimal', ['airy', 'swiss', 'type'], { headline: [1, 3, 1, 2], body1: [1, 3, 3, 2], colophon: [1, 4, 6, 1] })
        ]
    };
    ARCHETYPES.editorial_mix = ARCHETYPES.feature;
    ARCHETYPES.toc = ARCHETYPES.closing;

    const ISSUE_BY_ROLE = {
        cover: null, opener: 'APERTURA', data_spread: 'SÍNTESIS DE DATOS', quote_feature: 'VOZ DESTACADA', manifesto: 'MANIFIESTO',
        photo_essay: 'ENSAYO VISUAL', rest: 'PAUSA', closing: 'CIERRE', back: 'CONTRAPORTADA'
    };

    // ---- Curva de tensión narrativa y densidad -----------------------------------------------------------------------
    /** Intensidad (0–1) de cada página: sube hacia el clímax (≈ 2/3 del recorrido), baja en los descansos y cierra serena. */
    function tensionCurve(plan) {
        const n = plan.length;
        return plan.map((entry, i) => {
            const t = n <= 1 ? 1 : i / (n - 1);
            let v = 0.35 + 0.6 * Math.sin(Math.PI * Math.min(1, t / 0.85) * 0.92);
            if (entry.role === 'rest') v = Math.min(v, 0.22);
            if (entry.role === 'cover') v = Math.max(v, 0.8);
            if (entry.role === 'data_spread' || entry.role === 'manifesto') v = Math.max(v, 0.7);
            if (entry.role === 'back') v = Math.min(v, 0.3);
            return round2(clamp(v, 0.1, 1));
        });
    }

    function densityFor(tension, baseDensity, role) {
        if (role === 'rest') return 'airy';
        if (tension >= 0.85) return baseDensity === 'airy' ? 'balanced' : 'monumental';
        if (tension >= 0.6) return baseDensity === 'airy' ? 'balanced' : (baseDensity === 'monumental' ? 'dense' : baseDensity);
        if (tension >= 0.35) return baseDensity === 'monumental' ? 'balanced' : baseDensity;
        return 'airy';
    }

    // ---- Contenido de cada módulo ------------------------------------------------------------------------------------
    function contentFactory(analysis, proposal, pageIdx, total, role) {
        const a = analysis;
        const folio = `PÁG. ${String(pageIdx + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;
        // Cabecera corrida: se corta en palabra entera, nunca a mitad («…EN EL ESTUDI»).
        const pubFull = String(a.topic || a.title || 'ATELIER').toUpperCase();
        let pub = pubFull.length <= 26 ? pubFull : (pubFull.slice(0, 26).replace(/\s+\S*$/, '') || pubFull.slice(0, 26));
        if (pub.length < pubFull.length) pub = pub.replace(/(?:\s+(?:LA|LAS|EL|LOS|UN|UNA|DE|DEL|EN|A|Y|O|QUE|CON|POR|PARA|AL|SU|SUS))+$/, '') || pub;
        const sections = Array.isArray(a.sections) ? a.sections : [];
        const quotes = Array.isArray(a.quotes) ? a.quotes : [];
        const quoteObj = quotes.length ? quotes[pageIdx % quotes.length] : { text: `«${String(a.subtitle || a.title || '').slice(0, 120)}»`, author: 'DIRECCIÓN EDITORIAL' };
        let bodyTxt;
        if (sections.length) {
            const take = [];
            for (let k = 0; k < Math.min(2, sections.length); k++) take.push(sections[(pageIdx + k) % sections.length]);
            bodyTxt = take.join(' ');
        } else bodyTxt = a.rawText || `Desarrollo editorial de la página ${pageIdx + 1} centrado en ${a.topic || a.title}.`;
        const headlineTxt = pageIdx === 0
            ? String(a.title || '').toUpperCase().slice(0, 68)
            : ((sections[pageIdx - 1] && sections[pageIdx - 1].split(/[.!?]/)[0].slice(0, 56).toUpperCase())
                || `${String(a.topic || 'EDICIÓN').toUpperCase().slice(0, 32)} · ${String(pageIdx + 1).padStart(2, '0')}`);
        // Si el texto declara sus fuentes («Fuente: …»), el colofón las muestra en vez de texto de relleno del concepto.
        const srcLine = a.cleanup && Array.isArray(a.cleanup.sources) && a.cleanup.sources.length ? a.cleanup.sources.slice(0, 3) : null;
        const photoTags = (a.photoKeywords || []).slice(0, 4);
        const metrics = Array.isArray(a.metrics) ? a.metrics : [];
        const comparisons = Array.isArray(a.comparisons) ? a.comparisons : [];
        const timeline = Array.isArray(a.timeline) ? a.timeline : [];
        const kpis = metrics.length
            ? metrics.slice(0, 3)
            : [{ value: String(total), label: 'Páginas', delta: 'PLAN' }, { value: String(a.wordCount || 120), label: 'Palabras', delta: 'TEXTO' }, { value: `${(proposal.palette && proposal.palette.wcagRatio) || 7}:1`, label: 'Contraste', delta: 'WCAG' }];
        // Sin comparativas propias, las cifras clave del texto hacen de serie (mejor que un gráfico de relleno sin datos reales).
        const metricSeries = metrics.map(m => ({ label: String(m.label || '').slice(0, 28), value: parseFloat(String(m.value).replace(/[^\d,.-]/g, '').replace(',', '.')) })).filter(s => Number.isFinite(s.value) && s.label && !/^dato clave$/i.test(s.label));
        const metricsAsSeries = comparisons.length < 2 && metricSeries.length >= 2 && metrics.every(m => /%\s*$/.test(String(m.value)));
        const series = comparisons.length >= 2
            ? comparisons.slice(0, 6).map((c, ci) => ({ label: c.label, value: c.value, highlight: ci === 0 }))
            : metricsAsSeries
                ? metricSeries.slice(0, 5).map((s, ci) => Object.assign(s, { highlight: ci === 0 }))
            : [{ label: 'Datos', value: Math.max(20, Math.round((a.dataRichness || 0) * 100)) }, { label: 'Citas', value: Math.max(15, Math.round((a.quoteRichness || 0) * 100)) }, { label: 'Visual', value: Math.max(25, Math.round((a.visualRichness || 0) * 100)), highlight: true }];
        const issue = ISSUE_BY_ROLE[role] === undefined ? `SECCIÓN 0${pageIdx + 1}` : (ISSUE_BY_ROLE[role] || String(proposal.name || '').toUpperCase());
        return {
            masthead: () => ({ pub, issue, date: role === 'cover' ? 'EDICIÓN ESPECIAL' : '', meta: folio }),
            headline: () => ({ text: role === 'back' ? 'COLOFÓN & ARCHIVO' : (role === 'closing' ? 'CONCLUSIÓN' : headlineTxt) }),
            deck: () => ({ kicker: role === 'opener' ? 'TESIS' : (() => { const k = String(proposal.editorialStyle || 'EDITORIAL').toUpperCase(); return k.length <= 26 ? k : (k.slice(0, 26).replace(/[\s(&,-]+\S*$/, '') || k.slice(0, 26)); })(), text: a.subtitle || a.objective || headlineTxt }),
            heroImg: () => ({ caption: role === 'photo_essay' ? `ENSAYO VISUAL — ${photoTags.join(' · ') || a.topic}` : `FIG. ${String(pageIdx + 1).padStart(2, '0')} — ${photoTags.slice(0, 3).join(', ') || a.topic}` }),
            secondaryImg: () => ({ caption: `FIG. ${String(pageIdx + 1).padStart(2, '0')}` }),
            body1: () => ({ text: bodyTxt }),
            quote: () => quoteObj,
            colophon: () => srcLine ? ({ title: srcLine.length > 1 ? 'FUENTES' : 'FUENTE', text: srcLine.join(' · ') }) : ({
                title: role === 'cover' ? 'DIRECCIÓN' : (role === 'back' ? 'ATELIER MODULAR · DIRECCIÓN DE ARTE' : (role === 'data_spread' ? 'FUENTE & METODOLOGÍA' : (role === 'rest' ? 'DESCANSO VISUAL' : 'NOTA'))),
                text: role === 'cover' ? (proposal.communicativeIntent || '') : (role === 'data_spread' ? `Concepto ${proposal.name} · ${a.objective}` : `${proposal.name} · ${folio}`)
            }),
            kpiStrip: () => ({ title: 'MÉTRICAS CLAVE', items: kpis }),
            chartPrimary: () => ({ chartType: series.length > 4 ? 'lollipop' : 'bars', title: 'Comparativa principal', unit: (comparisons[0] && comparisons[0].unit) || '%', series, note: comparisons.length >= 2 || metricsAsSeries ? 'Extraído del contenido analizado.' : 'Balance editorial del contenido analizado.' }),
            dataTimeline: () => ({ title: 'CRONOLOGÍA', steps: timeline.slice(0, 4) }),
            hasTimeline: timeline.length >= 2
        };
    }

    // ---- Elección de variante ----------------------------------------------------------------------------------------
    function slotsOfVariant(variant, cols, rows, hasTimeline) {
        const slots = {};
        Object.keys(variant.slots).forEach(k => {
            if (k === 'dataTimeline' && !hasTimeline) return;
            slots[k] = scaleSlot({ c: variant.slots[k][0], cs: variant.slots[k][1], r: variant.slots[k][2], rs: variant.slots[k][3] }, cols, rows);
        });
        // Sin cronología, el gráfico principal ocupa el ancho que habría compartido con ella.
        if (variant.dataLayout === 'classic' && !hasTimeline && slots.chartPrimary) slots.chartPrimary = scaleSlot({ c: 1, cs: 4, r: 3, rs: 3 }, cols, rows);
        if (variant.dataLayout === 'hero' && !hasTimeline && slots.chartPrimary) {
            slots.chartPrimary = scaleSlot({ c: 1, cs: 4, r: 2, rs: 5 }, cols, rows);
        }
        return slots;
    }

    /** Esquema grueso de una composición (cuadrante de la foto y del titular): sirve para no repetir páginas casi iguales. */
    function layoutSignature(slots, cols, rows) {
        const quad = (s) => s ? `${s.c + (s.cs - 1) / 2 <= (cols + 1) / 2 ? 'L' : 'R'}${s.r + (s.rs - 1) / 2 <= (rows + 1) / 2 ? 'T' : 'B'}` : '-';
        const wide = (s) => (s && s.cs >= cols ? 'W' : 'n');
        return `${quad(slots.heroImg)}${wide(slots.heroImg)}|${quad(slots.headline)}${wide(slots.headline)}|${quad(slots.body1)}`;
    }

    // Variantes cuya foto principal está pensada para ir a sangre.
    const BLEED_VARIANTS = ['cover_bleed', 'essay_full_overlay', 'quote_over_image'];

    function pickVariant(role, ctx) {
        const list = ARCHETYPES[role] || ARCHETYPES.feature;
        const { cols, rows, profile, history, rng, hasTimeline, tension, wantsPhoto } = ctx;
        const grid = { colW: 120, fieldH: 100, gap: 10 };
        let best = null;
        list.forEach(variant => {
            const slots = slotsOfVariant(variant, cols, rows, hasTimeline);
            // Un titular, una bajada o una cita en una caja más estrecha de lo que admite su texto saldría cortado.
            let tooNarrow = 0;
            if (fitLib && ctx.ds) ['headline', 'deck', 'quote'].forEach(t => { if (slots[t] && fitLib.capacity(t, slots[t], ctx.ds) === 0) tooNarrow++; });
            const base = layoutLib && layoutLib.scoreLayout ? layoutLib.scoreLayout(slots, cols, rows, grid, profile.criteria).score : 60;
            const sig = layoutSignature(slots, cols, rows);
            let score = base - 160 * tooNarrow; // casi una exclusión: solo se elige una caja estrecha si ninguna variante sirve
            variant.tags.forEach(t => {
                if (profile.preferTags.includes(t)) score += 9;
                if (profile.avoidTags.includes(t)) score -= 12;
            });
            const last = history[history.length - 1];
            if (last && last.variantId === variant.id) score -= 120;
            if (last && last.signature === sig) score -= 60;
            const prev2 = history[history.length - 2];
            if (prev2 && prev2.signature === sig) score -= 10;
            score -= 9 * history.filter(h => h.variantId === variant.id).length;
            // Páginas de mucha tensión piden composiciones audaces; las de poca, aireadas.
            if (tension >= 0.75 && (variant.tags.includes('bold') || variant.tags.includes('giant') || variant.tags.includes('overlay'))) score += 6;
            if (tension <= 0.3 && variant.tags.includes('airy')) score += 10;
            if (wantsPhoto === false && variant.slots.heroImg) score -= 6;
            score += rng() * 11; // variación reproducible entre candidatas de calidad parecida
            if (!best || score > best.score) best = { variant, score, slots, signature: sig };
        });
        return best;
    }

    // ---- Lenguaje gráfico: primitivas overprint --------------------------------------------------------------------
    function graphicElements(role, pageIdx, total, tension, variant, proposal, slots) {
        const out = [];
        const decor = (d) => Array.isArray(proposal.decorativeResources) && proposal.decorativeResources.includes(d);
        const accent = proposal.palette && proposal.palette.accentColor;
        const folio = `PÁG. ${String(pageIdx + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;
        const overPhoto = variant.tags.includes('overlay');
        const t = total <= 1 ? 0.5 : pageIdx / (total - 1);

        if (decor('rules') && role !== 'rest' && !overPhoto) {
            out.push({ type: 'overprint', overprintKind: 'rule', position: { x: 0.5, y: slots.masthead ? 0.145 : 0.06 }, size: { w: 0.9, h: 0.0012 }, layer: 'front', color: accent, opacity: 0.9 });
        }
        // Folios, motivo recurrente y puentes de pliego los gestiona el Narrative Continuity Engine (Fase 5).
        if (decor('registration') && (role === 'cover' || role === 'manifesto' || role === 'back')) {
            out.push({ type: 'overprint', overprintKind: 'target', position: { x: 0.9, y: 0.08 }, scale: 0.72, rot: 0, text: `REG // ${String(pageIdx + 1).padStart(2, '0')}`, color: accent });
        }
        if (decor('stickers') && role === 'cover') {
            out.push({ type: 'overprint', overprintKind: 'sticker', position: { x: 0.84, y: 0.86 }, scale: 0.85, rot: 8, text: String(proposal.name || '').toUpperCase().slice(0, 16), color: accent });
        } else if (decor('folios') && role === 'rest') {
            out.push({ type: 'overprint', overprintKind: 'serial', position: { x: 0.82, y: 0.86 }, scale: 0.8, rot: 0, text: folio, color: accent });
        }
        if (decor('tape') && (role === 'photo_essay' || role === 'feature') && slots.heroImg) {
            out.push({ type: 'overprint', overprintKind: 'tape', position: { x: 0.2, y: 0.24 }, scale: 1, rot: -8, color: accent });
        }
        return out;
    }

    // ---- Reparto del texto por capacidad (Text Fit) ------------------------------------------------------------------
    /**
     * Ajusta el texto de cada caja a lo que cabe. El cuerpo se reparte entero, en orden y sin repetir, entre todas las páginas;
     * titular, bajada, cita y colofón se acortan a su caja (por frases o palabras) o se cambian por una cita que quepa.
     * Devuelve { total, placed, leftover, perPage, trimmed } y modifica `content` de los elementos.
     */
    function flowTextToBoxes(pages, analysis, ds) {
        const find = (pg, type) => pg.elements.find(e => e.type === type && e.slot);
        // 0. Un titular, una bajada o una cita en una caja demasiado estrecha para su texto (p. ej. una columna de un fanzine A7)
        //    se ensancha hacia una celda libre; sin hueco, se deja y lo resuelve la medición real.
        let widened = 0;
        pages.forEach(pg => ['headline', 'deck', 'quote'].forEach(type => {
            const el = find(pg, type);
            if (!el || !el.content) return;
            for (let n = 0; n < 2 && fitLib.capacity(type, el.slot, ds) === 0; n++) {
                const others = pg.elements.filter(e => e !== el && e.slot).map(e => e.slot);
                const cand = fitLib.widerSlotCandidates(el.slot, others, ds.cols, ds.rows).find(c => c.side === 'e' || c.side === 'w');
                if (cand) { el.slot = cand.slot; widened++; continue; }
                // Sin hueco a su altura: se acorta la caja a una fila para ganar ancho hacia el lado libre.
                const s0 = el.slot;
                const free = (t) => t.c >= 1 && t.c + t.cs - 1 <= ds.cols && !others.some(o => t.c < o.c + o.cs && o.c < t.c + t.cs && t.r < o.r + o.rs && o.r < t.r + t.rs);
                const rowsOf = [s0.r, s0.r + s0.rs - 1];
                const flat = [].concat(...rowsOf.map(r => [{ c: s0.c - 1, cs: s0.cs + 1, r, rs: 1 }, { c: s0.c, cs: s0.cs + 1, r, rs: 1 }])).find(free);
                if (!flat || s0.rs < 2) break;
                el.slot = flat;
                widened++;
            }
        }));
        // 1. Cuerpo: reparto del artículo entre las cajas de cuerpo.
        const bodyEls = pages.map(pg => find(pg, 'body1'));
        const caps = bodyEls.map(el => (el ? fitLib.capacity('body1', el.slot, ds) : 0));
        const sections = Array.isArray(analysis.sections) && analysis.sections.length ? analysis.sections : (analysis.rawText ? [analysis.rawText] : []);
        let flow = { texts: caps.map(() => ''), leftover: '', total: 0, placed: 0 };
        if (sections.length) flow = fitLib.allocateArticle(sections, caps);
        const perPage = pages.map((pg, i) => ({ page: pg.number, cap: caps[i], used: (flow.texts[i] || '').length }));
        bodyEls.forEach((el, i) => {
            if (!el) return;
            if (sections.length) el.content = Object.assign({}, el.content, { text: flow.texts[i] || '' });
            else el.content = Object.assign({}, el.content, { text: fitLib.trimToSentences(el.content.text || '', caps[i]) });
        });
        // 1b. Antología: cada página se rotula con la nota de la que sale su texto, y la contraportada lista las fuentes.
        const anth = analysis.anthology && Array.isArray(analysis.anthology.items) ? analysis.anthology : null;
        if (anth && anth.items.length) {
            const keysOf = anth.items.map(it => (String(it.text).match(/[^.!?]+[.!?]+/g) || [String(it.text)]).map(s => s.trim()).filter(s => s.length >= 24).map(s => ({ k: s.slice(0, 28), w: s.length })));
            let prev = -1;
            pages.forEach((pg, i) => {
                const text = flow.texts[i] || '';
                let best = -1, bestW = 0;
                anth.items.forEach((it, n) => {
                    let w = text.includes(it.title) ? 40 : 0;
                    for (const key of keysOf[n]) if (text.includes(key.k)) w += key.w;
                    if (w > bestW) { bestW = w; best = n; }
                });
                if (best < 0) best = prev;
                const it = best >= 0 ? anth.items[best] : null;
                if (pg.role === 'back') {
                    const col = find(pg, 'colophon');
                    if (col) col.content = Object.assign({}, col.content, { title: 'FUENTES', text: anth.credits + (anth.licenses.length ? ' · Licencia: ' + anth.licenses.join(', ') : '') });
                } else if (it && i > 0) {
                    const head = find(pg, 'headline');
                    if (head) head.content = Object.assign({}, head.content, { text: it.title.toUpperCase() });
                    const deck = find(pg, 'deck');
                    if (deck) deck.content = Object.assign({}, deck.content, { kicker: [it.source, it.dateLabel].filter(Boolean).join(' · ').toUpperCase().slice(0, 26), text: it.summary || deck.content.text });
                }
                if (best >= 0) prev = best;
            });
        }
        // 2. Titular, bajada, cita y colofón: caben en su caja.
        let trimmed = 0;
        const quotes = Array.isArray(analysis.quotes) ? analysis.quotes : [];
        pages.forEach((pg, i) => {
            const fit = (type, field, max, opts = {}) => {
                const el = find(pg, type);
                if (!el || !el.content || typeof el.content[field] !== 'string') return;
                const cap = fitLib.capacity(type, el.slot, ds);
                const limit = Math.max(0, Math.floor(cap * (opts.factor || 1)));
                const text = el.content[field];
                if (text.length <= limit) return;
                if (limit < 12) return; // caja demasiado pequeña para estimar: se deja el texto y lo resuelve la medición real
                el.content = Object.assign({}, el.content, { [field]: opts.words ? fitLib.cutAtWord(text, limit) : fitLib.trimToSentences(text, limit) });
                trimmed++;
            };
            fit('headline', 'text', 0, { words: true });
            fit('deck', 'text', 0);
            fit('colophon', 'text', 0);
            const qEl = find(pg, 'quote');
            if (qEl) {
                const qCap = fitLib.capacity('quote', qEl.slot, ds);
                const pick = fitLib.pickFittingText(quotes.length ? quotes : [{ text: qEl.content.text, author: qEl.content.author }], qCap);
                if (pick && qCap >= 12) {
                    qEl.content = Object.assign({}, qEl.content, { text: pick.text, author: pick.item.author || qEl.content.author });
                    if (pick.trimmed) trimmed++;
                }
            }
        });
        return { total: flow.total, placed: flow.placed, leftover: flow.leftover, leftoverChars: flow.leftover.length, perPage, trimmed, widened };
    }

    // ---- API principal -----------------------------------------------------------------------------------------------
    /**
     * Compone todas las páginas. Devuelve { pages: [{ number, role, variantId, signature, tension, density, elements }], report }.
     * opts: { seed, cols, rows } · plan: [{ page, role, intent }]
     */
    function composePublication({ analysis, proposal, plan, seed = null, mode = null, paperFormat = null } = {}) {
        const a = analysis || {};
        const p = proposal || {};
        const requested = Array.isArray(plan) && plan.length ? plan : [{ page: 1, role: 'cover', intent: '' }];
        const total = requested.length;
        const pubMode = mode || a.mode || 'magazine';
        const decorOn = (d) => Array.isArray(p.decorativeResources) && p.decorativeResources.includes(d);
        const accent = (p.palette && p.palette.accentColor) || null;
        // Plan de continuidad narrativa: arco de tensión, folios, motivo, puentes de pliego y de carrusel.
        const cont = contLib && contLib.planContinuity
            ? contLib.planContinuity({ plan: requested, mode: pubMode, paperFormat: paperFormat || a.paperFormat, accent, density: p.density, socialKind: a.socialKind })
            : null;
        const cols = (p.grid && p.grid.cols) || 4;
        const rows = (p.grid && p.grid.rows) || 6;
        const baseProfile = layoutLib && layoutLib.layoutProfileFor ? layoutLib.layoutProfileFor(p.schoolId) : { criteria: null, preferTags: [], avoidTags: [] };
        // Los patrones de referencia (Fase 4) suman sus etiquetas a las de la escuela; lo que una evita y otra prefiere se anula.
        const bias = p.referenceBias || null;
        const profile = Object.assign({}, baseProfile, bias ? {
            preferTags: [...new Set([...(baseProfile.preferTags || []), ...(bias.preferTags || [])])].filter(t => !(bias.avoidTags || []).includes(t)),
            avoidTags: [...new Set([...(baseProfile.avoidTags || []), ...(bias.avoidTags || [])])].filter(t => !(bias.preferTags || []).includes(t) || (baseProfile.avoidTags || []).includes(t))
        } : {});
        const rng = mulberry32(seed !== null && seed !== undefined ? (seed >>> 0) : hashString(`${a.title || ''}|${p.id || ''}|${total}`));
        // El plan de continuidad puede convertir una página intermedia en descanso visual (publicaciones de 6 o más páginas).
        const entries = cont ? cont.plan : requested;
        const tensions = cont ? cont.tensions : tensionCurve(entries);
        const history = [];
        // Retícula y formato reales: con ellos se mide cuánto texto cabe en cada caja.
        const ds = { paperFormat: paperFormat || a.paperFormat || 'a4', cols, rows, margin: p.grid && p.grid.margin, gap: p.grid && p.grid.gap, baselineStep: p.grid && p.grid.baselineStep, gridFamily: p.grid && p.grid.gridFamily };
        const pages = entries.map((entry, idx) => {
            const role = ARCHETYPES[entry.role] ? entry.role : 'feature';
            const content = contentFactory(a, p, idx, total, role);
            const pick = pickVariant(role, { cols, rows, profile, history, rng, hasTimeline: content.hasTimeline, tension: tensions[idx], wantsPhoto: !(a.imageCount === 0), ds });
            const { variant, signature } = pick;
            let slots = pick.slots;
            history.push({ variantId: variant.id, signature });

            // Carrusel continuo: los módulos esquivan la foto puente que ocupa parte de la placa.
            let adaptedToBridge = false;
            const zones = cont && cont.carousel ? cont.carousel.zones[idx] : null;
            if (zones && zones.length && contLib.adaptSlotsToZones) {
                const adapted = contLib.adaptSlotsToZones(slots, zones, cols, rows);
                slots = adapted.slots;
                adaptedToBridge = !!adapted.adapted;
            }

            const elements = Object.keys(slots).map(key => {
                const el = { type: key, slot: slots[key], content: content[key] ? content[key]() : {} };
                if (variant.style[key]) el.style = Object.assign({}, variant.style[key]);
                // Las composiciones a sangre llevan la foto hasta el borde de la hoja, no solo hasta el margen.
                if (key === 'heroImg' && BLEED_VARIANTS.includes(variant.id) && fitLib && fitLib.bleedOverhang) {
                    const bleed = fitLib.bleedOverhang(slots[key], ds);
                    if (bleed) el.overhang = bleed;
                }
                return el;
            });
            const graphics = graphicElements(role, idx, total, tensions[idx], variant, p, slots);
            if (cont) {
                if (decorOn('folios') && cont.folios[idx]) graphics.push(cont.folios[idx]);
                if (decorOn('geometric_blocks') && role !== 'rest') graphics.push(cont.motifs[idx]);
                // Los puentes de pliego se usan salvo en direcciones puramente minimalistas.
                const wantsBridges = (p.decorativeResources || []).some(d => d !== 'minimal');
                if (wantsBridges && cont.spreadElements[idx]) cont.spreadElements[idx].forEach(el => graphics.push(el));
                if (cont.carousel && cont.carousel.seams.includes(idx)) {
                    graphics.push({ type: 'overprint', overprintKind: 'arrow', text: cont.transitions[idx].next, position: { x: 0.8, y: 0.5 }, scale: 0.7, rot: 0, color: accent });
                }
            }
            return {
                number: idx + 1,
                role,
                variantId: variant.id,
                signature,
                tension: tensions[idx],
                beat: cont ? cont.arc[idx].beat : null,
                adaptedToBridge,
                density: cont ? cont.arc[idx].density : densityFor(tensions[idx], p.density || 'balanced', role),
                elements: elements.concat(graphics)
            };
        });
        const textFlow = fitLib ? flowTextToBoxes(pages, a, ds) : null;
        const used = {};
        pages.forEach(pg => { used[pg.variantId] = (used[pg.variantId] || 0) + 1; });
        const consecutiveRepeats = pages.filter((pg, i) => i > 0 && pages[i - 1].variantId === pg.variantId).length;
        const signatureRepeats = pages.filter((pg, i) => i > 0 && pages[i - 1].signature === pg.signature).length;
        const audit = contLib && contLib.auditContinuity
            ? contLib.auditContinuity(pages, { mode: pubMode, carousel: cont && cont.carousel, expect: { motif: decorOn('geometric_blocks'), folio: decorOn('folios') } })
            : null;
        return {
            pages,
            report: { variantsUsed: used, distinctVariants: Object.keys(used).length, consecutiveRepeats, signatureRepeats, tension: tensions, textFlow },
            continuity: cont ? {
                arc: cont.arc,
                spreadBridges: cont.spreadBridges,
                bridgeOverrides: cont.carousel ? cont.carousel.bridgeOverrides : null,
                bridgeSeams: cont.carousel ? cont.carousel.seams : [],
                transitions: cont.transitions,
                audit
            } : null
        };
    }

    return {
        ARCHETYPES,
        scaleSlot,
        tensionCurve,
        layoutSignature,
        composePublication
    };
});
