// Plantillas de página, formatos de papel y familias de retícula.
const FULL_PAGE_TEMPLATES_4X6 = [
    {
        name: "Portada Manifiesto",
        slots: {
            masthead:     { c: 1, cs: 4, r: 1, rs: 1 },
            headline:     { c: 1, cs: 4, r: 2, rs: 1 },
            heroImg:      { c: 1, cs: 2, r: 3, rs: 3 },
            deck:         { c: 3, cs: 2, r: 3, rs: 1 },
            body1:        { c: 3, cs: 2, r: 4, rs: 2 },
            secondaryImg: { c: 1, cs: 1, r: 6, rs: 1 },
            quote:        { c: 2, cs: 2, r: 6, rs: 1 },
            colophon:     { c: 4, cs: 1, r: 6, rs: 1 }
        }
    },
    {
        name: "Crónica Dominical",
        slots: {
            masthead:     { c: 1, cs: 4, r: 1, rs: 1 },
            heroImg:      { c: 1, cs: 3, r: 2, rs: 3 },
            deck:         { c: 4, cs: 1, r: 2, rs: 2 },
            quote:        { c: 4, cs: 1, r: 4, rs: 1 },
            headline:     { c: 1, cs: 2, r: 5, rs: 2 },
            body1:        { c: 3, cs: 1, r: 5, rs: 2 },
            secondaryImg: { c: 4, cs: 1, r: 5, rs: 1 },
            colophon:     { c: 4, cs: 1, r: 6, rs: 1 }
        }
    },
    {
        name: "Impacto Brutalista",
        slots: {
            headline:     { c: 1, cs: 3, r: 1, rs: 2 },
            masthead:     { c: 4, cs: 1, r: 1, rs: 1 },
            colophon:     { c: 4, cs: 1, r: 2, rs: 1 },
            heroImg:      { c: 1, cs: 3, r: 3, rs: 2 },
            secondaryImg: { c: 4, cs: 1, r: 3, rs: 2 },
            deck:         { c: 1, cs: 1, r: 5, rs: 2 },
            body1:        { c: 2, cs: 2, r: 5, rs: 2 },
            quote:        { c: 4, cs: 1, r: 5, rs: 2 }
        }
    },
    {
        name: "Vanguardia Asimétrica",
        slots: {
            masthead:     { c: 1, cs: 2, r: 1, rs: 1 },
            deck:         { c: 3, cs: 2, r: 1, rs: 1 },
            heroImg:      { c: 1, cs: 2, r: 2, rs: 4 },
            headline:     { c: 3, cs: 2, r: 2, rs: 2 },
            body1:        { c: 3, cs: 2, r: 4, rs: 2 },
            colophon:     { c: 1, cs: 1, r: 6, rs: 1 },
            quote:        { c: 2, cs: 2, r: 6, rs: 1 },
            secondaryImg: { c: 4, cs: 1, r: 6, rs: 1 }
        }
    },
    {
        name: "Monografía Suiza",
        slots: {
            masthead:     { c: 1, cs: 4, r: 1, rs: 1 },
            deck:         { c: 1, cs: 1, r: 2, rs: 2 },
            headline:     { c: 2, cs: 3, r: 2, rs: 1 },
            heroImg:      { c: 2, cs: 3, r: 3, rs: 2 },
            secondaryImg: { c: 1, cs: 1, r: 4, rs: 2 },
            body1:        { c: 2, cs: 2, r: 5, rs: 2 },
            quote:        { c: 4, cs: 1, r: 5, rs: 2 },
            colophon:     { c: 1, cs: 1, r: 6, rs: 1 }
        }
    }
];

const PAPER_FORMATS = {
    a4: { id: 'a4', name: 'A4', wMm: 210, hMm: 297, ratio: 210 / 297, label: 'A4 (210 × 297 mm)' },
    a3: { id: 'a3', name: 'A3', wMm: 297, hMm: 420, ratio: 297 / 420, label: 'A3 (297 × 420 mm)' },
    a5: { id: 'a5', name: 'A5', wMm: 148, hMm: 210, ratio: 148 / 210, label: 'A5 (148 × 210 mm)' },
    letter: { id: 'letter', name: 'Carta', wMm: 215.9, hMm: 279.4, ratio: 215.9 / 279.4, label: 'Carta US (216 × 279 mm)' },
    tabloid: { id: 'tabloid', name: 'Tabloide', wMm: 279.4, hMm: 431.8, ratio: 279.4 / 431.8, label: 'Tabloide (279 × 432 mm)' },
    square: { id: 'square', name: 'Cuadrado', wMm: 210, hMm: 210, ratio: 1.0, label: 'Cuadrado (210 × 210 mm)' }
};

const GRID_FAMILIES = {
    modular: {
        id: 'modular',
        name: 'Modular Suiza',
        tag: 'Suiza',
        desc: 'Matriz ortogonal uniforme de 24/48 campos (Müller-Brockmann). Máximo orden, legibilidad y disciplina tipográfica.',
        templates: FULL_PAGE_TEMPLATES_4X6
    },
    vandegraaf: {
        id: 'vandegraaf',
        name: 'Canónica Medieval (Van de Graaf & Villard)',
        tag: 'Canónica',
        desc: 'Geometría áurea con bloque de texto 9×9 novenas y amplios márgenes perimetrales 2:3:4:6 para glosas y marginalia.',
        templates: [
            {
                name: "Canon de Villard (Novenas)",
                slots: {
                    masthead:     { c: 1, cs: 4, r: 1, rs: 1 },
                    headline:     { c: 1, cs: 3, r: 2, rs: 1 },
                    quote:        { c: 4, cs: 1, r: 2, rs: 2 },
                    heroImg:      { c: 1, cs: 3, r: 3, rs: 2 },
                    deck:         { c: 1, cs: 3, r: 5, rs: 1 },
                    body1:        { c: 1, cs: 2, r: 6, rs: 1 },
                    colophon:     { c: 3, cs: 1, r: 6, rs: 1 },
                    secondaryImg: { c: 4, cs: 1, r: 4, rs: 3 }
                }
            },
            {
                name: "Códice Áureo Renacentista",
                slots: {
                    masthead:     { c: 2, cs: 3, r: 1, rs: 1 },
                    secondaryImg: { c: 1, cs: 1, r: 1, rs: 2 },
                    headline:     { c: 2, cs: 3, r: 2, rs: 1 },
                    heroImg:      { c: 2, cs: 3, r: 3, rs: 2 },
                    quote:        { c: 1, cs: 1, r: 3, rs: 2 },
                    deck:         { c: 2, cs: 3, r: 5, rs: 1 },
                    body1:        { c: 2, cs: 2, r: 6, rs: 1 },
                    colophon:     { c: 4, cs: 1, r: 6, rs: 1 }
                }
            }
        ]
    },
    asymmetric_column: {
        id: 'asymmetric_column',
        name: 'Multicolumna con Marginalia (Vogue / New Yorker)',
        tag: 'Marginalia',
        desc: '3 columnas de lectura continua (75% ancho) + 1 columna lateral estrecha de servicio para citas y notas al pie.',
        templates: [
            {
                name: "Editorial Vogue 3+1",
                marginalCol: 4,
                slots: {
                    masthead:     { c: 1, cs: 4, r: 1, rs: 1 },
                    headline:     { c: 1, cs: 3, r: 2, rs: 1 },
                    quote:        { c: 4, cs: 1, r: 2, rs: 3 },
                    deck:         { c: 1, cs: 3, r: 3, rs: 1 },
                    heroImg:      { c: 1, cs: 3, r: 4, rs: 2 },
                    body1:        { c: 1, cs: 2, r: 6, rs: 1 },
                    secondaryImg: { c: 3, cs: 1, r: 6, rs: 1 },
                    colophon:     { c: 4, cs: 1, r: 5, rs: 2 }
                }
            },
            {
                name: "Crónica Cultural New Yorker",
                marginalCol: 1,
                slots: {
                    masthead:     { c: 1, cs: 4, r: 1, rs: 1 },
                    quote:        { c: 1, cs: 1, r: 2, rs: 3 },
                    headline:     { c: 2, cs: 3, r: 2, rs: 1 },
                    heroImg:      { c: 2, cs: 3, r: 3, rs: 2 },
                    deck:         { c: 2, cs: 3, r: 5, rs: 1 },
                    secondaryImg: { c: 1, cs: 1, r: 5, rs: 2 },
                    body1:        { c: 2, cs: 2, r: 6, rs: 1 },
                    colophon:     { c: 4, cs: 1, r: 6, rs: 1 }
                }
            }
        ]
    },
    constructivist: {
        id: 'constructivist',
        name: 'Constructivista / Bauhaus (El Lissitzky)',
        tag: 'Vanguardia',
        desc: 'Ejes diagonales, asimetría radical, contraste de escala monumental y dinamismo visual de vanguardia.',
        templates: [
            {
                name: "Dinamismo Bauhaus",
                axis: -10,
                tilt: ['heroImg', 'secondaryImg', 'deck'],
                slots: {
                    headline:     { c: 1, cs: 4, r: 1, rs: 2 },
                    masthead:     { c: 1, cs: 2, r: 3, rs: 1 },
                    colophon:     { c: 3, cs: 2, r: 3, rs: 1 },
                    heroImg:      { c: 1, cs: 2, r: 4, rs: 2 },
                    secondaryImg: { c: 3, cs: 2, r: 4, rs: 1 },
                    deck:         { c: 3, cs: 2, r: 5, rs: 1 },
                    body1:        { c: 1, cs: 3, r: 6, rs: 1 },
                    quote:        { c: 4, cs: 1, r: 6, rs: 1 }
                }
            },
            {
                name: "Diagonal El Lissitzky",
                axis: -10,
                tilt: ['deck', 'quote', 'secondaryImg'],
                slots: {
                    masthead:     { c: 1, cs: 1, r: 1, rs: 2 },
                    headline:     { c: 2, cs: 3, r: 1, rs: 2 },
                    heroImg:      { c: 1, cs: 4, r: 3, rs: 2 },
                    deck:         { c: 1, cs: 2, r: 5, rs: 1 },
                    quote:        { c: 3, cs: 2, r: 5, rs: 1 },
                    body1:        { c: 1, cs: 2, r: 6, rs: 1 },
                    secondaryImg: { c: 3, cs: 1, r: 6, rs: 1 },
                    colophon:     { c: 4, cs: 1, r: 6, rs: 1 }
                }
            }
        ]
    },
    brutalist: {
        id: 'brutalist',
        name: 'Brutalismo Jerárquico Puro',
        tag: 'Brutalista',
        desc: 'Sin márgenes exteriores (sangre modular total), separadores negros de 2px y colisión de escala tipográfica.',
        templates: [
            {
                name: "Manifiesto Brutalista Puro",
                slots: {
                    masthead:     { c: 1, cs: 2, r: 1, rs: 1 },
                    colophon:     { c: 3, cs: 2, r: 1, rs: 1 },
                    headline:     { c: 1, cs: 4, r: 2, rs: 2 },
                    heroImg:      { c: 1, cs: 2, r: 4, rs: 2 },
                    secondaryImg: { c: 3, cs: 2, r: 4, rs: 2 },
                    deck:         { c: 1, cs: 2, r: 6, rs: 1 },
                    body1:        { c: 3, cs: 1, r: 6, rs: 1 },
                    quote:        { c: 4, cs: 1, r: 6, rs: 1 }
                }
            }
        ]
    },
    collage: {
        id: 'collage',
        name: 'Collage / Zine Papel Rasgado',
        tag: 'Collage Zine',
        desc: 'Recortes de papel rasgado con sombras táctiles, cinta adhesiva de acento y rotaciones orgánicas estilo fanzine punk.',
        templates: [
            {
                name: "Recorte Manifiesto",
                tilt: { headline: -1.4, masthead: 1.8, colophon: -1.6, heroImg: -1.8, deck: 1.5, quote: -2.1, secondaryImg: 1.9 },
                accentScraps: ['deck', 'quote'],
                inkScraps: ['headline'],
                taped: ['heroImg', 'secondaryImg', 'quote'],
                slots: {
                    headline:     { c: 1, cs: 3, r: 1, rs: 2 },
                    masthead:     { c: 4, cs: 1, r: 1, rs: 1 },
                    colophon:     { c: 4, cs: 1, r: 2, rs: 1 },
                    heroImg:      { c: 1, cs: 2, r: 3, rs: 3 },
                    deck:         { c: 3, cs: 2, r: 3, rs: 1 },
                    body1:        { c: 3, cs: 2, r: 4, rs: 2 },
                    quote:        { c: 1, cs: 2, r: 6, rs: 1 },
                    secondaryImg: { c: 3, cs: 2, r: 6, rs: 1 }
                }
            },
            {
                name: "Zine Rasgado",
                tilt: { masthead: -0.6, headline: 1.2, secondaryImg: -2.2, heroImg: 1.5, quote: 2.0, deck: -1.4, colophon: 1.1 },
                accentScraps: ['headline', 'quote'],
                inkScraps: ['deck'],
                taped: ['heroImg', 'secondaryImg', 'deck'],
                slots: {
                    masthead:     { c: 1, cs: 4, r: 1, rs: 1 },
                    headline:     { c: 1, cs: 4, r: 2, rs: 1 },
                    secondaryImg: { c: 1, cs: 1, r: 3, rs: 2 },
                    heroImg:      { c: 2, cs: 2, r: 3, rs: 2 },
                    quote:        { c: 4, cs: 1, r: 3, rs: 2 },
                    deck:         { c: 1, cs: 2, r: 5, rs: 1 },
                    colophon:     { c: 1, cs: 2, r: 6, rs: 1 },
                    body1:        { c: 3, cs: 2, r: 5, rs: 2 }
                }
            },
            {
                name: "Fanzine Cortado",
                tilt: { masthead: 1.2, secondaryImg: 2.0, headline: -1.6, deck: -1.2, heroImg: -1.9, quote: 1.3, colophon: -1.8 },
                accentScraps: ['deck', 'quote'],
                inkScraps: ['masthead'],
                taped: ['heroImg', 'secondaryImg'],
                slots: {
                    masthead:     { c: 1, cs: 2, r: 1, rs: 1 },
                    secondaryImg: { c: 3, cs: 2, r: 1, rs: 2 },
                    headline:     { c: 1, cs: 2, r: 2, rs: 2 },
                    deck:         { c: 3, cs: 2, r: 3, rs: 1 },
                    body1:        { c: 1, cs: 2, r: 4, rs: 2 },
                    heroImg:      { c: 3, cs: 2, r: 4, rs: 2 },
                    quote:        { c: 1, cs: 3, r: 6, rs: 1 },
                    colophon:     { c: 4, cs: 1, r: 6, rs: 1 }
                }
            }
        ]
    },
    streetwear: {
        id: 'streetwear',
        name: 'Editorial Streetwear / Índice Urbano',
        tag: 'Streetwear',
        desc: 'Carril tipográfico vertical, numeración de folio sobredimensionada y aire urbano de revista contemporánea.',
        templates: [
            {
                name: "Índice Vertical",
                railCol: 1,
                indexModules: ['headline', 'heroImg', 'deck', 'quote', 'body1', 'secondaryImg'],
                slots: {
                    masthead:     { c: 1, cs: 1, r: 1, rs: 6 },
                    headline:     { c: 2, cs: 3, r: 1, rs: 1 },
                    heroImg:      { c: 2, cs: 2, r: 2, rs: 2 },
                    deck:         { c: 4, cs: 1, r: 2, rs: 2 },
                    quote:        { c: 2, cs: 1, r: 4, rs: 2 },
                    body1:        { c: 3, cs: 2, r: 4, rs: 2 },
                    secondaryImg: { c: 2, cs: 2, r: 6, rs: 1 },
                    colophon:     { c: 4, cs: 1, r: 6, rs: 1 }
                }
            },
            {
                name: "Pliego Urbano",
                railCol: 1,
                indexModules: ['deck', 'body1', 'secondaryImg', 'headline', 'heroImg', 'quote'],
                slots: {
                    masthead:     { c: 1, cs: 1, r: 1, rs: 6 },
                    deck:         { c: 2, cs: 2, r: 1, rs: 1 },
                    colophon:     { c: 4, cs: 1, r: 1, rs: 1 },
                    body1:        { c: 2, cs: 2, r: 2, rs: 2 },
                    secondaryImg: { c: 4, cs: 1, r: 2, rs: 2 },
                    headline:     { c: 2, cs: 3, r: 4, rs: 1 },
                    heroImg:      { c: 2, cs: 2, r: 5, rs: 2 },
                    quote:        { c: 4, cs: 1, r: 5, rs: 2 }
                }
            },
            {
                name: "Sumario Abierto",
                indexModules: ['deck', 'quote', 'heroImg', 'headline', 'body1', 'secondaryImg'],
                slots: {
                    masthead:     { c: 1, cs: 4, r: 1, rs: 1 },
                    deck:         { c: 1, cs: 2, r: 2, rs: 1 },
                    quote:        { c: 3, cs: 2, r: 2, rs: 1 },
                    heroImg:      { c: 1, cs: 2, r: 3, rs: 3 },
                    headline:     { c: 3, cs: 2, r: 3, rs: 1 },
                    body1:        { c: 3, cs: 2, r: 4, rs: 2 },
                    secondaryImg: { c: 1, cs: 2, r: 6, rs: 1 },
                    colophon:     { c: 3, cs: 2, r: 6, rs: 1 }
                }
            }
        ]
    },
    riot: {
        id: 'riot',
        name: 'Swiss-Punk / Cartel Riot',
        tag: 'Swiss-Punk',
        desc: 'Tensión gráfica de cartel vanguardista: bloques sólidos de tinta acento, marcos en color directo y cruces técnicas (+).',
        templates: [
            {
                name: "Cartel Riot",
                accentCells: ['headline'],
                inkCells: ['quote'],
                framedCells: ['heroImg'],
                crossCells: ['masthead', 'deck', 'colophon'],
                slots: {
                    masthead:     { c: 1, cs: 4, r: 1, rs: 1 },
                    headline:     { c: 1, cs: 2, r: 2, rs: 2 },
                    heroImg:      { c: 3, cs: 2, r: 2, rs: 3 },
                    deck:         { c: 1, cs: 2, r: 4, rs: 1 },
                    body1:        { c: 1, cs: 2, r: 5, rs: 2 },
                    quote:        { c: 3, cs: 2, r: 5, rs: 1 },
                    secondaryImg: { c: 3, cs: 1, r: 6, rs: 1 },
                    colophon:     { c: 4, cs: 1, r: 6, rs: 1 }
                }
            },
            {
                name: "Marco Vitrina",
                accentCells: ['masthead', 'quote'],
                inkCells: ['deck'],
                framedCells: ['headline', 'secondaryImg'],
                crossCells: ['heroImg', 'body1'],
                slots: {
                    headline:     { c: 1, cs: 3, r: 1, rs: 2 },
                    masthead:     { c: 4, cs: 1, r: 1, rs: 1 },
                    deck:         { c: 4, cs: 1, r: 2, rs: 2 },
                    heroImg:      { c: 1, cs: 3, r: 3, rs: 2 },
                    secondaryImg: { c: 4, cs: 1, r: 4, rs: 2 },
                    body1:        { c: 1, cs: 2, r: 5, rs: 2 },
                    quote:        { c: 3, cs: 1, r: 5, rs: 2 },
                    colophon:     { c: 4, cs: 1, r: 6, rs: 1 }
                }
            },
            {
                name: "Bloque Tensión",
                accentCells: ['deck', 'headline'],
                inkCells: ['masthead', 'quote'],
                framedCells: ['heroImg'],
                crossCells: ['body1', 'secondaryImg'],
                slots: {
                    masthead:     { c: 1, cs: 2, r: 1, rs: 1 },
                    deck:         { c: 3, cs: 2, r: 1, rs: 1 },
                    heroImg:      { c: 1, cs: 4, r: 2, rs: 2 },
                    headline:     { c: 1, cs: 4, r: 4, rs: 1 },
                    body1:        { c: 1, cs: 2, r: 5, rs: 2 },
                    secondaryImg: { c: 3, cs: 2, r: 5, rs: 1 },
                    quote:        { c: 3, cs: 1, r: 6, rs: 1 },
                    colophon:     { c: 4, cs: 1, r: 6, rs: 1 }
                }
            }
        ]
    }
};

const STYLE_DESCRIPTIONS = {
    highcontrast: "1. Tendencia High-Contrast: Estructura rígida de bloque (Sans-Serif pesada) interrumpida por palabras clave en cursiva serif de alta costura.",
    brutalist_exp: "2. Brutalismo Experimental: Mezcla disruptiva de tipografías de bloque y cursivas dentro de la misma palabra y frase para máximo impacto expresivo.",
    hybrid_max: "3. Jerarquía Híbrida Maximalista: Contraste extremo de forma, peso y etiquetas cápsula técnicas para guiar el orden de lectura estético.",
    classic: "Clásico Revista: Emparejamiento tradicional de Playfair Display y Merriweather para lectura reposada.",
    swiss: "Suizo Editorial: Rigor ortogonal neogrotesco con metadatos técnicos en monoespaciada.",
    brutalist: "Brutalismo Puro: Geometría radical con Syne ExtraBold y Space Grotesk.",
    avant: "Vanguardia Display: Titulares condensados de alto impacto combinados con cuerpo serif clásico.",
    editorial: "Alta Costura: Proporciones romanas clásicas (Cinzel) con limpieza contemporánea."
};

// Papeles: fondo, color de texto y si es claro (decide reglas, texto atenuado y mezcla de duotono).
const PAPER_TONES = {
    white: { id: 'white', name: 'Blanco', bg: '#ffffff', fg: '#09090b', light: true },
    cream: { id: 'cream', name: 'Crema', bg: '#f5efe3', fg: '#1c1917', light: true },
    blush: { id: 'blush', name: 'Rosado', bg: '#fbe7e3', fg: '#1c1917', light: true },
    sage: { id: 'sage', name: 'Salvia', bg: '#e3eadc', fg: '#14201a', light: true },
    black: { id: 'black', name: 'Negro', bg: '#09090b', fg: '#f4f4f5', light: false },
    navy: { id: 'navy', name: 'Medianoche', bg: '#0b1426', fg: '#f1f5f9', light: false }
};

// Paletas completas: papel + tinta + tratamiento de imagen.
const PALETTES = [
    { name: 'Offset clásico', paper: 'white', accent: '#f59e0b', filter: 'normal' },
    { name: 'Rojo suizo', paper: 'white', accent: '#e11d48', filter: 'bw' },
    { name: 'Azul Klein', paper: 'white', accent: '#2563eb', filter: 'duotone' },
    { name: 'Risografía', paper: 'cream', accent: '#8b5cf6', filter: 'duotone' },
    { name: 'Tinta sepia', paper: 'cream', accent: '#9a3412', filter: 'bw' },
    { name: 'Botánico', paper: 'sage', accent: '#059669', filter: 'normal' },
    { name: 'Rosa y granate', paper: 'blush', accent: '#be123c', filter: 'duotone' },
    { name: 'Naranja brutal', paper: 'black', accent: '#ea580c', filter: 'duotone' },
    { name: 'Medianoche ámbar', paper: 'navy', accent: '#f59e0b', filter: 'normal' },
    { name: 'Noir', paper: 'black', accent: '#f4f4f5', filter: 'bw' }
];

// ---- Fanzine: formatos y plantillas de panel ----------------------------------------------------------
// Cada página del fanzine es un A7 (74,25 × 105 mm: la misma proporción √2 que el A4). El reverso es un cartel A4 apaisado.
// Las plantillas usan la misma retícula 4×6 que el resto pero con pocos módulos y anchos de 4 columnas: así el texto
// sigue siendo legible a tamaño A7 y se reutilizan sin cambios la edición libre, las familias y las exportaciones.
PAPER_FORMATS.a7 = { id: 'a7', name: 'A7', wMm: 74.25, hMm: 105, ratio: 74.25 / 105, label: 'A7 (74,25 × 105 mm) · página de fanzine', internal: true };
PAPER_FORMATS.a4l = { id: 'a4l', name: 'A4L', wMm: 297, hMm: 210, ratio: 297 / 210, label: 'A4 apaisado (297 × 210 mm)', internal: true };
PAPER_FORMATS.a3l = { id: 'a3l', name: 'A3L', wMm: 420, hMm: 297, ratio: 420 / 297, label: 'A3 apaisado (420 × 297 mm)', internal: true };
// Formatos de Redes Sociales: diseño exacto a escala 0.5× (540×675 → 1080×1350 px; 540×960 → 1080×1920 px).
PAPER_FORMATS.ig_portrait = { id: 'ig_portrait', name: '4:5', wMm: 190.5, hMm: 238.125, pxW: 1080, pxH: 1350, ratio: 1080 / 1350, label: 'Instagram 4:5 (1080 × 1350 px)', internal: true };
PAPER_FORMATS.ig_story = { id: 'ig_story', name: '9:16', wMm: 190.5, hMm: 338.667, pxW: 1080, pxH: 1920, ratio: 1080 / 1920, label: 'Historia / Reel 9:16 (1080 × 1920 px)', internal: true };
PAPER_FORMATS.infog_tall = { id: 'infog_tall', name: '2:3', wMm: 210, hMm: 340, ratio: 210 / 340, label: 'Infografía Larga (210 × 340 mm)', internal: true };
PAPER_FORMATS.infog_wide = { id: 'infog_wide', name: '3:2', wMm: 340, hMm: 210, ratio: 340 / 210, label: 'Infografía Ancha (340 × 210 mm)', internal: true };

// Ajustes de ritmo y márgenes por tipo de panel (el documento A4 anterior se guarda para poder salir del modo).
const ZINE_METRICS = {
    panel: { paperFormat: 'a7', baselineStep: 10, margin: 12, gap: 6 },
    poster: { paperFormat: 'a4l', baselineStep: 14, margin: 18, gap: 8 }
};

// Orden de cada lista: 0 portada · 1 y 2 interiores · 3 contraportada.
// Una fila mide ~40 pt en A7: los módulos con texto (bajada, colofón) necesitan 2 filas o más para no recortarse.
const ZINE_TEMPLATES = {
    modular: [
        { name: 'Portada de fanzine', slots: {
            masthead: { c: 1, cs: 4, r: 1, rs: 1 }, headline: { c: 1, cs: 4, r: 2, rs: 2 }, heroImg: { c: 1, cs: 4, r: 4, rs: 3 } } },
        { name: 'Interior · imagen y texto', slots: {
            headline: { c: 1, cs: 4, r: 1, rs: 1 }, heroImg: { c: 1, cs: 4, r: 2, rs: 2 }, body1: { c: 1, cs: 4, r: 4, rs: 3 } } },
        { name: 'Interior · cita y texto', slots: {
            quote: { c: 1, cs: 4, r: 1, rs: 2 }, body1: { c: 1, cs: 4, r: 3, rs: 4 } } },
        { name: 'Contraportada', slots: {
            secondaryImg: { c: 1, cs: 4, r: 1, rs: 3 }, colophon: { c: 1, cs: 4, r: 4, rs: 2 }, masthead: { c: 1, cs: 4, r: 6, rs: 1 } } }
    ],
    vandegraaf: [
        { name: 'Portada canónica', slots: {
            headline: { c: 1, cs: 4, r: 1, rs: 2 }, heroImg: { c: 1, cs: 4, r: 3, rs: 4 } } },
        { name: 'Folio canónico', slots: {
            headline: { c: 1, cs: 4, r: 1, rs: 1 }, heroImg: { c: 1, cs: 4, r: 2, rs: 2 }, body1: { c: 1, cs: 4, r: 4, rs: 3 } } },
        { name: 'Glosa canónica', slots: {
            quote: { c: 1, cs: 4, r: 1, rs: 3 }, body1: { c: 1, cs: 4, r: 4, rs: 3 } } },
        { name: 'Colofón canónico', slots: {
            secondaryImg: { c: 1, cs: 4, r: 1, rs: 3 }, colophon: { c: 1, cs: 4, r: 4, rs: 3 } } }
    ],
    // La columna estrecha de servicio (~38 pt en A7) solo admite una imagen alta; el texto va en las tres columnas de lectura.
    asymmetric_column: [
        { name: 'Portada con marginalia', marginalCol: 4, slots: {
            masthead: { c: 1, cs: 4, r: 1, rs: 1 }, headline: { c: 1, cs: 3, r: 2, rs: 2 }, secondaryImg: { c: 4, cs: 1, r: 2, rs: 5 },
            heroImg: { c: 1, cs: 3, r: 4, rs: 3 } } },
        { name: 'Interior con marginalia', marginalCol: 4, slots: {
            headline: { c: 1, cs: 3, r: 1, rs: 1 }, heroImg: { c: 1, cs: 3, r: 2, rs: 2 }, body1: { c: 1, cs: 3, r: 4, rs: 3 },
            secondaryImg: { c: 4, cs: 1, r: 1, rs: 6 } } },
        { name: 'Interior invertido', marginalCol: 1, slots: {
            secondaryImg: { c: 1, cs: 1, r: 1, rs: 6 }, headline: { c: 2, cs: 3, r: 1, rs: 1 }, body1: { c: 2, cs: 3, r: 2, rs: 5 } } },
        { name: 'Contraportada con marginalia', marginalCol: 4, slots: {
            heroImg: { c: 1, cs: 3, r: 1, rs: 3 }, colophon: { c: 1, cs: 3, r: 4, rs: 3 }, secondaryImg: { c: 4, cs: 1, r: 1, rs: 6 } } }
    ],
    constructivist: [
        { name: 'Portada diagonal', axis: -10, tilt: ['heroImg'], slots: {
            headline: { c: 1, cs: 4, r: 1, rs: 2 }, masthead: { c: 1, cs: 4, r: 3, rs: 1 }, heroImg: { c: 1, cs: 4, r: 4, rs: 3 } } },
        { name: 'Interior diagonal', axis: -10, tilt: [], slots: {
            headline: { c: 1, cs: 4, r: 1, rs: 2 }, body1: { c: 1, cs: 4, r: 3, rs: 4 } } },
        { name: 'Interior de imagen', axis: -10, tilt: ['heroImg'], slots: {
            heroImg: { c: 1, cs: 4, r: 1, rs: 3 }, body1: { c: 1, cs: 4, r: 4, rs: 3 } } },
        { name: 'Contraportada diagonal', axis: -10, tilt: ['secondaryImg'], slots: {
            secondaryImg: { c: 1, cs: 4, r: 1, rs: 3 }, colophon: { c: 1, cs: 4, r: 4, rs: 2 }, masthead: { c: 1, cs: 4, r: 6, rs: 1 } } }
    ],
    brutalist: [
        { name: 'Portada brutalista', slots: {
            masthead: { c: 1, cs: 4, r: 1, rs: 1 }, headline: { c: 1, cs: 4, r: 2, rs: 2 }, heroImg: { c: 1, cs: 4, r: 4, rs: 3 } } },
        { name: 'Interior brutalista', slots: {
            headline: { c: 1, cs: 4, r: 1, rs: 2 }, heroImg: { c: 1, cs: 4, r: 3, rs: 2 }, body1: { c: 1, cs: 4, r: 5, rs: 2 } } },
        { name: 'Cita brutalista', slots: {
            quote: { c: 1, cs: 4, r: 1, rs: 3 }, body1: { c: 1, cs: 4, r: 4, rs: 3 } } },
        { name: 'Contraportada brutalista', slots: {
            secondaryImg: { c: 1, cs: 4, r: 1, rs: 4 }, colophon: { c: 1, cs: 4, r: 5, rs: 2 } } }
    ],
    collage: [
        { name: 'Portada collage', tilt: { headline: -1.4, heroImg: 1.5 }, accentScraps: ['headline'], taped: ['heroImg'], slots: {
            headline: { c: 1, cs: 4, r: 1, rs: 2 }, masthead: { c: 1, cs: 4, r: 3, rs: 1 }, heroImg: { c: 1, cs: 4, r: 4, rs: 3 } } },
        { name: 'Recorte y texto', tilt: { headline: 1.2, heroImg: -1.6 }, taped: ['heroImg'], slots: {
            headline: { c: 1, cs: 4, r: 1, rs: 2 }, heroImg: { c: 1, cs: 4, r: 3, rs: 2 }, body1: { c: 1, cs: 4, r: 5, rs: 2 } } },
        { name: 'Cita rasgada', tilt: { quote: -1.8 }, accentScraps: ['quote'], taped: ['quote'], slots: {
            quote: { c: 1, cs: 4, r: 1, rs: 3 }, body1: { c: 1, cs: 4, r: 4, rs: 3 } } },
        { name: 'Contraportada zine', tilt: { secondaryImg: 1.6, colophon: -1.1 }, inkScraps: ['colophon'], taped: ['secondaryImg'], slots: {
            secondaryImg: { c: 1, cs: 4, r: 1, rs: 3 }, colophon: { c: 1, cs: 4, r: 4, rs: 2 }, masthead: { c: 1, cs: 4, r: 6, rs: 1 } } }
    ],
    streetwear: [
        { name: 'Portada streetwear', railCol: 1, indexModules: ['headline', 'heroImg'], slots: {
            masthead: { c: 1, cs: 1, r: 1, rs: 6 }, headline: { c: 2, cs: 3, r: 1, rs: 2 }, heroImg: { c: 2, cs: 3, r: 3, rs: 4 } } },
        { name: 'Índice 01', railCol: 1, indexModules: ['headline', 'body1'], slots: {
            masthead: { c: 1, cs: 1, r: 1, rs: 6 }, headline: { c: 2, cs: 3, r: 1, rs: 2 }, body1: { c: 2, cs: 3, r: 3, rs: 4 } } },
        { name: 'Índice 02', indexModules: ['quote', 'body1'], slots: {
            quote: { c: 1, cs: 4, r: 1, rs: 3 }, body1: { c: 1, cs: 4, r: 4, rs: 3 } } },
        { name: 'Contraportada street', railCol: 1, indexModules: ['secondaryImg'], slots: {
            masthead: { c: 1, cs: 1, r: 1, rs: 6 }, secondaryImg: { c: 2, cs: 3, r: 1, rs: 3 }, colophon: { c: 2, cs: 3, r: 4, rs: 3 } } }
    ],
    riot: [
        { name: 'Portada riot', accentCells: ['headline'], framedCells: ['heroImg'], crossCells: ['masthead'], slots: {
            masthead: { c: 1, cs: 4, r: 1, rs: 1 }, headline: { c: 1, cs: 4, r: 2, rs: 2 }, heroImg: { c: 1, cs: 4, r: 4, rs: 3 } } },
        { name: 'Cartel interior', inkCells: ['headline'], crossCells: ['headline', 'body1'], slots: {
            headline: { c: 1, cs: 4, r: 1, rs: 2 }, body1: { c: 1, cs: 4, r: 3, rs: 4 } } },
        { name: 'Bloque vitrina', accentCells: ['quote'], framedCells: ['body1'], crossCells: ['quote'], slots: {
            quote: { c: 1, cs: 4, r: 1, rs: 3 }, body1: { c: 1, cs: 4, r: 4, rs: 3 } } },
        { name: 'Contraportada riot', inkCells: ['colophon'], framedCells: ['secondaryImg'], crossCells: ['secondaryImg', 'colophon'], slots: {
            secondaryImg: { c: 1, cs: 4, r: 1, rs: 4 }, colophon: { c: 1, cs: 4, r: 5, rs: 2 } } }
    ]
};

// Cartel del reverso (A4 apaisado): se ve al abrir el fanzine por completo. Se usa con cualquier familia.
const ZINE_POSTER_TEMPLATES = [
    { name: 'Cartel horizontal', slots: {
        masthead: { c: 1, cs: 4, r: 1, rs: 1 }, headline: { c: 1, cs: 3, r: 2, rs: 2 }, heroImg: { c: 1, cs: 3, r: 4, rs: 3 },
        deck: { c: 4, cs: 1, r: 2, rs: 2 }, body1: { c: 4, cs: 1, r: 4, rs: 3 } } },
    { name: 'Cartel con imagen lateral', slots: {
        heroImg: { c: 1, cs: 2, r: 1, rs: 6 }, headline: { c: 3, cs: 2, r: 1, rs: 3 }, body1: { c: 3, cs: 2, r: 4, rs: 2 },
        quote: { c: 3, cs: 2, r: 6, rs: 1 } } }
];

// Tipografías que se pueden asignar a un bloque (con pilas de respaldo del sistema fieles al estilo para modo offline).
const BLOCK_FONT_CHOICES = [
    { id: 'inter', name: 'Inter', css: "'Inter', 'Helvetica Neue', Helvetica, 'Segoe UI', Arial, sans-serif", kind: 'Sans neogrotesca' },
    { id: 'space grotesk', name: 'Space Grotesk', css: "'Space Grotesk', 'Century Gothic', 'Trebuchet MS', 'Segoe UI', Arial, sans-serif", kind: 'Sans geométrica' },
    { id: 'oswald', name: 'Oswald', css: "'Oswald', 'Arial Narrow', 'Franklin Gothic Medium', 'Segoe UI', Arial, sans-serif", kind: 'Sans condensada' },
    { id: 'anton', name: 'Anton', css: "'Anton', Impact, 'Arial Black', 'Franklin Gothic Heavy', Arial, sans-serif", kind: 'Display pesada' },
    { id: 'syne', name: 'Syne', css: "'Syne', 'Arial Black', Verdana, 'Trebuchet MS', sans-serif", kind: 'Display extendida' },
    { id: 'playfair display', name: 'Playfair Display', css: "'Playfair Display', 'Bodoni MT', Didot, Georgia, 'Times New Roman', serif", kind: 'Serif de contraste' },
    { id: 'merriweather', name: 'Merriweather', css: "'Merriweather', Georgia, Cambria, 'Palatino Linotype', 'Times New Roman', serif", kind: 'Serif de lectura' },
    { id: 'cormorant garamond', name: 'Cormorant Garamond', css: "'Cormorant Garamond', Garamond, 'Palatino Linotype', Baskerville, Georgia, serif", kind: 'Serif de alta costura' },
    { id: 'cinzel', name: 'Cinzel', css: "'Cinzel', 'Palatino Linotype', 'Book Antiqua', Garamond, 'Times New Roman', serif", kind: 'Capitales romanas' },
    { id: 'jetbrains mono', name: 'JetBrains Mono', css: "'JetBrains Mono', Consolas, 'Cascadia Mono', 'Courier New', 'Lucida Console', monospace", kind: 'Monoespaciada' }
];

// ---- Müller-Brockmann: retícula derivada de la tipografía ---------------------------------------------------------------
// Plantillas NATIVAS de cada matriz (no se reescalan): módulos que ocupan campos enteros, bordes superiores alineados,
// composición asimétrica y campos vacíos a propósito (el blanco es parte del diseño).
const BROCKMANN_TEMPLATES = {
    '4x6': [
        { name: 'Titular de ancho completo', native: true, slots: {
            masthead: { c: 1, cs: 2, r: 1, rs: 1 }, headline: { c: 1, cs: 4, r: 2, rs: 1 }, heroImg: { c: 1, cs: 2, r: 3, rs: 4 },
            deck: { c: 3, cs: 2, r: 3, rs: 1 }, body1: { c: 3, cs: 2, r: 4, rs: 2 }, colophon: { c: 3, cs: 1, r: 6, rs: 1 } } },
        { name: 'Imagen y columna de cita', native: true, slots: {
            heroImg: { c: 1, cs: 3, r: 1, rs: 3 }, quote: { c: 4, cs: 1, r: 1, rs: 3 }, headline: { c: 1, cs: 4, r: 4, rs: 1 },
            body1: { c: 1, cs: 2, r: 5, rs: 2 }, secondaryImg: { c: 3, cs: 2, r: 5, rs: 1 } } },
        { name: 'Asimetría con campo vacío', native: true, slots: {
            masthead: { c: 1, cs: 1, r: 1, rs: 1 }, headline: { c: 2, cs: 3, r: 1, rs: 2 }, quote: { c: 1, cs: 1, r: 3, rs: 2 },
            body1: { c: 2, cs: 2, r: 3, rs: 3 }, heroImg: { c: 4, cs: 1, r: 3, rs: 2 }, secondaryImg: { c: 4, cs: 1, r: 5, rs: 2 },
            colophon: { c: 1, cs: 1, r: 6, rs: 1 } } }
    ],
    '4x5': [
        { name: 'Titular y dos columnas', native: true, slots: {
            masthead: { c: 1, cs: 2, r: 1, rs: 1 }, headline: { c: 1, cs: 4, r: 2, rs: 1 }, heroImg: { c: 1, cs: 2, r: 3, rs: 3 },
            deck: { c: 3, cs: 2, r: 3, rs: 1 }, body1: { c: 3, cs: 2, r: 4, rs: 2 } } },
        { name: 'Imagen mayor y pie de texto', native: true, slots: {
            heroImg: { c: 1, cs: 3, r: 1, rs: 3 }, quote: { c: 4, cs: 1, r: 1, rs: 3 }, headline: { c: 1, cs: 4, r: 4, rs: 1 },
            body1: { c: 1, cs: 2, r: 5, rs: 1 }, secondaryImg: { c: 3, cs: 1, r: 5, rs: 1 } } }
    ],
    '4x8': [
        { name: 'Titular alto y dos columnas', native: true, slots: {
            masthead: { c: 1, cs: 2, r: 1, rs: 1 }, headline: { c: 1, cs: 4, r: 2, rs: 2 }, heroImg: { c: 1, cs: 2, r: 4, rs: 5 },
            deck: { c: 3, cs: 2, r: 4, rs: 2 }, body1: { c: 3, cs: 2, r: 6, rs: 3 } } },
        { name: 'Imagen a cuatro columnas', native: true, slots: {
            heroImg: { c: 1, cs: 4, r: 1, rs: 4 }, headline: { c: 1, cs: 3, r: 5, rs: 2 }, quote: { c: 4, cs: 1, r: 5, rs: 2 },
            body1: { c: 1, cs: 2, r: 7, rs: 2 }, secondaryImg: { c: 3, cs: 2, r: 7, rs: 1 } } },
        { name: 'Columna estrecha y blanco', native: true, slots: {
            masthead: { c: 1, cs: 1, r: 1, rs: 1 }, headline: { c: 2, cs: 3, r: 1, rs: 3 }, quote: { c: 1, cs: 1, r: 4, rs: 3 },
            body1: { c: 2, cs: 2, r: 4, rs: 5 }, heroImg: { c: 4, cs: 1, r: 4, rs: 3 }, colophon: { c: 4, cs: 1, r: 8, rs: 1 } } }
    ]
};

GRID_FAMILIES.brockmann = {
    id: 'brockmann',
    name: 'Müller-Brockmann (retícula derivada de la tipografía)',
    tag: 'Brockmann',
    desc: 'Campos de altura igual a un número entero de líneas y canal de una línea: todo cae sobre la línea base. Cuerpos de una serie cerrada, asimetría y blanco activo (Grid Systems in Graphic Design).',
    templates: BROCKMANN_TEMPLATES['4x6'],
    byMatrix: true
};

// En el fanzine cada página es pequeña: se usan las plantillas de página de la retícula modular (la retícula sigue derivándose de la tipografía).
ZINE_TEMPLATES.brockmann = ZINE_TEMPLATES.modular;

// ---- Redes Sociales: plantillas móviles escaneables (2–4 módulos por placa, regla de 1 idea por placa) -------------
const SOCIAL_BASE_TEMPLATES = [
    {
        name: 'Portada Gancho (Hook)',
        slots: {
            masthead: { c: 1, cs: 4, r: 1, rs: 1 },
            headline: { c: 1, cs: 4, r: 2, rs: 2 },
            heroImg:  { c: 1, cs: 4, r: 4, rs: 2 },
            deck:     { c: 1, cs: 4, r: 6, rs: 1 }
        }
    },
    {
        name: 'Desarrollo Editorial',
        slots: {
            deck:     { c: 1, cs: 4, r: 1, rs: 1 },
            headline: { c: 1, cs: 4, r: 2, rs: 1 },
            body1:    { c: 1, cs: 4, r: 3, rs: 2 },
            heroImg:  { c: 1, cs: 4, r: 5, rs: 2 }
        }
    },
    {
        name: 'Foco Visual',
        slots: {
            heroImg:  { c: 1, cs: 4, r: 1, rs: 3 },
            headline: { c: 1, cs: 4, r: 4, rs: 2 },
            deck:     { c: 1, cs: 4, r: 6, rs: 1 }
        }
    },
    {
        name: 'Cita Manifiesto',
        slots: {
            masthead:     { c: 1, cs: 4, r: 1, rs: 1 },
            quote:        { c: 1, cs: 4, r: 2, rs: 3 },
            secondaryImg: { c: 1, cs: 4, r: 5, rs: 2 }
        }
    },
    {
        name: 'Cierre & CTA',
        slots: {
            headline:     { c: 1, cs: 4, r: 1, rs: 2 },
            deck:         { c: 1, cs: 4, r: 3, rs: 1 },
            colophon:     { c: 1, cs: 4, r: 4, rs: 2 },
            secondaryImg: { c: 1, cs: 4, r: 6, rs: 1 }
        }
    }
];

const SOCIAL_TEMPLATES = {
    portrait: SOCIAL_BASE_TEMPLATES,
    story: SOCIAL_BASE_TEMPLATES
};

// Plantillas coreografiadas para Carrusel Continuo (ventanas abiertas en c:3..4/r:4..6 y c:1..4/r:1..3 para fotos puente).
const SOCIAL_CONTINUOUS_TEMPLATES = [
    {
        name: 'Portada Puente (Hook)',
        slots: {
            masthead: { c: 1, cs: 4, r: 1, rs: 1 },
            headline: { c: 1, cs: 4, r: 2, rs: 2 },
            deck:     { c: 1, cs: 2, r: 4, rs: 3 }
        }
    },
    {
        name: 'Pliego Editorial (Continuación)',
        slots: {
            deck:     { c: 1, cs: 4, r: 1, rs: 1 },
            headline: { c: 1, cs: 4, r: 2, rs: 2 },
            body1:    { c: 3, cs: 2, r: 4, rs: 3 }
        }
    },
    {
        name: 'Panorámica Alta (Puente)',
        slots: {
            headline: { c: 1, cs: 4, r: 4, rs: 2 },
            deck:     { c: 1, cs: 4, r: 6, rs: 1 }
        }
    },
    {
        name: 'Manifiesto & Ritmo',
        slots: {
            deck:  { c: 3, cs: 2, r: 1, rs: 3 },
            quote: { c: 1, cs: 4, r: 4, rs: 3 }
        }
    },
    {
        name: 'Cierre Editorial & CTA',
        slots: {
            headline:     { c: 1, cs: 4, r: 1, rs: 2 },
            deck:         { c: 1, cs: 4, r: 3, rs: 1 },
            colophon:     { c: 1, cs: 2, r: 4, rs: 3 },
            secondaryImg: { c: 3, cs: 2, r: 4, rs: 3 }
        }
    }
];

/** Adapta las plantillas sociales al estilo visual de la familia editorial activa. */
function socialTemplatesFor(kind, familyId = 'modular', continuous = false) {
    const base = (continuous && kind === 'carousel')
        ? SOCIAL_CONTINUOUS_TEMPLATES
        : (kind === 'carousel' ? SOCIAL_TEMPLATES.portrait : SOCIAL_TEMPLATES.story);
    return base.map((tpl, idx) => {
        const out = { name: tpl.name, slots: tpl.slots };
        const keys = Object.keys(tpl.slots);
        if (familyId === 'constructivist') {
            out.axis = idx % 2 === 0 ? -6 : 6;
            out.tilt = keys.filter(k => k === 'heroImg' || k === 'quote' || k === 'secondaryImg');
        } else if (familyId === 'collage') {
            out.tilt = {};
            keys.forEach((k, j) => {
                if (k !== 'body1') out.tilt[k] = j % 2 === 0 ? -1.4 : 1.6;
            });
            out.accentScraps = keys.filter(k => k === 'headline' || k === 'quote');
            out.inkScraps = keys.filter(k => k === 'deck');
            out.taped = keys.filter(k => k === 'heroImg' || k === 'secondaryImg' || k === 'quote');
        } else if (familyId === 'streetwear') {
            out.indexModules = keys.filter(k => k !== 'masthead');
        } else if (familyId === 'riot') {
            out.accentCells = keys.filter(k => k === 'headline' || k === 'quote');
            out.inkCells = keys.filter(k => k === 'deck' || k === 'colophon');
            out.framedCells = keys.filter(k => k === 'heroImg' || k === 'secondaryImg');
            out.crossCells = keys.filter(k => k === 'masthead' || k === 'headline');
        }
        return out;
    });
}
