// Visual Researcher (Fase 4). Puro: sin DOM; se prueba con Node.
//
// Tres capas que no se mezclan nunca:
//   1. REFERENCIA ORIGINAL  · de dónde viene, quién la hizo y con qué condiciones de uso (procedencia). Nunca se copia su contenido.
//   2. ANÁLISIS             · rasgos formales medidos o descritos: retícula, columnas, densidad, blanco, jerarquía, paleta, imágenes.
//   3. PATRÓN ABSTRACTO     · principios reutilizables derivados del análisis (etiquetas de composición, retícula, densidad…).
//                             Es lo único que alimenta al Director de Arte y al Composition Engine.
// El catálogo base contiene PRINCIPIOS generales de tradiciones de diseño, no obras concretas ni reproducciones. Las referencias
// propias del usuario (imágenes) se analizan en local: solo se conservan los números y la miniatura, y su licencia queda anotada.
// SESIÓN DE ESTUDIO: el usuario elige una tradición de diseño, se genera un prompt para una IA externa y la respuesta (principios
// abstractos en JSON) se importa como referencias «pendientes». Solo las que el usuario aprueba llegan al Director de Arte.
(function (root, factory) {
    const isNode = typeof module === 'object' && module.exports;
    const api = factory(isNode ? require('./chameleon.js') : root, isNode ? require('./text.js') : root, isNode ? require('./ai-reply.js') : root.AiReply);
    if (isNode) module.exports = api;
    else Object.assign(root, api);
})(typeof self !== 'undefined' ? self : globalThis, function (chamLib, textLib, AiReplyLib) {
    const extractPaletteFromPixels = chamLib && chamLib.extractPaletteFromPixels;
    const safeUrl = (textLib && textLib.safeUrl) || ((v) => (typeof v === 'string' && /^https?:\/\//i.test(v.trim()) ? v.trim() : ''));
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const round2 = (n) => Math.round(n * 100) / 100;

    const PUBLICATION_TYPES = [
        'magazine', 'cultural_magazine', 'scientific_magazine', 'cover', 'book_page', 'photo_report', 'independent', 'fanzine',
        'art_catalog', 'poster', 'identity', 'diagram', 'typographic', 'experimental'
    ];
    const PUBLICATION_TYPE_LABELS = {
        magazine: 'Revista de diseño', cultural_magazine: 'Revista cultural', scientific_magazine: 'Revista científica', cover: 'Portada editorial',
        book_page: 'Página de libro', photo_report: 'Reportaje visual', independent: 'Publicación independiente', fanzine: 'Fanzine',
        art_catalog: 'Catálogo de arte', poster: 'Póster', identity: 'Identidad gráfica', diagram: 'Diagrama / visualización de datos',
        typographic: 'Composición tipográfica', experimental: 'Diseño experimental'
    };
    const LICENSES = ['own', 'licensed', 'cc', 'public_domain', 'educational', 'unknown'];
    const LICENSE_LABELS = {
        own: 'Obra propia', licensed: 'Licenciada para este uso', cc: 'Creative Commons', public_domain: 'Dominio público',
        educational: 'Solo estudio (análisis privado)', unknown: 'Sin especificar'
    };
    const GRID_FAMILIES = ['modular', 'vandegraaf', 'asymmetric_column', 'constructivist', 'brutalist', 'collage', 'streetwear', 'riot', 'brockmann'];
    const DENSITIES = ['airy', 'balanced', 'dense', 'monumental'];
    const COMPOSE_TAGS = ['grid', 'swiss', 'classic', 'overlay', 'photo', 'bold', 'cultural', 'type', 'giant', 'riot', 'asym', 'editorial', 'text', 'dense', 'scientific', 'data', 'airy'];

    /** Fuentes de inspiración para investigar a mano (el motor no las descarga: solo enlaza a su página principal). */
    const REFERENCE_SOURCES = [
        { id: 'behance', name: 'Behance', url: 'https://www.behance.net', note: 'Proyectos de diseño editorial y dirección de arte contemporánea' },
        { id: 'pinterest', name: 'Pinterest', url: 'https://www.pinterest.com', note: 'Tableros de maquetación, portadas y composición tipográfica' },
        { id: 'design_reviewed', name: 'Design Reviewed', url: 'https://www.designreviewed.com', note: 'Reseñas y archivo de publicaciones de diseño' },
        { id: 'letterform_archive', name: 'Letterform Archive', url: 'https://letterformarchive.org', note: 'Archivo de tipografía, lettering y diseño gráfico histórico' },
        { id: 'snd', name: 'Society for News Design', url: 'https://snd.org', note: 'Diseño informativo, infografía y periodismo visual' },
        { id: 'mfgz', name: 'Museum für Gestaltung Zürich', url: 'https://www.museum-gestaltung.ch', note: 'Colección de carteles y diseño gráfico suizo' }
    ];

    // ---- Catálogo base: principios abstractos -------------------------------------------------------------------------
    const CAT_LICENSE = 'Principios generales de una tradición de diseño; no reproduce ni cita obras concretas.';
    const P = (id, name, publicationType, summary, tradition, analysis, pattern, fit) => ({
        id: `cat_${id}`,
        origin: 'catalog',
        name,
        publicationType,
        summary,
        reference: { kind: 'principle', title: name, author: tradition, source: 'Catálogo base de Atelier Modular', url: '', license: 'public_domain', licenseNote: CAT_LICENSE },
        analysis,
        pattern,
        fit
    });

    const CATALOG = [
        P('swiss_grid', 'Retícula suiza', 'magazine', 'Retícula modular estricta, neogrotesca, blanco activo y un solo acento.', 'Tradición del Estilo Tipográfico Internacional',
            { columns: 4, gridFamily: 'modular', density: 'balanced', whitespace: 0.34, hierarchy: 'single_dominant', photoShare: 0.35, asymmetry: 0.16, imageTreatment: 'bw_high_contrast', paletteTraits: { contrast: 'high', saturation: 'low', mood: 'neutral', accents: 1 }, graphicDevices: ['rules', 'folios'] },
            { composeTags: { prefer: ['grid', 'swiss', 'classic'], avoid: ['giant', 'overlay'] }, typographyHint: 'Neogrotesca de peso medio; titulares a la izquierda y bandera izquierda.', rules: ['Todo módulo comparte bordes con la retícula', 'Un único elemento domina cada página', 'El blanco es un elemento activo'] },
            { domains: ['editorial_journalism', 'scientific', 'tech_systems', 'civic_ecology'], modes: ['magazine', 'editorial', 'infographic', 'social'], needs: { data: 0.3, quote: 0, visual: 0.2 } }),
        P('bauhaus_geometry', 'Geometría constructiva', 'poster', 'Bloques geométricos, diagonales, color primario y tipografía como forma.', 'Vanguardias constructivistas y Bauhaus',
            { columns: 3, gridFamily: 'constructivist', density: 'dense', whitespace: 0.2, hierarchy: 'single_dominant', photoShare: 0.3, asymmetry: 0.3, imageTreatment: 'duotone', paletteTraits: { contrast: 'high', saturation: 'high', mood: 'warm', accents: 3 }, graphicDevices: ['geometric_blocks', 'rules'] },
            { composeTags: { prefer: ['bold', 'asym', 'type'], avoid: ['classic'] }, typographyHint: 'Sans de trazo grueso en mayúsculas; rotación y escalas muy contrastadas.', rules: ['La forma geométrica organiza la lectura', 'Máximo tres colores planos', 'La diagonal marca el ritmo'] },
            { domains: ['avantgarde', 'cultural', 'urban_zine'], modes: ['magazine', 'social', 'zine'], needs: { data: 0, quote: 0.2, visual: 0.4 } }),
        P('news_design', 'Diseño informativo', 'magazine', 'Módulos de datos, jerarquía por niveles y piezas autosuficientes (gran cifra, gráfico, cronología).', 'Práctica del diseño periodístico e infográfico',
            { columns: 4, gridFamily: 'modular', density: 'dense', whitespace: 0.22, hierarchy: 'multi_level', photoShare: 0.3, asymmetry: 0.12, imageTreatment: 'normal', paletteTraits: { contrast: 'high', saturation: 'medium', mood: 'neutral', accents: 2 }, graphicDevices: ['rules', 'kpi', 'charts'] },
            { composeTags: { prefer: ['data', 'dense', 'grid', 'scientific'], avoid: ['giant'] }, typographyHint: 'Serif de lectura para el cuerpo y sans condensada para datos y etiquetas.', rules: ['Cada dato tiene su lugar y su escala', 'Entradillas y pies de foto como niveles propios', 'Los gráficos se leen sin el texto'] },
            { domains: ['editorial_journalism', 'scientific', 'tech_systems', 'civic_ecology'], modes: ['magazine', 'infographic', 'editorial'], needs: { data: 0.7, quote: 0.1, visual: 0.2 } }),
        P('scientific_journal', 'Publicación científica contemporánea', 'scientific_magazine', 'Información modular, figuras numeradas, tablas claras y jerarquías sobrias.', 'Edición científica y técnica contemporánea',
            { columns: 4, gridFamily: 'brockmann', density: 'dense', whitespace: 0.26, hierarchy: 'multi_level', photoShare: 0.25, asymmetry: 0.1, imageTreatment: 'normal', paletteTraits: { contrast: 'high', saturation: 'low', mood: 'cool', accents: 1 }, graphicDevices: ['rules', 'figures', 'folios'] },
            { composeTags: { prefer: ['scientific', 'data', 'dense', 'grid'], avoid: ['overlay', 'giant'] }, typographyHint: 'Serif de texto con sans técnica para figuras y notas.', rules: ['Figuras y tablas numeradas', 'Línea base común en toda la página', 'El color solo codifica información'] },
            { domains: ['scientific', 'tech_systems', 'civic_ecology'], modes: ['magazine', 'infographic', 'editorial'], needs: { data: 0.6, quote: 0, visual: 0.15 } }),
        P('art_monograph', 'Monografía y catálogo de arte', 'art_catalog', 'Mucho blanco, imagen centrada en su espacio, texto contenido y serif clásica.', 'Tradición del libro de arte y del catálogo',
            { columns: 2, gridFamily: 'vandegraaf', density: 'airy', whitespace: 0.5, hierarchy: 'single_dominant', photoShare: 0.55, asymmetry: 0.1, imageTreatment: 'normal', paletteTraits: { contrast: 'medium', saturation: 'low', mood: 'warm', accents: 1 }, graphicDevices: ['minimal'] },
            { composeTags: { prefer: ['classic', 'editorial', 'airy', 'photo'], avoid: ['overlay', 'giant'] }, typographyHint: 'Serif de contraste moderado con versalitas; márgenes generosos.', rules: ['Márgenes según el canon (Van de Graaf)', 'Una imagen por página, con aire', 'El pie de foto es parte de la composición'] },
            { domains: ['luxury', 'cultural', 'civic_ecology'], modes: ['magazine', 'editorial'], needs: { data: 0, quote: 0.4, visual: 0.5 } }),
        P('fanzine_cutpaste', 'Fanzine de recorte y pegado', 'fanzine', 'Collage, cinta, tramas, mayúsculas, textura de fotocopia y desorden calculado.', 'Cultura del fanzine y la autoedición',
            { columns: 3, gridFamily: 'riot', density: 'monumental', whitespace: 0.12, hierarchy: 'flat', photoShare: 0.45, asymmetry: 0.34, imageTreatment: 'bw_high_contrast', paletteTraits: { contrast: 'high', saturation: 'high', mood: 'warm', accents: 2 }, graphicDevices: ['tape', 'stickers', 'registration'] },
            { composeTags: { prefer: ['giant', 'overlay', 'bold', 'type', 'riot'], avoid: ['classic', 'swiss'] }, typographyHint: 'Titulares enormes en mayúsculas y cuerpo mecanografiado.', rules: ['Las piezas se pegan, no se alinean', 'Mucho contraste de escala', 'Textura y ruido como identidad'] },
            { domains: ['urban_zine', 'avantgarde'], modes: ['zine', 'social', 'magazine'], needs: { data: 0, quote: 0.2, visual: 0.4 } }),
        P('experimental_cultural', 'Revista cultural experimental', 'cultural_magazine', 'Asimetría, tipografía expresiva, superposiciones y grandes imágenes.', 'Edición cultural independiente contemporánea',
            { columns: 4, gridFamily: 'asymmetric_column', density: 'balanced', whitespace: 0.3, hierarchy: 'single_dominant', photoShare: 0.55, asymmetry: 0.32, imageTreatment: 'duotone', paletteTraits: { contrast: 'high', saturation: 'medium', mood: 'warm', accents: 2 }, graphicDevices: ['rules', 'folios'] },
            { composeTags: { prefer: ['asym', 'overlay', 'photo', 'cultural'], avoid: ['classic'] }, typographyHint: 'Display de alto contraste con cuerpo serif; juegos de escala.', rules: ['Una imagen domina y el texto la rodea', 'La retícula se rompe en un solo punto', 'Las superposiciones cuidan el contraste'] },
            { domains: ['cultural', 'avantgarde', 'luxury'], modes: ['magazine', 'social'], needs: { data: 0, quote: 0.3, visual: 0.6 } }),
        P('typographic_poster', 'Composición tipográfica', 'typographic', 'La palabra como imagen: escala monumental, pocos elementos y mucho contraste.', 'Cartelismo tipográfico',
            { columns: 2, gridFamily: 'brutalist', density: 'monumental', whitespace: 0.28, hierarchy: 'single_dominant', photoShare: 0.1, asymmetry: 0.24, imageTreatment: 'bw_high_contrast', paletteTraits: { contrast: 'high', saturation: 'low', mood: 'neutral', accents: 1 }, graphicDevices: ['rules'] },
            { composeTags: { prefer: ['type', 'giant', 'bold'], avoid: ['text'] }, typographyHint: 'Una sola familia en tamaños extremos.', rules: ['Un solo titular ocupa más de la mitad', 'El resto se reduce a su mínimo legible', 'Sin ornamento'] },
            { domains: ['avantgarde', 'urban_zine', 'cultural'], modes: ['social', 'zine', 'magazine'], needs: { data: 0, quote: 0.5, visual: 0.1 } }),
        P('photo_documentary', 'Reportaje fotográfico', 'photo_report', 'La fotografía a sangre manda; el texto entra en bandas o sobre la imagen con escudo de legibilidad.', 'Fotoperiodismo editorial',
            { columns: 3, gridFamily: 'streetwear', density: 'balanced', whitespace: 0.18, hierarchy: 'single_dominant', photoShare: 0.8, asymmetry: 0.2, imageTreatment: 'normal', paletteTraits: { contrast: 'medium', saturation: 'medium', mood: 'neutral', accents: 1 }, graphicDevices: ['folios'] },
            { composeTags: { prefer: ['photo', 'overlay', 'bold'], avoid: ['text', 'dense'] }, typographyHint: 'Titulares breves en sans; pies de foto muy discretos.', rules: ['La imagen a sangre no se recorta por decoración', 'Texto sobre foto siempre con escudo', 'Alternar página de imagen y página de texto'] },
            { domains: ['cultural', 'civic_ecology', 'editorial_journalism', 'luxury'], modes: ['magazine', 'social'], needs: { data: 0, quote: 0.1, visual: 0.8 } }),
        P('book_classic', 'Página de libro clásica', 'book_page', 'Caja de texto única, serif de lectura, mancha equilibrada y párrafo cuidado.', 'Tradición tipográfica del libro',
            { columns: 1, gridFamily: 'vandegraaf', density: 'balanced', whitespace: 0.42, hierarchy: 'flat', photoShare: 0.1, asymmetry: 0.04, imageTreatment: 'normal', paletteTraits: { contrast: 'high', saturation: 'low', mood: 'warm', accents: 0 }, graphicDevices: ['dropcap_box', 'folios'] },
            { composeTags: { prefer: ['classic', 'text', 'editorial'], avoid: ['overlay', 'giant', 'bold'] }, typographyHint: 'Serif de lectura a 10–11 pt con capitular.', rules: ['Una sola caja de texto', 'Capitular y sangría de párrafo', 'Folio discreto en el pie'] },
            { domains: ['luxury', 'cultural', 'civic_ecology'], modes: ['editorial', 'magazine'], needs: { data: 0, quote: 0.3, visual: 0.1 } }),
        P('data_atlas', 'Atlas de datos', 'diagram', 'Gráficos como protagonistas, paleta categórica accesible y anotaciones tipo atlas.', 'Visualización de información',
            { columns: 4, gridFamily: 'modular', density: 'dense', whitespace: 0.2, hierarchy: 'multi_level', photoShare: 0.1, asymmetry: 0.14, imageTreatment: 'normal', paletteTraits: { contrast: 'high', saturation: 'medium', mood: 'cool', accents: 4 }, graphicDevices: ['rules', 'charts', 'kpi'] },
            { composeTags: { prefer: ['data', 'dense', 'scientific'], avoid: ['giant', 'overlay'] }, typographyHint: 'Sans legible en tamaños pequeños con cifras tabulares.', rules: ['El gráfico es la imagen', 'Paleta apta para daltonismo', 'Leyenda y fuente siempre visibles'] },
            { domains: ['scientific', 'tech_systems', 'civic_ecology', 'editorial_journalism'], modes: ['infographic', 'magazine'], needs: { data: 0.8, quote: 0, visual: 0.1 } }),
        P('independent_pub', 'Publicación independiente contemporánea', 'independent', 'Mezcla de rigor y juego: retícula visible, color plano y detalles de imprenta.', 'Edición independiente contemporánea',
            { columns: 4, gridFamily: 'collage', density: 'balanced', whitespace: 0.26, hierarchy: 'two_tier', photoShare: 0.45, asymmetry: 0.26, imageTreatment: 'duotone', paletteTraits: { contrast: 'high', saturation: 'high', mood: 'warm', accents: 2 }, graphicDevices: ['registration', 'folios', 'stickers'] },
            { composeTags: { prefer: ['bold', 'asym', 'photo'], avoid: [] }, typographyHint: 'Combinar una display potente con una serif de lectura.', rules: ['Un acento de color plano por spread', 'Detalles de imprenta como ornamento', 'Alternar densidad entre páginas'] },
            { domains: ['cultural', 'urban_zine', 'avantgarde', 'editorial_journalism'], modes: ['magazine', 'social', 'zine'], needs: { data: 0.1, quote: 0.2, visual: 0.5 } }),
        P('identity_manual', 'Sistema de identidad', 'identity', 'Páginas de sistema: módulos repetidos, muestras de color, rejillas explícitas y reglas.', 'Manuales de identidad gráfica',
            { columns: 4, gridFamily: 'brockmann', density: 'balanced', whitespace: 0.38, hierarchy: 'two_tier', photoShare: 0.2, asymmetry: 0.14, imageTreatment: 'normal', paletteTraits: { contrast: 'high', saturation: 'medium', mood: 'neutral', accents: 3 }, graphicDevices: ['rules', 'folios', 'geometric_blocks'] },
            { composeTags: { prefer: ['grid', 'swiss', 'editorial'], avoid: ['overlay'] }, typographyHint: 'Una familia en pocos pesos; etiquetas en mayúsculas pequeñas.', rules: ['Cada página demuestra una regla del sistema', 'Los elementos se repiten con variación mínima', 'Muestras de color y rejilla a la vista'] },
            { domains: ['tech_systems', 'editorial_journalism', 'luxury'], modes: ['magazine', 'editorial'], needs: { data: 0.2, quote: 0, visual: 0.3 } }),
        P('quote_pages', 'Páginas de cita', 'typographic', 'La cita como imagen: aire, escala grande y atribución mínima.', 'Maquetación editorial de citas destacadas',
            { columns: 2, gridFamily: 'vandegraaf', density: 'airy', whitespace: 0.55, hierarchy: 'single_dominant', photoShare: 0.1, asymmetry: 0.2, imageTreatment: 'normal', paletteTraits: { contrast: 'high', saturation: 'low', mood: 'warm', accents: 1 }, graphicDevices: ['minimal'] },
            { composeTags: { prefer: ['airy', 'type', 'editorial'], avoid: ['dense'] }, typographyHint: 'Serif cursiva de gran tamaño; autor en versalitas.', rules: ['Una sola cita por página', 'Más blanco que texto', 'La atribución nunca compite con la cita'] },
            { domains: ['luxury', 'cultural', 'editorial_journalism'], modes: ['magazine', 'social'], needs: { data: 0, quote: 0.8, visual: 0.1 } })
    ];

    // ---- Análisis de una referencia propia a partir de píxeles -------------------------------------------------------
    const GRID_W = 48;
    const GRID_H = 64;

    function luminance(r, g, b) { return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; }

    /** Reduce RGBA (cualquier tamaño) a una malla fija GRID_W×GRID_H por promedio de bloque: luminancia y saturación. */
    function downsample(rgba, width, height) {
        const lum = new Float32Array(GRID_W * GRID_H);
        const sat = new Float32Array(GRID_W * GRID_H);
        const variance = new Float32Array(GRID_W * GRID_H);
        for (let gy = 0; gy < GRID_H; gy++) {
            const y0 = Math.floor((gy * height) / GRID_H), y1 = Math.max(y0 + 1, Math.floor(((gy + 1) * height) / GRID_H));
            for (let gx = 0; gx < GRID_W; gx++) {
                const x0 = Math.floor((gx * width) / GRID_W), x1 = Math.max(x0 + 1, Math.floor(((gx + 1) * width) / GRID_W));
                let sum = 0, sum2 = 0, sSum = 0, n = 0;
                for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
                    const o = (y * width + x) * 4;
                    const a = rgba[o + 3] / 255;
                    // sobre fondo blanco para tratar el alfa
                    const r = rgba[o] * a + 255 * (1 - a), g = rgba[o + 1] * a + 255 * (1 - a), b = rgba[o + 2] * a + 255 * (1 - a);
                    const l = luminance(r, g, b);
                    sum += l; sum2 += l * l;
                    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
                    sSum += mx === 0 ? 0 : (mx - mn) / mx;
                    n++;
                }
                const i = gy * GRID_W + gx;
                const mean = sum / n;
                lum[i] = mean;
                sat[i] = sSum / n;
                variance[i] = Math.max(0, sum2 / n - mean * mean);
            }
        }
        return { lum, sat, variance };
    }

    function backgroundLuminance(lum) {
        // Moda de la luminancia en 16 cubetas, favoreciendo el borde (el fondo suele tocar los márgenes).
        const bins = new Array(16).fill(0);
        for (let y = 0; y < GRID_H; y++) for (let x = 0; x < GRID_W; x++) {
            const edge = (x < 3 || y < 3 || x >= GRID_W - 3 || y >= GRID_H - 3) ? 3 : 1;
            bins[Math.min(15, Math.floor(lum[y * GRID_W + x] * 16))] += edge;
        }
        let best = 0;
        for (let i = 1; i < 16; i++) if (bins[i] > bins[best]) best = i;
        return (best + 0.5) / 16;
    }

    function estimateColumns(ink) {
        // Proyección vertical de la tinta; una calle es un hueco continuo entre dos zonas con tinta.
        const proj = new Array(GRID_W).fill(0);
        for (let y = 0; y < GRID_H; y++) {
            let run = 0, longest = 0;
            for (let x = 0; x < GRID_W; x++) { run = ink[y * GRID_W + x] ? run + 1 : 0; if (run > longest) longest = run; }
            // Las filas con una racha casi completa (titular, filete a ancho total) taparían las calles entre columnas.
            if (longest > GRID_W * 0.7) continue;
            for (let x = 0; x < GRID_W; x++) proj[x] += ink[y * GRID_W + x] ? 1 : 0;
        }
        const threshold = GRID_H * 0.04;
        let first = 0; while (first < GRID_W && proj[first] <= threshold) first++;
        let last = GRID_W - 1; while (last > first && proj[last] <= threshold) last--;
        if (last <= first) return { columns: 1, regularity: 1, gutters: 0 };
        const spans = [];
        let start = first, gap = 0;
        for (let x = first; x <= last; x++) {
            if (proj[x] <= threshold) gap++;
            else {
                if (gap >= 1 && x - gap > start) { spans.push([start, x - gap - 1]); start = x; }
                gap = 0;
            }
        }
        spans.push([start, last]);
        const widths = spans.map(([a, b]) => b - a + 1).filter(w => w >= 3);
        const columns = clamp(widths.length || 1, 1, 6);
        const mean = widths.reduce((s, w) => s + w, 0) / Math.max(1, widths.length);
        const sd = Math.sqrt(widths.reduce((s, w) => s + (w - mean) * (w - mean), 0) / Math.max(1, widths.length));
        return { columns, regularity: widths.length > 1 ? round2(clamp(1 - sd / Math.max(1, mean), 0, 1)) : 1, gutters: Math.max(0, widths.length - 1) };
    }

    function connectedAreas(occupied) {
        const seen = new Uint8Array(GRID_W * GRID_H);
        const areas = [];
        for (let i = 0; i < occupied.length; i++) {
            if (!occupied[i] || seen[i]) continue;
            let area = 0;
            const stack = [i]; seen[i] = 1;
            while (stack.length) {
                const cur = stack.pop(); area++;
                const x = cur % GRID_W, y = Math.floor(cur / GRID_W);
                [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => {
                    const nx = x + dx, ny = y + dy;
                    if (nx < 0 || ny < 0 || nx >= GRID_W || ny >= GRID_H) return;
                    const ni = ny * GRID_W + nx;
                    if (occupied[ni] && !seen[ni]) { seen[ni] = 1; stack.push(ni); }
                });
            }
            areas.push(area);
        }
        return areas.sort((a, b) => b - a);
    }

    /**
     * Mide una imagen de referencia. `rgba` es un Uint8ClampedArray/Array RGBA de width×height (se recomienda ≤ 160 px de ancho).
     * Devuelve rasgos formales, sin conservar ningún píxel.
     * Heurística: a baja resolución el texto es una trama gris de poca desviación respecto al papel, mientras que una fotografía
     * o una masa de tinta es una zona grande, oscura o saturada. Las zonas «pesadas» y extensas se cuentan como imagen.
     */
    function analyzeReferenceImage({ rgba, width, height } = {}) {
        if (!rgba || !width || !height || rgba.length < width * height * 4) return null;
        const { lum, sat, variance } = downsample(rgba, width, height);
        const bg = backgroundLuminance(lum);
        const n = GRID_W * GRID_H;
        const ink = new Uint8Array(n);
        const heavy = new Uint8Array(n);
        let sx = 0, sy = 0, occCount = 0;
        for (let i = 0; i < n; i++) {
            const dev = Math.abs(lum[i] - bg);
            if (dev > 0.07 || variance[i] > 0.004) {
                ink[i] = 1; occCount++;
                sx += (i % GRID_W) + 0.5; sy += Math.floor(i / GRID_W) + 0.5;
                if (dev > 0.28 || sat[i] > 0.22) heavy[i] = 1;
            }
        }
        // Zonas pesadas extensas (≥ 3 % de la página) = imagen o masa de tinta; el resto es texto, filetes y detalles.
        const photo = new Uint8Array(n);
        const seen = new Uint8Array(n);
        let photoCount = 0;
        for (let i = 0; i < n; i++) {
            if (!heavy[i] || seen[i]) continue;
            const comp = [i]; seen[i] = 1;
            for (let k = 0; k < comp.length; k++) {
                const cur = comp[k];
                const x = cur % GRID_W, y = Math.floor(cur / GRID_W);
                [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => {
                    const nx = x + dx, ny = y + dy;
                    if (nx < 0 || ny < 0 || nx >= GRID_W || ny >= GRID_H) return;
                    const ni = ny * GRID_W + nx;
                    if (heavy[ni] && !seen[ni]) { seen[ni] = 1; comp.push(ni); }
                });
            }
            let x0 = GRID_W, x1 = 0, y0 = GRID_H, y1 = 0;
            comp.forEach(c => { const x = c % GRID_W, y = Math.floor(c / GRID_W); if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; });
            // Un titular o un filete grueso son pesados pero estrechos: una imagen tiene cuerpo en ambas direcciones.
            if (comp.length >= n * 0.03 && Math.min(x1 - x0 + 1, y1 - y0 + 1) >= 8) comp.forEach(c => { photo[c] = 1; photoCount++; });
        }
        const textInk = new Uint8Array(n);
        let textCount = 0;
        for (let i = 0; i < n; i++) if (ink[i] && !photo[i]) { textInk[i] = 1; textCount++; }
        const inkRatio = occCount / n;
        const whitespace = round2(clamp(1 - inkRatio, 0, 1));
        const density = inkRatio < 0.2 ? 'airy' : inkRatio < 0.45 ? 'balanced' : inkRatio < 0.72 ? 'dense' : 'monumental';
        const cols = textCount >= n * 0.03 ? estimateColumns(textInk) : { columns: 1, regularity: 1, gutters: 0 };
        const areas = connectedAreas(ink);
        const dominance = occCount ? areas[0] / occCount : 0;
        const hierarchy = dominance > 0.55 ? 'single_dominant' : (areas.length >= 4 && dominance < 0.3 ? 'flat' : (areas.length >= 3 ? 'multi_level' : 'two_tier'));
        const cx = occCount ? sx / occCount / GRID_W : 0.5;
        const cy = occCount ? sy / occCount / GRID_H : 0.5;
        const asymmetry = round2(clamp(Math.abs(cx - 0.5) * 2 + Math.abs(cy - 0.5) * 0.8, 0, 1));
        const photoShare = round2(occCount ? photoCount / occCount : 0);

        let palette = null;
        if (extractPaletteFromPixels) {
            try {
                const p = extractPaletteFromPixels(rgba, width, height);
                palette = { swatches: p.swatches.slice(0, 4), paperBg: p.paperBg, accent: p.accent, secondary: p.secondary, mood: p.mood, paperTheme: p.paperTheme, contrastText: p.contrastText };
            } catch (e) { palette = null; }
        }
        const avgSat = sat.reduce((s, v) => s + v, 0) / n;
        const lumSpread = (() => { let mn = 1, mx = 0; for (let i = 0; i < n; i++) { if (lum[i] < mn) mn = lum[i]; if (lum[i] > mx) mx = lum[i]; } return mx - mn; })();
        const paletteTraits = {
            contrast: lumSpread > 0.7 ? 'high' : lumSpread > 0.4 ? 'medium' : 'low',
            saturation: avgSat > 0.38 ? 'high' : avgSat > 0.16 ? 'medium' : 'low',
            mood: palette && palette.mood ? palette.mood : 'neutral',
            accents: palette ? Math.min(4, new Set(palette.swatches).size) : 1
        };
        return {
            columns: cols.columns,
            gridRegularity: cols.regularity,
            density,
            inkRatio: round2(inkRatio),
            whitespace,
            negativeSpace: whitespace,
            hierarchy,
            dominance: round2(dominance),
            photoShare,
            asymmetry,
            orientation: width > height * 1.05 ? 'landscape' : (height > width * 1.05 ? 'portrait' : 'square'),
            paletteTraits,
            palette,
            imageTreatment: photoShare > 0.4 ? (avgSat < 0.1 ? 'bw_high_contrast' : 'normal') : 'none',
            graphicDevices: []
        };
    }

    // ---- Patrón abstracto --------------------------------------------------------------------------------------------
    function guessGridFamily(a) {
        if (a.columns <= 1) return 'vandegraaf';
        if (a.density === 'monumental' && a.asymmetry > 0.25) return 'riot';
        if (a.asymmetry > 0.3 && a.photoShare > 0.4) return 'asymmetric_column';
        if (a.gridRegularity >= 0.7 && a.columns >= 3 && a.asymmetry < 0.2) return a.density === 'dense' ? 'brockmann' : 'modular';
        if (a.photoShare > 0.55) return 'streetwear';
        if (a.asymmetry > 0.25) return 'constructivist';
        return a.columns === 2 ? 'vandegraaf' : 'modular';
    }

    function tagsFromAnalysis(a) {
        const prefer = new Set(), avoid = new Set();
        if (a.whitespace >= 0.45) { prefer.add('airy'); avoid.add('dense'); }
        if (a.density === 'dense' || a.density === 'monumental') { prefer.add('dense'); }
        if (a.density === 'monumental') { prefer.add('bold'); prefer.add('giant'); avoid.add('classic'); }
        if (a.asymmetry >= 0.22) { prefer.add('asym'); avoid.add('classic'); }
        if (a.asymmetry < 0.12 && a.gridRegularity >= 0.6) { prefer.add('grid'); prefer.add('swiss'); }
        if (a.photoShare >= 0.5) { prefer.add('photo'); prefer.add('overlay'); avoid.add('text'); }
        if (a.photoShare < 0.15) { prefer.add('type'); prefer.add('text'); }
        if (a.hierarchy === 'single_dominant') prefer.add('bold');
        if (a.hierarchy === 'multi_level') { prefer.add('editorial'); prefer.add('data'); }
        if (a.paletteTraits && a.paletteTraits.saturation === 'high') prefer.add('cultural');
        const p = [...prefer].filter(t => COMPOSE_TAGS.includes(t) && !avoid.has(t));
        const v = [...avoid].filter(t => COMPOSE_TAGS.includes(t) && !prefer.has(t));
        return { prefer: p, avoid: v };
    }

    /** Deriva el patrón reutilizable de un análisis. No guarda píxeles ni contenido: solo rasgos abstractos. */
    function derivePattern(analysis, meta = {}) {
        const a = analysis || {};
        const gridFamily = GRID_FAMILIES.includes(a.gridFamily) ? a.gridFamily : guessGridFamily(a);
        const tags = a.composeTags || tagsFromAnalysis(a);
        const density = DENSITIES.includes(a.density) ? a.density : 'balanced';
        const rules = [];
        rules.push(`Retícula tipo «${gridFamily}» de ${clamp(a.columns || 3, 1, 6)} columna${(a.columns || 3) === 1 ? '' : 's'}`);
        rules.push(`Blanco ≈ ${Math.round((a.whitespace || 0) * 100)} % de la página`);
        if (a.hierarchy === 'single_dominant') rules.push('Un elemento domina la composición');
        if (a.photoShare >= 0.5) rules.push('La imagen ocupa más de la mitad del área activa');
        if (a.asymmetry >= 0.22) rules.push('Composición asimétrica: el peso visual se desplaza del centro');
        return {
            id: `pat_${meta.referenceId || 'x'}`,
            name: meta.name || 'Patrón de referencia',
            referenceId: meta.referenceId || null,
            origin: meta.origin || 'user',
            publicationType: PUBLICATION_TYPES.includes(meta.publicationType) ? meta.publicationType : 'independent',
            gridFamily,
            columns: clamp(a.columns || 3, 1, 6),
            density,
            whitespace: round2(clamp(a.whitespace || 0, 0, 1)),
            hierarchy: a.hierarchy || 'two_tier',
            photoShare: round2(clamp(a.photoShare || 0, 0, 1)),
            asymmetry: round2(clamp(a.asymmetry || 0, 0, 1)),
            paletteTraits: a.paletteTraits || { contrast: 'medium', saturation: 'medium', mood: 'neutral', accents: 1 },
            composeTags: { prefer: tags.prefer.slice(0, 8), avoid: tags.avoid.slice(0, 6) },
            typographyHint: meta.typographyHint || '',
            rules: (meta.rules && meta.rules.length ? meta.rules : rules).slice(0, 6)
        };
    }

    // ---- Registros de referencia (procedencia) -----------------------------------------------------------------------
    const cleanStr = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');
    const cleanId = (v, fb) => {
        const s = typeof v === 'string' ? v.replace(/[^a-z0-9_-]/gi, '').slice(0, 64) : '';
        return s || fb;
    };
    const SAFE_THUMB_RE = /^data:image\/(?:png|jpeg|jpg|webp);base64,[a-z0-9+/=]+$/i;
    const MAX_THUMB_LEN = 60 * 1024;

    function sanitizeAnalysis(raw) {
        const a = raw && typeof raw === 'object' ? raw : {};
        const num = (v, lo, hi, fb) => (typeof v === 'number' && Number.isFinite(v) ? round2(clamp(v, lo, hi)) : fb);
        const pt = a.paletteTraits && typeof a.paletteTraits === 'object' ? a.paletteTraits : {};
        const level = (v, fb) => (['low', 'medium', 'high'].includes(v) ? v : fb);
        const out = {
            columns: Math.round(num(a.columns, 1, 6, 3)),
            gridRegularity: num(a.gridRegularity, 0, 1, 0.5),
            density: DENSITIES.includes(a.density) ? a.density : 'balanced',
            inkRatio: num(a.inkRatio, 0, 1, 0.3),
            whitespace: num(a.whitespace, 0, 1, 0.3),
            negativeSpace: num(a.negativeSpace !== undefined ? a.negativeSpace : a.whitespace, 0, 1, 0.3),
            hierarchy: ['single_dominant', 'two_tier', 'multi_level', 'flat'].includes(a.hierarchy) ? a.hierarchy : 'two_tier',
            dominance: num(a.dominance, 0, 1, 0.4),
            photoShare: num(a.photoShare, 0, 1, 0.3),
            asymmetry: num(a.asymmetry, 0, 1, 0.15),
            orientation: ['portrait', 'landscape', 'square'].includes(a.orientation) ? a.orientation : 'portrait',
            imageTreatment: ['none', 'normal', 'bw_high_contrast', 'duotone'].includes(a.imageTreatment) ? a.imageTreatment : 'normal',
            paletteTraits: { contrast: level(pt.contrast, 'medium'), saturation: level(pt.saturation, 'medium'), mood: cleanStr(pt.mood, 40) || 'neutral', accents: Math.round(num(pt.accents, 0, 6, 1)) },
            graphicDevices: Array.isArray(a.graphicDevices) ? a.graphicDevices.map(d => cleanStr(d, 24)).filter(Boolean).slice(0, 8) : []
        };
        if (a.palette && typeof a.palette === 'object') {
            const hex = (v) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : null);
            const swatches = Array.isArray(a.palette.swatches) ? a.palette.swatches.map(hex).filter(Boolean).slice(0, 4) : [];
            if (swatches.length) out.palette = { swatches, accent: hex(a.palette.accent), paperBg: hex(a.palette.paperBg), secondary: hex(a.palette.secondary), mood: cleanStr(a.palette.mood, 40) };
        }
        return out;
    }

    function sanitizePattern(raw, referenceId) {
        const p = raw && typeof raw === 'object' ? raw : {};
        const list = (v) => (Array.isArray(v) ? v.filter(t => COMPOSE_TAGS.includes(t)).slice(0, 10) : []);
        const tags = p.composeTags && typeof p.composeTags === 'object' ? p.composeTags : {};
        const base = derivePattern(sanitizeAnalysis(p), { referenceId, name: cleanStr(p.name, 80) || 'Patrón de referencia', origin: p.origin === 'catalog' ? 'catalog' : 'user', publicationType: p.publicationType });
        base.gridFamily = GRID_FAMILIES.includes(p.gridFamily) ? p.gridFamily : base.gridFamily;
        base.composeTags = { prefer: list(tags.prefer), avoid: list(tags.avoid) };
        if (!base.composeTags.prefer.length && !base.composeTags.avoid.length) base.composeTags = derivePattern(sanitizeAnalysis(p), { referenceId }).composeTags;
        base.typographyHint = cleanStr(p.typographyHint, 160);
        base.rules = Array.isArray(p.rules) ? p.rules.map(r => cleanStr(r, 120)).filter(Boolean).slice(0, 6) : base.rules;
        return base;
    }

    /** Estado de una referencia que viene de una sesión de estudio: pendiente de aprobar o aprobada por el usuario. */
    function sanitizeStudy(raw) {
        if (!raw || typeof raw !== 'object') return null;
        return {
            status: raw.status === 'approved' ? 'approved' : 'pending',
            topic: cleanStr(raw.topic, 120),
            confidence: ['high', 'medium', 'low'].includes(raw.confidence) ? raw.confidence : 'medium',
            caveats: cleanStr(raw.caveats, 300),
            corrections: Array.isArray(raw.corrections) ? raw.corrections.map(c => cleanStr(c, 120)).filter(Boolean).slice(0, 8) : [],
            importedAt: Number.isFinite(raw.importedAt) ? raw.importedAt : Date.now()
        };
    }

    /** true si la referencia no viene de un estudio o ya fue aprobada: solo esas pueden influir en el Director de Arte. */
    function isUsableReference(ref) {
        return !(ref && ref.study && ref.study.status !== 'approved');
    }

    /**
     * Valida y normaliza un registro de referencia del usuario. Exige título y devuelve `provenance.complete` según haya
     * fuente y licencia declaradas. Nunca acepta HTML: todo son cadenas limpias y URLs http(s).
     */
    function sanitizeReference(raw, opts = {}) {
        if (!raw || typeof raw !== 'object') return null;
        const title = cleanStr(raw.title, 120);
        if (!title) return null;
        const id = cleanId(raw.id, opts.fallbackId || `ref_${Date.now().toString(36)}`);
        const license = LICENSES.includes(raw.license) ? raw.license : 'unknown';
        const source = cleanStr(raw.source, 140);
        const author = cleanStr(raw.author, 100);
        const url = safeUrl(raw.url).slice(0, 300);
        const analysis = sanitizeAnalysis(raw.analysis);
        const thumb = typeof raw.thumb === 'string' && raw.thumb.length <= MAX_THUMB_LEN && SAFE_THUMB_RE.test(raw.thumb) ? raw.thumb : null;
        const record = {
            id,
            origin: 'user',
            title,
            author,
            source,
            url,
            license,
            publicationType: PUBLICATION_TYPES.includes(raw.publicationType) ? raw.publicationType : 'independent',
            notes: cleanStr(raw.notes, 400),
            tags: Array.isArray(raw.tags) ? raw.tags.map(t => cleanStr(t, 24)).filter(Boolean).slice(0, 8) : [],
            createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : Date.now(),
            thumb,
            analysis
        };
        const summary = cleanStr(raw.summary, 240);
        if (summary) record.summary = summary;
        const study = sanitizeStudy(raw.study);
        if (study) record.study = study;
        record.pattern = sanitizePattern(Object.assign({}, raw.pattern, { name: raw.pattern && raw.pattern.name ? raw.pattern.name : title, publicationType: record.publicationType }), id);
        record.provenance = describeProvenance(record);
        return record;
    }

    /** Resume la procedencia y las condiciones de uso de una referencia (catálogo o propia). */
    function describeProvenance(record) {
        const r = record && record.reference ? record.reference : record || {};
        const licenseId = r.license && LICENSES.includes(r.license) ? r.license : 'unknown';
        const complete = !!(cleanStr(r.title || record.title, 10) && cleanStr(r.source, 10) && licenseId !== 'unknown');
        const notes = [];
        if (!cleanStr(r.source, 10)) notes.push('Falta indicar la fuente');
        if (licenseId === 'unknown') notes.push('Licencia sin especificar: solo se usa su patrón abstracto, nunca la obra');
        if (licenseId === 'educational') notes.push('Solo estudio: no se reutiliza ningún contenido');
        return {
            complete,
            license: licenseId,
            licenseLabel: LICENSE_LABELS[licenseId],
            author: cleanStr(r.author, 100),
            source: cleanStr(r.source, 140),
            url: safeUrl(r.url),
            notes
        };
    }

    // ---- Biblioteca: catálogo + referencias propias ------------------------------------------------------------------
    function catalogReferences() {
        return CATALOG.map(c => ({
            id: c.id,
            origin: 'catalog',
            title: c.name,
            summary: c.summary,
            author: c.reference.author,
            source: c.reference.source,
            url: '',
            license: c.reference.license,
            licenseNote: c.reference.licenseNote,
            publicationType: c.publicationType,
            analysis: c.analysis,
            pattern: derivePattern(Object.assign({}, c.analysis, { composeTags: c.pattern.composeTags }), {
                referenceId: c.id, name: c.name, origin: 'catalog', publicationType: c.publicationType, typographyHint: c.pattern.typographyHint, rules: c.pattern.rules
            }),
            fit: c.fit,
            provenance: describeProvenance({ reference: c.reference, title: c.name })
        }));
    }

    function buildLibrary(userRefs = []) {
        const list = catalogReferences();
        (Array.isArray(userRefs) ? userRefs : []).forEach(r => {
            const rec = sanitizeReference(r);
            if (rec) list.push(rec);
        });
        return list;
    }

    /**
     * Ordena la biblioteca según el contenido analizado (salida de analyzeEditorialContent). Devuelve las `limit` mejores con la
     * razón de cada una. Las referencias propias puntúan por su patrón; las del catálogo, además, por su ficha de encaje.
     */
    function matchReferences(content, library, opts = {}) {
        const c = content || {};
        const limit = clamp(parseInt(opts.limit, 10) || 3, 1, 8);
        const lib = Array.isArray(library) && library.length ? library : catalogReferences();
        const scored = lib.filter(isUsableReference).map(ref => {
            let score = 40;
            const why = [];
            const fit = ref.fit;
            if (fit) {
                if (fit.domains.includes(c.domain)) { score += 22; why.push('encaja con el ámbito del contenido'); }
                if (fit.modes.includes(c.mode)) { score += 10; why.push(`sirve para ${c.mode}`); }
                const need = fit.needs || {};
                if ((c.dataRichness || 0) >= 0.4 && need.data >= 0.5) { score += 16; why.push('el contenido es rico en datos'); }
                if ((c.quoteRichness || 0) >= 0.4 && need.quote >= 0.5) { score += 14; why.push('hay citas que destacar'); }
                if ((c.visualRichness || 0) >= 0.45 && need.visual >= 0.5) { score += 14; why.push('hay material visual fuerte'); }
                if ((c.dataRichness || 0) < 0.15 && need.data >= 0.7) score -= 14;
            } else if (ref.pattern) {
                const pat = ref.pattern;
                if ((c.dataRichness || 0) >= 0.4 && pat.composeTags.prefer.includes('data')) { score += 14; why.push('compone con módulos de datos'); }
                if ((c.visualRichness || 0) >= 0.45 && pat.photoShare >= 0.45) { score += 14; why.push('prioriza la fotografía'); }
                if ((c.quoteRichness || 0) >= 0.4 && pat.whitespace >= 0.4) { score += 10; why.push('deja aire a las citas'); }
                score += 8; why.push('referencia propia del usuario');
            }
            if (ref.origin === 'user' && ref.provenance && !ref.provenance.complete) score -= 4;
            return { ref, score: clamp(Math.round(score), 0, 100), why };
        }).sort((a, b) => b.score - a.score || String(a.ref.id).localeCompare(String(b.ref.id)));
        return scored.slice(0, limit);
    }

    /** Fusiona los patrones elegidos en un sesgo de composición y votos de retícula/densidad para el Director de Arte. */
    function patternsToBias(patterns) {
        const list = (Array.isArray(patterns) ? patterns : []).filter(Boolean);
        const prefer = {}, avoid = {}, grids = {}, densities = {};
        list.forEach(p => {
            const w = 1;
            (p.composeTags && p.composeTags.prefer || []).forEach(t => { prefer[t] = (prefer[t] || 0) + w; });
            (p.composeTags && p.composeTags.avoid || []).forEach(t => { avoid[t] = (avoid[t] || 0) + w; });
            if (p.gridFamily) grids[p.gridFamily] = (grids[p.gridFamily] || 0) + w;
            if (p.density) densities[p.density] = (densities[p.density] || 0) + w;
        });
        const top = (m) => Object.keys(m).sort((a, b) => m[b] - m[a] || a.localeCompare(b));
        const preferTags = top(prefer);
        // Una etiqueta que unos patrones prefieren y otros evitan se neutraliza: gana la mayoría.
        const avoidTags = top(avoid).filter(t => (avoid[t] || 0) > (prefer[t] || 0));
        return {
            preferTags: preferTags.filter(t => (prefer[t] || 0) > (avoid[t] || 0)).slice(0, 8),
            avoidTags: avoidTags.slice(0, 6),
            gridFamily: top(grids)[0] || null,
            density: top(densities)[0] || null,
            count: list.length
        };
    }

    /** Forma mínima que consume el Director de Arte (`referencePatterns`). */
    function toDirectorPatterns(refs) {
        return (Array.isArray(refs) ? refs : []).filter(r => r && r.pattern && isUsableReference(r)).map(r => ({
            id: r.id,
            name: r.pattern.name || r.title,
            origin: r.origin,
            gridFamily: r.pattern.gridFamily,
            density: r.pattern.density,
            composeTags: r.pattern.composeTags,
            photoShare: r.pattern.photoShare,
            whitespace: r.pattern.whitespace,
            license: r.license || (r.provenance && r.provenance.license) || 'unknown'
        }));
    }

    // ---- Sesión de estudio con una IA externa ------------------------------------------------------------------------------
    const STUDY_TOPICS = [
        'Estilo Tipográfico Internacional (suizo)', 'Müller-Brockmann y la retícula', 'Bauhaus y Nueva Tipografía', 'Constructivismo ruso',
        'Diseño de revistas de moda de autor', 'Diseño informativo y periodístico', 'Publicación científica contemporánea', 'Posmodernismo y Memphis',
        'Brutalismo gráfico y web', 'Fanzine fotocopiado y punk', 'Risografía y tintas planas', 'Cartelería polaca', 'Diseño de catálogos de arte',
        'Tipografía experimental', 'Diagramación de libros de fotografía', 'Infografía de atlas y cartografía'
    ];
    const HIERARCHIES = ['single_dominant', 'two_tier', 'multi_level', 'flat'];
    const IMAGE_TREATMENTS = ['none', 'normal', 'bw_high_contrast', 'duotone'];
    const MAX_STUDY_PATTERNS = 8;
    const STUDY_ALIASES = {
        publicationType: { revista: 'magazine', revistadecultura: 'cultural_magazine', revistacientifica: 'scientific_magazine', portada: 'cover', libro: 'book_page', reportaje: 'photo_report', independiente: 'independent', zine: 'fanzine', catalogo: 'art_catalog', cartel: 'poster', afiche: 'poster', identidad: 'identity', diagrama: 'diagram', tipografico: 'typographic', experimental: 'experimental' },
        gridFamily: { suizo: 'modular', reticulamodular: 'modular', mullerbrockmann: 'brockmann', constructivista: 'constructivist', brutalista: 'brutalist', asimetrica: 'asymmetric_column' },
        density: { aireado: 'airy', ligero: 'airy', equilibrado: 'balanced', medio: 'balanced', denso: 'dense', compacto: 'dense' },
        hierarchy: { dominante: 'single_dominant', unadominante: 'single_dominant', dosniveles: 'two_tier', varianiveles: 'multi_level', multinivel: 'multi_level', plana: 'flat', sinjerarquia: 'flat' },
        imageTreatment: { ninguno: 'none', sinimagenes: 'none', original: 'normal', color: 'normal', blancoynegro: 'bw_high_contrast', bw: 'bw_high_contrast', byn: 'bw_high_contrast', grayscale: 'bw_high_contrast', duotono: 'duotone', bicromia: 'duotone' }
    };

    /** Hash corto y estable (FNV-1a) para que reimportar el mismo principio lo reemplace en vez de duplicarlo. */
    function shortHash(str) {
        let h = 0x811c9dc5;
        for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
        return h.toString(36);
    }

    /** Prompt para que una IA externa describa los principios abstractos de una tradición de diseño. */
    function buildStudyPrompt(opts = {}) {
        const topic = cleanStr(opts.topic, 120) || 'Estilo Tipográfico Internacional (suizo)';
        const type = PUBLICATION_TYPES.includes(opts.publicationType) ? opts.publicationType : 'magazine';
        const count = clamp(parseInt(opts.count, 10) || 4, 1, MAX_STUDY_PATTERNS);
        return [
            'Eres un historiador y director de arte editorial. Responde ÚNICAMENTE con JSON válido (sin markdown ni texto extra).',
            `Tema de estudio: "${topic}". Tipo de publicación al que se aplicará: ${PUBLICATION_TYPE_LABELS[type]}.`,
            `Describe ${count} PRINCIPIOS DE COMPOSICIÓN distintos y reutilizables de esta tradición.`,
            'Reglas: no cites obras, portadas ni textos concretos; no reproduzcas nada con derechos de autor; habla de principios generales.',
            'Sé honesto: si algo no lo sabes con seguridad, baja "confidence" a "low" y explícalo en "caveats". No inventes datos ni autores.',
            'Usa EXACTAMENTE estos valores permitidos (cualquier otro se corregirá y se te avisará):',
            `  gridFamily: ${GRID_FAMILIES.join(' | ')}`,
            `  density: ${DENSITIES.join(' | ')}`,
            `  hierarchy: ${HIERARCHIES.join(' | ')}`,
            `  imageTreatment: ${IMAGE_TREATMENTS.join(' | ')}`,
            `  composeTags (prefer y avoid): ${COMPOSE_TAGS.join(' | ')}`,
            'Estructura exacta de la respuesta:',
            JSON.stringify({
                topic,
                patterns: [{
                    name: 'Nombre corto del principio',
                    summary: 'Una frase: qué resuelve y cómo',
                    tradition: 'Escuela o corriente',
                    publicationType: type,
                    gridFamily: 'modular',
                    columns: 4,
                    density: 'balanced',
                    whitespace: 0.3,
                    hierarchy: 'single_dominant',
                    photoShare: 0.35,
                    asymmetry: 0.15,
                    imageTreatment: 'normal',
                    paletteTraits: { contrast: 'high | medium | low', saturation: 'high | medium | low', mood: 'palabra', accents: 1 },
                    graphicDevices: ['rules', 'folios'],
                    composeTags: { prefer: ['grid'], avoid: ['giant'] },
                    typographyHint: 'Qué tipo de tipografía y cómo se usa',
                    rules: ['Regla 1', 'Regla 2', 'Regla 3'],
                    confidence: 'high | medium | low',
                    caveats: 'Dudas o límites de este principio'
                }]
            }, null, 2),
            'whitespace, photoShare y asymmetry van de 0 a 1; columns de 1 a 6.'
        ].join('\n');
    }

    /**
     * Lee la respuesta de la IA y la convierte en referencias PENDIENTES de aprobar. Devuelve también la lista de valores que
     * no estaban permitidos y se corrigieron, para no sustituirlos en silencio.
     */
    function parseStudyReply(rawText, opts = {}) {
        const fail = (msg) => ({ ok: false, references: [], corrections: [], errors: [msg], topic: '' });
        if (typeof rawText !== 'string' || !rawText.trim()) return fail('La respuesta está vacía.');
        const got = AiReplyLib.extractJson(rawText);
        if (!got.ok) return fail(got.error);
        const parsed = got.value;
        const items = AiReplyLib.findList(parsed, ['patterns', 'principios', 'principles', 'patrones', 'pattern'])
            || (parsed && typeof parsed === 'object' && parsed.name ? [parsed] : null);
        if (!items || !items.length) return fail('El JSON no contiene "patterns" con principios.');
        const topic = cleanStr((parsed && parsed.topic) || opts.topic, 120);
        const references = [];
        const corrections = [];
        const now = Number.isFinite(opts.now) ? opts.now : Date.now();
        items.slice(0, MAX_STUDY_PATTERNS).forEach((item, idx) => {
            if (!item || typeof item !== 'object') return;
            const name = cleanStr(item.name, 80);
            if (!name) { corrections.push(`Principio ${idx + 1}: sin nombre, se omitió`); return; }
            const mine = [];
            const pickEnum = (field, list, fb) => {
                const v = item[field];
                if (v === undefined) return fb;
                const m = AiReplyLib.matchChoice(v, list, STUDY_ALIASES[field] || {});
                if (m.value !== undefined) {
                    if (m.how === 'alias' || m.how === 'alternative') mine.push(`${field} «${cleanStr(String(v), 30)}» se entendió como «${m.value}»`);
                    return m.value;
                }
                mine.push(`${field} «${cleanStr(String(v), 30)}» no es válido → ${fb}`);
                return fb;
            };
            const num = (field, lo, hi, fb) => {
                const v = item[field];
                if (v === undefined) return fb;
                if (typeof v === 'number' && Number.isFinite(v)) {
                    if (v < lo || v > hi) mine.push(`${field} ${v} fuera de ${lo}–${hi} → ajustado`);
                    return clamp(v, lo, hi);
                }
                mine.push(`${field} no es un número → ${fb}`);
                return fb;
            };
            const tagList = (v, which) => {
                if (!Array.isArray(v)) return [];
                const ok = v.filter(t => COMPOSE_TAGS.includes(t));
                const bad = v.filter(t => !COMPOSE_TAGS.includes(t));
                if (bad.length) mine.push(`etiquetas ${which} desconocidas descartadas: ${bad.slice(0, 3).map(t => cleanStr(String(t), 20)).join(', ')}`);
                return ok;
            };
            const tags = item.composeTags && typeof item.composeTags === 'object' ? item.composeTags : {};
            const publicationType = pickEnum('publicationType', PUBLICATION_TYPES, PUBLICATION_TYPES.includes(opts.publicationType) ? opts.publicationType : 'independent');
            const pattern = {
                columns: Math.round(num('columns', 1, 6, 3)),
                gridFamily: pickEnum('gridFamily', GRID_FAMILIES, 'modular'),
                density: pickEnum('density', DENSITIES, 'balanced'),
                hierarchy: pickEnum('hierarchy', HIERARCHIES, 'two_tier'),
                imageTreatment: pickEnum('imageTreatment', IMAGE_TREATMENTS, 'normal'),
                whitespace: num('whitespace', 0, 1, 0.3),
                photoShare: num('photoShare', 0, 1, 0.3),
                asymmetry: num('asymmetry', 0, 1, 0.15),
                paletteTraits: item.paletteTraits,
                graphicDevices: item.graphicDevices,
                composeTags: { prefer: tagList(tags.prefer, 'a favorecer'), avoid: tagList(tags.avoid, 'a evitar') },
                typographyHint: item.typographyHint,
                rules: item.rules
            };
            const tradition = cleanStr(item.tradition, 100) || topic;
            const label = `«${name}»: `;
            mine.forEach(m => corrections.push(label + m));
            const record = sanitizeReference({
                id: `study_${shortHash(topic + '|' + name)}`,
                title: name,
                author: tradition,
                source: 'Sesión de estudio · IA externa',
                url: '',
                license: 'educational',
                publicationType,
                summary: item.summary,
                notes: cleanStr(item.summary, 200),
                tags: ['estudio', topic].filter(Boolean),
                createdAt: now,
                analysis: Object.assign({}, pattern, { palette: undefined }),
                pattern,
                study: { status: 'pending', topic, confidence: item.confidence, caveats: item.caveats, corrections: mine.map(m => label + m), importedAt: now }
            });
            if (record) references.push(record);
        });
        if (!references.length) return fail('Ningún principio tenía nombre válido.');
        return { ok: true, references, corrections, repairs: got.repairs, errors: [], topic };
    }

    /** Copia de la referencia con su estado de estudio cambiado (aprobada o pendiente). */
    function setStudyStatus(ref, status) {
        if (!ref || !ref.study) return ref;
        return Object.assign({}, ref, { study: Object.assign({}, ref.study, { status: status === 'approved' ? 'approved' : 'pending' }) });
    }

    return {
        STUDY_TOPICS,
        buildStudyPrompt,
        parseStudyReply,
        setStudyStatus,
        isUsableReference,
        PUBLICATION_TYPES,
        PUBLICATION_TYPE_LABELS,
        LICENSES,
        LICENSE_LABELS,
        REFERENCE_SOURCES,
        analyzeReferenceImage,
        derivePattern,
        sanitizeReference,
        describeProvenance,
        catalogReferences,
        buildLibrary,
        matchReferences,
        patternsToBias,
        toDirectorPatterns
    };
});
