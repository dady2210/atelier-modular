// Automated Art Direction Engine — Content Analyzer + Art Director + Adaptadores (offline / prompt_json / api).
// Módulo puro (UMD, sin DOM): analiza contenido real, propone 3 direcciones artísticas genuinamente
// diferenciadas y genera especificaciones DesignSpec validadas para compilar en Atelier Modular.
(function (root, factory) {
    const isNode = typeof module === 'object' && module.exports;
    const api = factory(
        isNode ? require('./text.js') : root,
        isNode ? require('./fonts.js') : root,
        isNode ? require('./chameleon.js') : root,
        isNode ? require('./design-spec.js') : root,
        isNode ? require('./composition-engine.js') : root,
        isNode ? require('./visual-research.js') : root,
        isNode ? require('./ai-reply.js') : root.AiReply
    );
    if (isNode) module.exports = api;
    else Object.assign(root, api);
})(typeof self !== 'undefined' ? self : globalThis, function (textLib, fontsLib, chamLib, dsLib, compLib, researchLib, AiReplyLib) {
    const recommendFontsForTrend = fontsLib && fontsLib.recommendFontsForTrend;
    const contrastRatioHex = (chamLib && chamLib.contrastRatioHex) || (() => 10);
    const ensureContrast = (chamLib && chamLib.ensureContrast) || ((c) => c);
    const DESIGN_SPEC_VERSION = (dsLib && dsLib.DESIGN_SPEC_VERSION) || 1;
    const validateDesignSpec = dsLib && dsLib.validateDesignSpec;
    const compileDesignSpecToProjectPatch = dsLib && dsLib.compileDesignSpecToProjectPatch;
    const composePublication = compLib && compLib.composePublication;
    const patternsToBias = researchLib && researchLib.patternsToBias;

    const ART_DIRECTOR_ADAPTERS = [
        { id: 'offline', label: 'Local Offline', desc: 'Motor heurístico determinista en el navegador (sin claves ni red).' },
        { id: 'prompt_json', label: 'Prompt JSON (IA externa)', desc: 'Genera un prompt estructurado para ChatGPT/Gemini/Claude e importa su JSON.' },
        { id: 'api', label: 'API compatible', desc: 'Llama opcionalmente a un endpoint OpenAI/compatible configurado en esta sesión.' }
    ];

    const PAPER_BG = {
        white: '#ffffff',
        cream: '#f5efe3',
        blush: '#fbe7e3',
        sage: '#e3eadc',
        black: '#09090b',
        navy: '#0b1426'
    };

    const THEME_KEYWORDS = {
        architecture: ['arquitectura', 'reticula', 'grilla', 'hormigon', 'bauhaus', 'edificio', 'espacio', 'ciudad', 'urbanismo', 'estructura', 'plano', 'modular', 'suiza', 'diseño', 'tipografia', 'maquetacion', 'grid', 'architecture', 'concrete'],
        art: ['arte', 'museo', 'galeria', 'pintura', 'escultura', 'exposicion', 'cultura', 'vanguardia', 'fotografia', 'estetica', 'ilustracion', 'collage', 'editorial', 'historia', 'literatura', 'cine', 'art', 'exhibition', 'fauna', 'naturaleza', 'biodiversidad'],
        fashion: ['moda', 'costura', 'textil', 'pasarela', 'silueta', 'vestuario', 'indumentaria', 'estilo', 'tendencia', 'lookbook', 'atelier', 'sastreria', 'fashion', 'couture', 'runway'],
        music: ['musica', 'sonido', 'vinilo', 'disco', 'concierto', 'festival', 'sintetizador', 'banda', 'cancion', 'album', 'pop', 'rock', 'jazz', 'electronica', 'audio', 'frecuencia', 'acustica', 'music', 'sound', 'vinyl'],
        technology: ['tecnologia', 'datos', 'ia', 'inteligencia', 'algoritmo', 'software', 'codigo', 'red', 'digital', 'cibernetica', 'robot', 'energia', 'clima', 'ciencia', 'investigacion', 'sistema', 'modelo', 'estadistica', 'technology', 'data', 'science']
    };

    const DOMAIN_KEYWORDS = {
        scientific: ['estudio', 'investigacion', 'datos', 'estadistica', 'cientifico', 'porcentaje', 'clima', 'energia', 'especie', 'ecosistema', 'modelo', 'experimento', 'hipotesis', 'muestra', 'fuente', 'kpi', 'grafico', 'ciencia', 'biodiversidad', 'analisis'],
        cultural: ['cultura', 'museo', 'historia', 'ensayo', 'literatura', 'cine', 'arte', 'exposicion', 'memoria', 'archivo', 'libro', 'revista'],
        avantgarde: ['manifiesto', 'punk', 'riot', 'experimental', 'radical', 'disruptivo', 'vanguardia', 'collage', 'fanzine', 'brutalismo', 'underground', 'rebelde'],
        luxury: ['alta costura', 'atelier', 'exclusivo', 'silueta', 'minimalismo', 'coleccion', 'pasarela', 'boutique', 'elegancia', 'lujo'],
        urban_zine: ['calle', 'urbano', 'graffiti', 'streetwear', 'hip hop', 'skate', 'subcultura', 'escena', 'noche', 'ciudad', 'festival', 'concierto'],
        civic_ecology: ['ambiente', 'selva', 'humedal', 'bosque', 'fauna', 'conservacion', 'habitat', 'planeta', 'sostenible', 'especies', 'emisiones', 'agua'],
        tech_systems: ['algoritmo', 'red neuronal', 'software', 'latencia', 'arquitectura', 'servidor', 'codigo', 'interfaz', 'automatizacion', 'hardware']
    };

    const STOPWORDS = new Set([
        'el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas', 'de', 'del', 'al', 'a', 'en', 'con', 'por', 'para',
        'sin', 'sobre', 'entre', 'hasta', 'desde', 'hacia', 'segun', 'como', 'mas', 'menos', 'muy', 'pero', 'sino',
        'que', 'cual', 'quien', 'cuando', 'donde', 'este', 'esta', 'estos', 'estas', 'ese', 'esa', 'su', 'sus', 'mi',
        'tu', 'nos', 'les', 'se', 'lo', 'y', 'o', 'u', 'ni', 'es', 'son', 'fue', 'ser', 'esta', 'estan', 'tiene',
        'hay', 'todo', 'toda', 'todos', 'todas', 'cada', 'solo', 'tambien', 'puede', 'pueden', 'tras', 'ante', 'bajo',
        'the', 'and', 'for', 'with', 'from', 'that', 'this', 'are', 'was', 'were', 'not', 'but', 'into', 'over'
    ]);

    const ART_SCHOOLS = {
        swiss_international: {
            id: 'swiss_international',
            name: 'Editorial Suizo',
            editorialStyle: 'Estilo Internacional (Müller-Brockmann)',
            description: 'Retícula modular ortogonal estricta, tipografía neogrotesca de máxima legibilidad, jerarquía matemática y uso activo del blanco.',
            communicativeIntent: 'Claridad, autoridad editorial y lectura rápida sin artificios decorativos.',
            gridFamily: 'modular',
            cols: 4,
            rows: 6,
            gap: 10,
            margin: 22,
            baselineStep: 18,
            fontPair: 'swiss',
            paperTheme: 'white',
            accentColor: '#e11d48',
            accentName: 'Rojo Suizo',
            imageFilter: 'bw',
            density: 'balanced',
            dropCapStyle: 'none',
            bodyAlign: 'left',
            decoratives: ['rules', 'folios'],
            visualHierarchy: 'Titular alineado a la izquierda en retícula rígida, filetes negros finos y datos destacados en escala regular.',
            graphicLanguage: 'Ortogonal, monocromático con un único acento Pantone y líneas estructurales precisas.',
            photoTreatment: 'Blanco y negro de alto contraste recortado a proporción exacta de módulo.',
            narrativeStrategy: 'Secuencia lógica apertura → desarrollo → evidencia → cierre con folios constantes.',
            affinities: { scientific: 0.85, cultural: 0.72, editorial_journalism: 0.94, tech_systems: 0.88, luxury: 0.65, civic_ecology: 0.78, avantgarde: 0.35, urban_zine: 0.4 }
        },
        cultural_experimental: {
            id: 'cultural_experimental',
            name: 'Revista Cultural Experimental',
            editorialStyle: 'Constructivismo Contemporáneo & Alta Jerarquía',
            description: 'Composición asimétrica con ejes dinámicos, titulares contrastantes de gran impacto, fotografía dominante y ritmo de revista independiente.',
            communicativeIntent: 'Provocar emoción visual, diferenciación inmediata y atmósfera de publicación de culto.',
            gridFamily: 'constructivist',
            cols: 4,
            rows: 6,
            gap: 12,
            margin: 20,
            baselineStep: 18,
            fontPair: 'highcontrast',
            paperTheme: 'cream',
            accentColor: '#dc2626',
            accentName: 'Carmesí Editorial',
            imageFilter: 'duotone',
            density: 'monumental',
            dropCapStyle: 'none',
            bodyAlign: 'left',
            decoratives: ['rules', 'geometric_blocks', 'folios'],
            visualHierarchy: 'Choque de escala entre titulares monumentales, cursivas de acento y pausas visuales inesperadas.',
            graphicLanguage: 'Ejes inclinados medidos, duotonos expresivos y bloques tipográficos que anclan la mirada.',
            photoTreatment: 'Duotono con tinta principal de la edición para unificar series fotográficas diversas.',
            narrativeStrategy: 'Alternancia dramática entre páginas de impacto fotográfico, manifiestos y ensayos respirados.',
            affinities: { cultural: 0.95, avantgarde: 0.92, urban_zine: 0.8, luxury: 0.76, editorial_journalism: 0.72, scientific: 0.42, civic_ecology: 0.62, tech_systems: 0.52 }
        },
        scientific_atlas: {
            id: 'scientific_atlas',
            name: 'Atlas Científico Contemporáneo',
            editorialStyle: 'Prensa de Información & Retícula Tipométrica (Brockmann)',
            description: 'Retícula de alta precisión derivada de la línea base, módulos dedicados a KPIs, gráficos SVG y cronologías con rigurosa claridad.',
            communicativeIntent: 'Explicar fenómenos complejos, comparar cifras verificables y facilitar la comprensión analítica.',
            gridFamily: 'brockmann',
            cols: 4,
            rows: 8,
            gap: 10,
            margin: 20,
            baselineStep: 16,
            fontPair: 'avant',
            paperTheme: 'white',
            accentColor: '#0284c7',
            accentName: 'Azul Atlas',
            imageFilter: 'normal',
            density: 'dense',
            dropCapStyle: 'none',
            bodyAlign: 'left',
            decoratives: ['rules', 'folios', 'registration'],
            visualHierarchy: 'Titular-tesis directo, franja de métricas clave, gráficos limpios desde base cero y nota de fuentes visible.',
            graphicLanguage: 'Diagramas vectoriales, marcadores técnicos de lectura y jerarquía numérica tabular.',
            photoTreatment: 'Fotografía documental en color natural sin filtros invasivos para preservar rigor informativo.',
            narrativeStrategy: 'Progresión tesis → contexto → comparativa de datos → cronología → conclusiones y fuentes.',
            affinities: { scientific: 0.98, civic_ecology: 0.96, tech_systems: 0.93, editorial_journalism: 0.85, cultural: 0.5, luxury: 0.25, avantgarde: 0.3, urban_zine: 0.28 }
        },
        classic_monograph: {
            id: 'classic_monograph',
            name: 'Monografía de Museo & Libro',
            editorialStyle: 'Canon Clásico (Van de Graaf & Serif Literaria)',
            description: 'Proporciones áureas medievales 9×9, márgenes generosos que dignifican el blanco, tipografía serif clásica y capitular de 3 líneas.',
            communicativeIntent: 'Invitar a la lectura reposada, atemporal y contemplativa propia de libros de arte y catálogos.',
            gridFamily: 'vandegraaf',
            cols: 4,
            rows: 6,
            gap: 12,
            margin: 26,
            baselineStep: 18,
            fontPair: 'classic',
            paperTheme: 'cream',
            accentColor: '#9a3412',
            accentName: 'Tinta Sepia',
            imageFilter: 'bw',
            density: 'airy',
            dropCapStyle: '3line',
            bodyAlign: 'justify',
            decoratives: ['rules', 'folios', 'minimal'],
            visualHierarchy: 'Capitular clásica, citas amplias como pausas líricas y fotografías enmarcadas por márgenes generosos.',
            graphicLanguage: 'Sobriedad museográfica, filetes discretos y ritmo de pliego literario.',
            photoTreatment: 'Blanco y negro cálido sobre papel crema simulando impresión offset de catálogo.',
            narrativeStrategy: 'Ritmo lento y contemplativo: obertura → ensayo → lámina fotográfica → cita → colofón.',
            affinities: { luxury: 0.96, cultural: 0.92, civic_ecology: 0.68, editorial_journalism: 0.66, scientific: 0.48, urban_zine: 0.3, avantgarde: 0.44, tech_systems: 0.25 }
        },
        riot_zine: {
            id: 'riot_zine',
            name: 'Cartel Riot / Fanzine Punk',
            editorialStyle: 'Swiss-Punk & Gráfica Autoeditada',
            description: 'Alto contraste sobre papel oscuro, titulares brutalistas expresivos, capitulares en caja de tinta acento y sellos gráficos de registro.',
            communicativeIntent: 'Transmitir urgencia, energía contracultural y presencia inmediata en cartel o redes.',
            gridFamily: 'riot',
            cols: 4,
            rows: 6,
            gap: 10,
            margin: 18,
            baselineStep: 18,
            fontPair: 'brutalist_exp',
            paperTheme: 'black',
            accentColor: '#facc15',
            accentName: 'Amarillo Riot',
            imageFilter: 'duotone',
            density: 'monumental',
            dropCapStyle: 'box',
            bodyAlign: 'left',
            decoratives: ['registration', 'dropcap_box', 'geometric_blocks', 'stickers'],
            visualHierarchy: 'Titulares gigantes partidos en estilos mixtos, cajas de acento contrastadas y citas como pancarta.',
            graphicLanguage: 'Marcos de tinta directa, dianas de registro (+) y estética risográfica de alto impacto.',
            photoTreatment: 'Duotono dramático sobre fondo negro con tinta luminosa de contraste WCAG verificado.',
            narrativeStrategy: 'Golpes visuales continuos: gancho extremo → manifiesto → pico visual → dato duro → cierre memorable.',
            affinities: { avantgarde: 0.96, urban_zine: 0.93, cultural: 0.72, tech_systems: 0.58, luxury: 0.3, editorial_journalism: 0.45, scientific: 0.22, civic_ecology: 0.35 }
        },
        urban_streetwear: {
            id: 'urban_streetwear',
            name: 'Índice Urbano & Streetwear',
            editorialStyle: 'Editorial Lookbook con Carril Vertical',
            description: 'Carril lateral tipográfico vertical, folios numerados en gran formato, versalitas de arranque y equilibrio entre foto y catálogo técnico.',
            communicativeIntent: 'Combinar identidad de marca contemporánea, cultura visual y estructura clara tipo índice.',
            gridFamily: 'streetwear',
            cols: 4,
            rows: 6,
            gap: 10,
            margin: 18,
            baselineStep: 18,
            fontPair: 'hybrid_max',
            paperTheme: 'navy',
            accentColor: '#f97316',
            accentName: 'Naranja Índice',
            imageFilter: 'normal',
            density: 'balanced',
            dropCapStyle: 'leadin',
            bodyAlign: 'left',
            decoratives: ['folios', 'rules', 'registration'],
            visualHierarchy: 'Cabecera vertical de navegación, titulares geométricos en bloques y fichas técnicas limpias.',
            graphicLanguage: 'Estética de archivo urbano, códigos numéricos de sección y acento cálido sobre azul medianoche.',
            photoTreatment: 'Color directo de alto impacto contrastado con la atmósfera oscura del pliego.',
            narrativeStrategy: 'Recorrido tipo índice curado con capítulos numerados, fichas visuales y remate editorial.',
            affinities: { urban_zine: 0.97, luxury: 0.8, tech_systems: 0.72, avantgarde: 0.76, cultural: 0.7, editorial_journalism: 0.62, civic_ecology: 0.45, scientific: 0.4 }
        }
    };

    const SCHOOL_IDS = Object.keys(ART_SCHOOLS);

    const foldText = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const round2 = (n) => Math.round(n * 100) / 100;
    const cleanText = (v, max = 20000) => String(v == null ? '' : v).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max);

    function scoreKeywords(folded, list) {
        let hits = 0;
        for (const kw of list) {
            if (folded.includes(foldText(kw))) hits++;
        }
        return hits;
    }

    function extractQuotes(rawText) {
        const quotes = [];
        const seen = new Set();
        const re = /[«“"]([^»”"\n]{18,240})[»”"](?:[ \t]*[—–-][ \t]*([A-ZÁÉÍÓÚÑ][A-Za-zÁÉÍÓÚÜÑáéíóúüñ \t.,]{2,50}))?/g;
        let m;
        while ((m = re.exec(rawText)) && quotes.length < 6) {
            const text = m[1].trim();
            const key = foldText(text.slice(0, 32));
            if (seen.has(key)) continue;
            seen.add(key);
            quotes.push({
                text: `«${text}»`,
                author: (m[2] ? m[2].trim().replace(/[.,;:]+$/, '').toUpperCase() : '')
            });
        }
        return quotes;
    }

    function extractComparisons(rawText) {
        const items = [];
        const seen = new Set();
        const lines = rawText.split(/\n+/);
        for (const rawLine of lines) {
            const line = rawLine.trim().replace(/^[-•*]\s+/, '');
            if (!line || line.length > 90) continue;
            const m = line.match(/^([A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9][A-Za-zÁÉÍÓÚÜÑáéíóúüñ\s/().-]{1,36}?)\s*[:=]\s*(\d+(?:[.,]\d+)?)\s*(%|km|mm|px|h|días|años|millones|pts|M|k|x|°C|t|MW|GW)?(?!\w)/i);
            if (!m) continue;
            const label = m[1].trim();
            if (/^(?:18|19|20)\d{2}$/.test(label)) continue; // años van a cronología
            const value = parseFloat(m[2].replace(',', '.'));
            if (!Number.isFinite(value) || value < 0) continue;
            const key = foldText(label);
            if (seen.has(key)) continue;
            seen.add(key);
            items.push({ label: label.slice(0, 40), value, unit: (m[3] || '').trim() });
            if (items.length >= 8) break;
        }
        return items;
    }

    /**
     * Antología (varias notas con procedencia, p. ej. de feeds RSS): se conserva lo que rotula las páginas. null si no hay.
     * El texto de cada nota sirve para saber a qué nota pertenece lo que quedó en cada página.
     */
    function sanitizeAnthology(raw) {
        if (!raw || !Array.isArray(raw.items) || !raw.items.length) return null;
        const s = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
        return {
            items: raw.items.slice(0, 24).map((it, i) => ({
                n: i + 1, title: s(it.title, 140), source: s(it.source, 60), dateLabel: s(it.dateLabel, 20), author: s(it.author, 60),
                link: s(it.link, 300), license: s(it.license, 120), summary: s(it.summary, 280), summaryOnly: !!it.summaryOnly,
                text: String(it.text == null ? '' : it.text).replace(/\s+/g, ' ').trim().slice(0, 6000)
            })),
            credits: s(raw.credits, 2000),
            licenses: (Array.isArray(raw.licenses) ? raw.licenses : []).slice(0, 6).map(l => s(l, 120))
        };
    }

    const WEB_BOILERPLATE =/^(?:compartir|share|google|audio nota|escuch[aá]\s+la nota.*|powered by.*|agregar\s+.+\s+en|seguinos.*|suscribite.*|suscr[ií]bete.*|newsletter.*|publicidad|anuncio|leer (?:m[aá]s|tambi[eé]n).*|etiquetas?:?.*|tags?:?.*|comentarios?|dej[aá] tu comentario.*|ver m[aá]s|volver arriba)$/i;
    const WEB_RELATED = /^(?:le[eé] adem[aá]s|le[eé] tambi[eé]n|te puede interesar|notas? relacionadas?|mir[aá] tambi[eé]n|m[aá]s notas)\b/i;
    const WEB_BYLINE = /^Por\s+[A-ZÁÉÍÓÚÑ][A-Za-zÁÉÍÓÚÑáéíóúñ.'\s-]{2,50}$/;
    const WEB_CREDIT = /^(?:fuente|foto|imagen|gr[aá]fico|infograf[ií]a|cr[eé]dito)s?\s*:\s*(.{2,50})$/i;

    /**
     * Limpia texto copiado de una web: quita botones («Compartir»), reproductor de audio, bloques «Leé además» con notas ajenas,
     * firmas, créditos de gráfico y líneas repetidas, y separa los intertítulos. Solo toca lo que es ruido evidente; el cuerpo
     * del artículo queda intacto. Devuelve el texto limpio y qué se quitó, para poder mostrarlo.
     */
    function cleanPastedWebText(text) {
        const src = String(text == null ? '' : text).replace(/\r\n?/g, '\n').split('\n');
        const out = [];
        const removed = [];
        const sources = [];
        const seen = new Set();
        let author = '';
        let related = false;
        let sawBy = false;
        const drop = (line, why) => { if (line.trim()) removed.push({ line: line.trim().slice(0, 80), why }); };
        for (const raw of src) {
            const line = raw.trim();
            if (related) {
                if (!line) { if (sawBy) related = false; continue; }
                if (line.length < 140) { drop(line, 'nota relacionada'); if (WEB_BYLINE.test(line)) sawBy = true; continue; }
                related = false;
            }
            if (!line) { out.push(''); continue; }
            if (WEB_RELATED.test(line) && line.length < 40) { related = true; sawBy = false; drop(line, 'nota relacionada'); continue; }
            if (WEB_BOILERPLATE.test(line)) { drop(line, 'botón o widget de la web'); continue; }
            if (/^[\d.,\s:]{1,8}$/.test(line) && !/^(?:18|19|20)\d{2}$/.test(line)) { drop(line, 'control del reproductor'); continue; }
            if (WEB_BYLINE.test(line)) { if (!author) author = line.replace(/^Por\s+/, ''); drop(line, 'firma'); continue; }
            if (/\s\|\s/.test(line) && line.length < 80 && line.split('|').every(p => p.trim().length < 40)) { drop(line, 'firma del medio'); continue; }
            const credit = line.match(WEB_CREDIT);
            if (credit && line.length <= 60) { sources.push(credit[1].trim()); drop(line, 'crédito de gráfico'); continue; }
            if (line.length >= 20) {
                const key = foldText(line).replace(/\s+/g, ' ');
                if (seen.has(key)) { drop(line, 'línea repetida'); continue; }
                seen.add(key);
            }
            out.push(line);
        }
        // Intertítulo = línea corta sin punto final seguida de un párrafo largo: se aísla para que no se pegue al cuerpo.
        const first = out.findIndex(l => l);
        const spaced = [];
        for (let i = 0; i < out.length; i++) {
            const l = out[i];
            const next = out[i + 1] || '';
            const isSub = i !== first && l.length >= 12 && l.length <= 90 && !/[.:;,!?]$/.test(l) && next.length >= 120;
            if (isSub && spaced.length && spaced[spaced.length - 1] !== '') spaced.push('');
            spaced.push(l);
            if (isSub) spaced.push('');
        }
        const cleaned = spaced.join('\n').replace(/\n{3,}/g, '\n\n').trim();
        return { text: removed.length ? cleaned : String(text == null ? '' : text).trim(), removed, author, sources: [...new Set(sources)] };
    }

    // Cifras de una frase: porcentajes, «N veces», índices decimales (0,435) y montos. Puntuación = cuánto cuenta como titular.
    const NUM_STOP = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'que', 'y', 'e', 'en', 'se', 'fue', 'frente', 'respecto', 'mientras', 'con', 'por', 'al', 'un', 'una', 'su', 'sus', 'es', 'son', 'a', 'o', 'durante', 'entre', 'para', 'como', 'sin', 'sobre', 'pero', 'hasta', 'desde', 'cuando', 'donde', 'ya']);
    function labelAround(text, start, end) {
        const words = (s) => s.split(/\s+/).map(w => w.replace(/[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/g, '')).filter(Boolean);
        const afterRaw = text.slice(end, end + 70).split(/[.,;:()\n]/)[0];
        let aw = words(afterRaw);
        while (aw.length && NUM_STOP.has(foldText(aw[0]))) aw.shift();
        const take = [];
        for (const w of aw) { if (NUM_STOP.has(foldText(w)) || /(?:ó|aron|ieron|ió|ía|aba|ado|ido)$/i.test(w) || take.length >= 3) break; take.push(w); }
        let label = take.join(' ');
        const afterLabel = label;
        // Línea de datos «Etiqueta: valor»: la etiqueta es lo que hay antes de los dos puntos.
        const dataLine = text.slice(Math.max(0, start - 60), start).match(/(?:^|\n)([^\n.;()]{3,50}?):\s*$/);
        if (dataLine) return dataLine[1].trim();
        if (label.length < 4 || /^(?:total|restante|resto)$/i.test(label)) {
            const isVerbish = (w) => /(?:ó|aron|ieron|ió|ía|aba|ado|ido|ando|endo|gana|apenas|casi|solo|sólo|aproximadamente)$/i.test(w);
            const bw = words(text.slice(Math.max(0, start - 60), start).split(/[.,;:()\n]/).pop());
            let i = bw.length - 1;
            while (i >= 0 && (NUM_STOP.has(foldText(bw[i])) || isVerbish(bw[i]))) i--;
            const tail = [];
            for (; i >= 0 && tail.length < 2 && !NUM_STOP.has(foldText(bw[i])); i--) tail.unshift(bw[i]);
            label = tail.join(' ') || afterLabel;
        }
        return label;
    }
    function extractHeadlineFigures(rawText) {
        const found = [];
        const head = (rawText.split('\n').find(l => l.trim()) || '');
        const re = /\$?\d{1,3}(?:\.\d{3})+(?:,\d+)?|\$?\d+(?:,\d+)?(?:\.\d+)?/g;
        let m;
        while ((m = re.exec(rawText))) {
            const token = m[0];
            const start = m.index;
            let end = start + token.length;
            const tail = rawText.slice(end, end + 14);
            const before = rawText.slice(Math.max(0, start - 1), start);
            if (before === '(' || /^\d{4}$/.test(token) && /^(?:18|19|20)\d{2}$/.test(token)) continue; // comparaciones entre paréntesis y años
            let unit = '';
            let score = 0;
            let um;
            if ((um = tail.match(/^\s?%/))) { unit = '%'; score = 3; end += um[0].length; }
            else if ((um = tail.match(/^\s+veces\b/i))) { unit = ' veces'; score = 3; end += um[0].length; }
            else if (/^0,\d{3}$/.test(token)) { score = 3; }
            else if ((um = tail.match(/^\s+millones\b/i))) { unit = ' millones'; score = token.startsWith('$') ? 2 : 1; end += um[0].length; }
            else if (token.startsWith('$') && token.length >= 7) { score = 2; }
            else continue;
            if (head.includes(token)) score -= 1.5; // ya está en el titular: pesa menos como cifra destacada
            let label = labelAround(rawText, start, end);
            if (/^0,\d{3}$/.test(token)) {
                const near = rawText.slice(Math.max(0, start - 90), start);
                const idx = near.match(/(?:coeficiente de )?\b(Gini|IPC|PIB|ndice [A-Za-z]+)\b/);
                if (idx) label = (/coeficiente de/i.test(idx[0]) ? 'Coeficiente de ' : '') + idx[1];
            }
            if (/^\d+$/.test(token) && unit === ' veces') label = 'Brecha entre extremos';
            const value = (token + unit).slice(0, 18);
            if (found.some(f => f.value === value)) continue;
            found.push({ value, label: (label || 'Dato clave').charAt(0).toUpperCase() + (label || 'Dato clave').slice(1), delta: 'DATO', score, pos: start });
        }
        return found;
    }

    function extractMetrics(rawText, comparisons) {
        const metrics = [];
        const seen = new Set();
        const re = /(?:([A-Za-zÁÉÍÓÚÜÑáéíóúüñ]{3,20}(?:\s+[a-zA-Záéíóúüñ]{2,18}){0,2})\s*[:=de]?\s*)?(\$?\d+(?:[.,]\d+)?\s*(?:%|millones|mil|km|mm|px|pts|x|×|°C|GW|MW|:1|\/10|\/100|años|horas|días))\b(?:\s+(?:de|en|para)\s+([A-Za-zÁÉÍÓÚÜÑáéíóúüñ\s]{3,28}))?/gi;
        let m;
        while ((m = re.exec(rawText)) && metrics.length < 6) {
            const val = m[2].replace(/\s+/g, ' ').trim();
            if (seen.has(val)) continue;
            seen.add(val);
            const before = (m[1] || '').replace(/^(?:el|la|un|una|con|por|del|en|es|fue|al)\s+/i, '').trim();
            const after = (m[3] || '').split(/[.,;:\n]/)[0].trim();
            const label = (after && after.length >= 4 ? after : (before && before.length >= 4 ? before : 'Dato clave')).slice(0, 28);
            metrics.push({
                value: val.slice(0, 18),
                label: label.charAt(0).toUpperCase() + label.slice(1),
                delta: 'DATO'
            });
        }
        if (metrics.length < 3 && comparisons.length) {
            comparisons.slice(0, 3 - metrics.length).forEach(c => {
                const v = c.unit === '%' ? `${String(c.value).replace('.', ',')}%` : `${c.value}${c.unit ? ' ' + c.unit : ''}`;
                if (!seen.has(v)) {
                    seen.add(v);
                    const lab = c.label.length <= 28 ? c.label : c.label.slice(0, 28).replace(/\s+\S*$/, '').replace(/(?:\s+(?:para|de|del|que|la|el|los|las|en|con|y|a|por|un|una))+$/i, '');
                    metrics.push({ value: v.slice(0, 18), label: lab, delta: 'SERIE' });
                }
            });
        }
        // Segunda pasada: cifras de titular (%, «N veces», índices, montos) con etiqueta tomada del contexto. Las etiquetas pobres
        // de la primera («Mediana de», «Dato clave») se descartan si la segunda encuentra la misma cifra mejor descrita.
        const unitScore = (v) => (/%|veces/.test(v) || /^0,\d{3}$/.test(v) ? 3 : /^\$/.test(v) ? 2 : /millones/.test(v) ? 1 : 3);
        const weak = (m) => /^dato clave$/i.test(m.label) || /\bde$/i.test(m.label) || m.label.length < 4;
        const rich = extractHeadlineFigures(rawText);
        const base = metrics.filter(m => !weak(m) || !rich.some(r => r.value === m.value));
        const merged = base.map((m, i) => ({ ...m, score: unitScore(m.value), pos: i * 1e6 }));
        // Misma cifra escrita distinto («0.435» de una serie, «0,435» del texto): cuenta una vez, con la etiqueta que el autor dio.
        const numKey = (v) => String(v).replace(/\s+/g, '').replace(',', '.').replace(/%$/, '').toLowerCase();
        rich.forEach(r => { if (!merged.some(m => numKey(m.value) === numKey(r.value))) merged.push(r); });
        if (rich.length) {
            merged.sort((a, b) => b.score - a.score || a.pos - b.pos);
            return merged.slice(0, 6).map(({ value, label, delta }) => ({ value, label, delta }));
        }
        return metrics;
    }

    function extractTimeline(rawText) {
        const steps = [];
        const seen = new Set();
        const lines = rawText.split(/\n+/);
        for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line || line.length < 8) continue;
            let m = line.match(/^(?:[-•*]\s*)?((?:18|19|20)\d{2})\s*[—–:\-.)]\s*(.{6,180})$/);
            if (!m) {
                m = line.match(/^(?:(?:Paso|Fase|Etapa|Hito)\s*)?(\d{1,2})\s*[.):\-–—]\s*(.{6,180})$/i);
            }
            if (!m) continue;
            const marker = m[1].trim().slice(0, 12);
            const rest = m[2].trim();
            if (seen.has(marker + rest.slice(0, 16))) continue;
            seen.add(marker + rest.slice(0, 16));
            const parts = rest.split(/[:.]\s+/);
            const title = (parts[0] || rest).replace(/[.;]+$/, '').trim().slice(0, 48);
            const detail = (parts.slice(1).join('. ') || rest).trim().slice(0, 120);
            steps.push({ marker, title, detail: detail === title ? '' : detail });
            if (steps.length >= 5) break;
        }
        return steps;
    }

    function extractKeywords(rawText, limit = 6) {
        const tokens = foldText(rawText).replace(/[^a-z0-9ñ\s]/g, ' ').split(/\s+/).filter(w => w.length >= 4 && !STOPWORDS.has(w) && !/^\d+$/.test(w));
        const freq = new Map();
        for (const t of tokens) freq.set(t, (freq.get(t) || 0) + 1);
        return [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([w]) => w);
    }

    /**
     * A. Content Analyzer: analiza texto, tema, formato, cifras, citas, comparaciones, cronología
     * e imágenes para determinar jerarquía editorial y oportunidades gráficas reales.
     */
    function analyzeEditorialContent(input = {}) {
        const cleanup = cleanPastedWebText(cleanText(input.rawText || input.text || ''));
        const rawText = cleanup.text;
        const topic = cleanText(input.topic || '', 120);
        const explicitTitle = cleanText(input.title || '', 120);
        const explicitSubtitle = cleanText(input.subtitle || '', 260);
        const combined = [topic, explicitTitle, explicitSubtitle, rawText].filter(Boolean).join('\n');
        const folded = foldText(combined);

        // Detección de temática Atelier
        const themeScores = {};
        let bestTheme = 'architecture';
        let bestThemeScore = -1;
        for (const [id, kws] of Object.entries(THEME_KEYWORDS)) {
            const sc = scoreKeywords(folded, kws);
            themeScores[id] = sc;
            if (sc > bestThemeScore) { bestThemeScore = sc; bestTheme = id; }
        }
        if (input.theme && THEME_KEYWORDS[input.theme] && bestThemeScore <= 0) bestTheme = input.theme;

        // Detección de dominio editorial fino
        const domainScores = {};
        let bestDomain = 'editorial_journalism';
        let bestDomainScore = 0;
        for (const [id, kws] of Object.entries(DOMAIN_KEYWORDS)) {
            const sc = scoreKeywords(folded, kws);
            domainScores[id] = sc;
            if (sc > bestDomainScore) { bestDomainScore = sc; bestDomain = id; }
        }

        // Párrafos/secciones reales (ignorando líneas puras de tabla `A: 10` o citas aisladas cortas)
        const rawParagraphs = rawText.split(/\n{2,}|\n(?=[A-ZÁÉÍÓÚÑ][^:\n]{4,}:?\n)/).map(p => p.trim()).filter(Boolean);
        const flatLines = rawText.split(/\n+/).map(l => l.trim()).filter(Boolean);
        const sections = [];
        for (const p of (rawParagraphs.length >= 2 ? rawParagraphs : flatLines)) {
            const cleaned = p.replace(/\s+/g, ' ').trim();
            if (cleaned.length < 28) continue;
            if (/^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9\s/().-]{1,36}\s*[:=]\s*\d/.test(cleaned) && cleaned.length < 75) continue;
            sections.push(cleaned);
        }

        const title = explicitTitle
            || (flatLines.length && flatLines[0].length <= 96 ? flatLines[0].replace(/[.:]+$/, '') : '')
            || (topic ? topic.toUpperCase() : 'PUBLICACIÓN EDITORIAL');
        // Si el titular y la bajada vienen en líneas seguidas, el separador de párrafos puede dejarlos pegados («Titular La bajada…»):
        // se separa el titular de la primera sección para que no se repita dentro del cuerpo.
        // La primera línea, si es el titular y tiene longitud de párrafo, no es una sección de cuerpo.
        if (sections.length > 1 && flatLines[0] && foldText(sections[0]) === foldText(flatLines[0].replace(/[.:]+$/, ''))) sections.shift();
        if (sections.length) {
            // El titular puede ser el escrito aparte (título del formulario) o la primera línea del texto: se quita el más largo que coincida.
            const heads = [title, flatLines[0] && flatLines[0].replace(/[.:]+$/, '')].filter(Boolean).sort((x, y) => y.length - x.length);
            const head = heads.find(h => sections[0].startsWith(h) && sections[0].length > h.length + 12);
            if (head) {
                const rest = sections[0].slice(head.length).replace(/^[\s.:–-]+/, '');
                if (rest.length >= 28) sections[0] = rest;
            }
        }
        const subtitle = explicitSubtitle
            || (() => {
                const own = sections.find(s => foldText(s) !== foldText(title) && !foldText(s).startsWith(foldText(title)));
                if (!own) return '';
                // Las abreviaturas («EE. UU.», «jun. 2026», iniciales) no cierran la primera frase.
                const guarded = own.replace(/\b(?:EE\. ?UU\.|Sr\.|Sra\.|Srta\.|Dr\.|Dra\.|Lic\.|Ing\.|Prof\.|núm\.|pág\.|ej\.|aprox\.|vs\.|p\. ?ej\.)|\b[A-ZÁÉÍÓÚÑ]\.(?= ?[A-ZÁÉÍÓÚÑ]\.?)|\b(?:ene|feb|mar|abr|jun|jul|ago|sep|sept|oct|nov|dic)\.(?= ?\d)/gi, (m) => m.replace(/\./g, '\u0001'));
                return ((guarded.match(/^[^.!?]+[.!?]/) || [guarded.slice(0, 140)])[0]).replace(/\u0001/g, '.').trim();
            })()
            || `Exploración editorial sobre ${topic || title}.`;

        const quotes = extractQuotes(rawText);
        const comparisons = extractComparisons(rawText);
        const metrics = extractMetrics(rawText, comparisons);
        const timeline = extractTimeline(rawText);
        const photoKeywords = extractKeywords(combined, 6);
        const words = rawText ? rawText.split(/\s+/).filter(Boolean).length : 0;
        const imageCount = Array.isArray(input.images) ? input.images.length : 0;

        // Oportunidades gráficas concretas
        const opportunities = [];
        if (metrics.length >= 2) {
            opportunities.push({ id: 'kpi_highlight', label: 'Franja de KPIs / Gran cifra', confidence: clamp(0.55 + metrics.length * 0.1, 0, 0.98), suggestedModule: 'kpiStrip', reason: `Detectadas ${metrics.length} cifras clave en el texto.` });
        }
        if (comparisons.length >= 2) {
            opportunities.push({ id: 'bar_comparison', label: 'Gráfico comparativo', confidence: clamp(0.6 + comparisons.length * 0.08, 0, 0.98), suggestedModule: 'chartPrimary', reason: `Detectadas ${comparisons.length} relaciones etiqueta/valor comparables.` });
        }
        if (timeline.length >= 2) {
            opportunities.push({ id: 'timeline_steps', label: 'Cronología / Proceso', confidence: clamp(0.6 + timeline.length * 0.09, 0, 0.96), suggestedModule: 'dataTimeline', reason: `Detectados ${timeline.length} hitos cronológicos o pasos.` });
        }
        if (quotes.length >= 1) {
            opportunities.push({ id: 'pull_quote', label: 'Página de cita destacada', confidence: clamp(0.65 + quotes.length * 0.1, 0, 0.95), suggestedModule: 'quote', reason: `Detectada${quotes.length > 1 ? 's' : ''} ${quotes.length} cita${quotes.length > 1 ? 's' : ''} textual${quotes.length > 1 ? 'es' : ''}.` });
        }
        if (imageCount >= 2 || bestDomain === 'luxury' || bestDomain === 'cultural' || bestDomain === 'urban_zine') {
            opportunities.push({ id: 'photo_dominance', label: 'Apertura / ensayo fotográfico', confidence: imageCount >= 2 ? 0.9 : 0.72, suggestedModule: 'heroImg', reason: imageCount >= 2 ? `${imageCount} imágenes disponibles para alternar peso visual.` : 'El dominio cultural/visual favorece páginas dominadas por fotografía.' });
        }
        if (bestDomain === 'avantgarde' || (words > 0 && words < 90)) {
            opportunities.push({ id: 'typo_manifesto', label: 'Página tipográfica / manifiesto', confidence: 0.78, suggestedModule: 'headline', reason: 'Texto breve o tono de manifiesto ideal para protagonismo tipográfico.' });
        }
        opportunities.push({ id: 'editorial_essay', label: 'Doble columna de lectura', confidence: words >= 120 ? 0.9 : 0.55, suggestedModule: 'body1', reason: words >= 120 ? `${words} palabras estructurables en capítulos respirados.` : 'Contenido listo para desarrollo editorial modular.' });
        opportunities.sort((a, b) => b.confidence - a.confidence);

        // Jerarquía de contenidos ordenada por protagonismo
        const hierarchy = [
            { level: 1, role: 'headline', label: 'Titular principal', excerpt: title.slice(0, 72), weight: 10 },
            ...(metrics.length ? [{ level: 2, role: 'kpiStrip', label: 'Cifras destacadas', excerpt: metrics.slice(0, 3).map(x => `${x.value} ${x.label}`).join(' · '), weight: 9 }] : []),
            ...(comparisons.length >= 2 ? [{ level: 2, role: 'chartPrimary', label: 'Comparativa gráfica', excerpt: `${comparisons.length} series numéricas`, weight: 9 }] : []),
            { level: 3, role: 'deck', label: 'Bajada / tesis', excerpt: subtitle.slice(0, 100), weight: 8 },
            ...(quotes.length ? [{ level: 3, role: 'quote', label: 'Cita clave', excerpt: quotes[0].text.slice(0, 88), weight: 8 }] : []),
            ...(timeline.length >= 2 ? [{ level: 4, role: 'dataTimeline', label: 'Secuencia temporal', excerpt: `${timeline.length} hitos (${timeline[0].marker} → ${timeline[timeline.length - 1].marker})`, weight: 7 }] : []),
            { level: 5, role: 'body1', label: 'Cuerpo editorial', excerpt: `${sections.length || 1} bloque${sections.length === 1 ? '' : 's'} · ${words} palabras`, weight: 6 }
        ].sort((a, b) => b.weight - a.weight);

        const dataRichness = round2(clamp((metrics.length * 0.22 + comparisons.length * 0.22 + timeline.length * 0.18), 0, 1));
        const quoteRichness = round2(clamp(quotes.length * 0.45, 0, 1));
        const visualRichness = round2(clamp(imageCount * 0.3 + (domainScores.cultural || 0) * 0.12 + (domainScores.luxury || 0) * 0.18, 0, 1));

        // Objetivo, audiencia y narrativa inferidos
        const objective = cleanText(input.objective || '', 120)
            || (dataRichness >= 0.45 ? 'Explicar datos complejos con rigor y claridad visual' : (bestDomain === 'avantgarde' ? 'Impactar y provocar reflexión mediante un manifiesto visual' : (bestDomain === 'luxury' ? 'Elevar la pieza con elegancia contemplativa y ritmo de libro' : 'Comunicar el tema con jerarquía editorial clara y memorable')));
        const audience = cleanText(input.audience || '', 100)
            || (bestDomain === 'scientific' || bestDomain === 'tech_systems' ? 'Lectores curiosos, profesionales y público técnico' : (bestDomain === 'urban_zine' ? 'Audiencia creativa, joven y culturalmente activa' : 'Lectores de revista contemporánea, diseño y cultura'));
        const narrative = dataRichness >= 0.45
            ? 'data_story'
            : (timeline.length >= 3 ? 'chronicle_timeline' : (bestDomain === 'avantgarde' ? 'cultural_manifesto' : (input.mode === 'social' ? 'social_sequence' : (visualRichness >= 0.65 ? 'visual_reportage' : 'monograph_essay'))));

        const mode = ['editorial', 'magazine', 'zine', 'social', 'infographic'].includes(input.mode) ? input.mode : 'magazine';
        const pageCount = clamp(parseInt(input.pageCount, 10) || (mode === 'editorial' ? 2 : (mode === 'zine' ? 9 : (mode === 'social' ? 5 : (mode === 'infographic' ? 1 : 9)))), 1, 16);
        const paperFormat = typeof input.paperFormat === 'string' && input.paperFormat ? input.paperFormat : (mode === 'social' ? 'ig_portrait' : (mode === 'zine' ? 'a7' : 'a4'));

        return {
            title,
            subtitle,
            topic: topic || title,
            theme: bestTheme,
            domain: bestDomain,
            objective,
            audience,
            narrative,
            mode,
            paperFormat,
            pageCount,
            rawText,
            wordCount: words,
            sections,
            quotes,
            metrics,
            comparisons,
            timeline,
            photoKeywords,
            imageCount,
            dataRichness,
            quoteRichness,
            visualRichness,
            opportunities,
            hierarchy,
            recommendedPageCount: clamp(Math.max(mode === 'editorial' ? 1 : 4, Math.ceil(words / 75) + (comparisons.length >= 2 ? 1 : 0) + (quotes.length ? 1 : 0) + (timeline.length >= 2 ? 1 : 0)), 1, 16),
            referencePatterns: Array.isArray(input.referencePatterns) ? input.referencePatterns.slice(0, 8) : [],
            anthology: sanitizeAnthology(input.anthology),
            cleanup: { removedCount: cleanup.removed.length, removed: cleanup.removed.slice(0, 40), author: cleanup.author, sources: cleanup.sources }
        };
    }

    function buildPageBehaviorPlan(pageCount, analysis, school) {
        const n = clamp(pageCount || 1, 1, 16);
        if (n === 1) return [{ page: 1, role: 'single', intent: 'Pieza integral de impacto inmediato' }];
        const pool = [];
        if (analysis.dataRichness >= 0.35 || school.id === 'scientific_atlas') pool.push('data_spread');
        pool.push('feature', 'photo_essay');
        if (analysis.quotes.length || school.id === 'classic_monograph') pool.push('quote_feature');
        if (school.id === 'riot_zine' || school.id === 'cultural_experimental') pool.push('manifesto');
        if (analysis.mode !== 'social') pool.push('rest');
        pool.push('editorial_mix');

        const plan = [];
        let lastRole = '';
        let poolCursor = 0;
        for (let i = 0; i < n; i++) {
            let role;
            if (i === 0) role = 'cover';
            else if (i === n - 1) role = analysis.mode === 'social' ? 'closing' : 'back';
            else if (i === 1 && n >= 4) role = 'opener';
            else if (i === n - 2 && n >= 5 && analysis.mode !== 'social') role = 'closing';
            else {
                const candidateIdx = poolCursor % pool.length;
                role = pool[candidateIdx];
                if (role === lastRole) role = pool[(candidateIdx + 1) % pool.length];
                poolCursor++;
            }
            lastRole = role;
            plan.push({ page: i + 1, role, intent: ROLE_INTENTS[role] || 'Desarrollo editorial' });
        }
        return plan;
    }

    const ROLE_INTENTS = {
        single: 'Placa única de impacto inmediato',
        cover: 'Portada de gancho: tesis visual dominante',
        opener: 'Apertura de capítulo e introducción narrativa',
        feature: 'Artículo principal con jerarquía editorial equilibrada',
        photo_essay: 'Reportaje visual dominado por fotografía',
        data_spread: 'Página analítica con KPIs, gráfico o cronología',
        quote_feature: 'Cita destacada como pieza gráfica protagonista',
        manifesto: 'Composición tipográfica expresiva de alto contraste',
        editorial_mix: 'Mixtura texto, cita lateral e imagen complementaria',
        rest: 'Descanso visual con amplio espacio negativo',
        closing: 'Síntesis narrativa y transición al cierre',
        back: 'Contraportada, créditos, fuentes y colofón'
    };

    function materializeProposal(school, analysis, score, idx, refs = []) {
        const bg = PAPER_BG[school.paperTheme] || '#ffffff';
        const safeAccent = ensureContrast(school.accentColor, bg, 4.5);
        const wcagRatio = round2(contrastRatioHex(safeAccent, bg));
        const recommendedFonts = recommendFontsForTrend ? recommendFontsForTrend(school.fontPair, { limit: 6 }) : [];
        const pickFontName = (role, fallback) => {
            const hit = recommendedFonts.find(f => f.role === role);
            return hit ? hit.name : fallback;
        };
        return {
            id: `${school.id}_${idx + 1}`,
            schoolId: school.id,
            name: school.name,
            description: school.description,
            communicativeIntent: school.communicativeIntent,
            editorialStyle: school.editorialStyle,
            palette: {
                paperTheme: school.paperTheme,
                paperBg: bg,
                accentColor: safeAccent,
                accentName: school.accentName,
                wcagRatio
            },
            typography: {
                fontPair: school.fontPair,
                bodyAlign: school.bodyAlign,
                dropCapStyle: school.dropCapStyle,
                displayHint: pickFontName('display', school.fontPair),
                bodyHint: pickFontName('body', 'Inter'),
                trendFonts: recommendedFonts.slice(0, 3).map(f => f.name)
            },
            visualHierarchy: school.visualHierarchy,
            graphicLanguage: school.graphicLanguage,
            photoTreatment: school.imageFilter,
            photoTreatmentDesc: school.photoTreatment,
            grid: {
                gridFamily: school.gridFamily,
                cols: school.cols,
                rows: school.rows,
                gap: school.gap,
                margin: school.margin,
                baselineStep: school.baselineStep
            },
            density: school.density,
            decorativeResources: school.decoratives.slice(),
            narrativeStrategy: school.narrativeStrategy,
            pageBehavior: buildPageBehaviorPlan(analysis.pageCount, analysis, school),
            // Fase 4: patrones abstractos que han inspirado esta dirección (nunca la obra original) y su sesgo de composición
            references: refs.slice(0, 4).map(r => ({ id: r.id, name: r.name || r.id, origin: r.origin || 'user' })),
            referenceBias: refs.length && patternsToBias ? patternsToBias(refs) : null,
            score: Math.round(clamp(score, 0, 100))
        };
    }

    /** Puntúa cada escuela de diseño según el contenido (dominio, datos, citas, modo y referencias). */
    function rankSchools(a, refs) {
        return SCHOOL_IDS.map(id => {
            const school = ART_SCHOOLS[id];
            let s = (school.affinities[a.domain] || 0.55) * 70;
            if (a.dataRichness >= 0.45 && id === 'scientific_atlas') s += 20;
            if (a.dataRichness >= 0.45 && id === 'swiss_international') s += 10;
            if (a.quoteRichness >= 0.4 && id === 'classic_monograph') s += 14;
            if (a.mode === 'zine' && (id === 'riot_zine' || id === 'cultural_experimental')) s += 18;
            if (a.mode === 'social' && (id === 'riot_zine' || id === 'urban_streetwear' || id === 'swiss_international')) s += 14;
            if (a.mode === 'infographic' && (id === 'scientific_atlas' || id === 'swiss_international')) s += 20;
            // Influencia ligera de patrones abstractos (Fase 4)
            for (const r of refs) {
                if (r && r.gridFamily === school.gridFamily) s += 8;
                if (r && r.density === school.density) s += 4;
            }
            return { school, score: clamp(s, 35, 99) };
        }).sort((x, y) => y.score - x.score);
    }

    /**
     * B. Art Director: genera exactamente 3 direcciones artísticas genuinamente diferenciadas
     * (3 familias de retícula y 3 pares tipográficos distintos). `variantSeed` rota alternativas.
     */
    function proposeArtDirections(analysis, opts = {}) {
        const a = analysis || analyzeEditorialContent({});
        const seed = Math.max(0, parseInt(opts.variantSeed, 10) || 0);
        const refs = Array.isArray(opts.referencePatterns) ? opts.referencePatterns : (a.referencePatterns || []);

        const ranked = rankSchools(a, refs);

        // Seleccionar 3 escuelas garantizando distintas familias de retícula y pares tipográficos
        const rotated = seed > 0 ? ranked.slice(seed % ranked.length).concat(ranked.slice(0, seed % ranked.length)) : ranked;
        const chosen = [];
        const usedGrids = new Set();
        const usedFonts = new Set();
        for (const entry of rotated) {
            if (chosen.length >= 3) break;
            if (usedGrids.has(entry.school.gridFamily) || usedFonts.has(entry.school.fontPair)) continue;
            usedGrids.add(entry.school.gridFamily);
            usedFonts.add(entry.school.fontPair);
            chosen.push(entry);
        }
        return chosen.map((entry, idx) => materializeProposal(entry.school, a, entry.score, idx, refs));
    }

    function selectAutoArtDirection(proposals, analysis) {
        if (!Array.isArray(proposals) || !proposals.length) {
            const gen = proposeArtDirections(analysis);
            return { proposal: gen[0], reason: 'Seleccionada automáticamente por afinidad temática y riqueza de contenido.' };
        }
        const best = proposals.slice().sort((a, b) => (b.score || 0) - (a.score || 0))[0];
        return {
            proposal: best,
            reason: `${best.name} (${best.score}/100) ofrece la mayor afinidad con el dominio "${(analysis && analysis.domain) || 'editorial'}" y su narrativa.`
        };
    }

    /** Permite al usuario modificar cualquier atributo de una propuesta manteniendo contraste WCAG válido. */
    function customizeArtDirection(proposal, overrides = {}) {
        const copy = JSON.parse(JSON.stringify(proposal));
        if (typeof overrides.name === 'string' && overrides.name.trim()) copy.name = overrides.name.trim().slice(0, 80);
        if (typeof overrides.gridFamily === 'string' && overrides.gridFamily) {
            copy.grid.gridFamily = overrides.gridFamily;
            copy.grid.rows = overrides.gridFamily === 'brockmann' ? 8 : 6;
            copy.grid.cols = 4;
        }
        if (typeof overrides.fontPair === 'string' && overrides.fontPair) copy.typography.fontPair = overrides.fontPair;
        if (typeof overrides.paperTheme === 'string' && PAPER_BG[overrides.paperTheme]) {
            copy.palette.paperTheme = overrides.paperTheme;
            copy.palette.paperBg = PAPER_BG[overrides.paperTheme];
        }
        if (typeof overrides.accentColor === 'string' && /^#[0-9a-f]{6}$/i.test(overrides.accentColor.trim())) {
            copy.palette.accentColor = overrides.accentColor.trim().toLowerCase();
        }
        if (typeof overrides.imageFilter === 'string' && ['normal', 'bw', 'duotone'].includes(overrides.imageFilter)) {
            copy.photoTreatment = overrides.imageFilter;
        }
        if (typeof overrides.density === 'string' && ['airy', 'balanced', 'dense', 'monumental'].includes(overrides.density)) {
            copy.density = overrides.density;
        }
        if (typeof overrides.dropCapStyle === 'string' && ['auto', 'none', '2line', '3line', 'box', 'leadin'].includes(overrides.dropCapStyle)) {
            copy.typography.dropCapStyle = overrides.dropCapStyle;
        }
        if (typeof overrides.continuityStyle === 'string' && ['swiss_flow', 'editorial_ribbon', 'diagonal_vanguard', 'typo_bridge'].includes(overrides.continuityStyle)) {
            copy.continuityStyle = overrides.continuityStyle;
        }
        copy.palette.accentColor = ensureContrast(copy.palette.accentColor, copy.palette.paperBg, 4.5);
        copy.palette.wcagRatio = round2(contrastRatioHex(copy.palette.accentColor, copy.palette.paperBg));
        return copy;
    }

    // Escala filas diseñadas sobre base 6 hacia `rows` (p. ej. 4×8 en Brockmann) sin salir de rango.
    function scaleSlot(s, cols, rows) {
        const C = cols || 4;
        const R = rows || 6;
        const r = clamp(Math.round(((s.r - 1) / 6) * R) + 1, 1, R);
        const rEnd = clamp(Math.round(((s.r - 1 + s.rs) / 6) * R), r, R);
        const c = clamp(s.c, 1, C);
        const cs = clamp(s.cs, 1, C - c + 1);
        return { c, cs, r, rs: Math.max(1, rEnd - r + 1) };
    }

    function pickBodyForPage(analysis, pageIdx) {
        if (analysis.sections && analysis.sections.length) {
            const take = [];
            for (let k = 0; k < Math.min(2, analysis.sections.length); k++) {
                take.push(analysis.sections[(pageIdx + k) % analysis.sections.length]);
            }
            return take.join(' ');
        }
        return analysis.rawText || `Desarrollo editorial de la página ${pageIdx + 1} centrado en ${analysis.topic || analysis.title}.`;
    }

    function buildPageElements(role, pageIdx, totalPages, analysis, proposal) {
        const cols = proposal.grid.cols || 4;
        const rows = proposal.grid.rows || 6;
        const S = (c, cs, r, rs) => scaleSlot({ c, cs, r, rs }, cols, rows);
        const folio = `PÁG. ${String(pageIdx + 1).padStart(2, '0')} / ${String(totalPages).padStart(2, '0')}`;
        const pub = (analysis.topic || analysis.title || 'ATELIER').toUpperCase().slice(0, 26);
        const quoteObj = analysis.quotes.length
            ? analysis.quotes[pageIdx % analysis.quotes.length]
            : { text: `«${analysis.subtitle.slice(0, 120)}»`, author: 'DIRECCIÓN EDITORIAL' };
        const bodyTxt = pickBodyForPage(analysis, pageIdx);
        const pageHeadline = pageIdx === 0
            ? analysis.title.toUpperCase().slice(0, 68)
            : ((analysis.sections[pageIdx - 1] && analysis.sections[pageIdx - 1].split(/[.!?]/)[0].slice(0, 56).toUpperCase())
                || `${analysis.topic.toUpperCase().slice(0, 32)} · ${String(pageIdx + 1).padStart(2, '0')}`);

        const elems = [];
        const hasDecor = (d) => proposal.decorativeResources.includes(d);

        if (role === 'cover') {
            elems.push(
                { type: 'masthead', slot: S(1, 4, 1, 1), content: { pub, issue: proposal.name.toUpperCase(), date: 'EDICIÓN ESPECIAL', meta: folio } },
                { type: 'headline', slot: S(1, 4, 2, 1), content: { text: pageHeadline } },
                { type: 'heroImg', slot: S(1, 3, 3, 3), content: { caption: `FIG. 01 — ${analysis.photoKeywords.slice(0, 3).join(', ') || analysis.topic}` } },
                { type: 'deck', slot: S(4, 1, 3, 2), content: { kicker: proposal.editorialStyle.slice(0, 26).toUpperCase(), text: analysis.subtitle } },
                { type: 'colophon', slot: S(4, 1, 5, 2), content: { title: 'DIRECCIÓN', text: proposal.communicativeIntent } }
            );
        } else if (role === 'data_spread') {
            const kpis = analysis.metrics.length
                ? analysis.metrics.slice(0, 3)
                : [{ value: String(totalPages), label: 'Páginas', delta: 'PLAN' }, { value: String(analysis.wordCount || 120), label: 'Palabras', delta: 'TEXTO' }, { value: `${proposal.palette.wcagRatio}:1`, label: 'Contraste', delta: 'WCAG' }];
            const series = analysis.comparisons.length >= 2
                ? analysis.comparisons.slice(0, 6).map((c, ci) => ({ label: c.label, value: c.value, highlight: ci === 0 }))
                : [{ label: 'Datos', value: Math.max(20, Math.round(analysis.dataRichness * 100)) }, { label: 'Citas', value: Math.max(15, Math.round(analysis.quoteRichness * 100)) }, { label: 'Visual', value: Math.max(25, Math.round(analysis.visualRichness * 100)), highlight: true }];
            const chartUnit = (analysis.comparisons[0] && analysis.comparisons[0].unit) || '%';
            elems.push(
                { type: 'masthead', slot: S(1, 4, 1, 1), content: { pub, issue: 'SÍNTESIS DE DATOS', date: '', meta: folio } },
                { type: 'kpiStrip', slot: S(1, 4, 2, 1), content: { title: 'MÉTRICAS CLAVE', items: kpis } },
                { type: 'chartPrimary', slot: S(1, analysis.timeline.length >= 2 ? 2 : 4, 3, 3), content: { chartType: series.length > 4 ? 'lollipop' : 'bars', title: 'Comparativa principal', unit: chartUnit, series, note: analysis.comparisons.length >= 2 ? 'Extraído del contenido analizado.' : 'Balance editorial del contenido analizado.' } }
            );
            if (analysis.timeline.length >= 2) {
                elems.push({ type: 'dataTimeline', slot: S(3, 2, 3, 3), content: { title: 'CRONOLOGÍA', steps: analysis.timeline.slice(0, 4) } });
            }
            elems.push({ type: 'colophon', slot: S(1, 4, 6, 1), content: { title: 'FUENTE & METODOLOGÍA', text: `Concepto ${proposal.name} · ${analysis.objective}` } });
        } else if (role === 'quote_feature') {
            elems.push(
                { type: 'masthead', slot: S(1, 4, 1, 1), content: { pub, issue: 'VOZ DESTACADA', date: '', meta: folio } },
                { type: 'quote', slot: S(1, 3, 2, 4), content: quoteObj },
                { type: 'secondaryImg', slot: S(4, 1, 2, 4), content: { caption: `FIG. 0${pageIdx + 1}` } },
                { type: 'colophon', slot: S(1, 4, 6, 1), content: { title: 'PAUSA', text: `${proposal.name} · ${folio}` } }
            );
        } else if (role === 'photo_essay') {
            elems.push(
                { type: 'heroImg', slot: S(1, 4, 1, 4), content: { caption: `ENSAYO VISUAL — ${analysis.photoKeywords.slice(0, 4).join(' · ') || analysis.topic}` } },
                { type: 'headline', slot: S(1, 2, 5, 2), content: { text: pageHeadline } },
                { type: 'body1', slot: S(3, 2, 5, 2), content: { text: bodyTxt } }
            );
        } else if (role === 'manifesto') {
            elems.push(
                { type: 'masthead', slot: S(1, 4, 1, 1), content: { pub, issue: 'MANIFIESTO', date: '', meta: folio } },
                { type: 'headline', slot: S(1, 4, 2, 3), content: { text: pageHeadline } },
                { type: 'quote', slot: S(1, 2, 5, 2), content: quoteObj },
                { type: 'body1', slot: S(3, 2, 5, 2), content: { text: bodyTxt } }
            );
        } else if (role === 'rest') {
            elems.push(
                { type: 'quote', slot: S(2, 2, 2, 3), content: quoteObj },
                { type: 'colophon', slot: S(1, 4, 6, 1), content: { title: 'DESCANSO VISUAL', text: `${pub} · ${folio}` } }
            );
        } else if (role === 'opener') {
            elems.push(
                { type: 'masthead', slot: S(1, 4, 1, 1), content: { pub, issue: 'APERTURA', date: '', meta: folio } },
                { type: 'headline', slot: S(1, 3, 2, 2), content: { text: pageHeadline } },
                { type: 'deck', slot: S(4, 1, 2, 2), content: { kicker: 'TESIS', text: analysis.subtitle } },
                { type: 'body1', slot: S(1, 2, 4, 3), content: { text: bodyTxt } },
                { type: 'heroImg', slot: S(3, 2, 4, 3), content: { caption: `FIG. 0${pageIdx + 1}` } }
            );
        } else if (role === 'back' || role === 'closing') {
            elems.push(
                { type: 'masthead', slot: S(1, 4, 1, 1), content: { pub, issue: role === 'back' ? 'CONTRAPORTADA' : 'CIERRE', date: '', meta: folio } },
                { type: 'headline', slot: S(1, 2, 2, 2), content: { text: role === 'back' ? 'COLOFÓN & ARCHIVO' : 'CONCLUSIÓN' } },
                { type: 'body1', slot: S(3, 2, 2, 3), content: { text: bodyTxt } },
                { type: 'quote', slot: S(1, 2, 4, 2), content: quoteObj },
                { type: 'colophon', slot: S(1, 4, 6, 1), content: { title: 'ATELIER MODULAR · DIRECCIÓN DE ARTE', text: `${proposal.name} · ${proposal.editorialStyle} · ${folio}` } }
            );
        } else {
            // feature / editorial_mix con alternancia izquierda/derecha
            const flip = pageIdx % 2 === 1;
            elems.push(
                { type: 'masthead', slot: S(1, 4, 1, 1), content: { pub, issue: `SECCIÓN 0${pageIdx + 1}`, date: '', meta: folio } },
                { type: 'headline', slot: S(1, 4, 2, 1), content: { text: pageHeadline } },
                { type: 'heroImg', slot: flip ? S(3, 2, 3, 2) : S(1, 2, 3, 2), content: { caption: `FIG. 0${pageIdx + 1}` } },
                { type: 'body1', slot: flip ? S(1, 2, 3, 3) : S(3, 2, 3, 3), content: { text: bodyTxt } },
                { type: 'colophon', slot: flip ? S(3, 2, 5, 2) : S(1, 2, 5, 2), content: { title: 'NOTA', text: analysis.objective } }
            );
        }

        if (hasDecor('registration') && (role === 'cover' || role === 'manifesto' || role === 'back')) {
            elems.push({ type: 'overprint', overprintKind: 'target', position: { x: 0.9, y: 0.08 }, scale: 0.72, rot: 0, text: `REG // ${String(pageIdx + 1).padStart(2, '0')}`, color: proposal.palette.accentColor });
        }
        if (hasDecor('stickers') && role === 'cover') {
            elems.push({ type: 'overprint', overprintKind: 'sticker', position: { x: 0.84, y: 0.86 }, scale: 0.85, rot: 8, text: proposal.name.toUpperCase().slice(0, 16), color: proposal.palette.accentColor });
        } else if (hasDecor('folios') && role === 'rest') {
            elems.push({ type: 'overprint', overprintKind: 'serial', position: { x: 0.82, y: 0.86 }, scale: 0.8, rot: 0, text: folio, color: proposal.palette.accentColor });
        }
        return elems;
    }

    /**
     * C. Traduce (analysis + proposal) a un DesignSpec completo y lo compila con `design-spec.js`.
     */
    function buildDesignSpecFromDirection(analysis, proposal, opts = {}) {
        const a = analysis || analyzeEditorialContent({});
        let p = proposal || proposeArtDirections(a)[0];
        const mode = opts.mode || a.mode || 'magazine';
        // En un fanzine A7 o en una placa de redes, los márgenes y canales de la escuela se pasan de largo: se limitan a los del modo,
        // porque con ellos una columna queda de 30 px y cualquier titular saldría cortado.
        // La línea base también: con 16 px en una hoja A7 (nativa 10 px) cada línea ocupa casi el doble y el texto se corta.
        const modeCaps = mode === 'zine' ? { margin: 12, gap: 6, baselineStep: 10 } : (mode === 'social' ? { margin: 24, gap: 10, baselineStep: 18 } : null);
        if (modeCaps && p.grid && (p.grid.margin > modeCaps.margin || p.grid.gap > modeCaps.gap || p.grid.baselineStep !== modeCaps.baselineStep)) {
            p = JSON.parse(JSON.stringify(p));
            p.grid.margin = Math.min(p.grid.margin, modeCaps.margin);
            p.grid.gap = Math.min(p.grid.gap, modeCaps.gap);
            p.grid.baselineStep = modeCaps.baselineStep;
        }
        // Redes e infografía trabajan siempre sobre una retícula 4×6: una escuela de 4×8 (Brockmann) se adapta aquí.
        if ((mode === 'social' || mode === 'infographic') && p.grid && (p.grid.rows !== 6 || p.grid.cols !== 4)) {
            p = JSON.parse(JSON.stringify(p));
            p.grid.cols = 4;
            p.grid.rows = 6;
        }
        const pageCount = clamp(parseInt(opts.pageCount, 10) || a.pageCount || p.pageBehavior.length || 1, 1, 16);
        const plan = (p.pageBehavior && p.pageBehavior.length === pageCount) ? p.pageBehavior : buildPageBehaviorPlan(pageCount, a, p);
        const paperFormat = opts.paperFormat || a.paperFormat || (mode === 'social' ? 'ig_portrait' : (mode === 'zine' ? 'a7' : 'a4'));

        // Composition Engine (Fase 3): una variante compositiva distinta por página; si no está cargado se usa el plan fijo.
        const composed = composePublication ? composePublication({ analysis: a, proposal: p, plan, seed: opts.seed, mode, paperFormat }) : null;
        const bridgeOverrides = composed && composed.continuity && composed.continuity.bridgeOverrides && mode === 'social' ? composed.continuity.bridgeOverrides : null;

        const rawSpec = {
            version: DESIGN_SPEC_VERSION,
            document: {
                id: `ad_${p.schoolId}_${Date.now().toString(36)}`,
                title: a.title,
                conceptId: p.id,
                conceptName: p.name,
                conceptSummary: p.description,
                mode,
                paperFormat,
                pageCount,
                theme: a.theme,
                objective: a.objective,
                audience: a.audience,
                narrative: a.narrative,
                referenceIds: (a.referencePatterns || []).map(r => r && r.id).filter(Boolean),
                generatedAt: opts.generatedAt || Date.now(),
                ...(mode === 'social' ? { socialKind: pageCount === 1 && paperFormat === 'ig_story' ? 'story_single' : 'carousel', continuous: pageCount > 1, continuityStyle: p.continuityStyle || 'swiss_flow', ...(bridgeOverrides ? { bridgeOverrides } : {}) } : {}),
                ...(mode === 'infographic' ? { infographicFormat: paperFormat === 'a3' ? 'poster_a3' : 'poster_a4', infographicStyle: p.schoolId === 'scientific_atlas' ? 'tech_press' : 'editorial_swiss', dataPalette: p.schoolId === 'scientific_atlas' ? 'okabe_ito' : 'editorial_ink' } : {})
            },
            designSystem: {
                gridFamily: p.grid.gridFamily,
                cols: p.grid.cols,
                rows: p.grid.rows,
                gap: p.grid.gap,
                margin: p.grid.margin,
                baselineStep: p.grid.baselineStep,
                paperTheme: p.palette.paperTheme,
                accentColor: p.palette.accentColor,
                accentName: p.palette.accentName,
                imageFilter: p.photoTreatment,
                fontPair: p.typography.fontPair,
                bodyAlign: p.typography.bodyAlign,
                dropCap: p.typography.dropCapStyle !== 'none',
                dropCapStyle: p.typography.dropCapStyle,
                density: p.density,
                decoratives: p.decorativeResources
            },
            pages: plan.map((entry, idx) => ({
                number: idx + 1,
                role: composed ? composed.pages[idx].role : entry.role,
                title: composed ? ((composed.pages[idx].role !== entry.role && ROLE_INTENTS[composed.pages[idx].role]) || entry.intent) : entry.intent,
                density: composed ? composed.pages[idx].density : (entry.role === 'rest' ? 'airy' : p.density),
                templateIndex: idx % 5,
                mirrorHorizontal: idx % 2 === 1,
                continuityNote: `${p.narrativeStrategy} (${idx + 1}/${plan.length})${composed ? ` · ${composed.pages[idx].variantId}` : ''}`,
                elements: composed ? composed.pages[idx].elements : buildPageElements(entry.role, idx, plan.length, a, p)
            }))
        };

        const compiled = compileDesignSpecToProjectPatch ? compileDesignSpecToProjectPatch(rawSpec, opts.ctx || {}) : null;
        return {
            ok: compiled ? compiled.ok : true,
            spec: compiled && compiled.spec ? compiled.spec : rawSpec,
            compiled,
            errors: compiled ? compiled.errors : [],
            warnings: compiled ? compiled.warnings : [],
            composition: composed ? composed.report : null,
            continuity: composed ? composed.continuity : null
        };
    }

    /** D. Adaptador Prompt JSON: genera prompt estricto para IA externa (ChatGPT/Gemini/Claude). */
    function buildArtDirectionPrompt(analysis, opts = {}) {
        const a = analysis || analyzeEditorialContent({});
        const count = clamp(parseInt(opts.pageCount, 10) || a.pageCount || 4, 1, 16);
        const mode = opts.mode || a.mode || 'magazine';
        return [
            'Eres un Director de Arte Editorial sénior. Responde ÚNICAMENTE con JSON válido (sin markdown ni texto extra).',
            `Proyecto: "${a.title}" | Dominio: ${a.domain} | Modo: ${mode} | Páginas: ${count} | Formato: ${a.paperFormat}`,
            `Objetivo: ${a.objective}`,
            `Audiencia: ${a.audience}`,
            `Datos detectados: ${a.metrics.length} KPIs, ${a.comparisons.length} comparativas, ${a.timeline.length} hitos, ${a.quotes.length} citas.`,
            ...((a.referencePatterns || []).length
                ? [`Patrones de referencia (principios abstractos, no copies obras): ${(a.referencePatterns || []).slice(0, 6).map(r => `${r.name || r.id} [retícula ${r.gridFamily || '?'}, densidad ${r.density || '?'}${r.composeTags && r.composeTags.prefer && r.composeTags.prefer.length ? ', rasgos: ' + r.composeTags.prefer.slice(0, 4).join('/') : ''}]`).join('; ')}.`]
                : []),
            '',
            'Devuelve un objeto JSON con esta estructura exacta (3 propuestas genuinamente distintas en retícula, tipografía y densidad):',
            JSON.stringify({
                proposals: [{
                    id: 'concept_1',
                    name: 'Nombre del concepto',
                    description: 'Dirección artística diferenciada',
                    communicativeIntent: 'Intención comunicativa',
                    gridFamily: 'modular | vandegraaf | asymmetric_column | constructivist | brutalist | collage | streetwear | riot | brockmann',
                    fontPair: 'highcontrast | brutalist_exp | hybrid_max | classic | swiss | brutalist | avant | editorial',
                    paperTheme: 'white | cream | blush | sage | black | navy',
                    accentColor: '#e11d48',
                    imageFilter: 'normal | bw | duotone',
                    density: 'airy | balanced | dense | monumental',
                    dropCapStyle: 'auto | none | 2line | 3line | box | leadin',
                    narrativeStrategy: 'Estrategia narrativa multipágina'
                }]
            }, null, 2),
            'Reglas: en cada campo con opciones separadas por "|" escribe UNA sola, tal cual está escrita (minúsculas, sin la barra). accentColor en formato #rrggbb. Sin comentarios ni comas finales en el JSON.'
        ].join('\n');
    }

    const SIZE_LADDER = {
        // Del más pequeño al más grande: lo que se puede cambiar para que el artículo quepa, sin tocar el texto.
        zine: [{ paperFormat: 'a7', label: 'Fanzine A7' }, { paperFormat: 'a5', label: 'Fanzine A5' }, { paperFormat: 'a4', label: 'Fanzine A4' }],
        social: [4, 6, 8, 10].map(n => ({ pageCount: n, label: n + ' placas' })),
        magazine: [4, 6, 8, 10, 12, 16].map(n => ({ pageCount: n, label: n + ' páginas' })),
        editorial: [2, 4, 6, 8, 12, 16].map(n => ({ pageCount: n, label: n + ' páginas' }))
    };

    /**
     * Si el artículo no cabe, calcula con el motor real qué tamaño de publicación sí lo admite (formato del fanzine, número de
     * páginas o de placas), en vez de limitarse a avisar del sobrante. Devuelve null si ya cabe o no hay artículo.
     * Cada opción trae lo que se debe cambiar (`apply`) y cuánto texto quedaría fuera.
     */
    function suggestPublicationSize(analysis, proposal, input = {}) {
        const mode = input.mode || (analysis && analysis.mode) || 'magazine';
        const ladder = SIZE_LADDER[mode];
        if (!ladder || !analysis || !proposal) return null;
        // La composición varía con la semilla: se prueban varias y se toma el PEOR caso, para no prometer un tamaño que luego no alcance.
        const SEEDS = [3, 7, 11];
        const external = typeof proposal.id === 'string' && proposal.id.startsWith('ext_');
        const flowFor = (opts, rebuild) => {
            let worst = null;
            // Al cambiar páginas o formato, la app regenera el análisis y las propuestas: aquí se hace igual, para no prometer algo distinto.
            let an = analysis, prop = proposal;
            if (rebuild) {
                an = analyzeEditorialContent(Object.assign({ title: analysis.title, topic: analysis.topic, rawText: analysis.rawText, objective: analysis.objective, audience: analysis.audience, theme: analysis.theme, referencePatterns: analysis.referencePatterns, anthology: analysis.anthology }, input, { mode, pageCount: opts.pageCount, paperFormat: opts.paperFormat }));
                prop = external ? proposal : (proposeArtDirections(an).find(p => p.schoolId === proposal.schoolId) || proposeArtDirections(an)[0]);
            }
            for (const seed of SEEDS) {
                const res = buildDesignSpecFromDirection(an, prop, Object.assign({ mode, seed }, opts));
                const f = res && res.ok && res.composition ? res.composition.textFlow : null;
                if (!f) return null;
                if (!worst || f.leftoverChars > worst.leftoverChars) worst = f;
            }
            return worst;
        };
        const base = flowFor({ pageCount: input.pageCount, paperFormat: input.paperFormat });
        if (!base || !(base.total > 0) || !(base.leftoverChars > 0)) return null;
        const options = [];
        for (const step of ladder) {
            const apply = { mode };
            if (step.paperFormat) { if (step.paperFormat === input.paperFormat) continue; apply.paperFormat = step.paperFormat; apply.pageCount = input.pageCount; }
            if (step.pageCount) { if (step.pageCount <= (input.pageCount || 0)) continue; apply.pageCount = step.pageCount; apply.paperFormat = input.paperFormat; }
            const f = flowFor(apply, true);
            if (!f) continue;
            options.push({ label: step.label, apply, placed: f.placed, leftoverChars: f.leftoverChars, fits: f.leftoverChars === 0 });
            if (f.leftoverChars === 0) break; // la primera que cabe basta: las mayores no se calculan
        }
        const better = options.filter(o => o.leftoverChars < base.leftoverChars);
        const firstFit = better.find(o => o.fits);
        const shown = [];
        if (firstFit) {
            // La más pequeña que cabe, y una intermedia si la hay (para quien prefiera no llegar tan lejos).
            const mid = better.filter(o => !o.fits && o.leftoverChars <= base.leftoverChars * 0.6).pop();
            if (mid) shown.push(mid);
            shown.push(firstFit);
        } else if (better.length) {
            shown.push(better[better.length - 1]); // ninguna cabe entera: la que más aprovecha
        }
        return { total: base.total, current: { placed: base.placed, leftoverChars: base.leftoverChars }, options: shown, canFit: !!firstFit };
    }

    function buildApiRequestPayload(analysis, opts = {}) {
        return {
            model: cleanText(opts.model || 'gpt-4o-mini', 80),
            temperature: 0.7,
            messages: [
                { role: 'system', content: 'Responde exclusivamente con un objeto JSON válido para Atelier Modular.' },
                { role: 'user', content: buildArtDirectionPrompt(analysis, opts) }
            ]
        };
    }

    // Las familias que el prompt le ofrece a la IA: todas deben poder elegirse, aunque ninguna escuela las use por defecto.
    const PROMPT_GRID_FAMILIES = ['modular', 'vandegraaf', 'asymmetric_column', 'constructivist', 'brutalist', 'collage', 'streetwear', 'riot', 'brockmann'];
    const FONT_PAIRS = ['highcontrast', 'brutalist_exp', 'hybrid_max', 'classic', 'swiss', 'brutalist', 'avant', 'editorial'];
    const FILTERS = ['normal', 'bw', 'duotone'];
    const DENSITY_IDS = ['airy', 'balanced', 'dense', 'monumental'];
    const DROPCAPS = ['auto', 'none', '2line', '3line', 'box', 'leadin'];
    // Sinónimos que una IA usa de verdad (en español e inglés) para cada opción del prompt.
    const CHOICE_ALIASES = {
        gridFamily: { suizo: 'modular', suiza: 'modular', grid: 'modular', reticula: 'modular', mullerbrockmann: 'brockmann', josefmullerbrockmann: 'brockmann', columnasasimetricas: 'asymmetric_column', asimetrica: 'asymmetric_column', asymmetric: 'asymmetric_column', constructivista: 'constructivist', brutalista: 'brutalist', brutalismo: 'brutalist', zine: 'riot', fanzine: 'riot', callejero: 'streetwear', urbano: 'streetwear' },
        fontPair: { suizo: 'swiss', neogrotesca: 'swiss', clasico: 'classic', serif: 'classic', altocontraste: 'highcontrast', contrasteelevado: 'highcontrast', experimental: 'brutalist_exp', brutalistaexperimental: 'brutalist_exp', brutalista: 'brutalist', vanguardia: 'avant', avantgarde: 'avant', hibrido: 'hybrid_max', hybrid: 'hybrid_max', moderno: 'editorial' },
        paperTheme: { blanco: 'white', crema: 'cream', beige: 'cream', marfil: 'cream', ivory: 'cream', rosa: 'blush', rubor: 'blush', pink: 'blush', salvia: 'sage', verde: 'sage', green: 'sage', negro: 'black', oscuro: 'black', dark: 'black', azulmarino: 'navy', marino: 'navy', azul: 'navy', blue: 'navy' },
        imageFilter: { blancoynegro: 'bw', byn: 'bw', bn: 'bw', grayscale: 'bw', greyscale: 'bw', monocromo: 'bw', monochrome: 'bw', escaladegrises: 'bw', bwhighcontrast: 'bw', none: 'normal', original: 'normal', ninguno: 'normal', color: 'normal', duotono: 'duotone', bicromia: 'duotone', duotonetint: 'duotone' },
        density: { aireado: 'airy', aireada: 'airy', ligero: 'airy', ligera: 'airy', spacious: 'airy', equilibrado: 'balanced', equilibrada: 'balanced', medio: 'balanced', media: 'balanced', denso: 'dense', densa: 'dense', compacto: 'dense', compacta: 'dense', monumentales: 'monumental' },
        dropCapStyle: { ninguna: 'none', ninguno: 'none', sincapitular: 'none', no: 'none', automatica: 'auto', automatico: 'auto', '2lineas': '2line', '2lines': '2line', dos: '2line', twoline: '2line', '3lineas': '3line', '3lines': '3line', tres: '3line', threeline: '3line', caja: 'box', recuadro: 'box', cuadro: 'box', boxed: 'box', leadin: 'leadin', entrada: 'leadin', versalitas: 'leadin' }
    };
    const PROPOSAL_LIST_KEYS = ['proposals', 'propuestas', 'directions', 'direcciones', 'concepts', 'conceptos', 'options', 'opciones', 'proposal', 'propuesta'];

    /** Puntuación honesta de una propuesta importada: la afinidad real de su retícula con el contenido, no un número fijo. */
    function gridAffinity(analysis, gridFamily, refs) {
        const hit = rankSchools(analysis, refs).find(e => e.school.gridFamily === gridFamily);
        return hit ? Math.round(hit.score) : 50;
    }

    /**
     * Lee una respuesta externa (DesignSpec o propuestas). Tolera lo que las IA hacen de verdad: texto alrededor, ```json,
     * comas finales, «Black» por «black», «blanco y negro» por «bw». Cada reparación y cada valor corregido o descartado se
     * devuelve en `warnings`; nada se sustituye sin avisar.
     */
    function parseExternalArtDirectionReply(rawText, analysis, ctx = {}) {
        const fail = (msg, warnings = []) => ({ ok: false, kind: null, spec: null, proposals: [], warnings, errors: [msg] });
        const got = AiReplyLib.extractJson(rawText);
        if (!got.ok) return fail(got.error, got.repairs);
        const parsed = got.value;
        const warnings = got.repairs.slice();

        const a = analysis || analyzeEditorialContent({});
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && (parsed.document || Array.isArray(parsed.pages))) {
            const v = validateDesignSpec ? validateDesignSpec(parsed, ctx) : { ok: false, spec: null, errors: ['validateDesignSpec no disponible'], warnings: [] };
            return { ok: v.ok, kind: 'spec', spec: v.spec, proposals: [], warnings: warnings.concat(v.warnings || []), errors: v.errors };
        }
        const list = AiReplyLib.findList(parsed, PROPOSAL_LIST_KEYS);
        if (list && list.length) {
            const base = proposeArtDirections(a);
            const refs = a.referencePatterns || [];
            const gridIds = PROMPT_GRID_FAMILIES;
            if (list.length > 3) warnings.push(`la IA devolvió ${list.length} propuestas: se usan las 3 primeras`);
            const proposals = list.slice(0, 3).map((item, idx) => {
                const seed = base[idx] || base[0];
                const raw = item && typeof item === 'object' && !Array.isArray(item) ? item : {};
                const tag = `Propuesta ${idx + 1}`;
                const choose = (field, allowed) => {
                    const v = raw[field];
                    if (v === undefined || v === null || v === '') { warnings.push(`${tag}: falta «${field}», se mantiene «${seedValue(seed, field)}»`); return undefined; }
                    const m = AiReplyLib.matchChoice(v, allowed, CHOICE_ALIASES[field]);
                    if (m.value === undefined) { warnings.push(`${tag}: ${field} «${String(v).slice(0, 30)}» no es una opción válida, se mantiene «${seedValue(seed, field)}»`); return undefined; }
                    if (m.how === 'alias' || m.how === 'alternative') warnings.push(`${tag}: ${field} «${String(v).slice(0, 30)}» se entendió como «${m.value}»`);
                    return m.value;
                };
                let accent;
                if (raw.accentColor !== undefined && raw.accentColor !== null && raw.accentColor !== '') {
                    accent = AiReplyLib.toHexColor(String(raw.accentColor));
                    if (!accent) warnings.push(`${tag}: accentColor «${String(raw.accentColor).slice(0, 30)}» no es un color, se mantiene el de la escuela`);
                    else if (accent !== String(raw.accentColor).trim().toLowerCase()) warnings.push(`${tag}: accentColor «${String(raw.accentColor).slice(0, 30)}» se entendió como ${accent}`);
                }
                const customized = customizeArtDirection(seed, {
                    name: raw.name,
                    gridFamily: choose('gridFamily', gridIds),
                    fontPair: choose('fontPair', FONT_PAIRS),
                    paperTheme: choose('paperTheme', Object.keys(PAPER_BG)),
                    accentColor: accent,
                    imageFilter: choose('imageFilter', FILTERS),
                    density: choose('density', DENSITY_IDS),
                    dropCapStyle: choose('dropCapStyle', DROPCAPS)
                });
                if (typeof raw.description === 'string' && raw.description.trim()) customized.description = raw.description.trim().slice(0, 260);
                if (typeof raw.communicativeIntent === 'string' && raw.communicativeIntent.trim()) customized.communicativeIntent = raw.communicativeIntent.trim().slice(0, 200);
                if (typeof raw.narrativeStrategy === 'string' && raw.narrativeStrategy.trim()) customized.narrativeStrategy = raw.narrativeStrategy.trim().slice(0, 200);
                customized.id = `ext_${idx + 1}`;
                customized.score = gridAffinity(a, customized.grid.gridFamily, refs);
                return customized;
            });
            return { ok: true, kind: 'proposals', spec: null, proposals, warnings, errors: [] };
        }
        return fail('El JSON no contiene "proposals" ni un "DesignSpec" válido.', warnings);
    }

    function seedValue(seed, field) {
        const map = { gridFamily: seed.grid && seed.grid.gridFamily, fontPair: seed.typography && seed.typography.fontPair, paperTheme: seed.palette && seed.palette.paperTheme, imageFilter: seed.photoTreatment, density: seed.density, dropCapStyle: seed.typography && seed.typography.dropCapStyle };
        return map[field] || '—';
    }

    return {
        ART_DIRECTOR_ADAPTERS,
        ART_SCHOOLS,
        analyzeEditorialContent,
        cleanPastedWebText,
        proposeArtDirections,
        selectAutoArtDirection,
        customizeArtDirection,
        buildDesignSpecFromDirection,
        buildArtDirectionPrompt,
        buildApiRequestPayload,
        suggestPublicationSize,
        parseExternalArtDirectionReply
    };
});
