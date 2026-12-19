// Catálogo local offline de pictogramas SVG temáticos (CC0/MIT, 180 trazados ligeros viewBox 0 0 24 24),
// emparejamiento por palabras clave en español/inglés, sanitizador estricto por lista blanca y helpers Iconify.
// Sin DOM; probado con Node.
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else Object.assign(root, api);
})(typeof self !== 'undefined' ? self : globalThis, function () {

    const SVG_CATEGORIES = [
        { id: 'fauna',      label: 'Fauna & Naturaleza', icon: 'paw-print' },
        { id: 'ciencia',    label: 'Ciencia & Datos',    icon: 'flask-conical' },
        { id: 'ciudad',     label: 'Ciudad & Arq.',      icon: 'building-2' },
        { id: 'cuerpo',     label: 'Cuerpo & Salud',     icon: 'heart-pulse' },
        { id: 'clima',      label: 'Clima & Energía',    icon: 'cloud-sun' },
        { id: 'musica',     label: 'Música & Cultura',   icon: 'music' },
        { id: 'tecnologia', label: 'Tecnología',         icon: 'cpu' },
        { id: 'transporte', label: 'Transporte',         icon: 'train' },
        { id: 'editorial',  label: 'Editorial & Sellos', icon: 'sparkles' }
    ];

    const s = (d) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`;
    const f = (d) => `<path d="${d}" fill="currentColor"/>`;
    const raw = (x) => x;

    // 9 categorías × 20 iconos = 180 pictogramas vectoriales offline ligeros
    const SVG_ICON_CATALOG = [
        // ---- FAUNA & NATURALEZA (20) ----
        { id: 'fauna-paw',       cat: 'fauna', name: 'Huella felino',    keywords: ['yaguarete', 'jaguar', 'puma', 'felino', 'animal', 'huella', 'fauna', 'paw'], body: f('M12 13c-2.2 0-4.2 1.8-4.2 3.8 0 1.6 1.3 2.7 2.8 2.7.8 0 1.1-.3 1.4-.3s.6.3 1.4.3c1.5 0 2.8-1.1 2.8-2.7 0-2-2-3.8-4.2-3.8z') + raw('<ellipse cx="6.2" cy="11.2" rx="1.7" ry="2.2" transform="rotate(-18 6.2 11.2)" fill="currentColor"/><ellipse cx="9.6" cy="7.2" rx="1.6" ry="2.3" transform="rotate(-6 9.6 7.2)" fill="currentColor"/><ellipse cx="14.4" cy="7.2" rx="1.6" ry="2.3" transform="rotate(6 14.4 7.2)" fill="currentColor"/><ellipse cx="17.8" cy="11.2" rx="1.7" ry="2.2" transform="rotate(18 17.8 11.2)" fill="currentColor"/>') },
        { id: 'fauna-bird',      cat: 'fauna', name: 'Ave / Cóndor',     keywords: ['condor', 'ave', 'pajaro', 'aguila', 'vuelo', 'alas', 'bird', 'faun'], body: s('M3 12c3.5-5 8-6 12-2l6-2-3 4c-1.5 5-6 8-12 7l2-3-5-4zM14 9h.01') },
        { id: 'fauna-deer',      cat: 'fauna', name: 'Huemul / Ciervo',  keywords: ['huemul', 'ciervo', 'venado', 'asta', 'bosque', 'patagonia', 'deer'], body: s('M12 20v-7m0 0l-4-2-1-4m5 6l4-2 1-4M8 7L6 4m2 3l2-2m6 2l2-3m-2 3l-2-2M9.5 14.5h5L13.5 19h-3l-1-4.5z') },
        { id: 'fauna-fish',      cat: 'fauna', name: 'Pez / Río',        keywords: ['pez', 'pesca', 'oceano', 'mar', 'agua', 'rio', 'acuatico', 'fish'], body: s('M3 12s4-6 10-6c3.5 0 6 2.5 8 6-2 3.5-4.5 6-8 6-6 0-10-6-10-6zm0 0l-2-3v6l2-3zm14-1h.01') },
        { id: 'fauna-leaf',      cat: 'fauna', name: 'Hoja / Selva',     keywords: ['hoja', 'selva', 'planta', 'flora', 'verde', 'bosque', 'naturaleza', 'leaf'], body: s('M5 19c0-9 6-14 15-14 0 9-5 15-14 15m0 0l6-6m-6 6l-1 1') },
        { id: 'fauna-tree',      cat: 'fauna', name: 'Árbol',            keywords: ['arbol', 'bosque', 'monte', 'madera', 'parque', 'ecosistema', 'tree'], body: s('M12 21v-5m-6 0h12l-4-5h2.5L12 5 7.5 11H10l-4 5z') },
        { id: 'fauna-flower',    cat: 'fauna', name: 'Flor / Botánica',  keywords: ['flor', 'botanica', 'jardin', 'polen', 'primavera', 'petalos', 'flower'], body: s('M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm0-6c-1-3 2-5 3-3s-1 4-3 3zm0 0c-2-2-5-1-4 1s3 1 4-1zm0 6c1 3-2 5-3 3s1-4 3-3zm0 0c2 2 5 1 4-1s-3-1 4 1zM12 15v6') },
        { id: 'fauna-bug',       cat: 'fauna', name: 'Insecto',          keywords: ['insecto', 'escarabajo', 'hormiga', 'hormiguero', 'abeja', 'bug', 'plaga'], body: s('M12 8a3 3 0 0 1 3 3v4a3 3 0 0 1-6 0v-4a3 3 0 0 1 3-3zm0 0V5m-2 1L8 4m6 2l2-2M5 11h4m6 0h4M6 16l3-1m9 1l-3-1M6 7l3 2m9-2l-3 2') },
        { id: 'fauna-butterfly', cat: 'fauna', name: 'Mariposa',         keywords: ['mariposa', 'polilla', 'metamorfosis', 'alas', 'biodiversidad', 'butterfly'], body: s('M12 6v12m0-8C8 5 3 6 4 11c.5 2.5 3 3.5 5 2.5-2.5 1.5-2 5.5 1.5 5.5 1 0 1.5-1 1.5-2.5m0-6.5c4-5 9-4 8 1-.5 2.5-3 3.5-5 2.5 2.5 1.5 2 5.5-1.5 5.5-1 0-1.5-1-1.5-2.5') },
        { id: 'fauna-whale',     cat: 'fauna', name: 'Ballena',          keywords: ['ballena', 'oceano', 'mar', 'cetaceo', 'marino', 'patagonia', 'whale'], body: s('M3 14c2-4 7-6 12-5 3 .6 5 3 6 5-3 2-8 4-13 4-2.5 0-4.5-1-5-4zm16-5l2-3-3 1m-11 6h.01M6 9c0-2 2-3 2-1m2-1c0-2 2-2 2 0') },
        { id: 'fauna-turtle',    cat: 'fauna', name: 'Tortuga',          keywords: ['tortuga', 'reptil', 'marina', 'caparazon', 'lento', 'turtle'], body: s('M6 14a6 5 0 0 1 12 0H6zm12-1h2.5a1.5 1.5 0 0 1 0 3H18M6 14H4m3 0l-1 3m11-3l1 3M9.5 10.5l2.5 2 2.5-2') },
        { id: 'fauna-frog',      cat: 'fauna', name: 'Rana / Anfibio',   keywords: ['rana', 'sapo', 'anfibio', 'humedal', 'estero', 'carpincho', 'frog'], body: s('M5 13c0-3 3-5 7-5s7 2 7 5c0 2.5-2.5 5-7 5s-7-2.5-7-5zm2-5a2 2 0 1 1 3-1m4 0a2 2 0 1 1 3 1M8 14c2 1.5 6 1.5 8 0M4 17l3-1m13 1l-3-1') },
        { id: 'fauna-snake',     cat: 'fauna', name: 'Serpiente',        keywords: ['serpiente', 'vibora', 'reptil', 'selva', 'snake'], body: s('M6 18h10a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6l2 2-2 2') },
        { id: 'fauna-mountain',  cat: 'fauna', name: 'Montaña / Andes',  keywords: ['montana', 'andes', 'cordillera', 'cerro', 'cumbre', 'relieve', 'mountain'], body: s('M3 19L9.5 7l4 6.5L16.5 9 21 19H3zm4.5-6l2-1.5 2 1.5') },
        { id: 'fauna-waves',     cat: 'fauna', name: 'Humedal / Olas',   keywords: ['humedal', 'estero', 'lago', 'agua', 'ola', 'costa', 'rio', 'water'], body: s('M3 9c2-2 4-2 6 0s4 2 6 0 4-2 6 0M3 15c2-2 4-2 6 0s4 2 6 0 4-2 6 0') },
        { id: 'fauna-feather',   cat: 'fauna', name: 'Pluma',            keywords: ['pluma', 'ave', 'ligero', 'escritura', 'vuelo', 'feather'], body: s('M20 4c-6 0-12 5-14 14l2 2 2-2m-4 2L17 9m-9 6h6m-4-4h6') },
        { id: 'fauna-seed',      cat: 'fauna', name: 'Brote / Cultivo',  keywords: ['brote', 'semilla', 'agro', 'cosecha', 'cultivo', 'campo', 'soja', 'maiz'], body: s('M12 21V9m0 5c-4 0-7-2.5-7-6 4 0 7 2 7 6zm0-3c4 0 7-2.5 7-6-4 0-7 2-7 6z') },
        { id: 'fauna-cactus',    cat: 'fauna', name: 'Cactus / Desierto',keywords: ['cactus', 'desierto', 'arido', 'norte', 'flora', 'sequia'], body: s('M12 20V5a2 2 0 1 0-4 0v15m4-7h2a2 2 0 0 0 2-2V8M8 15H6a2 2 0 0 1-2-2v-3m2 10h12') },
        { id: 'fauna-mushroom',  cat: 'fauna', name: 'Hongo / Fungi',    keywords: ['hongo', 'fungi', 'micelio', 'suelo', 'bosque', 'mushroom'], body: s('M4 13a8 8 0 0 1 16 0H4zm6 0v6a2 2 0 0 0 4 0v-6') },
        { id: 'fauna-globe',     cat: 'fauna', name: 'Biosfera',         keywords: ['tierra', 'planeta', 'ambiente', 'biodiversidad', 'conservacion', 'global', 'mundo'], body: raw('<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8"/>') + s('M3.6 9h16.8M3.6 15h16.8M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18') },

        // ---- CIENCIA & DATOS (20) ----
        { id: 'sci-flask',       cat: 'ciencia', name: 'Matraz',          keywords: ['matraz', 'quimica', 'laboratorio', 'experimento', 'ciencia', 'flask', 'lab'], body: s('M9 3h6m-5 0v6l-5 9a2 2 0 0 0 1.8 3h10.4a2 2 0 0 0 1.8-3l-5-9V3M7.5 15h9') },
        { id: 'sci-atom',        cat: 'ciencia', name: 'Átomo / Nuclear', keywords: ['atomo', 'nuclear', 'fisica', 'energia', 'reactor', 'fukushima', 'atom'], body: raw('<circle cx="12" cy="12" r="1.6" fill="currentColor"/><ellipse cx="12" cy="12" rx="9" ry="3.8" fill="none" stroke="currentColor" stroke-width="1.6"/><ellipse cx="12" cy="12" rx="9" ry="3.8" transform="rotate(60 12 12)" fill="none" stroke="currentColor" stroke-width="1.6"/><ellipse cx="12" cy="12" rx="9" ry="3.8" transform="rotate(120 12 12)" fill="none" stroke="currentColor" stroke-width="1.6"/>') },
        { id: 'sci-dna',         cat: 'ciencia', name: 'ADN / Genética',  keywords: ['adn', 'dna', 'genetica', 'biologia', 'genoma', 'ciencia'], body: s('M7 3c0 5 10 5 10 9s-10 4-10 9m10-18c0 5-10 5-10 9s10 4 10 9M8 7h8M8 17h8M9 12h6') },
        { id: 'sci-microscope',  cat: 'ciencia', name: 'Microscopio',     keywords: ['microscopio', 'investigacion', 'celula', 'laboratorio', 'analisis'], body: s('M9 4h4l1 7-4 1-1-8zm-1 14h10M11 12a5 5 0 0 1 5 6M6 21h12M6 15h5') },
        { id: 'sci-telescope',   cat: 'ciencia', name: 'Telescopio',      keywords: ['telescopio', 'astronomia', 'espacio', 'observatorio', 'estrella'], body: s('M4 11l14-5 2 5-14 5-2-5zm8 3l-4 7m4-7l4 7m-4-7v-3') },
        { id: 'sci-chart-bar',   cat: 'ciencia', name: 'Barras',          keywords: ['grafico', 'barras', 'datos', 'estadistica', 'metricas', 'chart'], body: s('M4 20h16M7 16v-5m5 5V6m5 10v-8') },
        { id: 'sci-chart-line',  cat: 'ciencia', name: 'Tendencia',       keywords: ['linea', 'tendencia', 'crecimiento', 'curva', 'evolucion', 'trend'], body: s('M4 19h16M4 16l5-5 4 3 7-8m0 0h-4m4 0v4') },
        { id: 'sci-chart-pie',   cat: 'ciencia', name: 'Porción',         keywords: ['torta', 'pie', 'porcentaje', 'cuota', 'proporcion'], body: s('M12 3a9 9 0 1 0 9 9h-9V3zm3 0a9 9 0 0 1 6 6h-6V3z') },
        { id: 'sci-magnet',      cat: 'ciencia', name: 'Imán / Campo',    keywords: ['iman', 'magnetico', 'atraccion', 'fisica', 'campo'], body: s('M6 4v8a6 6 0 0 0 12 0V4m-12 0h4v8a2 2 0 0 0 4 0V4h4M6 8h4m4 0h4') },
        { id: 'sci-beaker',      cat: 'ciencia', name: 'Probeta',         keywords: ['probeta', 'tubo', 'muestra', 'reactivo', 'medicion'], body: s('M10 3h4v14a2 2 0 0 1-4 0V3zm0 6h4m-4 4h4M9 3h6') },
        { id: 'sci-compass',     cat: 'ciencia', name: 'Brújula',         keywords: ['brujula', 'norte', 'orientacion', 'geografia', 'mapa', 'compass'], body: raw('<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8"/>') + s('M16 8l-2 6-6 2 2-6 6-2z') },
        { id: 'sci-ruler',       cat: 'ciencia', name: 'Regla / Escala',  keywords: ['regla', 'escala', 'medida', 'geometria', 'reticula', 'ruler'], body: s('M4 16L16 4l4 4L8 20l-4-4zm4-4l2 2m1-5l2 2m1-5l2 2') },
        { id: 'sci-sigma',       cat: 'ciencia', name: 'Sumatoria',       keywords: ['suma', 'matematica', 'formula', 'estadistica', 'calculo', 'sigma'], body: s('M18 5H6l7 7-7 7h12') },
        { id: 'sci-percent',     cat: 'ciencia', name: 'Porcentaje',      keywords: ['porcentaje', 'tasa', 'ratio', 'indice', 'percent'], body: raw('<circle cx="7.5" cy="7.5" r="2.2" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="16.5" cy="16.5" r="2.2" fill="none" stroke="currentColor" stroke-width="1.8"/>') + s('M18.5 5.5l-13 13') },
        { id: 'sci-orbit',       cat: 'ciencia', name: 'Órbita / Satélite',keywords: ['orbita', 'planeta', 'sistema', 'cosmos', 'ciclo'], body: raw('<circle cx="12" cy="12" r="2.6" fill="currentColor"/><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="3 2.5"/><circle cx="18.2" cy="6.2" r="1.8" fill="currentColor"/>') },
        { id: 'sci-radiation',   cat: 'ciencia', name: 'Riesgo / Alerta', keywords: ['radiacion', 'riesgo', 'alerta', 'peligro', 'amenaza', 'hazard'], body: s('M12 4l9 16H3L12 4zm0 6v4m0 3h.01') },
        { id: 'sci-lens',        cat: 'ciencia', name: 'Lupa / Hallazgo', keywords: ['lupa', 'buscar', 'hallazgo', 'detalle', 'evidencia', 'investigar'], body: raw('<circle cx="10.5" cy="10.5" r="6" fill="none" stroke="currentColor" stroke-width="1.8"/>') + s('M15.2 15.2L20 20') },
        { id: 'sci-database',    cat: 'ciencia', name: 'Base de datos',   keywords: ['base', 'datos', 'registro', 'fuente', 'archivo', 'database'], body: raw('<ellipse cx="12" cy="6" rx="7" ry="2.8" fill="none" stroke="currentColor" stroke-width="1.8"/>') + s('M5 6v12c0 1.6 3.1 2.8 7 2.8s7-1.2 7-2.8V6M5 12c0 1.6 3.1 2.8 7 2.8s7-1.2 7-2.8') },
        { id: 'sci-scale',       cat: 'ciencia', name: 'Balanza',         keywords: ['balanza', 'peso', 'equilibrio', 'comparativa', 'justicia', 'scale'], body: s('M12 4v16m-5 0h10M5 8h14M6 8l-2 5h4l-2-5zm12 0l-2 5h4l-2-5z') },
        { id: 'sci-crystal',     cat: 'ciencia', name: 'Mineral',         keywords: ['mineral', 'geologia', 'roca', 'cristal', 'recurso'], body: s('M12 3l6 4v10l-6 4-6-4V7l6-4zm0 0v18M6 7l6 4 6-4') },

        // ---- CIUDAD & ARQUITECTURA (20) ----
        { id: 'city-building',   cat: 'ciudad', name: 'Edificio',         keywords: ['edificio', 'arquitectura', 'torre', 'ciudad', 'urbano', 'building'], body: s('M5 21V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v16m0-10h4a1 1 0 0 1 1 1v9M3 21h18M9 8h2m-2 4h2m-2 4h2') },
        { id: 'city-home',       cat: 'ciudad', name: 'Vivienda / Casa',  keywords: ['casa', 'vivienda', 'hogar', 'habitat', 'home', 'house'], body: s('M3 11l9-7 9 7m-2-1v10H5V10m4 10v-6h6v6') },
        { id: 'city-factory',    cat: 'ciudad', name: 'Fábrica / Planta', keywords: ['fabrica', 'industria', 'planta', 'central', 'reactor', 'factory'], body: s('M3 20V10l6 4v-4l6 4V6h4v14H3zm4-3h1m4 0h1m4 0h1') },
        { id: 'city-bridge',     cat: 'ciudad', name: 'Puente',           keywords: ['puente', 'infraestructura', 'conexion', 'vial', 'bridge'], body: s('M2 16h20M4 16v-6c0 4 4 6 8 6s8-2 8-6v6M8 10v6m8-6v6M4 19h16') },
        { id: 'city-temple',     cat: 'ciudad', name: 'Museo / Clásico',  keywords: ['museo', 'templo', 'columna', 'clasico', 'institucion', 'parque'], body: s('M3 10l9-6 9 6H3zm2 0v9m4-9v9m6-9v9m4-9v9M3 19h18') },
        { id: 'city-skyline',    cat: 'ciudad', name: 'Horizonte urbano', keywords: ['ciudad', 'metropolis', 'skyline', 'rascacielos', 'urbanismo'], body: s('M3 20V12h4v8m0-12h5v12m0-6h4v6m0-9h5v9M2 20h20') },
        { id: 'city-park',       cat: 'ciudad', name: 'Plaza / Parque',   keywords: ['parque', 'plaza', 'espacio', 'publico', 'jardin'], body: s('M7 20v-5m-3 0h6l-3-5-3 5zm10 5v-6m2-2a3 3 0 1 0-4 0h4zm-13 8h18') },
        { id: 'city-road',       cat: 'ciudad', name: 'Ruta / Calle',     keywords: ['ruta', 'calle', 'camino', 'carretera', 'atropello', 'asfalto'], body: s('M6 20L9 4m9 16L15 4m-3 1v3m0 3v3m0 3v2') },
        { id: 'city-pin',        cat: 'ciudad', name: 'Ubicación / Pin',  keywords: ['ubicacion', 'mapa', 'lugar', 'region', 'punto', 'zona', 'pin'], body: s('M12 21s-6-5.3-6-10a6 6 0 1 1 12 0c0 4.7-6 10-6 10z') + raw('<circle cx="12" cy="11" r="2" fill="currentColor"/>') },
        { id: 'city-blueprint',  cat: 'ciudad', name: 'Plano / Retícula', keywords: ['plano', 'reticula', 'grilla', 'modulo', 'grid', 'blueprint'], body: s('M4 4h16v16H4V4zm0 6h16M4 15h16M10 4v16M15 4v16') },
        { id: 'city-arch',       cat: 'ciudad', name: 'Arco',             keywords: ['arco', 'boveda', 'puerta', 'monumento', 'arquitectura'], body: s('M5 20V11a7 7 0 0 1 14 0v9M3 20h18M9 20v-6a3 3 0 0 1 6 0v6') },
        { id: 'city-tower',      cat: 'ciudad', name: 'Torre alta tensión',keywords: ['torre', 'electricidad', 'red', 'energia', 'antena', 'alta'], body: s('M7 21l5-17 5 17M5 9h14M6 14h12M9 17l6-3m0 3l-6-3') },
        { id: 'city-stadium',    cat: 'ciudad', name: 'Estadio / Arena',  keywords: ['estadio', 'arena', 'concierto', 'evento', 'publico'], body: raw('<ellipse cx="12" cy="10" rx="8.5" ry="4" fill="none" stroke="currentColor" stroke-width="1.8"/>') + s('M3.5 10v5c0 2.2 3.8 4 8.5 4s8.5-1.8 8.5-4v-5M8 14v4.5m8-4.5v4.5') },
        { id: 'city-crane',      cat: 'ciudad', name: 'Grúa / Obra',      keywords: ['grua', 'obra', 'construccion', 'proyecto', 'desarrollo'], body: s('M7 20V5l13 3m-16 0h16m-1 0v6h-2m-12 6h10M7 5L4 8m3 4h4') },
        { id: 'city-shop',       cat: 'ciudad', name: 'Comercio / Local', keywords: ['comercio', 'tienda', 'mercado', 'negocio', 'shop'], body: s('M4 10l1.5-5h13L20 10M4 10a2 2 0 0 0 4 0 2 2 0 0 0 4 0 2 2 0 0 0 4 0 2 2 0 0 0 4 0M5 12v8h14v-8M10 20v-4h4v4') },
        { id: 'city-school',     cat: 'ciudad', name: 'Universidad',      keywords: ['universidad', 'escuela', 'educacion', 'facultad', 'academia'], body: s('M2 10l10-5 10 5-10 5-10-5zm4 2.5v5c2 2 10 2 12 0v-5M22 10v6') },
        { id: 'city-brick',      cat: 'ciudad', name: 'Muro / Hormigón',  keywords: ['muro', 'hormigon', 'brutalismo', 'pared', 'brick', 'bloque'], body: s('M3 5h18v14H3V5zm0 5h18M3 15h18M9 5v5m6 0v5M9 15v4') },
        { id: 'city-lamp',       cat: 'ciudad', name: 'Farola',           keywords: ['farola', 'luz', 'alumbrado', 'noche', 'urbano'], body: s('M12 21V6m-4 0h8l-1-3H9L8 6zm1 15h6M9 10h6') },
        { id: 'city-fence',      cat: 'ciudad', name: 'Límite / Frontera',keywords: ['limite', 'frontera', 'fragmentacion', 'barrera', 'valla'], body: s('M4 7v12m5-12v12m6-12v12m5-12v12M2 10h20M2 15h20') },
        { id: 'city-column',     cat: 'ciudad', name: 'Columna',          keywords: ['columna', 'pilar', 'orden', 'soporte', 'estructura'], body: s('M6 4h12M6 20h12M8 7v10m4-10v10m4-10v10M7 7h10M7 17h10') },

        // ---- CUERPO & SALUD (20) ----
        { id: 'body-person',     cat: 'cuerpo', name: 'Persona / ISOTYPE',keywords: ['persona', 'gente', 'poblacion', 'humano', 'individuo', 'lector', 'people'], body: raw('<circle cx="12" cy="6.2" r="2.7" fill="currentColor"/>') + f('M8.2 10.2h7.6c.9 0 1.5.7 1.4 1.6l-.7 5.2c-.1.7-.7 1.2-1.4 1.2h-.6V21h-5v-2.8h-.6c-.7 0-1.3-.5-1.4-1.2l-.7-5.2c-.1-.9.5-1.6 1.4-1.6z') },
        { id: 'body-group',      cat: 'cuerpo', name: 'Grupo / Sociedad', keywords: ['grupo', 'comunidad', 'sociedad', 'equipo', 'ciudadania', 'publico'], body: raw('<circle cx="8" cy="8" r="2.4" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="16" cy="8" r="2.4" fill="none" stroke="currentColor" stroke-width="1.7"/>') + s('M3.5 19a4.5 4.5 0 0 1 9 0m-.5 0a4.5 4.5 0 0 1 8.5 0') },
        { id: 'body-heart',      cat: 'cuerpo', name: 'Corazón / Pulso',  keywords: ['corazon', 'salud', 'vida', 'latido', 'pulso', 'emocion', 'heart'], body: s('M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 7.5 3c0 5.4-7.5 10-7.5 10z') },
        { id: 'body-pulse',      cat: 'cuerpo', name: 'Electro / Ritmo',  keywords: ['ritmo', 'frecuencia', 'pulso', 'salud', 'ecg', 'bpm'], body: s('M3 12h4l2.5-6 4 12 2.5-6H21') },
        { id: 'body-brain',      cat: 'cuerpo', name: 'Cerebro / Mente',  keywords: ['cerebro', 'mente', 'cognicion', 'memoria', 'lectura', 'brain', 'ia'], body: s('M9 4a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 2 5 3 3 0 0 0 6 1V6a3 3 0 0 0-3-2zm6 0a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-2 5 3 3 0 0 1-6 1') },
        { id: 'body-eye',        cat: 'cuerpo', name: 'Ojo / Visión',     keywords: ['ojo', 'vision', 'percepcion', 'visual', 'mirada', 'eye'], body: s('M2.5 12S6 6 12 6s9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z') + raw('<circle cx="12" cy="12" r="2.7" fill="currentColor"/>') },
        { id: 'body-hand',       cat: 'cuerpo', name: 'Mano / Gesto',     keywords: ['mano', 'gesto', 'tacto', 'oficio', 'artesanal', 'hand'], body: s('M8 13V6a1.5 1.5 0 0 1 3 0v5m0-6a1.5 1.5 0 0 1 3 0v6m0-4a1.5 1.5 0 0 1 3 0v7a6 6 0 0 1-6 6H9a5 5 0 0 1-5-5v-3a1.5 1.5 0 0 1 3 0v2') },
        { id: 'body-lungs',      cat: 'cuerpo', name: 'Pulmones / Aire',  keywords: ['pulmones', 'aire', 'respirar', 'oxigeno', 'ambiente'], body: s('M12 4v6m0 0c-2 0-4 2-5 5-1 3 0 5 2 5s3-2 3-5v-5zm0 0c2 0 4 2 5 5 1 3 0 5-2 5s-3-2-3-5v-5z') },
        { id: 'body-shield',     cat: 'cuerpo', name: 'Protección',       keywords: ['proteccion', 'defensa', 'seguridad', 'cuidado', 'conservacion', 'shield'], body: s('M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3zm-2.5 9l2 2 3.5-4') },
        { id: 'body-suit',       cat: 'cuerpo', name: 'Traje protector',  keywords: ['traje', 'proteccion', 'bioseguridad', 'tecnico', 'hazmat'], body: raw('<circle cx="12" cy="5.5" r="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/>') + s('M7 20l1.5-9h7L17 20M9 11l-3 3m9-3l3 3M10 16h4') },
        { id: 'body-drop',       cat: 'cuerpo', name: 'Gota / Sangre',    keywords: ['gota', 'agua', 'sangre', 'fluido', 'liquido', 'drop'], body: s('M12 3s6 6.8 6 11a6 6 0 0 1-12 0c0-4.2 6-11 6-11z') },
        { id: 'body-dna-cell',   cat: 'cuerpo', name: 'Célula',           keywords: ['celula', 'biologia', 'tejido', 'nucleo', 'salud'], body: raw('<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="10.5" cy="11" r="2.5" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="15.5" cy="14" r="1" fill="currentColor"/>') },
        { id: 'body-sleep',      cat: 'cuerpo', name: 'Descanso / Noche', keywords: ['sueño', 'noche', 'descanso', 'luna', 'ciclo'], body: s('M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z') },
        { id: 'body-ear',        cat: 'cuerpo', name: 'Oído / Escucha',   keywords: ['oido', 'escucha', 'sonido', 'acustica', 'audio'], body: s('M7 9a5 5 0 0 1 10 0c0 4-3 5-3 7.5a2.5 2.5 0 0 1-5 0M10 9a2 2 0 0 1 4 0c0 1.5-1.5 2-1.5 3.5') },
        { id: 'body-cross',      cat: 'cuerpo', name: 'Cruz médica',      keywords: ['salud', 'medico', 'hospital', 'clinica', 'cruz', 'emergencia'], body: s('M9 4h6v5h5v6h-5v5H9v-5H4V9h5V4z') },
        { id: 'body-pill',       cat: 'cuerpo', name: 'Medicina',         keywords: ['medicina', 'tratamiento', 'farmacia', 'dosis'], body: s('M5 13l8-8a4.2 4.2 0 0 1 6 6l-8 8a4.2 4.2 0 0 1-6-6zm4-4l6 6') },
        { id: 'body-walk',       cat: 'cuerpo', name: 'Movimiento',       keywords: ['caminar', 'movimiento', 'persona', 'paso', 'actividad'], body: raw('<circle cx="13" cy="5" r="2" fill="currentColor"/>') + s('M10 9l3 1 2 4 3 1m-5-5l-2 5-3 5m3-5l4 2-1 4M7 11l3-2') },
        { id: 'body-smile',      cat: 'cuerpo', name: 'Bienestar',        keywords: ['feliz', 'bienestar', 'satisfaccion', 'opinion', 'clima'], body: raw('<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="9" cy="10" r="1" fill="currentColor"/><circle cx="15" cy="10" r="1" fill="currentColor"/>') + s('M8.5 14.5c1 2 6 2 7 0') },
        { id: 'body-voice',      cat: 'cuerpo', name: 'Voz / Habla',      keywords: ['voz', 'habla', 'entrevista', 'cita', 'opinion', 'dialogo'], body: s('M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H9l-4 4v-4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z') },
        { id: 'body-hourglass',  cat: 'cuerpo', name: 'Tiempo / Edad',    keywords: ['tiempo', 'edad', 'espera', 'duracion', 'cronologia'], body: s('M6 4h12M6 20h12M7 4c0 5 5 5 5 8s5 3 5 8M17 4c0 5-5 5-5 8s-5 3-5 8') },

        // ---- CLIMA & ENERGÍA (20) ----
        { id: 'cli-sun',         cat: 'clima', name: 'Sol / Solar',       keywords: ['sol', 'solar', 'calor', 'verano', 'energia', 'luz', 'sun'], body: raw('<circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="1.8"/>') + s('M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3L7 7M17 17l1.7 1.7M18.7 5.3L17 7M7 17l-1.7 1.7') },
        { id: 'cli-cloud',       cat: 'clima', name: 'Nube',              keywords: ['nube', 'cielo', 'clima', 'atmosfera', 'cloud'], body: s('M6 17h12a4 4 0 0 0 .5-8A5.5 5.5 0 0 0 7.7 7.6 4.2 4.2 0 0 0 6 17z') },
        { id: 'cli-rain',        cat: 'clima', name: 'Lluvia / Niño',     keywords: ['lluvia', 'lluvias', 'nino', 'inundacion', 'tormenta', 'precipitacion', 'rain'], body: s('M6 13h12a3.5 3.5 0 0 0 .4-7A5 5 0 0 0 8.5 5a3.8 3.8 0 0 0-2.5 8zm2 4l-1.5 3m5.5-3l-1.5 3m5.5-3l-1.5 3') },
        { id: 'cli-wind',        cat: 'clima', name: 'Viento / Eólica',   keywords: ['viento', 'vientos', 'eolica', 'aire', 'corriente', 'wind'], body: s('M3 9h12a2.5 2.5 0 1 0-2.5-2.5M3 13h15a2.5 2.5 0 1 1-2.5 2.5M3 17h8a2 2 0 1 1-2 2') },
        { id: 'cli-bolt',        cat: 'clima', name: 'Rayo / Eléctrica',  keywords: ['rayo', 'electricidad', 'energia', 'tormenta', 'potencia', 'volt'], body: s('M13 2L4 14h7l-1 8 10-12h-7l0-8z') },
        { id: 'cli-temp',        cat: 'clima', name: 'Termómetro',        keywords: ['temperatura', 'calor', 'calentamiento', 'frio', 'clima', 'grados'], body: s('M14 14.5V5a2 2 0 1 0-4 0v9.5a4 4 0 1 0 4 0zM12 10v6') },
        { id: 'cli-snow',        cat: 'clima', name: 'Nieve / Glaciar',   keywords: ['nieve', 'glaciar', 'hielo', 'frio', 'invierno', 'polar', 'snow'], body: s('M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6L5.6 18.4') },
        { id: 'cli-flame',       cat: 'clima', name: 'Fuego / Incendio',  keywords: ['fuego', 'incendio', 'calor', 'combustion', 'sequia', 'fire'], body: s('M12 3s6 5 6 10a6 6 0 0 1-12 0c0-2.5 1.5-5 3-6.5 0 2 1.5 3 2.5 3 .5-2.5 0-5 .5-6.5z') },
        { id: 'cli-tsunami',     cat: 'clima', name: 'Tsunami / Marejada',keywords: ['tsunami', 'ola', 'marejada', 'inundacion', 'oceano', 'pacifico'], body: s('M2 18h20M3 15c2-6 8-9 12-5-2 0-4 1.5-4 4 0 2 2 3 4 3M15 7c3 0 5 2 6 5') },
        { id: 'cli-flood',       cat: 'clima', name: 'Riesgo hídrico',    keywords: ['crecida', 'agua', 'riada', 'inundacion', 'caudal', 'hidro'], body: s('M4 10l8-5 8 5M6 12v4m12-4v4M3 18c2-1.5 4-1.5 6 0s4 1.5 6 0 4-1.5 6 0') },
        { id: 'cli-battery',     cat: 'clima', name: 'Batería / Carga',   keywords: ['bateria', 'energia', 'almacenamiento', 'carga', 'renovable'], body: s('M3 8h16v8H3V8zm16 2h2v4h-2M7 11v2m4-2v2') },
        { id: 'cli-solar-panel', cat: 'clima', name: 'Panel solar',       keywords: ['solar', 'fotovoltaica', 'panel', 'renovable', 'energia'], body: s('M5 5h14l2 9H3l2-9zm3 0l-1 9m5-9v9m4-9l1 9M4 9.5h16M12 14v5m-4 0h8') },
        { id: 'cli-turbine',     cat: 'clima', name: 'Aerogenerador',     keywords: ['molino', 'eolica', 'turbina', 'renovable', 'viento'], body: s('M12 21V11m-4 10h8M12 11L6 7m6 4l6-4m-6 4V4') },
        { id: 'cli-recycle',     cat: 'clima', name: 'Reciclaje',         keywords: ['reciclaje', 'economia', 'circular', 'sostenible', 'verde'], body: s('M7 19H4l2.5-4.5M17 19h3l-2.5-4.5M9.5 6L12 2l2.5 4M8.5 19h7M14.5 7l4 7M9.5 7l-4 7') },
        { id: 'cli-co2',         cat: 'clima', name: 'Emisiones / Vapor', keywords: ['emision', 'co2', 'vapor', 'humo', 'carbono', 'contaminacion'], body: s('M6 17h12a3 3 0 0 0 .5-6A4.5 4.5 0 0 0 10 9.5a3.5 3.5 0 0 0-4 7.5zM9 6V3m4 3V2m4 5V4') },
        { id: 'cli-droplets',    cat: 'clima', name: 'Humedad',           keywords: ['humedad', 'rocio', 'llovizna', 'agua', 'riego'], body: s('M8 4s4 4.5 4 7a4 4 0 0 1-8 0c0-2.5 4-7 4-7zm9 6s3 3.4 3 5.2a3 3 0 0 1-6 0c0-1.8 3-5.2 3-5.2z') },
        { id: 'cli-quake',       cat: 'clima', name: 'Sismo / Terremoto', keywords: ['sismo', 'terremoto', 'falla', 'magnitud', 'onda', 'quake'], body: s('M2 13h4l2-7 3 13 3-10 2 6 2-2h4') },
        { id: 'cli-moon-phase',  cat: 'clima', name: 'Marea / Ciclo',     keywords: ['marea', 'ciclo', 'luna', 'estacion', 'mes'], body: raw('<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.8"/>') + f('M12 3.5a8.5 8.5 0 0 1 0 17z') },
        { id: 'cli-umbrella',    cat: 'clima', name: 'Paraguas',          keywords: ['paraguas', 'lluvia', 'proteccion', 'tormenta'], body: s('M3 13a9 9 0 0 1 18 0H3zm9 0v6a2 2 0 0 1-4 0') },
        { id: 'cli-compass-n',   cat: 'clima', name: 'Anemómetro',        keywords: ['anemometro', 'veleta', 'viento', 'clima', 'estacion'], body: s('M12 20V5m0 0l7 3-7 3m-4 9h8') },

        // ---- MÚSICA & CULTURA (20) ----
        { id: 'mus-note',        cat: 'musica', name: 'Nota musical',     keywords: ['musica', 'cancion', 'sonido', 'ritmo', 'audio', 'nota', 'music'], body: raw('<circle cx="7" cy="17.5" r="2.8" fill="currentColor"/><circle cx="17" cy="15.5" r="2.8" fill="currentColor"/>') + s('M9.8 17.5V6l10-2v11.5M9.8 10l10-2') },
        { id: 'mus-vinyl',       cat: 'musica', name: 'Vinilo / LP',      keywords: ['vinilo', 'disco', 'lp', 'album', 'pop', 'analogico', 'vinyl'], body: raw('<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="2.2" fill="currentColor"/>') + s('M12 6a6 6 0 0 1 6 6M6 12a6 6 0 0 0 6 6') },
        { id: 'mus-mic',         cat: 'musica', name: 'Micrófono',        keywords: ['microfono', 'voz', 'podcast', 'concierto', 'canto', 'mic'], body: s('M9 6a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0V6zm-3 6a6 6 0 0 0 12 0m-6 6v3m-3 0h6') },
        { id: 'mus-headphones',  cat: 'musica', name: 'Auriculares',      keywords: ['auriculares', 'streaming', 'escucha', 'audio', 'dj', 'headphones'], body: s('M4 15v-3a8 8 0 0 1 16 0v3m-16 0v3a2 2 0 0 0 2 2h1v-6H6a2 2 0 0 0-2 2zm16 0v3a2 2 0 0 1-2 2h-1v-6h1a2 2 0 0 1 2 2z') },
        { id: 'mus-speaker',     cat: 'musica', name: 'Altavoz / Bass',   keywords: ['altavoz', 'parlante', 'techno', 'subgrave', 'club', 'speaker'], body: s('M6 3h12v18H6V3z') + raw('<circle cx="12" cy="14" r="3.6" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="7.5" r="1.3" fill="currentColor"/>') },
        { id: 'mus-wave',        cat: 'musica', name: 'Onda sonora',      keywords: ['onda', 'audio', 'espectro', 'frecuencia', 'acustica', 'wave'], body: s('M3 12h1m3-5v10m3-13v16m3-9v2m3-7v12m3-8v4m2-2h1') },
        { id: 'mus-guitar',      cat: 'musica', name: 'Guitarra',         keywords: ['guitarra', 'rock', 'cuerda', 'concierto', 'banda'], body: s('M14 4l6 6-2 2-2-2-4.5 4.5a3.5 3.5 0 1 1-5 5 3.5 3.5 0 0 1 5-5L16 10l-2-2 2-2z') },
        { id: 'mus-film',        cat: 'musica', name: 'Cine / Película',  keywords: ['cine', 'pelicula', 'video', 'reel', 'cultura', 'film'], body: s('M4 5h16v14H4V5zm4 0v14m8-14v14M4 9h4m-4 6h4m8-6h4m-4 6h4') },
        { id: 'mus-camera',      cat: 'musica', name: 'Cámara foto',      keywords: ['camara', 'foto', 'fotografia', 'moda', 'editorial', 'camera'], body: s('M4 8h3l2-2.5h6L17 8h3v11H4V8z') + raw('<circle cx="12" cy="13.5" r="3.5" fill="none" stroke="currentColor" stroke-width="1.8"/>') },
        { id: 'mus-palette',     cat: 'musica', name: 'Paleta / Arte',    keywords: ['paleta', 'arte', 'color', 'pintura', 'diseno', 'palette'], body: s('M12 3a9 9 0 0 0 0 18c1.5 0 2.5-1 2.5-2.2 0-1.2-.8-2-.8-2.8s.8-1.5 2-1.5h2A3.3 3.3 0 0 0 21 11.2 9 9 0 0 0 12 3z') + raw('<circle cx="8" cy="11" r="1.1" fill="currentColor"/><circle cx="11" cy="7.5" r="1.1" fill="currentColor"/><circle cx="15.5" cy="8.5" r="1.1" fill="currentColor"/>') },
        { id: 'mus-ticket',      cat: 'musica', name: 'Entrada / Show',   keywords: ['entrada', 'ticket', 'festival', 'show', 'evento', 'gaga'], body: s('M3 8h18v2.5a1.8 1.8 0 0 0 0 3V16H3v-2.5a1.8 1.8 0 0 0 0-3V8zm6 0v8') },
        { id: 'mus-tape',        cat: 'musica', name: 'Casete',           keywords: ['casete', 'fanzine', 'analogico', 'punk', 'underground', 'tape'], body: s('M3 6h18v12H3V6zm4 12l2-3h6l2 3') + raw('<circle cx="8.5" cy="11.5" r="1.8" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="15.5" cy="11.5" r="1.8" fill="none" stroke="currentColor" stroke-width="1.6"/>') },
        { id: 'mus-radio',       cat: 'musica', name: 'Radio',            keywords: ['radio', 'transmision', 'fm', 'medios', 'broadcast'], body: s('M4 9h16v10H4V9zm3-1l11-4M8 14h.01M14 13h3m-3 3h3') + raw('<circle cx="9" cy="14" r="2.2" fill="none" stroke="currentColor" stroke-width="1.6"/>') },
        { id: 'mus-crown',       cat: 'musica', name: 'Icono / Pop',      keywords: ['corona', 'icono', 'pop', 'moda', 'alta costura', 'crown'], body: s('M3 18L5 7l5 5 2-6 2 6 5-5 2 11H3z') },
        { id: 'mus-mask',        cat: 'musica', name: 'Teatro / Performance',keywords: ['teatro', 'performance', 'escena', 'drama', 'arte'], body: s('M5 5h14v7a7 7 0 0 1-14 0V5zm4 5h.01m6 0h.01M9 14c1.5 1.5 4.5 1.5 6 0') },
        { id: 'mus-book',        cat: 'musica', name: 'Libro / Revista',  keywords: ['libro', 'revista', 'editorial', 'fanzine', 'publicacion', 'book'], body: s('M4 5.5A2.5 2.5 0 0 1 6.5 3H12v17H6.5A2.5 2.5 0 0 0 4 22V5.5zm16 0A2.5 2.5 0 0 0 17.5 3H12v17h5.5a2.5 2.5 0 0 1 2.5 2V5.5z') },
        { id: 'mus-play',        cat: 'musica', name: 'Reproducir',       keywords: ['play', 'video', 'stream', 'reproducir', 'multimedia'], body: raw('<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8"/>') + f('M10 8.5l6 3.5-6 3.5z') },
        { id: 'mus-spark',       cat: 'musica', name: 'Estrella / Hit',   keywords: ['estrella', 'destacado', 'hit', 'premio', 'star'], body: s('M12 3l2.6 5.6 6.2.8-4.5 4.3 1.1 6.1L12 17l-5.4 2.8 1.1-6.1L3.2 9.4l6.2-.8L12 3z') },
        { id: 'mus-brush',       cat: 'musica', name: 'Pincel / Gráfica', keywords: ['pincel', 'ilustracion', 'dibujo', 'tinta', 'collage'], body: s('M14 4l6 6-8 8H6v-6l8-8zm-2 2l6 6') },
        { id: 'mus-scissor',     cat: 'musica', name: 'Tijera / Zine',    keywords: ['tijera', 'corte', 'fanzine', 'collage', 'recorte', 'diy'], body: raw('<circle cx="6.5" cy="7.5" r="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="6.5" cy="16.5" r="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/>') + s('M8.5 9L20 17.5M8.5 15L20 6.5') },

        // ---- TECNOLOGÍA (20) ----
        { id: 'tech-cpu',        cat: 'tecnologia', name: 'Chip / CPU',     keywords: ['cpu', 'chip', 'ia', 'computacion', 'procesador', 'tecnologia', 'ai'], body: s('M7 7h10v10H7V7zm3 3h4v4h-4v-4zm0-6v3m4-3v3m-4 10v3m4-3v3M4 10h3m-3 4h3m10-4h3m-3 4h3') },
        { id: 'tech-laptop',     cat: 'tecnologia', name: 'Portátil',       keywords: ['laptop', 'computadora', 'pc', 'web', 'digital', 'ordenador'], body: s('M5 6h14v10H5V6zm-3 10h20l-1.5 2.5h-17L2 16z') },
        { id: 'tech-phone',      cat: 'tecnologia', name: 'Móvil / IG',     keywords: ['movil', 'celular', 'smartphone', 'instagram', 'redes', 'app'], body: s('M7 3h10a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zm5 15h.01') },
        { id: 'tech-satellite',  cat: 'tecnologia', name: 'Satélite',       keywords: ['satelite', 'radar', 'espacio', 'telemetria', 'senal', 'satellite'], body: s('M10 10l4 4m-8-2L3 9l3-3 3 3-3 3zm12 6l-3 3-3-3 3-3 3 3zM14 6l4 4-3 3-4-4 3-3zM5 19a6 6 0 0 1 6-6') },
        { id: 'tech-wifi',       cat: 'tecnologia', name: 'Señal / Red',    keywords: ['wifi', 'internet', 'red', 'conexion', 'datos', 'online'], body: s('M4 9a12 12 0 0 1 16 0M7 12.5a7.5 7.5 0 0 1 10 0M10 16a3 3 0 0 1 4 0') + raw('<circle cx="12" cy="18.5" r="1" fill="currentColor"/>') },
        { id: 'tech-cloud',      cat: 'tecnologia', name: 'Nube digital',   keywords: ['cloud', 'nube', 'servidor', 'almacenamiento', 'saas'], body: s('M6 16h12a4 4 0 0 0 .5-8A5.5 5.5 0 0 0 7.7 6.8 4 4 0 0 0 6 16zm6-5v4m-2-2l2 2 2-2') },
        { id: 'tech-code',       cat: 'tecnologia', name: 'Código',         keywords: ['codigo', 'software', 'programa', 'algoritmo', 'code', 'dev'], body: s('M8 7l-5 5 5 5m8-10l5 5-5 5m-3-12l-2 14') },
        { id: 'tech-server',     cat: 'tecnologia', name: 'Servidor',       keywords: ['servidor', 'centro de datos', 'cluster', 'rack', 'server'], body: s('M4 5h16v6H4V5zm0 8h16v6H4v-6zm4-5h.01M8 16h.01M12 8h4m-4 8h4') },
        { id: 'tech-lock',       cat: 'tecnologia', name: 'Privacidad',     keywords: ['candado', 'seguridad', 'privacidad', 'cifrado', 'lock'], body: s('M6 11h12v9H6v-9zm3 0V8a3 3 0 0 1 6 0v3m-3 4v2') },
        { id: 'tech-qr',         cat: 'tecnologia', name: 'Código QR',      keywords: ['qr', 'escanear', 'enlace', 'etiqueta', 'barcode'], body: s('M4 4h6v6H4V4zm10 0h6v6h-6V4zM4 14h6v6H4v-6zm10 0h2v2h-2v-2zm4 0h2v6h-6v-2m2-2h2') },
        { id: 'tech-robot',      cat: 'tecnologia', name: 'Robot / IA',     keywords: ['robot', 'ia', 'automatizacion', 'inteligencia', 'bot'], body: s('M5 9h14v10H5V9zm7-5v5m-3-5h6M9 13h.01m6 0h.01M9 16h6') },
        { id: 'tech-gear',       cat: 'tecnologia', name: 'Engranaje',      keywords: ['engranaje', 'sistema', 'proceso', 'ajuste', 'config', 'gear'], body: raw('<circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.8"/>') + s('M12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6L7 7m10 10l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4') },
        { id: 'tech-antenna',    cat: 'tecnologia', name: 'Antena / 5G',    keywords: ['antena', '5g', 'telecom', 'emision', 'torre'], body: s('M12 20v-9m-3 9l3-9 3 9M7.5 6.5a6.5 6.5 0 0 0 0 9m9-9a6.5 6.5 0 0 1 0 9') + raw('<circle cx="12" cy="11" r="1.4" fill="currentColor"/>') },
        { id: 'tech-usb',        cat: 'tecnologia', name: 'Conector',       keywords: ['usb', 'cable', 'interfaz', 'puerto', 'hardware'], body: s('M8 4h8v5H8V4zm-2 5h12v6a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V9zm6 10v2') },
        { id: 'tech-terminal',   cat: 'tecnologia', name: 'Terminal',       keywords: ['terminal', 'cli', 'consola', 'comando', 'shell'], body: s('M4 5h16v14H4V5zm4 5l3 2.5L8 15m5 0h4') },
        { id: 'tech-link',       cat: 'tecnologia', name: 'Enlace / Web',   keywords: ['enlace', 'link', 'url', 'conexion', 'hipervinculo'], body: s('M10 14a4 4 0 0 0 5.7 0l2.8-2.8a4 4 0 0 0-5.7-5.7L11.5 6.8m2.5 3.2a4 4 0 0 0-5.7 0l-2.8 2.8a4 4 0 0 0 5.7 5.7l1.3-1.3') },
        { id: 'tech-radar',      cat: 'tecnologia', name: 'Radar',          keywords: ['radar', 'deteccion', 'escaneo', 'sensor', 'monitoreo'], body: raw('<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="4.5" fill="none" stroke="currentColor" stroke-width="1.4"/>') + s('M12 12l6-5.5') },
        { id: 'tech-camera-cctv',cat: 'tecnologia', name: 'Sensor óptico',  keywords: ['sensor', 'vigilancia', 'vision', 'optico', 'monitoreo'], body: s('M4 9l12-4 3 6-12 4-3-6zm2 6l-2 4h5m8-8l3-1') },
        { id: 'tech-plug',       cat: 'tecnologia', name: 'Enchufe',        keywords: ['enchufe', 'corriente', 'alimentacion', 'energia', 'plug'], body: s('M9 4v5m6-5v5M6 9h12v3a6 6 0 0 1-12 0V9zm6 9v3') },
        { id: 'tech-printer',    cat: 'tecnologia', name: 'Imprenta / Riso',keywords: ['imprenta', 'impresion', 'risografia', 'offset', 'pdf', 'print'], body: s('M6 9V4h12v5M6 17H4v-7a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v7h-2M7 14h10v6H7v-6z') },

        // ---- TRANSPORTE (20) ----
        { id: 'tr-train',        cat: 'transporte', name: 'Tren / Metro',   keywords: ['tren', 'metro', 'subte', 'ferrocarril', 'rail', 'train'], body: s('M7 4h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM5 11h14M8 18l-2 3m10-3l2 3M8.5 14.5h.01m7 0h.01') },
        { id: 'tr-car',          cat: 'transporte', name: 'Auto / Tránsito',keywords: ['auto', 'coche', 'transito', 'atropellamiento', 'car', 'ruta'], body: s('M4 13l2-5h12l2 5v5h-2v-2H6v2H4v-5zm2 0h12M7.5 15.5h.01m9 0h.01') },
        { id: 'tr-bike',         cat: 'transporte', name: 'Bicicleta',      keywords: ['bicicleta', 'bici', 'ciclismo', 'movilidad', 'sostenible', 'bike'], body: raw('<circle cx="6.5" cy="15.5" r="3.5" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="17.5" cy="15.5" r="3.5" fill="none" stroke="currentColor" stroke-width="1.8"/>') + s('M6.5 15.5L10 9h4.5l3 6.5M10 9l-1-2.5H7.5M12 15.5L10 9') },
        { id: 'tr-plane',        cat: 'transporte', name: 'Avión / Vuelo',  keywords: ['avion', 'vuelo', 'aeropuerto', 'aviacion', 'viaje', 'plane'], body: s('M21 15l-8-4V4.5a1.5 1.5 0 0 0-3 0V11l-8 4v2l8-2.2V19l-2.5 1.5V22l4-1 4 1v-1.5L13 19v-4.2L21 17v-2z') },
        { id: 'tr-ship',         cat: 'transporte', name: 'Barco / Carga',  keywords: ['barco', 'navio', 'puerto', 'maritimo', 'comercio', 'ship'], body: s('M4 15l2 4h12l2-4H4zm4 0V8h8v7m-4-7V4M3 21c2-1.5 4-1.5 6 0s4 1.5 6 0 4-1.5 6 0') },
        { id: 'tr-bus',          cat: 'transporte', name: 'Colectivo / Bus',keywords: ['bus', 'colectivo', 'autobus', 'transporte', 'publico'], body: s('M5 5h14a1 1 0 0 1 1 1v11H4V6a1 1 0 0 1 1-1zm-1 7h16M7 17v2m10-2v2M7.5 14.5h.01m9 0h.01') },
        { id: 'tr-truck',        cat: 'transporte', name: 'Camión',         keywords: ['camion', 'logistica', 'carga', 'envio', 'truck'], body: s('M3 7h11v9H3V7zm11 3h4l3 3v3h-7v-6z') + raw('<circle cx="7.5" cy="17.5" r="1.8" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="17.5" cy="17.5" r="1.8" fill="none" stroke="currentColor" stroke-width="1.8"/>') },
        { id: 'tr-rocket',       cat: 'transporte', name: 'Cohete',         keywords: ['cohete', 'lanzamiento', 'startup', 'crecimiento', 'espacio', 'rocket'], body: s('M12 3c4 3 5 7 5 11l-2.5 2.5h-5L7 14c0-4 1-8 5-11zm-5 11l-3 3h3m10-3l3 3h-3m-5 2v3') + raw('<circle cx="12" cy="10" r="1.5" fill="currentColor"/>') },
        { id: 'tr-anchor',       cat: 'transporte', name: 'Ancla',          keywords: ['ancla', 'puerto', 'marina', 'estabilidad', 'anchor'], body: raw('<circle cx="12" cy="5.5" r="2" fill="none" stroke="currentColor" stroke-width="1.8"/>') + s('M12 7.5V20m-4-11h8m-10 5a6 6 0 0 0 12 0') },
        { id: 'tr-route',        cat: 'transporte', name: 'Trayecto',       keywords: ['ruta', 'trayecto', 'recorrido', 'mapa', 'etapa', 'route'], body: raw('<circle cx="6" cy="18" r="2.2" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="18" cy="6" r="2.2" fill="none" stroke="currentColor" stroke-width="1.8"/>') + s('M8.2 18H13a3 3 0 0 0 0-6h-2a3 3 0 0 1 0-6h4.8') },
        { id: 'tr-scooter',      cat: 'transporte', name: 'Monopatín',      keywords: ['monopatin', 'scooter', 'urbano', 'electrico'], body: raw('<circle cx="6.5" cy="17.5" r="2" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="17.5" cy="17.5" r="2" fill="none" stroke="currentColor" stroke-width="1.8"/>') + s('M8.5 17.5h7L14 6h3') },
        { id: 'tr-tram',         cat: 'transporte', name: 'Tranvía',        keywords: ['tranvia', 'cable', 'electrico', 'ciudad'], body: s('M7 6h10v11H7V6zm5-3v3m-3-3h6M7 12h10M8 17l-2 3m10-3l2 3') },
        { id: 'tr-fuel',         cat: 'transporte', name: 'Combustible',    keywords: ['combustible', 'nafta', 'petroleo', 'energia', 'carga'], body: s('M5 4h9v16H5V4zm2 3h5v4H7V7zm7 3h3l2 3v5a1.5 1.5 0 0 1-3 0v-4') },
        { id: 'tr-map-fold',     cat: 'transporte', name: 'Mapa plegado',   keywords: ['mapa', 'atlas', 'cartografia', 'viaje', 'map'], body: s('M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2V6zm6-2v14m6-12v14') },
        { id: 'tr-traffic',      cat: 'transporte', name: 'Semáforo',       keywords: ['semaforo', 'control', 'regla', 'transito', 'estado'], body: s('M9 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z') + raw('<circle cx="12" cy="7.5" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="16.5" r="1.4" fill="currentColor"/>') },
        { id: 'tr-sign',         cat: 'transporte', name: 'Señalética',     keywords: ['senal', 'direccion', 'flecha', 'cartel', 'sign'], body: s('M12 3v18M5 6h12l3 3-3 3H5V6zm2 6v5') },
        { id: 'tr-helicopter',   cat: 'transporte', name: 'Helicóptero',    keywords: ['helicoptero', 'rescate', 'aereo', 'emergencia'], body: s('M3 5h16m-8 0v4m-5 4a4 4 0 0 1 4-4h5a3 3 0 0 1 3 3v3H6v-2zm12 0h4v-2m-11 6h7') },
        { id: 'tr-container',    cat: 'transporte', name: 'Contenedor',     keywords: ['contenedor', 'exportacion', 'importacion', 'comercio'], body: s('M3 7h18v11H3V7zm4 0v11m5-11v11m5-11v11') },
        { id: 'tr-subway',       cat: 'transporte', name: 'Estación',       keywords: ['estacion', 'parada', 'terminal', 'nodo'], body: raw('<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.8"/>') + s('M8 16V8l4 5 4-5v8') },
        { id: 'tr-wheel',        cat: 'transporte', name: 'Rueda / Rotación',keywords: ['rueda', 'ciclo', 'movilidad', 'motor'], body: raw('<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="2.2" fill="currentColor"/>') + s('M12 3.5v6.3m0 4.4v6.3M3.5 12h6.3m4.4 0h6.3') },

        // ---- EDITORIAL & SELLOS (20) ----
        { id: 'ed-star',         cat: 'editorial', name: 'Asterisco editorial', keywords: ['estrella', 'asterisco', 'nota', 'destacado', 'sello'], body: s('M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9') },
        { id: 'ed-burst',        cat: 'editorial', name: 'Estrella 8 puntas',   keywords: ['burst', 'sticker', 'impacto', 'riots', 'pop', 'promo'], body: f('M12 1.5l2.2 5.2 5.3-2.2-2.2 5.3 5.2 2.2-5.2 2.2 2.2 5.3-5.3-2.2L12 22.5l-2.2-5.2-5.3 2.2 2.2-5.3-5.2-2.2 5.2-2.2-2.2-5.3 5.3 2.2z') },
        { id: 'ed-arrow-r',      cat: 'editorial', name: 'Flecha derecha',      keywords: ['flecha', 'siguiente', 'desliza', 'carrusel', 'arrow'], body: s('M4 12h16m-6-6l6 6-6 6') },
        { id: 'ed-arrow-diag',   cat: 'editorial', name: 'Flecha diagonal',     keywords: ['flecha', 'sube', 'crecimiento', 'diagonal', 'tendencia'], body: s('M6 18L18 6M9 6h9v9') },
        { id: 'ed-target',       cat: 'editorial', name: 'Diana registro',      keywords: ['diana', 'registro', 'imprenta', 'corte', 'target', 'marca'], body: raw('<circle cx="12" cy="12" r="7.5" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.6"/>') + s('M12 2v20M2 12h20') },
        { id: 'ed-quote',        cat: 'editorial', name: 'Comillas',            keywords: ['cita', 'comillas', 'frase', 'quote'], body: f('M5 10h4v6H5v-3.5C5 8 7 6 10 5v2c-1.5.5-2.5 1.5-2.5 3H9zM14 10h4v6h-4v-3.5C14 8 16 6 19 5v2c-1.5.5-2.5 1.5-2.5 3H18z') },
        { id: 'ed-check-badge',  cat: 'editorial', name: 'Verificado',          keywords: ['ok', 'verificado', 'check', 'aprobado', 'calidad'], body: raw('<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8"/>') + s('M8 12.2l2.6 2.6L16.5 9') },
        { id: 'ed-bookmark',     cat: 'editorial', name: 'Marcador',            keywords: ['guardar', 'favorito', 'marcador', 'bookmark', 'cta'], body: s('M6 4h12v17l-6-4-6 4V4z') },
        { id: 'ed-flag',         cat: 'editorial', name: 'Bandera / Hito',      keywords: ['bandera', 'hito', 'meta', 'clave', 'flag'], body: s('M5 21V4h11l-2 4 2 4H5') },
        { id: 'ed-eye-slash',    cat: 'editorial', name: 'Riesgo / Censura',    keywords: ['oculto', 'censura', 'atencion', 'advertencia'], body: s('M3 3l18 18M10.5 10.5a2.5 2.5 0 0 0 3 3M4 12s3-5 8-5c1.5 0 2.8.4 4 1m4 4s-1.5 2.5-4 4') },
        { id: 'ed-pen',          cat: 'editorial', name: 'Pluma fuente',        keywords: ['pluma', 'escribir', 'autor', 'redaccion', 'tipografia'], body: s('M12 19l7-7 3 3-7 7-3-3zM18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5zM2 2l7.5 7.5') },
        { id: 'ed-type',         cat: 'editorial', name: 'Glifo / Letra A',     keywords: ['tipografia', 'letra', 'fuente', 'glifo', 'serif', 'type'], body: s('M5 20L12 4l7 16M7.8 14h8.4M3 20h4m10 0h4') },
        { id: 'ed-layers',       cat: 'editorial', name: 'Capas',               keywords: ['capas', 'estratos', 'niveles', 'jerarquia', 'layers'], body: s('M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5M3 17l9 5 9-5') },
        { id: 'ed-frame',        cat: 'editorial', name: 'Encuadre / Corte',    keywords: ['marco', 'corte', 'crop', 'mesa', 'encuadre'], body: s('M6 2v16h16M2 6h16v16') },
        { id: 'ed-eye-mark',     cat: 'editorial', name: 'Exclamación',         keywords: ['alerta', 'atencion', 'urgente', 'manifiesto', 'riot'], body: raw('<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8"/>') + s('M12 7v6m0 4h.01') },
        { id: 'ed-info',         cat: 'editorial', name: 'Información',         keywords: ['info', 'nota', 'fuente', 'metodologia', 'detalle'], body: raw('<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8"/>') + s('M12 11v6m0-9h.01') },
        { id: 'ed-scissors',     cat: 'editorial', name: 'Guía de corte',       keywords: ['corte', 'plegado', 'fanzine', 'guia', 'linea'], body: s('M2 12h4m3 0h6m3 0h4M7 7l3 3m0-3L7 10') },
        { id: 'ed-stamp',        cat: 'editorial', name: 'Sello / Ed.',         keywords: ['sello', 'archivo', 'aprobado', 'edicion', 'stamp'], body: s('M5 17h14v3H5v-3zm2 0v-2a5 5 0 0 1 10 0v2M10 10V6a2 2 0 1 1 4 0v4') },
        { id: 'ed-spiral',       cat: 'editorial', name: 'Espiral gráfica',     keywords: ['espiral', 'ciclo', 'hipnosis', 'punk', 'vanguardia'], body: s('M12 12a1.5 1.5 0 1 0 1.5-1.5 3.2 3.2 0 1 0-3.2 3.2 5.2 5.2 0 1 0 5.2-5.2 7.5 7.5 0 1 0-7.5 7.5') },
        { id: 'ed-barcode',      cat: 'editorial', name: 'Marca barras',        keywords: ['barras', 'codigo', 'serie', 'editorial', 'barcode'], body: s('M4 5v14m3-14v14m4-14v14m3-14v14m3-14v14m3-14v14') }
    ];

    const ICON_BY_ID = new Map(SVG_ICON_CATALOG.map(it => [it.id, it]));

    function normKey(text) {
        return String(text == null ? '' : text)
            .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .replace(/[^a-z0-9\s]+/g, ' ')
            .trim();
    }

    function tokenize(text) {
        return normKey(text).split(/\s+/).filter(w => w.length >= 2);
    }

    /** Empareja el mejor icono local offline según palabras clave (español/inglés). */
    function matchSvgIcon(query, { category = null, fallbackId = 'body-person' } = {}) {
        const tokens = tokenize(query);
        const normFull = normKey(query);
        const pool = category ? SVG_ICON_CATALOG.filter(i => i.cat === category) : SVG_ICON_CATALOG;
        const list = pool.length ? pool : SVG_ICON_CATALOG;

        let best = null;
        let bestScore = 0;
        for (const it of list) {
            let score = 0;
            const nName = normKey(it.name);
            const nId = normKey(it.id);
            if (normFull && (nName === normFull || nId === normFull)) score += 20;
            for (const tok of tokens) {
                if (nName.includes(tok)) score += 5;
                if (nId.includes(tok)) score += 4;
                if (normKey(it.cat) === tok) score += 2;
                for (const kw of it.keywords) {
                    const nkw = normKey(kw);
                    if (nkw === tok) score += 8;
                    else if (tok.length >= 4 && (nkw.includes(tok) || tok.includes(nkw))) score += 4;
                }
            }
            if (score > bestScore) { bestScore = score; best = it; }
        }
        return best || ICON_BY_ID.get(fallbackId) || SVG_ICON_CATALOG[0];
    }

    function searchSvgCatalog(query = '', categoryOrOpts = 'all', limit = 60) {
        let category = categoryOrOpts;
        let lim = limit;
        if (categoryOrOpts && typeof categoryOrOpts === 'object' && !Array.isArray(categoryOrOpts)) {
            category = categoryOrOpts.category !== undefined ? categoryOrOpts.category : 'all';
            lim = categoryOrOpts.limit !== undefined ? categoryOrOpts.limit : limit;
        }
        const cat = category && category !== 'all' ? category : null;
        const tokens = tokenize(query);
        let list = cat ? SVG_ICON_CATALOG.filter(it => it.cat === cat) : SVG_ICON_CATALOG;
        if (tokens.length) {
            list = list
                .map(it => {
                    let score = 0;
                    const hay = normKey([it.id, it.name, it.cat, ...(it.keywords || [])].join(' '));
                    for (const t of tokens) {
                        if (hay.includes(t)) score += normKey(it.name).includes(t) ? 3 : 1;
                    }
                    return { it, score };
                })
                .filter(x => x.score > 0)
                .sort((a, b) => b.score - a.score)
                .map(x => x.it);
        }
        return list.slice(0, Math.max(1, Math.min(200, lim)));
    }

    // ---- Sanitizador estricto por lista blanca (puro string: Node + navegador) --------------------
    const ALLOWED_SVG_TAGS = new Set([
        'svg', 'g', 'path', 'circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon',
        'title', 'desc', 'defs', 'lineargradient', 'radialgradient', 'stop', 'clippath',
        'mask', 'text', 'tspan'
    ]);

    const ALLOWED_SVG_ATTRS = new Set([
        'd', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'x1', 'y1', 'x2', 'y2',
        'width', 'height', 'points', 'transform', 'fill', 'fill-opacity', 'fill-rule',
        'clip-rule', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin',
        'stroke-dasharray', 'stroke-dashoffset', 'stroke-opacity', 'opacity',
        'viewbox', 'offset', 'stop-color', 'stop-opacity', 'id',
        'font-family', 'font-size', 'font-weight', 'text-anchor', 'dominant-baseline',
        'dx', 'dy', 'letter-spacing', 'clip-path', 'mask', 'gradientunits', 'gradienttransform',
        'fx', 'fy', 'spreadmethod', 'preserveaspectratio'
    ]);

    const BLOCKED_SUBTREE_TAGS = ['script', 'foreignobject', 'style', 'iframe', 'object', 'embed', 'handler', 'animate', 'animatetransform', 'animatemotion', 'set', 'image', 'link', 'meta'];

    function escapeAttr(val) {
        return String(val == null ? '' : val)
            .replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    function normalizeViewBox(attrsText) {
        const vbMatch = attrsText.match(/\bviewBox\s*=\s*["']([^"']+)["']/i);
        if (vbMatch) {
            const nums = vbMatch[1].trim().split(/[\s,]+/).map(Number);
            if (nums.length === 4 && nums.every(Number.isFinite) && nums[2] > 0 && nums[3] > 0) {
                return `${nums[0]} ${nums[1]} ${nums[2]} ${nums[3]}`;
            }
        }
        const wm = attrsText.match(/\bwidth\s*=\s*["']([\d.]+)/i);
        const hm = attrsText.match(/\bheight\s*=\s*["']([\d.]+)/i);
        const w = wm ? parseFloat(wm[1]) : 24;
        const h = hm ? parseFloat(hm[1]) : 24;
        if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) return `0 0 ${w} ${h}`;
        return '0 0 24 24';
    }

    function sanitizeAttrValue(attrLower, rawVal) {
        const val = String(rawVal || '').trim();
        if (!val || /javascript:|vbscript:|data:|expression\s*\(|@import/i.test(val)) return null;
        if (/url\s*\(/i.test(val)) {
            // Permitir solo referencias internas a defs (ej. url(#grad1)), nunca externas http/https/data
            if (!/^url\(\s*#[a-zA-Z0-9_-]+\s*\)$/.test(val)) return null;
        }
        if (attrLower === 'id' && !/^[a-zA-Z0-9_-]{1,40}$/.test(val)) return null;
        if (val.length > 16000) return null;
        return val;
    }

    function sanitizeSvgAttrs(rawAttrs) {
        const out = [];
        const re = /([a-zA-Z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
        let m;
        while ((m = re.exec(rawAttrs))) {
            const name = m[1];
            const lower = name.toLowerCase();
            if (lower.startsWith('on') || lower === 'href' || lower === 'xlink:href' || lower === 'src' || lower === 'style') continue;
            if (!ALLOWED_SVG_ATTRS.has(lower)) continue;
            const rawVal = m[2] !== undefined ? m[2] : (m[3] !== undefined ? m[3] : m[4]);
            const clean = sanitizeAttrValue(lower, rawVal);
            if (clean === null) continue;
            const outName = lower === 'viewbox' ? 'viewBox' : (lower === 'gradientunits' ? 'gradientUnits' : (lower === 'gradienttransform' ? 'gradientTransform' : (lower === 'spreadmethod' ? 'spreadMethod' : (lower === 'preserveaspectratio' ? 'preserveAspectRatio' : name))));
            out.push(`${outName}="${escapeAttr(clean)}"`);
        }
        return out.join(' ');
    }

    function sanitizeSvgMarkup(rawSvg, { maxBytes = 48000 } = {}) {
        if (typeof rawSvg !== 'string') return { ok: false, error: 'SVG inválido (no es texto).' };
        if (rawSvg.length > maxBytes) return { ok: false, error: `SVG demasiado grande (máx. ${Math.round(maxBytes / 1024)} KB).` };
        let src = rawSvg
            .replace(/<\?xml[\s\S]*?\?>/gi, '')
            .replace(/<!DOCTYPE[\s\S]*?>/gi, '')
            .replace(/<!--[\s\S]*?-->/g, '')
            .trim();
        for (const tag of BLOCKED_SUBTREE_TAGS) {
            const pairRe = new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}>`, 'gi');
            const selfRe = new RegExp(`<${tag}\\b[^>]*\\/?>`, 'gi');
            src = src.replace(pairRe, '').replace(selfRe, '');
        }
        const openMatch = src.match(/<svg\b([^>]*)>([\s\S]*)<\/svg>\s*$/i);
        if (!openMatch) return { ok: false, error: 'El archivo debe contener una etiqueta raíz <svg>...</svg>.' };

        const viewBox = normalizeViewBox(openMatch[1]);
        const bodyRaw = openMatch[2];
        const tagRe = /<\/?([a-zA-Z][\w:-]*)([^>]*?)(\/?)>/g;
        const chunks = [];
        let lastIdx = 0;
        let m;
        while ((m = tagRe.exec(bodyRaw))) {
            const txt = bodyRaw.slice(lastIdx, m.index);
            if (txt) chunks.push(txt.replace(/</g, '&lt;').replace(/>/g, '&gt;'));
            const full = m[0];
            const isClose = full.startsWith('</');
            const tagName = m[1].toLowerCase();
            if (ALLOWED_SVG_TAGS.has(tagName) && tagName !== 'svg') {
                if (isClose) {
                    chunks.push(`</${m[1]}>`);
                } else {
                    const attrs = sanitizeSvgAttrs(m[2] || '');
                    chunks.push(`<${m[1]}${attrs ? ' ' + attrs : ''}${m[3] ? '/' : ''}>`);
                }
            }
            lastIdx = tagRe.lastIndex;
        }
        const tail = bodyRaw.slice(lastIdx);
        if (tail) chunks.push(tail.replace(/</g, '&lt;').replace(/>/g, '&gt;'));
        const inner = chunks.join('').trim();
        if (!inner) return { ok: false, error: 'El SVG no contiene trazados vectoriales permitidos.' };

        const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${escapeAttr(viewBox)}">${inner}</svg>`;
        return { ok: true, viewBox, inner, svg, error: null };
    }

    /** Renderiza un icono local o SVG personalizado incrustado como <svg> acotado (reemplaza currentColor por color hex real). */
    function renderSvgIconSnippet(iconOrCustom, { x = 0, y = 0, size = 24, color = '#18181b', opacity = 1 } = {}) {
        let viewBox = '0 0 24 24';
        let inner = '';
        if (typeof iconOrCustom === 'string') {
            const found = ICON_BY_ID.get(iconOrCustom) || matchSvgIcon(iconOrCustom);
            inner = found ? found.body : '';
        } else if (iconOrCustom && typeof iconOrCustom === 'object') {
            if (typeof iconOrCustom.inner === 'string') {
                const safe = sanitizeSvgMarkup(`<svg viewBox="${escapeAttr(iconOrCustom.viewBox || '0 0 24 24')}">${iconOrCustom.inner}</svg>`);
                if (safe.ok) { viewBox = safe.viewBox; inner = safe.inner; }
            } else if (typeof iconOrCustom.body === 'string') {
                inner = iconOrCustom.body;
            }
        }
        if (!inner) return '';
        const safeColor = /^#[0-9a-f]{3,6}$|^rgba?\(/i.test(String(color || '').trim()) ? String(color).trim() : '#18181b';
        const resolved = inner.replace(/currentColor/gi, safeColor);
        const op = opacity < 1 ? ` opacity="${Math.max(0.05, Math.min(1, opacity)).toFixed(2)}"` : '';
        return `<svg xmlns="http://www.w3.org/2000/svg" x="${Number(x).toFixed(1)}" y="${Number(y).toFixed(1)}" width="${Number(size).toFixed(1)}" height="${Number(size).toFixed(1)}" viewBox="${escapeAttr(viewBox)}" preserveAspectRatio="xMidYMid meet" color="${escapeAttr(safeColor)}"${op}>${resolved}</svg>`;
    }

    // ---- Helpers puros para búsqueda online opcional en Iconify (Lucide, Tabler, Ph, OpenMoji...) ---
    function iconifySearchUrl(query, limit = 36) {
        const q = String(query || '').trim().slice(0, 80);
        const lim = Math.max(6, Math.min(64, Number(limit) || 36));
        return `https://api.iconify.design/search?query=${encodeURIComponent(q)}&limit=${lim}&prefixes=lucide,tabler,ph,mdi,openmoji`;
    }

    function isValidIconifyId(iconId) {
        return typeof iconId === 'string' && /^[a-z0-9-]+:[a-z0-9-]+$/i.test(iconId.trim());
    }

    function iconifySvgUrl(iconId) {
        if (!isValidIconifyId(iconId)) return null;
        const [prefix, name] = iconId.trim().split(':');
        return `https://api.iconify.design/${encodeURIComponent(prefix)}/${encodeURIComponent(name)}.svg?width=64&height=64`;
    }

    function parseIconifySearchResponse(json) {
        if (!json || !Array.isArray(json.icons)) return [];
        return json.icons
            .filter(isValidIconifyId)
            .map(id => {
                const [prefix, name] = id.split(':');
                return { id, prefix, name, svgUrl: iconifySvgUrl(id) };
            });
    }

    return {
        SVG_CATEGORIES,
        SVG_ICON_CATALOG,
        matchSvgIcon,
        searchSvgCatalog,
        sanitizeSvgMarkup,
        renderSvgIconSnippet,
        iconifySearchUrl,
        isValidIconifyId,
        iconifySvgUrl,
        parseIconifySearchResponse
    };
});
