// Lectura de feeds RSS 2.0, Atom y RDF (RSS 1.0). Puro: sin DOM ni red; se prueba con Node.
//
// No usa DOMParser (no existe en Node y los feeds reales vienen a menudo con XML imperfecto): extrae las etiquetas con
// expresiones tolerantes, entiende CDATA y entidades, y convierte el HTML de cada nota en texto limpio.
// Un feed solo con resúmenes se marca (`summaryOnly`) en vez de presentarse como artículo completo.
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.Feed = api;
})(typeof self !== 'undefined' ? self : globalThis, function () {
    const ENTITIES = {
        amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', mdash: '—', ndash: '–', laquo: '«', raquo: '»',
        lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', bull: '•', middot: '·', copy: '©', reg: '®', deg: '°', times: '×',
        aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú',
        ntilde: 'ñ', Ntilde: 'Ñ', uuml: 'ü', Uuml: 'Ü', iexcl: '¡', iquest: '¿'
    };
    const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

    function decodeEntities(s) {
        return String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (m, e) => {
            if (e[0] === '#') {
                const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
                return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
            }
            return Object.prototype.hasOwnProperty.call(ENTITIES, e) ? ENTITIES[e] : (ENTITIES[e.toLowerCase()] !== undefined && e.length > 1 ? ENTITIES[e.toLowerCase()] : m);
        });
    }

    const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    /** Contenido de la primera etiqueta con ese nombre (acepta prefijo de espacio de nombres: content:encoded). */
    function tagContent(block, name) {
        const n = escRe(name);
        const m = block.match(new RegExp('<' + n + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + n + '\\s*>', 'i'));
        if (!m) return '';
        const cdata = m[1].match(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/);
        return cdata ? cdata[1] : decodeEntities(m[1]);
    }

    function tagAttrs(block, name) {
        const n = escRe(name);
        const out = [];
        const re = new RegExp('<' + n + '\\s([^>]*?)/?>', 'gi');
        let m;
        while ((m = re.exec(block))) {
            const attrs = {};
            m[1].replace(/([\w:-]+)\s*=\s*("([^"]*)"|'([^']*)')/g, (_, k, __, a, b) => { attrs[k.toLowerCase()] = decodeEntities(a !== undefined ? a : b); return ''; });
            out.push(attrs);
        }
        return out;
    }

    /** HTML de una nota → texto en párrafos. Quita scripts, estilos y etiquetas; conserva saltos de párrafo. */
    function htmlToText(html) {
        let s = String(html || '');
        s = s.replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(script|style|figure|iframe|noscript)[\s\S]*?<\/\1>/gi, ' ');
        s = s.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|h[1-6]|li|blockquote|tr|section|article)>/gi, '\n\n').replace(/<(p|div|h[1-6]|li|blockquote)(?:\s[^>]*)?>/gi, '\n');
        s = s.replace(/<[^>]+>/g, '');
        s = decodeEntities(s);
        return s.split('\n').map(l => l.replace(/[ \t\u00a0]+/g, ' ').trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim();
    }

    /** Frases de relleno que añaden los gestores de contenido al final de un resumen. */
    function stripFeedBoilerplate(text) {
        let t = text;
        let cut = false;
        t = t.replace(/\s*(?:The post .+? appeared first on .+?\.?|La entrada .+? apareci[oó] primero en .+?\.?|Continue reading.*|Seguir leyendo.*|Leer m[aá]s.*|Read more.*|Contin[uú]a leyendo.*)$/is, () => { cut = true; return ''; });
        t = t.replace(/\s*(?:\[\s*(?:…|\.\.\.)\s*\]|(?:…|\.\.\.))\s*$/, () => { cut = true; return ''; });
        return { text: t.trim(), cut };
    }

    function toIsoDate(s) {
        if (!s) return '';
        const t = Date.parse(String(s).trim());
        return Number.isFinite(t) ? new Date(t).toISOString() : '';
    }
    function dateLabel(iso) {
        if (!iso) return '';
        const d = new Date(iso);
        return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
    }

    function firstImage(block, html) {
        for (const a of tagAttrs(block, 'enclosure')) if (a.url && /^image\//i.test(a.type || '') ) return a.url;
        for (const a of tagAttrs(block, 'media:content')) if (a.url && (/image/i.test((a.medium || '') + (a.type || '')) || /\.(?:jpe?g|png|webp|gif)(?:\?|$)/i.test(a.url))) return a.url;
        for (const a of tagAttrs(block, 'media:thumbnail')) if (a.url) return a.url;
        const img = String(html || '').match(/<img[^>]+src\s*=\s*["']([^"']+)["']/i);
        return img ? decodeEntities(img[1]) : '';
    }

    function parseItem(block, feedMeta, isAtom) {
        const title = htmlToText(tagContent(block, 'title')).replace(/\s+/g, ' ');
        let link = '';
        if (isAtom) {
            const links = tagAttrs(block, 'link');
            const alt = links.find(l => !l.rel || l.rel === 'alternate') || links[0];
            link = alt ? alt.href || '' : '';
        } else {
            link = (tagContent(block, 'link') || '').trim() || (tagAttrs(block, 'link')[0] || {}).href || '';
        }
        const encoded = tagContent(block, 'content:encoded') || (isAtom ? tagContent(block, 'content') : '');
        const descr = tagContent(block, 'description') || tagContent(block, 'summary');
        const bodyHtml = encoded || descr;
        const bodyText = stripFeedBoilerplate(htmlToText(bodyHtml));
        const summarySrc = stripFeedBoilerplate(htmlToText(descr || encoded));
        const summaryClean = summarySrc.text.replace(/\s+/g, ' ');
        const authorTag = tagContent(block, 'dc:creator') || tagContent(block, 'author');
        const author = htmlToText(isAtom ? (tagContent(authorTag || block, 'name') || authorTag) : authorTag).replace(/\s+/g, ' ').replace(/^[^()]*\(([^)]+)\)$/, '$1').slice(0, 80);
        const cats = [];
        const re = /<category(?:\s[^>]*)?>([\s\S]*?)<\/category>|<category\s[^>]*?term\s*=\s*["']([^"']+)["'][^>]*?\/?>/gi;
        let m;
        while ((m = re.exec(block)) && cats.length < 8) {
            const c = htmlToText(m[1] !== undefined ? (/^\s*<!\[CDATA\[/.test(m[1]) ? m[1].replace(/<!\[CDATA\[|\]\]>/g, '') : m[1]) : m[2]).replace(/\s+/g, ' ');
            if (c && !cats.includes(c)) cats.push(c);
        }
        const date = toIsoDate(tagContent(block, 'pubDate') || tagContent(block, 'published') || tagContent(block, 'updated') || tagContent(block, 'dc:date'));
        const chars = bodyText.text.length;
        // Resumen: no hay contenido completo, el texto acaba cortado o es tan breve que no llena ni media página.
        const summaryOnly = !encoded && (bodyText.cut || chars < 700) || (!!encoded && chars < 300);
        return {
            id: (tagContent(block, 'guid') || tagContent(block, 'id') || link || title).trim(),
            title,
            link: link.trim(),
            author,
            date,
            dateLabel: dateLabel(date),
            categories: cats,
            image: firstImage(block, bodyHtml),
            summary: summaryClean.length > 280 ? summaryClean.slice(0, 277).replace(/\s+\S*$/, '') + '…' : summaryClean,
            text: bodyText.text,
            chars,
            summaryOnly,
            source: feedMeta.title,
            license: feedMeta.license
        };
    }

    /** { ok, format, title, link, description, license, items } o { ok:false, error }. */
    function parseFeed(xml) {
        const src = String(xml == null ? '' : xml).replace(/^\uFEFF/, '').trim();
        if (!src) return { ok: false, error: 'El contenido está vacío.' };
        if (/^<!doctype html|^<html[\s>]/i.test(src)) return { ok: false, error: 'Es una página web, no un feed. Busca el enlace «RSS» o «Atom» del sitio.' };
        if (/<opml[\s>]/i.test(src)) return { ok: false, error: 'Es un archivo OPML (lista de feeds): abre cada feed por separado.' };
        const isAtom = /<feed[\s>]/i.test(src) && !/<rss[\s>]/i.test(src);
        const isRdf = /<rdf:RDF[\s>]/i.test(src);
        if (!isAtom && !isRdf && !/<rss[\s>]|<channel[\s>]/i.test(src)) return { ok: false, error: 'No parece un feed RSS ni Atom.' };
        const itemRe = isAtom ? /<entry(?:\s[^>]*)?>([\s\S]*?)<\/entry>/gi : /<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi;
        const firstItem = src.search(isAtom ? /<entry[\s>]/i : /<item[\s>]/i);
        const head = firstItem >= 0 ? src.slice(0, firstItem) : src;
        const license = htmlToText(tagContent(head, 'copyright') || tagContent(head, 'rights')) || (tagAttrs(head, 'link').find(l => /license/i.test(l.rel || '')) || {}).href || tagContent(head, 'creativeCommons:license') || tagContent(head, 'cc:license') || '';
        const feedLinks = tagAttrs(head, 'link');
        const meta = {
            title: htmlToText(tagContent(head, 'title')).replace(/\s+/g, ' ') || 'Feed',
            link: isAtom ? ((feedLinks.find(l => !l.rel || l.rel === 'alternate') || {}).href || '') : tagContent(head, 'link').trim(),
            description: htmlToText(tagContent(head, 'description') || tagContent(head, 'subtitle')).replace(/\s+/g, ' ').slice(0, 300),
            license: String(license).replace(/\s+/g, ' ').slice(0, 160)
        };
        const items = [];
        let m;
        while ((m = itemRe.exec(src)) && items.length < 200) {
            const it = parseItem(m[1], meta, isAtom);
            if (it.title || it.text) items.push(it);
        }
        if (!items.length) return { ok: false, error: 'El feed no trae notas.' };
        return { ok: true, format: isAtom ? 'atom' : (isRdf ? 'rdf' : 'rss'), title: meta.title, link: meta.link, description: meta.description, license: meta.license, items };
    }

    /** Filtra por texto (título, resumen, categorías), fecha y largo mínimo. */
    function filterItems(items, f = {}) {
        const q = String(f.query || '').trim().toLowerCase();
        const since = f.since ? Date.parse(f.since) : null;
        return (items || []).filter(it => {
            if (q && !(it.title + ' ' + it.summary + ' ' + it.categories.join(' ')).toLowerCase().includes(q)) return false;
            if (since && it.date && Date.parse(it.date) < since) return false;
            if (f.minChars && it.chars < f.minChars) return false;
            if (f.hideSummaryOnly && it.summaryOnly) return false;
            return true;
        });
    }

    /** Une lo leído de varios feeds sin repetir notas (mismo id o mismo enlace) y las ordena de la más nueva a la más vieja. */
    function mergeItems(lists) {
        const seen = new Set();
        const out = [];
        for (const list of lists) for (const it of list || []) {
            const key = it.id || it.link || it.title;
            if (seen.has(key)) continue;
            seen.add(key);
            out.push(it);
        }
        return out.sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0));
    }

    // Un «?» o «!» final es parte del título; solo se quita la puntuación que no cierra una pregunta o exclamación.
    const endPunct = (s) => String(s).replace(/[\s.:;,…]+$/, '');

    /**
     * Arma una antología: el texto que consume el Director de Arte (titular de la edición, bajada, «En este número», y cada nota
     * con su título como intertítulo y una línea de procedencia) y los datos de cada nota para rotular las páginas.
     * Una nota con solo resumen aporta su resumen; el resto, su texto completo (hasta `maxCharsPerItem`).
     */
    function buildAnthology(items, opts = {}) {
        const list = (items || []).filter(Boolean);
        const maxChars = opts.maxCharsPerItem || 3500;
        const sources = [...new Set(list.map(i => i.source).filter(Boolean))];
        const dates = list.map(i => Date.parse(i.date)).filter(Number.isFinite).sort((a, b) => a - b);
        const range = dates.length ? (dates.length > 1 && dateLabel(new Date(dates[0]).toISOString()) !== dateLabel(new Date(dates[dates.length - 1]).toISOString())
            ? `${dateLabel(new Date(dates[0]).toISOString())} – ${dateLabel(new Date(dates[dates.length - 1]).toISOString())}` : dateLabel(new Date(dates[0]).toISOString())) : '';
        const title = opts.title || (sources.length === 1 ? sources[0] : 'Selección de lecturas');
        const deck = [`${list.length} ${list.length === 1 ? 'nota' : 'notas'}`, sources.slice(0, 3).join(', ') + (sources.length > 3 ? ' y otras' : ''), range].filter(Boolean).join(' · ');
        const entries = list.map((it, i) => {
            const body = it.summaryOnly && it.summary ? it.summary : it.text;
            const paras = body.split(/\n{2,}/).map(p => p.replace(/\s+/g, ' ').trim()).filter(Boolean);
            let used = 0;
            const kept = [];
            for (const p of paras) { if (used + p.length > maxChars && kept.length) break; kept.push(p); used += p.length; }
            return { n: i + 1, title: endPunct(it.title) || 'Sin título', source: it.source || '', dateLabel: it.dateLabel || '', author: it.author || '', link: it.link || '', license: it.license || '', summary: it.summary || '', summaryOnly: !!it.summaryOnly, paragraphs: kept };
        });
        const index = 'En este número: ' + entries.map(e => `${e.n} · ${e.title}`).join('; ');
        const blocks = [title, deck, index];
        for (const e of entries) {
            blocks.push(e.title);
            blocks.push([e.source, e.dateLabel, e.author].filter(Boolean).join(' — '));
            e.paragraphs.forEach(p => blocks.push(p));
        }
        const credits = entries.map(e => `${e.title} (${[e.source, e.author, e.dateLabel].filter(Boolean).join(', ')})`).join(' · ');
        return {
            title,
            deck,
            rawText: blocks.filter(Boolean).join('\n\n'),
            anthology: {
                items: entries.map(({ paragraphs, ...rest }) => ({ ...rest, text: paragraphs.join(' ') })),
                credits,
                licenses: [...new Set(list.map(i => i.license).filter(Boolean))].slice(0, 6)
            }
        };
    }

    const WRITE_FORMATS = {
        article: { label: 'artículo de revista', shape: 'Un artículo de 500 a 700 palabras: titular, bajada de una frase, 6 a 9 párrafos cortos, 2 o 3 intertítulos (línea sola, sin punto final).' },
        carousel: { label: 'carrusel de redes', shape: 'Un carrusel de 7 a 9 bloques. Cada bloque es un párrafo separado por una línea en blanco y desarrolla UNA sola idea en menos de 220 caracteres. El primero es el gancho (la pregunta o dato más llamativo); el último invita a seguir o guardar.' },
        zine: { label: 'fanzine', shape: 'Texto muy breve en 9 bloques de 1 a 3 frases cada uno, tono directo y cercano, sin tecnicismos.' }
    };

    /**
     * Prompt para que una IA externa redacte divulgación ORIGINAL a partir de las notas elegidas, en el formato que el
     * Director de Arte sabe leer (titular, bajada, párrafos, «Etiqueta: valor», «citas» — AUTOR). No pide copiar: pide
     * reescribir con otras palabras, usar solo cifras de las fuentes y listar las fuentes al final.
     */
    function buildWritePrompt(items, opts = {}) {
        const list = (items || []).filter(Boolean).slice(0, 12);
        const fmt = WRITE_FORMATS[opts.format] || WRITE_FORMATS.article;
        const topic = String(opts.topic || '').trim();
        const sources = list.map((it, i) => [
            `[${i + 1}] ${it.title}`,
            `    Medio: ${it.source || 'desconocido'}${it.dateLabel ? ' · ' + it.dateLabel : ''}${it.author ? ' · ' + it.author : ''}`,
            it.link ? `    Enlace: ${it.link}` : '',
            it.license ? `    Licencia declarada: ${it.license}` : '    Licencia declarada: ninguna',
            `    Contenido${it.summaryOnly ? ' (solo un resumen)' : ''}: ${String(it.summaryOnly && it.summary ? it.summary : it.text).replace(/\s+/g, ' ').slice(0, opts.maxCharsPerSource || 1500)}`
        ].filter(Boolean).join('\n')).join('\n\n');
        return [
            `Eres divulgador/a ${topic ? 'especializado/a en ' + topic : 'científico/a'}. Escribe un ${fmt.label} ORIGINAL para el público general, basado en las fuentes numeradas de abajo.`,
            '',
            'Forma:',
            fmt.shape,
            '',
            'Reglas:',
            '- Reescribe con tus propias palabras: no copies frases de las fuentes. Una cita textual va entre «comillas» y con su autoría.',
            '- Usa SOLO cifras y datos que aparezcan en las fuentes. Si algo no está, no lo inventes ni lo completes de memoria; si dudas, dilo.',
            '- Si dos fuentes se contradicen, señálalo en lugar de elegir una en silencio.',
            '- Explica lo técnico con una imagen o ejemplo cotidiano. Evita el tono de nota de prensa.',
            '- Texto plano: sin Markdown (nada de **, # ni listas con guiones) y sin emojis.',
            '',
            'Formato de la respuesta (así lo lee el Director de Arte):',
            '- Línea 1: titular. Línea 2: bajada.',
            '- Párrafos separados por una línea en blanco.',
            '- Datos clave, uno por línea, como «Etiqueta: valor» (por ejemplo «Desocupación: 8,3%»), 3 a 5 como máximo.',
            '- Si hay una cita: «texto de la cita» — AUTORÍA.',
            '- Al final, una línea por fuente usada: «Fuente: Medio, título breve».',
            '',
            'FUENTES',
            '',
            sources || '(sin fuentes: escribe solo con conocimiento general y avisa de que no hay fuentes que citar)'
        ].join('\n');
    }

    return { parseFeed, htmlToText, decodeEntities, filterItems, mergeItems, buildAnthology, buildWritePrompt, WRITE_FORMATS, dateLabel };
});
