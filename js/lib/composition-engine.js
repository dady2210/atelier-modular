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
            V('cover_classic', ['grid', 'swiss', 'classic'], { masthead: [1, 4, 1, 1], headline: [1, 4, 2, 1], heroImg: [1, 3, 3, 3], deck: [4, 1, 3, 2], colophon: [4, 1, 5, 2] }, {}, { notPerSlide: true }),
            // En una placa de Redes la figura llega hasta el pie: con una fila libre debajo la portada quedaba coja.
            V('cover_classic_tall', ['grid', 'swiss', 'classic'], { masthead: [1, 4, 1, 1], headline: [1, 4, 2, 1], heroImg: [1, 3, 3, 4], deck: [4, 1, 3, 2], colophon: [4, 1, 5, 2] }, {}, { perSlideOnly: true }),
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
    // Placa única (un post suelto): composiciones verticales pensadas para llenar la hoja, no una portada de revista recortada.
    // `needs` condiciona la variante a que el texto traiga lo que muestra (cita real, cifras), para no rellenar con nada inventado.
    ARCHETYPES.single = [
        V('single_statement', ['type', 'giant', 'bold', 'swiss'], { masthead: [1, 4, 1, 1], headline: [1, 4, 2, 3], deck: [1, 3, 5, 1], colophon: [1, 4, 6, 1] }),
        V('single_hero', ['photo', 'editorial', 'bold'], { heroImg: [1, 4, 1, 3], headline: [1, 4, 4, 2], deck: [1, 3, 6, 1] }),
        V('single_quote', ['type', 'editorial', 'classic'], { masthead: [1, 4, 1, 1], quote: [1, 4, 2, 4], colophon: [1, 4, 6, 1] }, {}, { needs: 'quote' }),
        V('single_text', ['type', 'editorial', 'swiss'], { masthead: [1, 4, 1, 1], headline: [1, 4, 2, 2], body1: [1, 4, 4, 2], colophon: [1, 4, 6, 1] }, {}, { needs: 'body' }),
        V('single_hero_text', ['photo', 'editorial'], { heroImg: [1, 4, 1, 3], headline: [1, 4, 4, 1], body1: [1, 4, 5, 2] }, {}, { needs: 'body' }),
        V('single_figures', ['data', 'grid', 'bold'], { headline: [1, 4, 1, 2], deck: [1, 4, 3, 1], kpiStrip: [1, 4, 4, 1], chartPrimary: [1, 4, 5, 2] }, {}, { needs: 'figures' })
    ];
    // «Una idea por placa» con cuerpo corto: titular grande y una o dos líneas de texto pegadas al pie, sin cabecera ni colofón de relleno.
    // Solo entran cuando el cuerpo de esa placa es breve (maxBody): con más texto se usan las composiciones normales de su papel.
    ARCHETYPES.slide_short = [
        V('slide_hero_short', ['photo', 'editorial', 'bold'], { heroImg: [1, 4, 1, 3], headline: [1, 4, 4, 2], body1: [1, 4, 6, 1] }, {}, { maxBody: 130, minHead: 18 }),
        // Titular de una línea: la figura ocupa casi toda la placa y el titular queda justo debajo.
        V('slide_poster_short', ['photo', 'bold', 'swiss'], { heroImg: [1, 4, 1, 4], headline: [1, 4, 5, 1], body1: [1, 4, 6, 1] }, {}, { maxBody: 130, maxHead: 17 }),
        V('slide_split_short', ['type', 'editorial', 'swiss'], { heroImg: [1, 4, 1, 2], headline: [1, 4, 3, 3], body1: [1, 4, 6, 1] }, {}, { maxBody: 130, minHead: 36 }),
        // Titular de 4+ líneas (≈56 caracteres): ocupa tres filas y la figura llena el resto; con menos texto quedaría un hueco en medio.
        V('slide_type_short', ['type', 'giant', 'bold'], { headline: [1, 4, 1, 3], heroImg: [1, 4, 4, 2], body1: [1, 4, 6, 1] }, {}, { maxBody: 130, minHead: 56 }),
        V('slide_cta_short', ['type', 'giant', 'bold'], { headline: [1, 4, 1, 3], heroImg: [1, 4, 4, 2], colophon: [1, 4, 6, 1] }, {}, { maxBody: 0, minHead: 56, last: true }),
        V('slide_cta_band', ['photo', 'editorial', 'swiss'], { headline: [1, 4, 1, 2], heroImg: [1, 4, 3, 3], colophon: [1, 4, 6, 1] }, {}, { maxBody: 0, last: true }),
        V('slide_band_short', ['photo', 'editorial', 'swiss'], { headline: [1, 4, 1, 2], heroImg: [1, 4, 3, 3], body1: [1, 4, 6, 1] }, {}, { maxBody: 130, minHead: 18 })
    ];
    // «Visual primero» (analysis.visual): la imagen llena la placa y el titular son pocas palabras encima; el cuerpo no va en la placa
    // (va a la leyenda del post). Cada composición lleva su escudo (degradado o velo) para que el texto se lea sobre cualquier imagen.
    ARCHETYPES.slide_visual = [
        // El titular va siempre abajo, sobre un degradado suave (sin cajas ni velos con borde duro que tapen las letras de la imagen).
        V('vis_cover', ['overlay', 'photo', 'bold'], { heroImg: [1, 4, 1, 6], headline: [1, 4, 4, 3] }, { headline: { backdrop: 'gradient', backdropOpacity: 0.95 } }, { visualCover: true }),
        // Portada con titular en banda (analysis.visualCoverBand): para capturas de pantalla y marcos, donde un titular encima taparía la interfaz.
        V('vis_cover_band', ['photo', 'editorial', 'swiss'], { heroImg: [1, 4, 1, 4], headline: [1, 4, 5, 2] }, {}, { visualCover: true, coverBand: true, minHead: 35 }),
        // Titular corto: una sola fila de banda (en dos filas quedaba aire muerto bajo la imagen).
        V('vis_cover_band_low', ['photo', 'editorial', 'swiss'], { heroImg: [1, 4, 1, 5], headline: [1, 4, 6, 1] }, {}, { visualCover: true, coverBand: true, maxHead: 34 }),
        V('vis_bottom', ['overlay', 'photo', 'bold'], { heroImg: [1, 4, 1, 6], headline: [1, 4, 5, 2] }, { headline: { backdrop: 'gradient' } }),
        // Con el titular en una banda propia la imagen (lettering, retrato…) queda entera y sin texto encima: es la composición por defecto.
        V('vis_band', ['photo', 'editorial', 'swiss'], { heroImg: [1, 4, 1, 5], headline: [1, 4, 6, 1] }, {}, { maxHead: 34 }),
        V('vis_band_top', ['photo', 'editorial', 'swiss'], { heroImg: [1, 4, 2, 5], headline: [1, 4, 1, 1] }, {}, { maxHead: 34 })
        // Sin variante propia para el cierre: un colofón apilado dejaba un corte entre degradados y una banda de dos filas, aire muerto.
        // La última placa usa las bandas como las demás; la firma de la marca va en la leyenda del post.
    ];
    ARCHETYPES.editorial_mix = ARCHETYPES.feature;
    ARCHETYPES.toc = ARCHETYPES.closing;

    const ISSUE_BY_ROLE = {
        cover: null, opener: 'APERTURA', data_spread: 'SÍNTESIS DE DATOS', quote_feature: 'VOZ DESTACADA', manifesto: 'MANIFIESTO',
        photo_essay: 'ENSAYO VISUAL', rest: 'PAUSA', closing: 'CIERRE', back: 'CONTRAPORTADA', single: null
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

    /** «Una idea por placa»: la primera frase de la sección hace de titular y el resto, de cuerpo. */
    function perSlideParts(section) {
        const sec = String(section || '').replace(/\s+/g, ' ').trim();
        const sents = fitLib && fitLib.splitSentences ? fitLib.splitSentences(sec) : (sec.match(/[^.!?]+[.!?]+/g) || [sec]);
        const first = String(sents[0] || sec).trim();
        if (first.length <= 80) return { head: first.replace(/[.:]+$/, ''), body: sents.slice(1).join(' ').trim() };
        return { head: wholeWords(first, 56), body: sec };
    }
    /** Secciones de cuerpo: todas menos las que ya son titular o bajada. */
    function bodySectionsOf(a) {
        const n = (x) => String(x || '').replace(/\s+/g, ' ').trim();
        const shown = new Set([n(a.title), n(a.subtitle)].filter(Boolean));
        return (Array.isArray(a.sections) ? a.sections : []).filter(x => !shown.has(n(x)));
    }

    const TEXT_SLOTS = ['masthead', 'headline', 'deck', 'body1', 'quote', 'colophon', 'kpiStrip', 'chartPrimary', 'dataTimeline'];
    /**
     * El motivo geométrico es decoración: no puede tapar ni cruzar texto. Si choca con alguna caja con texto, se prueba el borde
     * contrario de la hoja y, si tampoco queda libre, esa página va sin motivo.
     */
    function clearOfText(motif, slots, cols, rows) {
        if (!motif || !motif.position || !motif.size) return motif;
        const hits = (m) => {
            const x0 = m.position.x - m.size.w / 2, x1 = m.position.x + m.size.w / 2, y0 = m.position.y - m.size.h / 2, y1 = m.position.y + m.size.h / 2;
            return TEXT_SLOTS.some(k => {
                const sl = slots[k];
                if (!sl) return false;
                const sx0 = (sl.c - 1) / cols, sx1 = (sl.c - 1 + sl.cs) / cols, sy0 = (sl.r - 1) / rows, sy1 = (sl.r - 1 + sl.rs) / rows;
                return x0 < sx1 && sx0 < x1 && y0 < sy1 && sy0 < y1;
            });
        };
        if (!hits(motif)) return motif;
        const flipped = Object.assign({}, motif, { position: { x: motif.position.x, y: 1 - motif.position.y } });
        return hits(flipped) ? null : flipped;
    }

    /** Recorta un titular en palabra entera (nunca «…CON U») y sin colas colgantes como «PARA» o «:». */
    function wholeWords(text, max) {
        let t = String(text || '').trim();
        if (t.length > max) t = t.slice(0, max).replace(/\s+\S*$/, '') || t.slice(0, max);
        return t.replace(/(?:[\s:,;–-]+(?:la|las|el|los|un|una|de|del|en|a|y|o|que|con|por|para|al|su|sus))+$/i, '').replace(/[\s:,;–-]+$/, '');
    }

    // ---- Contenido de cada módulo ------------------------------------------------------------------------------------
    function contentFactory(analysis, proposal, pageIdx, total, role) {
        const a = analysis;
        // En Redes la propia placa ya lleva «03 / 06» y «SIGUE 04/06»: un tercer folio dentro del módulo sería numeración doble.
        const isSoc = a.mode === 'social' || !!a.socialKind;
        const folio = isSoc ? '' : `PÁG. ${String(pageIdx + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;
        // Cabecera corrida: se corta en palabra entera, nunca a mitad («…EN EL ESTUDI»).
        const pubFull = String(a.topic || a.title || 'ATELIER').toUpperCase();
        let pub = pubFull.length <= 26 ? pubFull : (pubFull.slice(0, 26).replace(/\s+\S*$/, '') || pubFull.slice(0, 26));
        if (pub.length < pubFull.length) pub = pub.replace(/(?:\s+(?:LA|LAS|EL|LOS|UN|UNA|DE|DEL|EN|A|Y|O|QUE|CON|POR|PARA|AL|SU|SUS))+$/, '') || pub;
        const sections = Array.isArray(a.sections) ? a.sections : [];
        const quotes = Array.isArray(a.quotes) ? a.quotes : [];
        // Sin citas reales no se inventa una autoría: se destaca una frase del propio texto (cita de apoyo) y se deja sin firma.
        const pullSentences = [String(a.subtitle || '')].concat(...sections.map(s => String(s).match(/[^.!?]+[.!?]+/g) || [])).map(s => s.trim()).filter(s => s.length >= 30 && s.length <= 130);
        const pullText = pullSentences.length ? pullSentences[pageIdx % pullSentences.length] : String(a.subtitle || a.title || '').slice(0, 120);
        const quoteObj = quotes.length ? quotes[pageIdx % quotes.length] : { text: `«${pullText.replace(/^[«"]|[»"]$/g, '')}»`, author: '' };
        let bodyTxt;
        if (sections.length) {
            const take = [];
            for (let k = 0; k < Math.min(2, sections.length); k++) take.push(sections[(pageIdx + k) % sections.length]);
            bodyTxt = take.join(' ');
        } else bodyTxt = a.rawText || `Desarrollo editorial de la página ${pageIdx + 1} centrado en ${a.topic || a.title}.`;
        // La bajada ya se muestra como tal: los titulares interiores salen de las secciones que no la repiten.
        const subKey = String(a.subtitle || '').replace(/\s+/g, ' ').trim();
        const headSections = subKey ? sections.filter(s => !String(s).replace(/\s+/g, ' ').trim().startsWith(subKey)) : sections;
        const slideSec = a.perSlide && pageIdx >= 1 ? bodySectionsOf(a)[pageIdx - 1] : null;
        const slideParts = slideSec ? perSlideParts(slideSec) : null;
        // Visual primero: el titular son pocas palabras (cabe grande sobre la imagen).
        const headlineTxt = slideParts ? (a.visual ? wholeWords(slideParts.head, 40) : slideParts.head).toUpperCase() : pageIdx === 0
            ? String(a.title || '').toUpperCase().slice(0, 68)
            : ((headSections[pageIdx - 1] && wholeWords(headSections[pageIdx - 1].split(/[.!?]/)[0], 44).toUpperCase())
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
            masthead: () => ({ pub, issue: isSoc && role === 'cover' ? '' : issue, date: role === 'cover' && !isSoc ? 'EDICIÓN ESPECIAL' : '', meta: folio }),
            headline: () => ({ text: slideParts ? headlineTxt : (role === 'back' ? 'COLOFÓN & ARCHIVO' : (role === 'closing' ? 'CONCLUSIÓN' : headlineTxt)) }),
            deck: () => ({ kicker: isSoc ? '' : role === 'opener' ? 'TESIS' : (() => { const k = String(proposal.editorialStyle || 'EDITORIAL').toUpperCase(); return k.length <= 26 ? k : (k.slice(0, 26).replace(/[\s(&,-]+\S*$/, '') || k.slice(0, 26)); })(), text: a.subtitle || a.objective || headlineTxt }),
            heroImg: () => ({ caption: role === 'photo_essay' ? `ENSAYO VISUAL — ${photoTags.join(' · ') || a.topic}` : `FIG. ${String(pageIdx + 1).padStart(2, '0')} — ${photoTags.slice(0, 3).join(', ') || a.topic}` }),
            secondaryImg: () => ({ caption: `FIG. ${String(pageIdx + 1).padStart(2, '0')}` }),
            body1: () => ({ text: slideParts ? slideParts.body : bodyTxt }),
            quote: () => quoteObj,
            colophon: () => srcLine ? ({ title: srcLine.length > 1 ? 'FUENTES' : 'FUENTE', text: srcLine.join(' · ') }) : isSoc ? ({ title: pub, text: '' }) : ({
                title: role === 'cover' ? 'DIRECCIÓN' : (role === 'back' ? 'ATELIER MODULAR · DIRECCIÓN DE ARTE' : (role === 'data_spread' ? 'FUENTE & METODOLOGÍA' : (role === 'rest' ? 'DESCANSO VISUAL' : 'NOTA'))),
                text: role === 'cover' ? (proposal.communicativeIntent || '') : (role === 'data_spread' ? `Concepto ${proposal.name} · ${a.objective}` : (folio ? `${proposal.name} · ${folio}` : String(proposal.name || '')))
            }),
            kpiStrip: () => ({ title: 'MÉTRICAS CLAVE', items: kpis }),
            chartPrimary: () => ({ chartType: series.length > 4 ? 'lollipop' : 'bars', title: 'Comparativa principal', unit: (comparisons[0] && comparisons[0].unit) || '%', series, note: srcLine ? `Fuente: ${srcLine.join(' · ')}` : (comparisons.length >= 2 || metricsAsSeries ? 'Extraído del contenido analizado.' : 'Balance editorial del contenido analizado.') }),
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
        const base = ARCHETYPES[role] || ARCHETYPES.feature;
        // Con «una idea por placa» y un cuerpo breve se usan las composiciones compactas (la portada conserva las suyas): llenan la placa en vez de dejar el pie vacío.
        const visualList = ctx.visual && role !== 'single' ? ARCHETYPES.slide_visual.filter(v => !!v.visualCover === (role === 'cover') && (!v.last || ctx.isLast) && (role !== 'cover' || !!v.coverBand === !!ctx.coverBand)) : null;
        const list = visualList || (ctx.perSlide && ctx.bodyLen !== null && ctx.bodyLen !== undefined && role !== 'cover' && role !== 'single' ? ARCHETYPES.slide_short.filter(v => ctx.bodyLen <= v.maxBody && (!v.minHead || ctx.headLen >= v.minHead) && (!v.maxHead || ctx.headLen <= v.maxHead) && (!v.last || ctx.isLast)) : base);
        const { cols, rows, profile, history, rng, hasTimeline, tension, wantsPhoto } = ctx;
        const grid = { colW: 120, fieldH: 100, gap: 10 };
        let best = null;
        list.forEach(variant => {
            if (variant.perSlideOnly && !ctx.perSlide) return;
            if (variant.notPerSlide && ctx.perSlide) return;
            if (variant.needs === 'quote' && !ctx.hasQuote) return;
            if (variant.needs === 'figures' && !ctx.hasFigures) return;
            if (variant.needs === 'body' && !ctx.hasBody) return;
            if (variant.maxBody && !(ctx.bodyLen <= variant.maxBody)) return;
            if (variant.last && !ctx.isLast) return;
            if (variant.maxHead && !(ctx.headLen <= variant.maxHead)) return;
            if (variant.minHead && !(ctx.headLen >= variant.minHead)) return; // un titular corto en una caja de cuatro filas dejaría la placa vacía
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
            // Una placa suelta con texto de cuerpo no puede usar una composición sin caja de cuerpo: ese texto se perdería.
            if (role === 'single' && ctx.hasBody && !variant.slots.body1 && !variant.needs) score -= 200;
            // Con cuerpo breve, las composiciones compactas llenan la placa; las normales dejan el pie vacío.
            if (variant.maxBody) score += 45;
            if (ctx.visual && !variant.tags.includes('overlay')) score += 25; // titular en banda: no pisa la imagen
            if (variant.last) score += 140; // el cierre con llamada a la acción lleva la firma de la marca al pie
            score += rng() * 11; // variación reproducible entre candidatas de calidad parecida
            if (!best || score > best.score) best = { variant, score, slots, signature: sig };
        });
        return best;
    }

    // ---- Lenguaje gráfico: primitivas overprint --------------------------------------------------------------------
    function graphicElements(role, pageIdx, total, tension, variant, proposal, slots, isSocialPlan) {
        const out = [];
        const decor = (d) => Array.isArray(proposal.decorativeResources) && proposal.decorativeResources.includes(d);
        const accent = proposal.palette && proposal.palette.accentColor;
        const folio = isSocialPlan ? '' : `PÁG. ${String(pageIdx + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;
        const overPhoto = variant.tags.includes('overlay');
        const t = total <= 1 ? 0.5 : pageIdx / (total - 1);

        // El filete bajo la cabecera solo cabe si ninguna otra caja arranca en la primera fila: si no, atravesaría la foto o el titular.
        const crossesTop = Object.keys(slots).some(k => k !== 'masthead' && slots[k] && slots[k].r === 1);
        if (decor('rules') && !isSocialPlan && role !== 'rest' && !overPhoto && !crossesTop && !(role === 'single' && slots.heroImg)) {
            out.push({ type: 'overprint', overprintKind: 'rule', position: { x: 0.5, y: slots.masthead ? 0.145 : 0.06 }, size: { w: 0.9, h: 0.0012 }, layer: 'front', color: accent, opacity: 0.9 });
        }
        // Folios, motivo recurrente y puentes de pliego los gestiona el Narrative Continuity Engine (Fase 5).
        if (decor('registration') && (role === 'cover' || role === 'manifesto' || role === 'back')) {
            out.push({ type: 'overprint', overprintKind: 'target', position: { x: 0.9, y: 0.08 }, scale: 0.72, rot: 0, text: `REG // ${String(pageIdx + 1).padStart(2, '0')}`, color: accent });
        }
        if (decor('stickers') && role === 'cover') {
            out.push({ type: 'overprint', overprintKind: 'sticker', position: { x: 0.84, y: 0.86 }, scale: 0.85, rot: 8, text: String(proposal.name || '').toUpperCase().slice(0, 16), color: accent });
        } else if (decor('folios') && role === 'rest' && folio) {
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
        let sections = Array.isArray(analysis.sections) && analysis.sections.length ? analysis.sections : (analysis.rawText ? [analysis.rawText] : []);
        // El titular y la bajada ya tienen su caja: no se repiten dentro del cuerpo.
        const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();
        const shown = new Set([norm(analysis.title), norm(analysis.subtitle)].filter(Boolean));
        const bodyOnly = sections.filter(s => !shown.has(norm(s)));
        if (bodyOnly.length && bodyOnly.length < sections.length) sections = bodyOnly;
        let flow = { texts: caps.map(() => ''), leftover: '', total: 0, placed: 0 };
        if (sections.length && analysis.perSlide) {
            // Una idea por placa: cada sección va a su placa (la portada lleva titular y bajada); lo que no cabe se cuenta como sobrante.
            const texts = pages.map((pg, i) => (i === 0 || !bodyEls[i] ? '' : (perSlideParts(sections[i - 1] || '').body || '')));
            if (sections.length > pages.length - 1 && pages.length > 1) texts[pages.length - 1] = [texts[pages.length - 1]].concat(sections.slice(pages.length - 1)).filter(Boolean).join(' ');
            const lost = [];
            const placedTexts = texts.map((t, i) => {
                if (!t || !bodyEls[i]) return t;
                const cut = fitLib.trimToSentences(t, caps[i]);
                if (cut.length < t.length) lost.push(t.slice(cut.length).trim());
                return cut;
            });
            // Placas sin caja de cuerpo cuya sección tiene cuerpo: ese texto no se ve.
            // (En «visual primero» el cuerpo no va en la placa: va a la leyenda del post, así que no cuenta como perdido.)
            if (!analysis.visual) pages.forEach((pg, i) => { if (i > 0 && !bodyEls[i]) { const b = perSlideParts(sections[i - 1] || '').body; if (b) lost.push(b); } });
            const total = sections.join(' ').length;
            flow = { texts: placedTexts, leftover: lost.join(' '), total, placed: Math.max(0, total - lost.join(' ').length) };
        } else if (sections.length) flow = fitLib.allocateArticle(sections, caps);
        // Una placa única sin caja de cuerpo no pierde nada de lo que ya muestra en titular, bajada, cita o cifras.
        if (pages.length === 1 && pages[0].role === 'single' && !bodyEls[0] && flow.leftover) {
            const visible = norm(pages[0].elements.map(e => e.content && [e.content.text, e.content.title].filter(Boolean).join(' ')).join(' ')).toLowerCase();
            const left = sections.filter(s => !visible.includes(norm(s).slice(0, 28).toLowerCase()) && !visible.includes(norm(s).replace(/\.\s*$/, '').slice(0, 60).toLowerCase()));
            flow = Object.assign({}, flow, { leftover: left.join(' '), placed: flow.total - left.join(' ').length });
        }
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
        // Sin citas reales, la cita de apoyo es una frase del texto que no se lea ya en el cuerpo de esa página (y sin firma inventada).
        const bodyAll = norm(flow.texts.join(' ')).toLowerCase();
        const pullPool = [analysis.subtitle].concat(...sections.map(s => fitLib.splitSentences(s))).map(norm).filter(s => s.length >= 30 && s.length <= 130);
        const pullUnused = pullPool.filter(s => !bodyAll.includes(s.slice(0, 28).toLowerCase()));
        let pullN = 0;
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
            if (qEl && !quotes.length) {
                const here = norm(flow.texts[i] || '').toLowerCase();
                const own = pullUnused.length ? pullUnused : pullPool.filter(s => !here.includes(s.slice(0, 28).toLowerCase()));
                if (own.length) qEl.content = Object.assign({}, qEl.content, { text: `«${own[pullN++ % own.length].replace(/^[«"]|[»"]$/g, '')}»`, author: '' });
            }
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
        const isSocialPub = pubMode === 'social' || !!a.socialKind;
        const accent = (p.palette && p.palette.accentColor) || null;
        // Plan de continuidad narrativa: arco de tensión, folios, motivo, puentes de pliego y de carrusel.
        const cont = contLib && contLib.planContinuity
            ? contLib.planContinuity({ plan: requested, mode: pubMode, paperFormat: paperFormat || a.paperFormat, accent, density: p.density, socialKind: a.socialKind, noBridges: !!a.perSlide })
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
        // Secciones de cuerpo = las que no son ya el titular ni la bajada.
        const normSec = (x) => String(x || '').replace(/\s+/g, ' ').trim();
        const shownSec = new Set([normSec(a.title), normSec(a.subtitle)].filter(Boolean));
        const bodySectionCount = (Array.isArray(a.sections) ? a.sections : []).filter(x => !shownSec.has(normSec(x))).length;
        const pages = entries.map((entry, idx) => {
            const role = ARCHETYPES[entry.role] ? entry.role : 'feature';
            const content = contentFactory(a, p, idx, total, role);
            const pick = pickVariant(role, { cols, rows, profile, history, rng, hasTimeline: content.hasTimeline, tension: tensions[idx], wantsPhoto: !(a.imageCount === 0), ds, hasQuote: Array.isArray(a.quotes) && a.quotes.length > 0, hasFigures: Array.isArray(a.metrics) && a.metrics.length >= 2, hasBody: bodySectionCount > 0, perSlide: !!a.perSlide, visual: !!a.visual, coverBand: !!a.visualCoverBand, isLast: idx === total - 1, bodyLen: a.perSlide && idx >= 1 && bodySectionsOf(a)[idx - 1] ? perSlideParts(bodySectionsOf(a)[idx - 1]).body.length : null, headLen: a.perSlide && idx >= 1 && bodySectionsOf(a)[idx - 1] ? perSlideParts(bodySectionsOf(a)[idx - 1]).head.length : (a.visual && idx === 0 ? Math.min(68, String(a.title || '').length) : 0) });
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
            const graphics = graphicElements(role, idx, total, tensions[idx], variant, p, slots, isSocialPub);
            if (cont) {
                if (decorOn('folios') && cont.folios[idx] && !isSocialPub) graphics.push(cont.folios[idx]);
                if (decorOn('geometric_blocks') && role !== 'rest' && !a.visual) {
                    const motif = clearOfText(cont.motifs[idx], slots, cols, rows);
                    if (motif) graphics.push(motif);
                }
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
            ? contLib.auditContinuity(pages, { mode: pubMode, carousel: cont && cont.carousel, expect: { motif: decorOn('geometric_blocks'), folio: decorOn('folios') && !isSocialPub } })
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
