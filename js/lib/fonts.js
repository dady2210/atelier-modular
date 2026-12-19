// Catálogo puro de tipografías: ~120 Google Fonts curadas por tendencia editorial del Atelier,
// 24 fuentes seguras del sistema y pilas de respaldo equivalentes por carácter para modo 100 % offline.
// Sin DOM; probado con Node.
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else Object.assign(root, api);
})(typeof self !== 'undefined' ? self : globalThis, function () {

    // Pilas del sistema equivalentes por carácter tipográfico (modo offline fiel al estilo).
    const OFFLINE_STYLE_FALLBACKS = {
        neogrotesk:          { label: 'Sans neogrotesca',     css: "'Helvetica Neue', Helvetica, 'Segoe UI', Arial, sans-serif",                   pdf: 'Helvetica' },
        geometric:           { label: 'Sans geométrica',      css: "'Century Gothic', 'Trebuchet MS', 'Segoe UI', Arial, sans-serif",              pdf: 'Helvetica' },
        condensed:           { label: 'Sans condensada',      css: "'Arial Narrow', 'Franklin Gothic Medium', 'Segoe UI', Arial, sans-serif",      pdf: 'Helvetica' },
        heavy_display:       { label: 'Display pesada',       css: "Impact, 'Arial Black', 'Franklin Gothic Heavy', Arial, sans-serif",            pdf: 'Helvetica' },
        brutalist_wide:      { label: 'Display extendida',    css: "'Arial Black', Verdana, 'Trebuchet MS', sans-serif",                           pdf: 'Helvetica' },
        high_contrast_serif: { label: 'Serif de contraste',   css: "'Bodoni MT', Didot, Georgia, 'Times New Roman', serif",                        pdf: 'TimesRoman' },
        reading_serif:       { label: 'Serif de lectura',     css: "Georgia, Cambria, 'Palatino Linotype', 'Times New Roman', serif",              pdf: 'TimesRoman' },
        luxury_serif:        { label: 'Serif alta costura',   css: "Garamond, 'Palatino Linotype', Baskerville, Georgia, serif",                   pdf: 'TimesRoman' },
        roman_caps:          { label: 'Capitales romanas',    css: "'Palatino Linotype', 'Book Antiqua', Garamond, 'Times New Roman', serif",      pdf: 'TimesRoman' },
        mono:                { label: 'Monoespaciada',        css: "Consolas, 'Cascadia Mono', 'Courier New', 'Lucida Console', monospace",        pdf: 'Courier' },
        handwritten_script:  { label: 'Script / Gestual',     css: "'Segoe Script', 'Brush Script MT', 'Comic Sans MS', cursive",                  pdf: 'TimesRoman' }
    };

    const OFFLINE_FALLBACK_KEYS = Object.keys(OFFLINE_STYLE_FALLBACKS);

    // Respaldo por rol para cada una de las 8 tendencias/estilos del Atelier.
    const TREND_FALLBACK_ROLES = {
        highcontrast:  { display: 'heavy_display',       body: 'neogrotesk',    deck: 'luxury_serif' },
        brutalist_exp: { display: 'brutalist_wide',      body: 'geometric',     deck: 'geometric' },
        hybrid_max:    { display: 'geometric',           body: 'reading_serif', deck: 'luxury_serif' },
        classic:       { display: 'high_contrast_serif', body: 'reading_serif', deck: 'high_contrast_serif' },
        swiss:         { display: 'neogrotesk',          body: 'neogrotesk',    deck: 'mono' },
        brutalist:     { display: 'brutalist_wide',      body: 'geometric',     deck: 'mono' },
        avant:         { display: 'condensed',           body: 'reading_serif', deck: 'high_contrast_serif' },
        editorial:     { display: 'roman_caps',          body: 'neogrotesk',    deck: 'luxury_serif' }
    };

    // Helper compacto para declarar entradas Google Fonts.
    const g = (name, cat, role, trends, fallbackKey, weights = [400, 700], italic = false, desc = '') =>
        ({ name, source: 'google', cat, role, trends, fallbackKey, weights, italic, desc });

    // 124 Google Fonts editoriales curadas y etiquetadas por tendencia del Atelier
    const GOOGLE_FONTS_CATALOG = [
        // Neogrotescas / Suiza / Lectura limpia (18)
        g('Inter',                'sans', 'body',    ['swiss', 'editorial', 'highcontrast'], 'neogrotesk', [300,400,500,600,700], false, 'Neogrotesca de pantalla e imprenta.'),
        g('IBM Plex Sans',        'sans', 'body',    ['swiss', 'editorial', 'hybrid_max'],   'neogrotesk', [300,400,500,600,700], true,  'Rigor técnico y lectura editorial.'),
        g('Work Sans',            'sans', 'body',    ['swiss', 'brutalist'],                 'neogrotesk', [400,500,600,700],     true,  'Grotesca equilibrada para texto e interfaz.'),
        g('DM Sans',              'sans', 'body',    ['swiss', 'hybrid_max'],                'geometric',  [400,500,700],         true,  'Geométrica compacta muy nítida.'),
        g('Plus Jakarta Sans',    'sans', 'body',    ['swiss', 'editorial'],                 'geometric',  [400,500,600,700,800], true,  'Sans contemporánea de alta legibilidad.'),
        g('Manrope',              'sans', 'body',    ['swiss', 'brutalist_exp'],             'geometric',  [400,500,600,700,800], false, 'Semigeométrica moderna para revistas.'),
        g('Instrument Sans',      'sans', 'body',    ['swiss', 'highcontrast'],              'neogrotesk', [400,500,600,700],     true,  'Neogrotesca editorial de estudio.'),
        g('Schibsted Grotesk',    'sans', 'body',    ['swiss', 'editorial', 'avant'],        'neogrotesk', [400,500,600,700,800], true,  'Grotesca escandinava de prensa.'),
        g('Public Sans',          'sans', 'body',    ['swiss'],                              'neogrotesk', [400,500,600,700],     true,  'Neogrotesca institucional sobria.'),
        g('Archivo',              'sans', 'body',    ['swiss', 'brutalist', 'avant'],        'neogrotesk', [400,500,600,700,800], true,  'Inspirada en grotescas americanas.'),
        g('Heebo',                'sans', 'body',    ['swiss'],                              'neogrotesk', [400,500,700,800],     false, 'Sans limpia y precisa para datos.'),
        g('Rubik',                'sans', 'body',    ['swiss', 'brutalist_exp'],             'geometric',  [400,500,700],         true,  'Sans ligeramente redondeada.'),
        g('Source Sans 3',        'sans', 'body',    ['swiss', 'classic'],                   'neogrotesk', [400,600,700],         true,  'Humanista impecable en columnas largas.'),
        g('Roboto',               'sans', 'body',    ['swiss'],                              'neogrotesk', [300,400,500,700],     true,  'Neogrotesca universal para infografías.'),
        g('Noto Sans',            'sans', 'body',    ['swiss'],                              'neogrotesk', [400,600,700],         true,  'Amplia cobertura diacrítica y clara.'),
        g('Atkinson Hyperlegible','sans', 'body',    ['swiss'],                              'neogrotesk', [400,700],             true,  'Máxima legibilidad accesible.'),
        g('Albert Sans',          'sans', 'body',    ['swiss', 'hybrid_max'],                'geometric',  [400,500,600,700],     true,  'Geométrica nórdica elegante.'),
        g('Onest',                'sans', 'body',    ['swiss', 'brutalist'],                 'neogrotesk', [400,500,700],         false, 'Sans directa para publicaciones digitales.'),

        // Geométricas / Brutalismo Experimental / Híbrido (16)
        g('Space Grotesk',        'sans', 'display', ['brutalist', 'brutalist_exp', 'hybrid_max'], 'geometric',      [400,500,700], false, 'Grotesca con idiosincrasia geométrica.'),
        g('Syne',                 'sans', 'display', ['brutalist', 'brutalist_exp', 'hybrid_max'], 'brutalist_wide', [700,800],     false, 'Display extendida experimental.'),
        g('Unbounded',            'sans', 'display', ['brutalist', 'brutalist_exp'],               'brutalist_wide', [600,700,800], false, 'Ultra ancha contemporánea.'),
        g('Bricolage Grotesque',  'sans', 'display', ['brutalist_exp', 'hybrid_max', 'avant'],     'geometric',      [400,600,800], false, 'Expresiva de contraste óptico.'),
        g('Darker Grotesque',     'sans', 'display', ['brutalist_exp', 'brutalist'],               'condensed',      [500,700,800], false, 'Grotesca alta de fanzine y cartel.'),
        g('Epilogue',             'sans', 'display', ['brutalist', 'swiss'],                       'neogrotesk',     [500,700,800], true,  'Sans variable versátil para titulares.'),
        g('Sora',                 'sans', 'display', ['brutalist', 'swiss'],                       'geometric',      [400,600,700], false, 'Geométrica tecnológica de baja altura.'),
        g('Outfit',               'sans', 'display', ['brutalist', 'swiss'],                       'geometric',      [400,600,700], false, 'Geométrica circular moderna.'),
        g('Urbanist',             'sans', 'display', ['editorial', 'swiss'],                       'geometric',      [400,600,700], true,  'Minimalista geométrica de moda.'),
        g('Josefin Sans',         'sans', 'display', ['editorial', 'avant'],                       'geometric',      [400,600,700], true,  'Art déco estilizada.'),
        g('Montserrat',           'sans', 'display', ['editorial', 'brutalist'],                   'geometric',      [400,600,700,900], true, 'Clásica urbana porteña.'),
        g('Poppins',              'sans', 'body',    ['swiss', 'hybrid_max'],                      'geometric',      [400,500,600,700], true, 'Geométrica de círculos puros.'),
        g('Jost',                 'sans', 'display', ['swiss', 'avant'],                           'geometric',      [400,500,700], true,  'Heredera moderna de Futura.'),
        g('Red Hat Display',      'sans', 'display', ['swiss', 'brutalist'],                       'geometric',      [500,700,800], true,  'Display nítida para cabeceras.'),
        g('Familjen Grotesk',     'sans', 'display', ['brutalist_exp', 'swiss'],                   'neogrotesk',     [500,700],     true,  'Carácter editorial contemporáneo.'),
        g('Hanken Grotesk',       'sans', 'body',    ['swiss', 'editorial'],                       'neogrotesk',     [400,500,700], true,  'Grotesca neutra con peso firme.'),

        // Display pesadas y condensadas (Vanguardia / High-Contrast / Riot) (20)
        g('Anton',                'display', 'display', ['highcontrast', 'brutalist', 'avant'], 'heavy_display',  [400],         false, 'Impacto máximo de cartel.'),
        g('Oswald',               'display', 'display', ['avant', 'highcontrast'],              'condensed',      [500,600,700], false, 'Condensada clásica de titulares.'),
        g('Bebas Neue',           'display', 'display', ['avant', 'highcontrast', 'brutalist'], 'condensed',      [400],         false, 'Mayúsculas condensadas de prensa.'),
        g('Archivo Black',        'display', 'display', ['brutalist', 'highcontrast'],          'heavy_display',  [400],         false, 'Titular pesado y sólido.'),
        g('Barlow Condensed',     'display', 'display', ['avant', 'swiss'],                     'condensed',      [500,700,800], true,  'Condensada limpia para infografías.'),
        g('Antonio',              'display', 'display', ['avant', 'highcontrast'],              'condensed',      [500,700],     false, 'Condensada esbelta de revista.'),
        g('Fjalla One',           'display', 'display', ['avant', 'brutalist'],                 'condensed',      [400],         false, 'Display compacta de gran pegada.'),
        g('Teko',                 'display', 'display', ['avant', 'brutalist_exp'],             'condensed',      [500,700],     false, 'Cuadrada condensada para portadas.'),
        g('Saira Condensed',      'display', 'display', ['avant', 'brutalist'],                 'condensed',      [500,700,800], false, 'Técnica y agresiva.'),
        g('Big Shoulders Display','display', 'display', ['avant', 'highcontrast', 'brutalist'], 'condensed',      [700,800,900], false, 'Ultra condensada de cartel urbano.'),
        g('League Gothic',        'display', 'display', ['avant', 'highcontrast'],              'condensed',      [400],         false, 'Revival tipográfico editorial.'),
        g('Staatliches',          'display', 'display', ['brutalist', 'avant'],                 'condensed',      [400],         false, 'Display geométrica en caja alta.'),
        g('Righteous',            'display', 'display', ['brutalist_exp', 'avant'],             'heavy_display',  [400],         false, 'Display retro-futurista.'),
        g('Bungee',               'display', 'display', ['brutalist_exp', 'brutalist'],         'heavy_display',  [400],         false, 'Señalética urbana maciza.'),
        g('Black Ops One',        'display', 'display', ['brutalist', 'brutalist_exp'],         'heavy_display',  [400],         false, 'Stencil militar/punk.'),
        g('Russo One',            'display', 'display', ['brutalist', 'avant'],                 'heavy_display',  [400],         false, 'Constructivista geométrica.'),
        g('Pathway Gothic One',   'display', 'display', ['avant', 'editorial'],                 'condensed',      [400],         false, 'Condensada estrecha de periódico.'),
        g('Six Caps',             'display', 'display', ['avant', 'highcontrast'],              'condensed',      [400],         false, 'Ultra estrecha de poster suizo.'),
        g('Dela Gothic One',      'display', 'display', ['brutalist', 'brutalist_exp'],         'brutalist_wide', [400],         false, 'Extra pesada contemporánea.'),
        g('Rubik Mono One',       'display', 'display', ['brutalist', 'brutalist_exp'],         'brutalist_wide', [400],         false, 'Ancha de impacto fanzine.'),

        // Serif de contraste y Alta Costura (18)
        g('Playfair Display',     'serif', 'display', ['classic', 'highcontrast', 'editorial'], 'high_contrast_serif', [400,600,800], true,  'Contraste alto editorial.'),
        g('Cormorant Garamond',   'serif', 'deck',    ['highcontrast', 'hybrid_max', 'editorial', 'classic'], 'luxury_serif', [400,600,700], true, 'Cursiva fluida de alta costura.'),
        g('Bodoni Moda',          'serif', 'display', ['editorial', 'classic', 'highcontrast'], 'high_contrast_serif', [400,600,800], true, 'Didona clásica con contraste dramático.'),
        g('Prata',                'serif', 'display', ['editorial', 'classic'],                 'high_contrast_serif', [400],         false, 'Didona esculpida de revista de moda.'),
        g('Instrument Serif',     'serif', 'display', ['highcontrast', 'hybrid_max', 'editorial'], 'high_contrast_serif', [400],      true,  'Condensada serif de tendencia actual.'),
        g('DM Serif Display',     'serif', 'display', ['classic', 'editorial', 'highcontrast'], 'high_contrast_serif', [400],         true,  'Titular serif rotundo y cálido.'),
        g('Fraunces',             'serif', 'display', ['hybrid_max', 'brutalist_exp', 'classic'], 'luxury_serif',      [400,600,800], true,  'Serif suave y orgánica expresiva.'),
        g('Abril Fatface',        'serif', 'display', ['classic', 'highcontrast'],              'high_contrast_serif', [400],         false, 'Display didona de alto impacto.'),
        g('Yeseva One',           'serif', 'display', ['editorial', 'classic'],                 'high_contrast_serif', [400],         false, 'Elegante con terminales marcados.'),
        g('Gilda Display',        'serif', 'display', ['editorial', 'classic'],                 'luxury_serif',        [400],         false, 'Refinada y aireada.'),
        g('Gloock',               'serif', 'display', ['highcontrast', 'editorial'],            'high_contrast_serif', [400],         false, 'Contraste extremo contemporáneo.'),
        g('Cormorant Infant',     'serif', 'display', ['editorial', 'classic'],                 'luxury_serif',        [400,600,700], true,  'Serif editorial de libro.'),
        g('Oranienbaum',          'serif', 'display', ['editorial', 'avant'],                   'high_contrast_serif', [400],         false, 'Serif estrecha de periódico clásico.'),
        g('Rufina',               'serif', 'display', ['editorial', 'classic'],                 'high_contrast_serif', [400,700],     false, 'Inspirada en tipografía stencil serif.'),
        g('Italiana',             'serif', 'display', ['editorial'],                            'high_contrast_serif', [400],         false, 'Minimalista de pasarela.'),
        g('Rozha One',            'serif', 'display', ['highcontrast', 'editorial'],            'high_contrast_serif', [400],         false, 'Trazos gruesos y remates finos.'),
        g('Shippori Mincho',      'serif', 'display', ['editorial', 'classic'],                 'luxury_serif',        [400,600,700], false, 'Refinada tradición editorial.'),
        g('Young Serif',          'serif', 'display', ['hybrid_max', 'classic'],                'reading_serif',       [400],         false, 'Serif pesada contemporánea.'),

        // Serif de lectura (Cuerpo y Bajada) (16)
        g('Merriweather',         'serif', 'body',    ['classic', 'hybrid_max', 'avant'],       'reading_serif', [300,400,700], true,  'Excelente en cuerpo de revista.'),
        g('Lora',                 'serif', 'body',    ['classic', 'hybrid_max'],                'reading_serif', [400,500,700], true,  'Caligráfica contemporánea de lectura.'),
        g('Source Serif 4',       'serif', 'body',    ['classic', 'editorial', 'swiss'],        'reading_serif', [400,600,700], true,  'Estándar académico e impreso.'),
        g('IBM Plex Serif',       'serif', 'body',    ['classic', 'swiss'],                     'reading_serif', [400,500,700], true,  'Precisión editorial y técnica.'),
        g('EB Garamond',          'serif', 'body',    ['classic', 'editorial'],                 'luxury_serif',  [400,500,700], true,  'Renacentista atemporal.'),
        g('Libre Baskerville',    'serif', 'body',    ['classic', 'avant'],                     'reading_serif', [400,700],     true,  'Diseñada para lectura larga.'),
        g('Newsreader',           'serif', 'body',    ['classic', 'editorial', 'avant'],        'reading_serif', [400,500,700], true,  'Pensada para prensa diaria y ensayo.'),
        g('Crimson Pro',          'serif', 'body',    ['classic', 'editorial'],                 'luxury_serif',  [400,600,700], true,  'Clásica de libro con cursiva fina.'),
        g('Spectral',             'serif', 'body',    ['classic', 'editorial'],                 'reading_serif', [400,600,700], true,  'Elegante en columnas estrechas.'),
        g('Literata',             'serif', 'body',    ['classic'],                              'reading_serif', [400,500,700], true,  'Creada para lectura prolongada.'),
        g('Vollkorn',             'serif', 'body',    ['classic', 'hybrid_max'],                'reading_serif', [400,600,700], true,  'Robusta y expresiva.'),
        g('Alegreya',             'serif', 'body',    ['classic', 'hybrid_max'],                'reading_serif', [400,500,700], true,  'Dinámica y literaria.'),
        g('PT Serif',             'serif', 'body',    ['classic', 'avant'],                     'reading_serif', [400,700],     true,  'Transicional clara y firme.'),
        g('Bitter',               'serif', 'body',    ['avant', 'brutalist'],                   'reading_serif', [400,600,700], true,  'Slab serif moderna muy legible.'),
        g('Roboto Slab',          'serif', 'body',    ['avant', 'swiss'],                       'reading_serif', [400,500,700], false, 'Slab geométrica de infografía.'),
        g('Zilla Slab',           'serif', 'body',    ['brutalist', 'avant'],                   'reading_serif', [400,600,700], true,  'Slab periodística con carácter.'),

        // Capitales romanas / Monumentales (10)
        g('Cinzel',               'serif', 'display', ['editorial', 'classic'],                 'roman_caps', [700,900],     false, 'Capitales epigráficas romanas.'),
        g('Cinzel Decorative',    'serif', 'display', ['editorial'],                            'roman_caps', [700,900],     false, 'Versión ornamental de Cinzel.'),
        g('Marcellus',            'serif', 'display', ['editorial', 'classic'],                 'roman_caps', [400],         false, 'Clásica inspirada en piedra romana.'),
        g('Forum',                'serif', 'display', ['editorial', 'classic'],                 'roman_caps', [400],         false, 'Proporciones antiguas limpias.'),
        g('Tenor Sans',           'sans',  'display', ['editorial', 'swiss'],                   'neogrotesk', [400],         false, 'Humanista elegante de revista.'),
        g('Poiret One',           'display','display',['editorial', 'avant'],                   'geometric',  [400],         false, 'Geométrica fina art déco.'),
        g('Limelight',            'display','display',['editorial', 'classic'],                 'high_contrast_serif', [400], false, 'Titular clásico art déco.'),
        g('Syncopate',            'display','display',['brutalist_exp', 'editorial'],           'brutalist_wide', [400,700], false, 'Extendida de diseño de autor.'),
        g('Michroma',             'display','display',['brutalist', 'brutalist_exp'],           'brutalist_wide', [400],     false, 'Tecnológica ancha.'),
        g('Bellefair',            'serif', 'display', ['editorial', 'classic'],                 'luxury_serif', [400],       false, 'Proporción clásica equilibrada.'),

        // Monoespaciadas (Datos, Folios, Brutalismo) (14)
        g('JetBrains Mono',       'mono', 'deck',     ['swiss', 'brutalist', 'avant'],          'mono', [400,500,700], true,  'Mono nítida para datos y folios.'),
        g('IBM Plex Mono',        'mono', 'deck',     ['swiss', 'editorial'],                   'mono', [400,500,700], true,  'Mono técnica con cursiva real.'),
        g('Space Mono',           'mono', 'deck',     ['brutalist', 'brutalist_exp', 'avant'],  'mono', [400,700],     true,  'Mono editorial de culto.'),
        g('Fira Code',            'mono', 'deck',     ['swiss', 'brutalist'],                   'mono', [400,500,700], false, 'Mono de alta claridad numérica.'),
        g('Inconsolata',          'mono', 'deck',     ['swiss'],                                'mono', [400,600,700], false, 'Mono humanista esbelta.'),
        g('Source Code Pro',      'mono', 'deck',     ['swiss', 'classic'],                     'mono', [400,600,700], true,  'Equilibrada para tablas.'),
        g('Roboto Mono',          'mono', 'deck',     ['swiss', 'avant'],                       'mono', [400,500,700], true,  'Números tabulares claros.'),
        g('DM Mono',              'mono', 'deck',     ['swiss', 'editorial'],                   'mono', [400,500],     true,  'Minimalista para créditos y KPIs.'),
        g('Anonymous Pro',        'mono', 'deck',     ['brutalist', 'classic'],                 'mono', [400,700],     true,  'Inspirada en máquinas de escribir.'),
        g('Courier Prime',        'mono', 'deck',     ['classic', 'avant'],                     'mono', [400,700],     true,  'Guión y archivo de prensa.'),
        g('Cutive Mono',          'mono', 'deck',     ['classic', 'brutalist_exp'],             'mono', [400],         false, 'Estética máquina de escribir.'),
        g('VT323',                'mono', 'display',  ['brutalist_exp', 'brutalist'],           'mono', [400],         false, 'Bitmap terminal retro.'),
        g('Silkscreen',           'mono', 'display',  ['brutalist_exp', 'brutalist'],           'mono', [400,700],     false, 'Pixel crisp de fanzine digital.'),
        g('Syne Mono',            'mono', 'deck',     ['brutalist_exp', 'brutalist'],           'mono', [400],         false, 'Mono experimental de autor.'),

        // Script / Gestual / Fanzine (12)
        g('Caveat',               'script', 'deck', ['hybrid_max', 'brutalist_exp'],            'handwritten_script', [400,600,700], false, 'Anotación manuscrita de cuaderno.'),
        g('Permanent Marker',     'script', 'display', ['brutalist_exp', 'brutalist'],          'handwritten_script', [400],         false, 'Rotulador grueso punk/zine.'),
        g('Pinyon Script',        'script', 'deck', ['highcontrast', 'editorial'],              'handwritten_script', [400],         false, 'Caligrafía formal de alta costura.'),
        g('Mrs Saint Delafield',  'script', 'deck', ['highcontrast', 'editorial'],              'handwritten_script', [400],         false, 'Firma cursiva fluida.'),
        g('Reenie Beanie',        'script', 'deck', ['brutalist_exp', 'hybrid_max'],            'handwritten_script', [400],         false, 'Garabato de fanzine.'),
        g('Rock Salt',            'script', 'display', ['brutalist_exp', 'brutalist'],          'handwritten_script', [400],         false, 'Pincel seco callejero.'),
        g('Shadows Into Light',   'script', 'deck', ['hybrid_max', 'classic'],                  'handwritten_script', [400],         false, 'Nota editorial cercana.'),
        g('Kalam',                'script', 'deck', ['hybrid_max'],                             'handwritten_script', [400,700],     false, 'Manuscrita legible para acentos.'),
        g('Homemade Apple',       'script', 'deck', ['classic', 'editorial'],                   'handwritten_script', [400],         false, 'Firma orgánica de archivo.'),
        g('Alex Brush',           'script', 'deck', ['highcontrast', 'editorial'],              'handwritten_script', [400],         false, 'Caligrafía fluida de gala.'),
        g('Great Vibes',          'script', 'deck', ['highcontrast', 'editorial'],              'handwritten_script', [400],         false, 'Caligrafía ornamental.'),
        g('Sedgwick Ave Display', 'script', 'display', ['brutalist_exp', 'avant'],              'handwritten_script', [400],         false, 'Etiqueta urbana / grafiti.')
    ];

    // 24 fuentes seguras instaladas en Windows/macOS/Linux (100 % offline)
    const SYSTEM_FONTS_CATALOG = [
        { name: 'Georgia',                source: 'system', cat: 'serif',   fallbackKey: 'reading_serif',       desc: 'Serif clásica de pantalla e imprenta.' },
        { name: 'Garamond',               source: 'system', cat: 'serif',   fallbackKey: 'luxury_serif',        desc: 'Serif renacentista elegante.' },
        { name: 'Palatino Linotype',      source: 'system', cat: 'serif',   fallbackKey: 'roman_caps',          desc: 'Humanista clásica editorial.' },
        { name: 'Baskerville',            source: 'system', cat: 'serif',   fallbackKey: 'luxury_serif',        desc: 'Transicional de alto contraste.' },
        { name: 'Bodoni MT',              source: 'system', cat: 'serif',   fallbackKey: 'high_contrast_serif', desc: 'Didona de moda y prensa.' },
        { name: 'Times New Roman',        source: 'system', cat: 'serif',   fallbackKey: 'reading_serif',       desc: 'Serif universal de periódico.' },
        { name: 'Cambria',                source: 'system', cat: 'serif',   fallbackKey: 'reading_serif',       desc: 'Serif robusta para lectura.' },
        { name: 'Segoe UI',               source: 'system', cat: 'sans',    fallbackKey: 'neogrotesk',          desc: 'Sans limpia nativa de Windows.' },
        { name: 'Helvetica Neue',         source: 'system', cat: 'sans',    fallbackKey: 'neogrotesk',          desc: 'Estándar suizo clásico.' },
        { name: 'Arial',                  source: 'system', cat: 'sans',    fallbackKey: 'neogrotesk',          desc: 'Neogrotesca universal.' },
        { name: 'Arial Narrow',           source: 'system', cat: 'display', fallbackKey: 'condensed',           desc: 'Condensada útil en titulares.' },
        { name: 'Impact',                 source: 'system', cat: 'display', fallbackKey: 'heavy_display',       desc: 'Display ultra pesada de cartel.' },
        { name: 'Arial Black',            source: 'system', cat: 'display', fallbackKey: 'brutalist_wide',      desc: 'Ancha y pesada brutalista.' },
        { name: 'Franklin Gothic Medium', source: 'system', cat: 'display', fallbackKey: 'condensed',           desc: 'Sans de periódico americano.' },
        { name: 'Trebuchet MS',           source: 'system', cat: 'sans',    fallbackKey: 'geometric',           desc: 'Humanista dinámica y clara.' },
        { name: 'Verdana',                source: 'system', cat: 'sans',    fallbackKey: 'neogrotesk',          desc: 'Alta altura de x muy legible.' },
        { name: 'Tahoma',                 source: 'system', cat: 'sans',    fallbackKey: 'neogrotesk',          desc: 'Compacta para infografías.' },
        { name: 'Century Gothic',         source: 'system', cat: 'sans',    fallbackKey: 'geometric',           desc: 'Geométrica pura estilo Futura.' },
        { name: 'Calibri',                source: 'system', cat: 'sans',    fallbackKey: 'neogrotesk',          desc: 'Humanista suave estándar.' },
        { name: 'Consolas',               source: 'system', cat: 'mono',    fallbackKey: 'mono',                desc: 'Mono precisa para cifras.' },
        { name: 'Cascadia Mono',          source: 'system', cat: 'mono',    fallbackKey: 'mono',                desc: 'Mono moderna de consola.' },
        { name: 'Courier New',            source: 'system', cat: 'mono',    fallbackKey: 'mono',                desc: 'Máquina de escribir clásica.' },
        { name: 'Lucida Console',         source: 'system', cat: 'mono',    fallbackKey: 'mono',                desc: 'Mono compacta de sistema.' },
        { name: 'Segoe Script',           source: 'system', cat: 'script',  fallbackKey: 'handwritten_script',  desc: 'Manuscrita nativa del sistema.' }
    ];

    const GOOGLE_BY_NAME = new Map(GOOGLE_FONTS_CATALOG.map(f => [f.name.toLowerCase(), f]));
    const SYSTEM_BY_NAME = new Map(SYSTEM_FONTS_CATALOG.map(f => [f.name.toLowerCase(), f]));

    function isValidFontFamilyName(name) {
        if (typeof name !== 'string') return false;
        const clean = name.trim();
        return clean.length >= 1 && clean.length <= 60 && /^[a-zA-Z0-9][a-zA-Z0-9 ._-]*$/.test(clean);
    }

    function normalizeFontFamilyName(name) {
        return isValidFontFamilyName(name) ? name.trim().replace(/\s+/g, ' ') : null;
    }

    function findCatalogFont(name) {
        const key = String(name || '').trim().toLowerCase();
        return GOOGLE_BY_NAME.get(key) || SYSTEM_BY_NAME.get(key) || null;
    }

    function inferFallbackKey(fontName, fallbackKey) {
        if (fallbackKey && OFFLINE_STYLE_FALLBACKS[fallbackKey]) return fallbackKey;
        const found = findCatalogFont(fontName);
        if (found && OFFLINE_STYLE_FALLBACKS[found.fallbackKey]) return found.fallbackKey;
        const low = String(fontName || '').toLowerCase();
        if (/mono|code|courier|consolas/.test(low)) return 'mono';
        if (/serif|garamond|bodoni|baskerville|playfair|georgia|times|palatino|merriweather|lora|crimson|cinzel/.test(low)) return 'reading_serif';
        if (/condensed|narrow|oswald|bebas|fjalla|teko/.test(low)) return 'condensed';
        if (/anton|impact|black|heavy|bungee/.test(low)) return 'heavy_display';
        if (/script|brush|caveat|marker|hand/.test(low)) return 'handwritten_script';
        return 'neogrotesk';
    }

    /** Devuelve la pila CSS real respetando el estilo en modo offline (si offline=true y la fuente es remota). */
    function cssFontStackFor(name, { fallbackKey = null, offline = false, isLoaded = false } = {}) {
        const clean = normalizeFontFamilyName(name);
        const fbKey = inferFallbackKey(clean || '', fallbackKey);
        const fbCss = OFFLINE_STYLE_FALLBACKS[fbKey].css;
        if (!clean) return fbCss;
        const isSys = SYSTEM_BY_NAME.has(clean.toLowerCase());
        if (offline && !isSys && !isLoaded) return fbCss;
        return `'${clean}', ${fbCss}`;
    }

    function googleFontStylesheetUrl(name, weights = [400, 700], italic = false) {
        const clean = normalizeFontFamilyName(name);
        if (!clean) return null;
        const fam = clean.replace(/\s+/g, '+');
        const ws = Array.isArray(weights) && weights.length ? [...new Set(weights)].sort((a, b) => a - b) : [400, 700];
        if (italic) {
            const tuples = [
                ...ws.map(w => `0,${w}`),
                ...ws.map(w => `1,${w}`)
            ].join(';');
            return `https://fonts.googleapis.com/css2?family=${fam}:ital,wght@${tuples}&display=swap`;
        }
        return `https://fonts.googleapis.com/css2?family=${fam}:wght@${ws.join(';')}&display=swap`;
    }

    function recommendFontsForTrend(trendId = 'swiss', { role = null, query = '', limit = 40 } = {}) {
        const q = String(query || '').trim().toLowerCase();
        const roleFilter = ['display', 'body', 'deck'].includes(role) ? role : null;
        return GOOGLE_FONTS_CATALOG
            .filter(f => f.trends.includes(trendId))
            .filter(f => !roleFilter || f.role === roleFilter)
            .filter(f => !q || f.name.toLowerCase().includes(q) || f.desc.toLowerCase().includes(q) || f.cat.includes(q))
            .slice(0, Math.max(1, limit));
    }

    function searchAllFonts(query = '', { trend = null, source = 'all', role = null, localFonts = [], limit = 160 } = {}) {
        const q = String(query || '').trim().toLowerCase();
        const roleFilter = ['display', 'body', 'deck'].includes(role) ? role : null;
        const seen = new Set();
        const out = [];
        const push = (entry) => {
            const k = entry.name.toLowerCase();
            if (seen.has(k)) return;
            seen.add(k);
            out.push(entry);
        };

        if (source === 'all' || source === 'google' || source === 'trend') {
            let list = source === 'trend' && trend
                ? GOOGLE_FONTS_CATALOG.filter(f => f.trends.includes(trend))
                : GOOGLE_FONTS_CATALOG;
            for (const f of list) {
                if (roleFilter && f.role !== roleFilter) continue;
                if (q && !f.name.toLowerCase().includes(q) && !f.desc.toLowerCase().includes(q) && !f.cat.includes(q)) continue;
                push(f);
            }
        }
        if (source === 'all' || source === 'system') {
            for (const f of SYSTEM_FONTS_CATALOG) {
                if (q && !f.name.toLowerCase().includes(q) && !f.desc.toLowerCase().includes(q) && !f.cat.includes(q)) continue;
                push(f);
            }
            if (Array.isArray(localFonts)) {
                for (const rawName of localFonts) {
                    const clean = normalizeFontFamilyName(rawName);
                    if (!clean) continue;
                    if (q && !clean.toLowerCase().includes(q)) continue;
                    push({ name: clean, source: 'system', cat: 'local', fallbackKey: inferFallbackKey(clean), desc: 'Fuente instalada en este equipo.' });
                }
            }
        }
        return out.slice(0, Math.max(1, limit));
    }

    /** Elige la fuente estándar PDF (Helvetica / TimesRoman / Courier + Bold/Italic) fiel al carácter visual. */
    function pdfStandardFallbackFor(fontFamily, weight = 400, style = 'normal') {
        const fbKey = inferFallbackKey(String(fontFamily || '').split(',')[0].replace(/["']/g, ''));
        const family = OFFLINE_STYLE_FALLBACKS[fbKey].pdf;
        const bold = (parseInt(weight, 10) >= 600) || weight === 'bold';
        const italic = style === 'italic' || style === 'oblique';
        if (family === 'TimesRoman') {
            if (bold && italic) return 'TimesRomanBoldItalic';
            if (bold) return 'TimesRomanBold';
            if (italic) return 'TimesRomanItalic';
            return 'TimesRoman';
        }
        if (family === 'Courier') {
            if (bold && italic) return 'CourierBoldOblique';
            if (bold) return 'CourierBold';
            if (italic) return 'CourierOblique';
            return 'Courier';
        }
        if (bold && italic) return 'HelveticaBoldOblique';
        if (bold) return 'HelveticaBold';
        if (italic) return 'HelveticaOblique';
        return 'Helvetica';
    }

    return {
        OFFLINE_STYLE_FALLBACKS,
        OFFLINE_FALLBACK_KEYS,
        TREND_FALLBACK_ROLES,
        GOOGLE_FONTS_CATALOG,
        SYSTEM_FONTS_CATALOG,
        isValidFontFamilyName,
        normalizeFontFamilyName,
        findCatalogFont,
        inferFallbackKey,
        cssFontStackFor,
        googleFontStylesheetUrl,
        recommendFontsForTrend,
        searchAllFonts,
        pdfStandardFallbackFor
    };
});
