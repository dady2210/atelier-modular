// Contenido con IA sin conexión a ninguna IA: la app genera un prompt que el usuario pega en la IA que prefiera, y lee la
// respuesta, que debe venir con etiquetas entre corchetes ([TITULAR], [CUERPO]…). Puro: sin DOM; se prueba con Node.
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    } else {
        Object.assign(root, api);
    }
})(typeof self !== 'undefined' ? self : globalThis, function () {

    const MAX_FIELD_LENGTH = 20000;

    // Etiqueta canónica → qué rellena y cómo se pide en el prompt.
    const AI_FIELDS = {
        CABECERA: { key: 'masthead', field: 'pub', hint: 'nombre de la publicación, en mayúsculas' },
        TITULAR: { key: 'headline', field: 'text', hint: 'titular' },
        BAJADA: { key: 'deck', field: 'text', hint: 'bajada o entradilla' },
        CUERPO: { key: 'body1', field: 'text', hint: 'texto principal, en prosa, sin saltos de línea' },
        CITA: { key: 'quote', field: 'text', hint: 'cita destacada, entre comillas «»' },
        AUTOR: { key: 'quote', field: 'author', hint: 'autor de la cita, en mayúsculas' },
        COLOFON: { key: 'colophon', field: 'text', hint: 'nota de colofón o ficha técnica' },
        FOTO: { key: null, field: null, hint: '3 a 5 palabras clave de la foto ideal (por ejemplo: fachada hormigón brutalismo)' },
        KPI: { key: 'kpiStrip', field: 'items', hint: '3 métricas separadas por ";" con formato: valor | etiqueta | delta (ej: 68 % | Lectura móvil | +12 %; 4,5:1 | Contraste AA | OK)' },
        GRAFICO1: { key: 'chartPrimary', field: 'series', hint: 'tipo | título | unidad | Etiqueta=valor; Etiqueta=valor | nota (tipos: bars, lollipop, donut, waffle, isotype, slope, radial, isometric, storyboard, proportional, anatomy, treemap, sankey, pyramid, scatter, heatmap, area, geo; en slope y scatter usar A=20>65)' },
        GRAFICO2: { key: 'chartSecondary', field: 'series', hint: 'segundo gráfico con el mismo formato: tipo | título | unidad | Etiqueta=valor; Etiqueta=valor | nota' },
        PASOS: { key: 'dataTimeline', field: 'steps', hint: '3 a 4 hitos separados por ";" con formato: año o paso | título | detalle breve' },
        FUENTE: { key: 'colophon', field: 'text', hint: 'fuentes, año y metodología de los datos' }
    };

    const STRUCTURED_AI_TAGS = new Set(['KPI', 'GRAFICO1', 'GRAFICO2', 'PASOS']);

    const ALIASES = {
        CABECERA: 'CABECERA', PUBLICACION: 'CABECERA', MASTHEAD: 'CABECERA', REVISTA: 'CABECERA',
        TITULAR: 'TITULAR', TITULO: 'TITULAR', TITLE: 'TITULAR', HEADLINE: 'TITULAR',
        BAJADA: 'BAJADA', ENTRADILLA: 'BAJADA', SUBTITULO: 'BAJADA', DECK: 'BAJADA',
        CUERPO: 'CUERPO', TEXTO: 'CUERPO', BODY: 'CUERPO', PARRAFO: 'CUERPO', CUERPODETEXTO: 'CUERPO',
        CITA: 'CITA', CITADESTACADA: 'CITA', QUOTE: 'CITA', FRASE: 'CITA',
        AUTOR: 'AUTOR', AUTORCITA: 'AUTOR', AUTORDELACITA: 'AUTOR', FIRMA: 'AUTOR', AUTHOR: 'AUTOR',
        COLOFON: 'COLOFON', COLOPHON: 'COLOFON', FICHA: 'COLOFON', FICHATECNICA: 'COLOFON',
        FOTO: 'FOTO', FOTOS: 'FOTO', FOTOGRAFIA: 'FOTO', IMAGEN: 'FOTO', IMAGENES: 'FOTO', PALABRASCLAVE: 'FOTO',
        KPI: 'KPI', KPIS: 'KPI', ESTADISTICAS: 'KPI', CIFRAS: 'KPI', METRICAS: 'KPI', DATOSCLAVE: 'KPI',
        GRAFICO1: 'GRAFICO1', GRAFICO: 'GRAFICO1', GRAFICOPRINCIPAL: 'GRAFICO1', DATOS: 'GRAFICO1', DATOS1: 'GRAFICO1', ESTADISTICA1: 'GRAFICO1',
        GRAFICO2: 'GRAFICO2', GRAFICOSECUNDARIO: 'GRAFICO2', DATOS2: 'GRAFICO2', COMPARATIVA: 'GRAFICO2', ESTADISTICA2: 'GRAFICO2',
        PASOS: 'PASOS', TIMELINE: 'PASOS', LINEADETIEMPO: 'PASOS', CRONOLOGIA: 'PASOS', PROCESO: 'PASOS', HITOS: 'PASOS', ETAPAS: 'PASOS',
        FUENTE: 'FUENTE', FUENTES: 'FUENTE', METODOLOGIA: 'FUENTE', CREDITOSDATOS: 'FUENTE',
        TEMA: 'TEMA', TEMATICA: 'TEMA'
    };

    /** Mayúsculas sin acentos ni signos: «Página 2» → «PAGINA2». */
    function tagKey(text) {
        return String(text == null ? '' : text)
            .normalize('NFD').replace(/[̀-ͯ]/g, '')
            .toUpperCase().replace(/[^A-Z0-9Ñ]+/g, '');
    }

    /** Limpia el ruido típico de las respuestas de chat: negritas, almohadillas, bloques de código y viñetas. */
    function cleanLine(line) {
        return line
            .replace(/ /g, ' ')
            .replace(/^\s*```\w*\s*$/, '')
            .replace(/\*\*|__|`/g, '')
            .replace(/^\s*(?:#{1,6}|>|[-•·]|\d+[.)])\s+(?=\[)/, '')
            .replace(/^\s*#{1,6}\s*/, '')
            .trim();
    }

    /** Clasifica una etiqueta: { type: 'page', index } | { type: 'poster' } | { type: 'field', tag } | null */
    function classifyTag(name) {
        const k = tagKey(name);
        const page = k.match(/^(?:PAGINA|PAG|PAGE|HOJA|PANEL)(\d{1,2})$/);
        if (page) return { type: 'page', index: parseInt(page[1], 10) - 1 };
        if (/^(?:REVERSO|CARTEL|POSTER|DORSO)$/.test(k)) return { type: 'poster' };
        if (ALIASES[k]) return { type: 'field', tag: ALIASES[k] };
        return null;
    }

    /**
     * Lee una respuesta de IA.
     * Devuelve { pages: [{ index, poster, fields: { TITULAR: '…' } }], theme, warnings }.
     * Sin marcadores de página, todo va a la primera (index 0). Lo que no se reconoce se ignora y se avisa.
     */
    function parseAiReply(text, { pageCount = 1 } = {}) {
        const warnings = [];
        const pages = [];
        let theme = null;
        let page = null;       // página actual
        let field = null;      // etiqueta actual
        const unknown = new Set();

        const ensurePage = (index, poster) => {
            let p = pages.find(x => (poster ? x.poster : x.index === index && !x.poster));
            if (!p) { p = { index: poster ? -1 : index, poster: !!poster, fields: {} }; pages.push(p); }
            return p;
        };
        const append = (value) => {
            if (!field || !value) return;
            if (field === 'TEMA') { theme = ((theme || '') + ' ' + value).trim(); return; }
            if (!page) page = ensurePage(0, false);
            const prev = page.fields[field];
            if (!prev) {
                page.fields[field] = value;
            } else if (STRUCTURED_AI_TAGS.has(field) && !/[;|]\s*$/.test(prev)) {
                page.fields[field] = prev + ' ; ' + value;
            } else {
                page.fields[field] = prev + ' ' + value;
            }
        };

        for (const raw of String(text == null ? '' : text).split(/\r?\n/)) {
            const line = cleanLine(raw);
            if (!line) continue;
            let m = line.match(/^\[\s*([^\]]{1,40}?)\s*\]\s*[:\-–—]?\s*(.*)$/);
            let kind = m ? classifyTag(m[1]) : null;
            if (m && !kind) { unknown.add(m[1]); field = null; continue; } // etiqueta desconocida: se descarta su contenido
            if (!m) {
                // «Titular: …» sin corchetes solo si la etiqueta es una de las conocidas (evita confundir texto normal)
                const loose = line.match(/^([A-Za-zÁÉÍÓÚÜÑáéíóúüñ ]{3,22}):\s*(.*)$/);
                const k = loose ? classifyTag(loose[1]) : null;
                if (k && k.type === 'field') { m = loose; kind = k; }
            }
            if (!kind) { append(line); continue; }
            if (kind.type === 'page') { page = ensurePage(kind.index, false); field = null; if (m[2]) append(m[2]); continue; }
            if (kind.type === 'poster') { page = ensurePage(-1, true); field = null; if (m[2]) append(m[2]); continue; }
            field = kind.tag;
            append(m[2]);
        }

        // Limpieza final: espacios, comillas de código, longitud.
        for (const p of pages) {
            for (const k of Object.keys(p.fields)) {
                const v = p.fields[k].replace(/\s+/g, ' ').trim().slice(0, MAX_FIELD_LENGTH);
                if (v) p.fields[k] = v; else delete p.fields[k];
            }
        }
        const kept = pages.filter(p => Object.keys(p.fields).length);
        if (!kept.length) warnings.push('No se encontró ningún campo con etiqueta: revisa que la respuesta use [TITULAR], [CUERPO]…');
        if (unknown.size) warnings.push('Etiquetas ignoradas: ' + [...unknown].map(t => '[' + t + ']').join(', '));
        const outOfRange = kept.filter(p => !p.poster && p.index >= pageCount);
        if (outOfRange.length) warnings.push('Páginas fuera de rango ignoradas: ' + outOfRange.map(p => p.index + 1).join(', '));
        return {
            pages: kept.filter(p => p.poster || p.index < pageCount).sort((a, b) => (a.poster ? 99 : a.index) - (b.poster ? 99 : b.index)),
            theme: theme ? theme.replace(/\s+/g, ' ').trim().slice(0, 80) : null,
            warnings
        };
    }

    /** Qué temática (id) nombra el texto de [TEMA]: por id, por la primera palabra de su nombre o por su etiqueta. */
    function matchTheme(text, themes) {
        const t = tagKey(text);
        if (!t) return null;
        const names = (th) => [th.id, String(th.name || '').split(/[s&]+/)[0], th.badge].map(tagKey).filter(n => n.length >= 3);
        const exact = themes.find(th => names(th).includes(t));
        if (exact) return exact.id;
        const loose = themes.find(th => names(th).some(n => t.includes(n)));
        return loose ? loose.id : null;
    }

    /**
     * Recorta un texto que se pasa del máximo (con un 10 % de margen): por frases completas; si ni la primera cabe,
     * por palabras y con «…». Los campos cortos (titular, autor, cabecera) se cortan en una palabra, sin puntos suspensivos.
     * Devuelve { text, cut }.
     */
    function fitText(text, max, tag) {
        const value = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
        const limit = Math.round((max || 0) * 1.1);
        if (!max || value.length <= limit) return { text: value, cut: false };
        const short = tag === 'TITULAR' || tag === 'AUTOR' || tag === 'CABECERA';
        if (!short) {
            const sentences = value.match(/[^.!?…]+[.!?…]+["»”)]*\s*|[^.!?…]+$/g) || [value];
            let out = '';
            for (const s of sentences) {
                if ((out + s).trim().length > limit) break;
                out += s;
            }
            out = out.trim();
            if (out.length >= Math.min(40, limit * 0.4)) return { text: out, cut: true };
        }
        const head = value.slice(0, limit + 1);
        const space = head.lastIndexOf(' ');
        let cutText = (space > limit * 0.5 ? head.slice(0, space) : value.slice(0, limit)).replace(/[\s,;:–—-]+$/, '');
        if (!short) cutText = cutText.replace(/[.!?…]+$/, '') + '…';
        return { text: cutText, cut: true };
    }

    /**
     * Acorta un texto un paso: quita la última frase; si solo hay una, el 15 % de las últimas palabras (con «…»).
     * Devuelve null si ya no se puede acortar más sin dejarlo irreconocible.
     */
    function shrinkText(text) {
        const value = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
        const sentences = value.match(/[^.!?…]+[.!?…]+["»”)]*\s*|[^.!?…]+$/g) || [value];
        if (sentences.length > 1) return sentences.slice(0, -1).join('').trim();
        const words = value.replace(/…$/, '').split(' ').filter(Boolean);
        if (words.length <= 4) return null;
        const keep = Math.max(3, Math.min(words.length - 1, Math.floor(words.length * 0.85)));
        return words.slice(0, keep).join(' ').replace(/[,;:\s]+$/, '').replace(/[.!?]+$/, '') + '…';
    }

    /** Caracteres aproximados que caben en una caja: líneas × caracteres por línea (fuente proporcional ≈ 0,5 em de ancho medio). */
    function estimateChars({ w, h, fontSize, lineStep }) {
        if (!(w > 0 && h > 0 && fontSize > 0 && lineStep > 0)) return 0;
        const lines = Math.max(1, Math.floor(h / lineStep));
        const perLine = Math.max(4, Math.floor(w / (fontSize * 0.5)));
        return Math.max(10, Math.round(lines * perLine * 0.88 / 10) * 10);
    }

    /**
     * Prompt para pegar en una IA.
     *   topic: lo que escribe el usuario.
     *   pages: [{ label, fields: [{ tag, max }] }]  (tag canónico; max = caracteres, o null)
     *   themes: [{ id, name }] para la etiqueta [TEMA] (opcional).
     */
    function buildAiPrompt({ topic, pages, themes = [], mode = 'editorial', spread = false }) {
        const lines = [];
        const subject = String(topic || '').trim() || '[ESCRIBE AQUÍ TU TEMA O TU TEXTO]';
        const isInfog = mode === 'infographic';
        if (isInfog) {
            const scope = spread && pages.length === 2 ? '2 páginas (doble pliego)' : (pages.length + (pages.length === 1 ? ' lámina' : ' placas'));
            lines.push('Eres diseñador de información y editor de datos (escuela Tufte, Alberto Cairo e Isabel Meirelles). Escribe en español el contenido estructurado de una INFOGRAFÍA de ' + scope + ' sobre lo siguiente:');
        } else {
            lines.push('Eres redactor editorial. Escribe en español el contenido de una publicación maquetada de ' + pages.length + (pages.length === 1 ? ' página' : ' páginas') + ' sobre lo siguiente:');
        }
        lines.push('');
        lines.push(subject);
        lines.push('');
        lines.push('REGLAS DE FORMATO (muy importante, el resultado lo lee un programa):');
        lines.push('- Responde SOLO con las etiquetas y su contenido: sin introducción, sin explicaciones, sin comentarios finales.');
        lines.push('- Cada etiqueta va entre corchetes, en su propia línea, y su contenido empieza en la línea siguiente o justo después.');
        lines.push('- Sin markdown: nada de **negritas**, # títulos, listas ni bloques de código. Sin saltos de línea dentro de un campo.');
        lines.push('- El máximo de caracteres de cada campo es ESTRICTO: cuenta los caracteres y nunca lo superes (el espacio de la página es limitado y lo que sobre se recorta). Si el contenido es mío, resúmelo para que quepa.');
        lines.push('- Escribe todos los campos que se piden en TODAS las páginas, aunque parezcan cortos: no los omitas ni los dejes vacíos.');
        lines.push('- Cada página debe tener contenido propio, desarrollando el tema de una página a otra con hilo narrativo.');
        if (isInfog) {
            lines.push('- RIGOR INFOGRÁFICO: el titular debe expresar el hallazgo principal (tesis). Usa unidades consistentes, máximo 6 categorías por gráfico, y cita fuente/metodología en [FUENTE]. Si no te doy cifras exactas, aclara que son estimaciones ilustrativas.');
            lines.push('- CONCISIÓN PARA QUE QUEPA EN LA LÁMINA: usa una unidad corta (símbolo como %, km, pts o 1–2 palabras); en KPIs etiqueta <= 18 caracteres y delta <= 14 caracteres; en gráficos nota <= 90 caracteres; en pasos detalle <= 65 caracteres.');
            lines.push('- SINTAXIS DE DATOS EXACTA:');
            lines.push('  · [KPI] valor | etiqueta | delta; valor | etiqueta | delta; valor | etiqueta | delta');
            lines.push('  · [GRAFICO1] / [GRAFICO2] tipo | título | unidad | Etiqueta=número; Etiqueta=número | nota breve  (tipos válidos: bars, lollipop, donut, waffle, isotype, slope, radial, isometric, storyboard, proportional, anatomy, treemap, sankey, pyramid, scatter, heatmap, area, geo; en slope/scatter usa Etiqueta=valorAntes>valorDespues; añade * tras el valor destacado)');
            lines.push('  · [PASOS] año o paso | título | detalle breve; año o paso | título | detalle breve');
        }
        if (themes.length) {
            lines.push('');
            lines.push('Empieza con la línea [TEMA] seguida de UNA de estas opciones: ' + themes.map(t => t.name).join(' / ') + '.');
        }
        lines.push('');
        lines.push('FORMATO EXACTO:');
        pages.forEach((p, i) => {
            lines.push('');
            lines.push(p.poster ? '[REVERSO]' : '[PÁGINA ' + (p.number || i + 1) + ']' + (p.label ? ' (' + p.label + ')' : ''));
            p.fields.forEach(f => {
                const spec = AI_FIELDS[f.tag];
                lines.push('[' + f.tag + '] ' + (spec ? spec.hint : '') + (f.max ? ' — máx. ' + f.max + ' caracteres' : ''));
            });
        });
        return lines.join('\n');
    }

    return { AI_FIELDS, tagKey, parseAiReply, matchTheme, estimateChars, fitText, shrinkText, buildAiPrompt };
});
