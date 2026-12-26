'use strict';

const path = require('node:path');
const Feed = require('../../js/lib/feed.js');
const adm = require('../../js/lib/art-director.js');
const { crearPiezas, FORMATOS, CAMPOS_DIRECCION } = require('./render-pieces.js');
const brandLib = require('./brand.js');

const MAX_FEED_BYTES = 3 * 1024 * 1024;

/** Solo http(s) y nunca hacia la red local: la URL puede venir de contenido ajeno que un modelo acaba de leer. */
function assertPublicUrl(raw) {
    let u;
    try { u = new URL(String(raw)); } catch (e) { throw new Error('La URL no es válida.'); }
    if (!/^https?:$/.test(u.protocol)) throw new Error('Solo se leen enlaces http(s).');
    const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal') || h === '::1' || /^f[cd][0-9a-f]{2}:/.test(h) || /^fe80:/.test(h)
        || /^(?:127|10|0)\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h) || /^172\.(?:1[6-9]|2\d|3[01])\./.test(h)) {
        throw new Error('No se leen direcciones de la red local.');
    }
    return u.href;
}

async function fetchFeedText(url, fetchImpl = fetch) {
    const href = assertPublicUrl(url);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    try {
        const res = await fetchImpl(href, { signal: ctrl.signal, redirect: 'follow', headers: { Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml', 'User-Agent': 'AtelierModular-MCP/1.0' } });
        if (!res.ok) throw new Error(`El sitio respondió ${res.status}.`);
        const text = await res.text();
        if (text.length > MAX_FEED_BYTES) throw new Error('El feed pesa demasiado (más de 3 MB).');
        return text;
    } finally { clearTimeout(timer); }
}

const DIRECCION_SCHEMA = {
    type: 'object',
    description: 'Estilo visual. Todo opcional; lo que no pongas lo decide el Director de Arte.',
    properties: {
        escuela: { type: 'string', enum: ['modular', 'vandegraaf', 'asymmetric_column', 'constructivist', 'brutalist', 'collage', 'streetwear', 'riot', 'brockmann'], description: 'Retícula.' },
        tipografia: { type: 'string', enum: ['swiss', 'highcontrast', 'classic', 'avant', 'editorial', 'brutalist', 'brutalist_exp', 'hybrid_max'] },
        papel: { type: 'string', enum: ['white', 'cream', 'blush', 'sage', 'black', 'navy'] },
        acento: { type: 'string', description: 'Color de acento en #rrggbb.' },
        fotos: { type: 'string', enum: ['normal', 'bw', 'duotone'] },
        densidad: { type: 'string', enum: ['airy', 'balanced', 'dense', 'monumental'] },
        capitular: { type: 'string', enum: ['auto', 'none', '2line', '3line', 'box', 'leadin'] }
    },
    additionalProperties: false
};

const MARCA_SCHEMA = {
    type: 'object',
    description: 'Kit de marca para toda la llamada (si falta, se usa el guardado con guardar_marca). Define estilo, nombre en la cabecera, firma y hashtags de la leyenda.',
    properties: {
        nombre: { type: 'string', description: 'Nombre que sale en la cabecera de cada placa.' },
        handle: { type: 'string' },
        escuela: DIRECCION_SCHEMA.properties.escuela, tipografia: DIRECCION_SCHEMA.properties.tipografia, papel: DIRECCION_SCHEMA.properties.papel,
        acento: DIRECCION_SCHEMA.properties.acento, densidad: DIRECCION_SCHEMA.properties.densidad, capitular: DIRECCION_SCHEMA.properties.capitular,
        fotos: { type: 'string', enum: ['abstracto', 'banco'] },
        kit: { type: 'boolean', description: 'Usa los activos de kit-marca/: el logo como sello y esquinas de corchete en las placas con collage.' },
        dorado: { type: 'string', description: 'Color de apoyo para piezas de obra (#rrggbb). Con pilar «obra» sustituye al papel en las formas oscuras.' },
        cian: { type: 'string', description: 'Color de apoyo para piezas de herramientas (#rrggbb). Con pilar «herramienta» sale en formas y marcas.' },
        firma_leyenda: { type: 'string', description: 'Texto fijo al final de cada leyenda.' },
        hashtags: { type: 'array', items: { type: 'string' }, maxItems: 12 }
    },
    additionalProperties: false
};

function createTools({ fetchImpl = fetch, render = crearPiezas, outBase, saveDraftFn, brandFile } = {}) {
    let busy = Promise.resolve();

    return [
        {
            name: 'leer_feed',
            description: 'Lee un feed RSS, Atom o RDF (por enlace o con el XML) y devuelve sus notas ya limpias: título, medio, fecha, autoría, licencia declarada del feed, resumen y, si lo pides, el texto. Marca las notas que solo traen un resumen. Sirve para reunir fuentes antes de redactar piezas.',
            inputSchema: {
                type: 'object',
                properties: {
                    url: { type: 'string', description: 'Enlace del feed (http/https).' },
                    xml: { type: 'string', description: 'XML del feed, si no hay enlace.' },
                    max: { type: 'integer', minimum: 1, maximum: 50, description: 'Notas a devolver (por defecto 15, las más nuevas).' },
                    desde: { type: 'string', description: 'Fecha mínima (AAAA-MM-DD).' },
                    incluir_texto: { type: 'boolean', description: 'Si es true, trae también el texto de cada nota (hasta 2500 caracteres).' }
                },
                additionalProperties: false
            },
            async run(args) {
                if (!args.url && !args.xml) throw new Error('Indica «url» o «xml».');
                const xml = args.xml ? String(args.xml) : await fetchFeedText(args.url, fetchImpl);
                const feed = Feed.parseFeed(xml);
                if (!feed.ok) throw new Error(feed.error);
                const items = Feed.filterItems(Feed.mergeItems([feed.items]), { since: args.desde }).slice(0, args.max || 15);
                return {
                    ok: true,
                    feed: { titulo: feed.title, formato: feed.format, enlace: feed.link, licencia: feed.license || null, descripcion: feed.description },
                    total: feed.items.length,
                    notas: items.map((it, i) => ({
                        n: i + 1, titulo: it.title, medio: it.source, fecha: it.dateLabel, autor: it.author || null, enlace: it.link,
                        categorias: it.categories, solo_resumen: it.summaryOnly, caracteres: it.chars, resumen: it.summary,
                        ...(args.incluir_texto ? { texto: it.text.slice(0, 2500) } : {})
                    })),
                    aviso: 'Revisa la licencia antes de reutilizar contenido ajeno; reescribe con tus palabras y cita la fuente.'
                };
            }
        },
        {
            name: 'analizar',
            description: 'Analiza un texto con el motor de Atelier: lo limpia (botones, firmas, notas relacionadas), detecta cifras clave, citas, comparativas e hitos, y dice cuántas placas necesita para que quepa. Úsala antes de crear piezas para ver si el texto está bien armado.',
            inputSchema: {
                type: 'object',
                properties: {
                    texto: { type: 'string' },
                    formato: { type: 'string', enum: Object.keys(FORMATOS), description: 'Por defecto ig_portrait.' },
                    placas: { type: 'integer', minimum: 1, maximum: 10, description: 'Por defecto 8.' }
                },
                required: ['texto'],
                additionalProperties: false
            },
            async run(args) {
                const formato = args.formato || 'ig_portrait';
                const placas = args.placas || 8;
                const a = adm.analyzeEditorialContent({ rawText: String(args.texto || ''), mode: 'social', pageCount: placas, paperFormat: formato });
                const props = adm.proposeArtDirections(a);
                const size = props[0] ? adm.suggestPublicationSize(a, props[0], { mode: 'social', pageCount: placas, paperFormat: formato }) : null;
                return {
                    ok: true,
                    titulo: a.title, bajada: a.subtitle, palabras: a.wordCount,
                    cifras: a.metrics, citas: a.quotes, comparativas: a.comparisons, hitos: a.timeline,
                    limpieza: { lineasQuitadas: a.cleanup.removedCount, firma: a.cleanup.author || null, fuentes: a.cleanup.sources },
                    oportunidades: a.opportunities.map(o => o.label),
                    propuestas: props.map((p, i) => ({ propuesta: i, nombre: p.name, puntaje: p.score, escuela: p.grid.gridFamily })),
                    tamano: size ? { cabeEnLasPlacasIndicadas: false, sobran: size.current.leftoverChars, opciones: size.options.map(o => ({ placas: o.apply.pageCount, cabe: o.fits })) } : { cabeEnLasPlacasIndicadas: true }
                };
            }
        },
        {
            name: 'guardar_marca',
            description: 'Guarda el kit de marca (estilo, nombre de cabecera, firma y hashtags de la leyenda) para que crear_piezas lo aplique siempre. Se guarda en marca.json en la carpeta del proyecto.',
            inputSchema: Object.assign({}, MARCA_SCHEMA, { required: ['nombre'] }),
            async run(args) {
                const brand = brandLib.saveBrand(args, brandFile);
                return { ok: true, marca: brand, archivo: brandFile || brandLib.BRAND_FILE };
            }
        },
        {
            name: 'leer_marca',
            description: 'Devuelve el kit de marca guardado (o null si no hay).',
            inputSchema: { type: 'object', properties: {}, additionalProperties: false },
            async run() {
                return { ok: true, marca: brandLib.loadBrand(brandFile || undefined) };
            }
        },
        {
            name: 'crear_piezas',
            description: 'Compone y exporta piezas de Redes (carruseles o placas sueltas) con el motor de Atelier Modular, usando la propia app en Chrome sin pantalla. Por pieza deja en la carpeta: PNG y/o JPG por placa (1080 px de ancho), proyecto.json (reabrible en el editor), fuentes.txt y, si hay leyenda, leyenda.txt. Pasa por el revisor de calidad y devuelve su puntaje, lo que sobra de texto y avisos. TEXTO de cada pieza: primera línea titular, segunda la bajada, párrafos separados por línea en blanco, datos como «Etiqueta: valor» (una por línea), citas como «texto» — AUTORÍA y «Fuente: Medio, título» al final. Una pieza = una sola placa si placas=1.',
            inputSchema: {
                type: 'object',
                properties: {
                    carpeta: { type: 'string', description: 'Nombre de la subcarpeta de salida (dentro de salida-atelier/); por defecto semana-AAAA-MM-DD. No admite rutas absolutas.' },
                    formato: { type: 'string', enum: Object.keys(FORMATOS), description: 'Formato por defecto de todas las piezas. Por defecto ig_portrait.' },
                    placas: { type: 'integer', minimum: 1, maximum: 10, description: 'Placas por defecto (1–10). Por defecto 8.' },
                    direccion: DIRECCION_SCHEMA,
                    marca: MARCA_SCHEMA,
                    fotos: { type: 'string', enum: ['abstracto', 'banco'], description: 'Las fotos del banco de la app no suelen tener relación con el tema: por defecto («abstracto») se sustituyen por composiciones geométricas en el color de acento. «banco» deja las fotos del banco.' },
                    visual: { type: 'boolean', description: 'Visual primero: la imagen llena cada placa y el titular son pocas palabras encima; el texto largo va a la leyenda del post. Requiere «imagenes» con tus fotos o letterings (una por placa, hasta 10). También se puede fijar por pieza.' },
                    tratamiento: { type: 'string', enum: ['ninguno', 'bn', 'duotono', 'trama', 'grano', 'alterno'], description: 'Tratamiento de las imágenes propias: bn (blanco y negro con contraste), duotono (negro + acento + papel), trama (semitono de puntos), grano, o alterno (varía entre placas). Por defecto ninguno.' },
                    collage: { type: 'string', enum: ['no', 'auto', 'panorama'], description: 'Collage de las imágenes propias (con visual): «auto» las rodea de manchas de color, rejilla, arco, número gigante, garabatos y marcas de registro, y funde el lettering con el fondo (el negro desaparece); «panorama» arma una sola tira que cruza todas las placas. El titular sigue siendo texto editable.' },
                    marco: { type: 'string', enum: ['ninguno', 'telefono', 'ventana'], description: 'Enmarca cada imagen (capturas de pantalla de herramientas) en un teléfono o en una ventana de escritorio. Con collage.' },
                    salida: { type: 'string', enum: ['png', 'jpg', 'ambos'], description: 'Instagram exige JPG; por defecto ambos.' },
                    intentos: { type: 'integer', minimum: 1, maximum: 8, description: 'Autocorrección: si una pieza sale con placas medio vacías o texto que sobra, se prueban hasta N semillas de composición (otra elección de plantillas con la misma propuesta) y se conserva la mejor. Por defecto 6; 1 la desactiva.' },
                    borrador_instagram: { type: 'boolean', description: 'Si es true, guarda cada pieza JPG como borrador en mcp-instagram/outbox para publicarla después con instagram_publish_draft (no publica nada).' },
                    piezas: {
                        type: 'array', minItems: 1, maxItems: 14,
                        items: {
                            type: 'object',
                            properties: {
                                id: { type: 'string', description: 'Nombre de la carpeta de la pieza (ej. lunes-carrusel-datos).' },
                                titulo: { type: 'string', description: 'Si falta, la primera línea del texto.' },
                                texto: { type: 'string', description: 'Texto de la pieza, con la estructura indicada arriba.' },
                                formato: { type: 'string', enum: Object.keys(FORMATOS) },
                                placas: { type: 'integer', minimum: 1, maximum: 10 },
                                propuesta: { type: 'integer', minimum: 0, maximum: 2, description: 'Cuál de las 3 direcciones usar; si falta, la elige el motor.' },
                                fotos: { type: 'string', enum: ['abstracto', 'banco'] },
                                visual: { type: 'boolean', description: 'Visual primero para esta pieza (ver el parámetro de la llamada).' },
                                portada: { type: 'string', enum: ['banda'], description: 'Con «banda», el titular de la portada va en una banda propia bajo la imagen en vez de encima (útil cuando la imagen lleva texto o una interfaz).' },
                                pilar: { type: 'string', enum: ['obra', 'herramienta', 'proceso'], description: 'Pilar de contenido: elige el color de apoyo del collage según el kit de marca (obra → dorado, herramienta → cian, proceso → solo acento).' },
                                collage: { type: 'string', enum: ['no', 'auto', 'panorama'], description: 'Collage de las imágenes de esta pieza.' },
                                marco: { type: 'string', enum: ['ninguno', 'telefono', 'ventana'], description: 'Marco de teléfono o ventana para las imágenes de esta pieza.' },
                                tratamiento: { type: 'string', enum: ['ninguno', 'bn', 'duotono', 'trama', 'grano', 'alterno'], description: 'Tratamiento de las imágenes de esta pieza.' },
                                figura: { type: 'string', enum: ['reticula', 'tipografia', 'ia', 'proceso', 'jerarquia', 'color', 'marca', 'texto'], description: 'Fuerza el motivo de las figuras de toda la pieza. Si falta, cada placa elige la figura según lo que dice.' },
                                semilla: { type: 'integer', description: 'Cambia la composición sin cambiar el estilo.' },
                                direccion: DIRECCION_SCHEMA,
                                fuentes: { type: 'array', items: { type: 'string' }, description: 'Fuentes a listar en fuentes.txt.' },
                                respaldo: {
                                    type: 'array', maxItems: 60,
                                    description: 'Prueba de cada cifra y cita que publica la pieza. Por cada dato: la fuente y la frase textual (en su idioma original) donde aparece. Sin esto la hoja de revisión marca el dato «sin respaldo».',
                                    items: {
                                        type: 'object',
                                        properties: {
                                            dato: { type: 'string', description: 'La cifra tal como sale en la pieza (ej. «88%») o el comienzo de la cita.' },
                                            fuente: { type: 'string', description: 'Medio o informe.' },
                                            url: { type: 'string', description: 'Enlace http(s) a la fuente.' },
                                            evidencia: { type: 'string', description: 'Frase textual de la fuente que contiene el dato (hasta 600 caracteres).' },
                                            traduccion: { type: 'boolean', description: 'true si la cita publicada es una traducción de la evidencia.' }
                                        },
                                        required: ['dato', 'evidencia'],
                                        additionalProperties: false
                                    }
                                },
                                imagenes: { type: 'array', maxItems: 10, description: 'Imágenes propias (archivos png/jpg/webp de hasta 6 MB) que sustituyen a las fotos del banco, con su crédito y licencia.', items: { type: 'object', properties: { ruta: { type: 'string' }, credito: { type: 'string' }, licencia: { type: 'string' } }, required: ['ruta'], additionalProperties: false } },
                                leyenda: { type: 'string', description: 'Texto del post (hasta 2200 caracteres).' }
                            },
                            required: ['texto'],
                            additionalProperties: false
                        }
                    }
                },
                required: ['piezas'],
                additionalProperties: false
            },
            async run(args) {
                // Una sola sesión de Chrome a la vez: las llamadas se encolan.
                const job = busy.then(() => render(args, { outBase, saveDraft: saveDraftFn, ...(brandFile ? { marca: brandLib.loadBrand(brandFile) } : {}) }));
                busy = job.catch(() => {});
                return job;
            }
        }
    ];
}

module.exports = { createTools, assertPublicUrl, fetchFeedText, DIRECCION_SCHEMA, CAMPOS_DIRECCION };
