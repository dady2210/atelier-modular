// Utilidades de texto puras (sin DOM ni estado global): escape HTML, silabeo español,
// control de huérfanas y formato de titulares. Funciona en el navegador y en Node (tests).
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    } else {
        Object.assign(root, api);
    }
})(typeof self !== 'undefined' ? self : globalThis, function () {
    const SHY = '­';
    const NBSP = ' ';

    const MAX_GLUED_TAIL = 24; // caracteres máximos del bloque inseparable al final de una línea

    const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

    function escapeHtml(value) {
        return String(value == null ? '' : value).replace(/[&<>"']/g, ch => HTML_ESCAPES[ch]);
    }

    // Solo se admiten URLs http(s), blob: y data:image/* en base64. Todo lo demás (javascript:, etc.) se descarta.
    const SAFE_URL_RE = /^(https?:\/\/[^\s"'<>]+|blob:[^\s"'<>]+|data:image\/(?:png|jpe?g|gif|webp|avif|bmp);base64,[a-z0-9+/=\s]+)$/i;

    function safeUrl(url) {
        if (typeof url !== 'string') return '';
        const trimmed = url.trim();
        return SAFE_URL_RE.test(trimmed) ? trimmed : '';
    }

    function attrUrl(url) {
        return escapeHtml(safeUrl(url));
    }

    // Texto "limpio" para guardar en el estado: sin guiones blandos, sin espacios duros, espacios colapsados.
    function normalizeText(raw) {
        return String(raw == null ? '' : raw)
            .replace(/­/g, '')
            .replace(/ /g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
    }

    // Texto editable multilínea: limpia SHY/NBSP, conserva saltos de línea (máx. 1 línea en blanco consecutiva).
    function normalizeEditableText(raw) {
        return String(raw == null ? '' : raw)
            .replace(/­/g, '')
            .replace(/ /g, ' ')
            .replace(/\r\n?/g, '\n')
            .split('\n')
            .map(line => line.replace(/[ \t]+/g, ' ').trim())
            .join('\n')
            .replace(/\n{3,}/g, '\n\n')
            .replace(/^\n+|\n+$/g, '');
    }

    const LETTER = 'a-zA-ZáéíóúüñÁÉÍÓÚÜÑ';
    const WORD_RE = new RegExp(`^([^${LETTER}]*)([${LETTER}]+)([^${LETTER}]*)$`);
    const INDIVISIBLE_PAIRS = ['bl', 'br', 'cl', 'cr', 'dr', 'fl', 'fr', 'gl', 'gr', 'pl', 'pr', 'tr', 'ch', 'll', 'rr'];

    function syllabifySpanishWord(word) {
        const raw = word.replace(/­/g, '');
        const match = raw.match(WORD_RE);
        if (!match) return raw;

        const prefix = match[1];
        const core = match[2];
        const suffix = match[3];

        if (core.length < 6 || core === core.toUpperCase()) return raw;

        const isVowel = (ch) => /[aeiouáéíóúüAEIOUÁÉÍÓÚÜ]/.test(ch);
        const isIndivisiblePair = (c1, c2) => INDIVISIBLE_PAIRS.includes((c1 + c2).toLowerCase());

        const breakPositions = [];
        for (let i = 1; i < core.length; i++) {
            if (i < 2 || (core.length - i) < 2) continue;
            const prev = core[i - 1], curr = core[i], next = core[i + 1] || '', prev2 = core[i - 2] || '';
            if (/[qgQG]/.test(prev) && /[uU]/.test(curr) && /[eEiIéíÉÍ]/.test(next)) continue;

            if (isVowel(prev) && !isVowel(curr) && isVowel(next)) {
                breakPositions.push(i);
            } else if (!isVowel(prev) && !isVowel(curr) && isVowel(prev2) && isVowel(next)) {
                if (isIndivisiblePair(prev, curr)) {
                    if (i - 1 >= 2) breakPositions.push(i - 1);
                } else {
                    breakPositions.push(i);
                }
            }
        }

        if (breakPositions.length === 0) return raw;
        const uniqueBreaks = [...new Set(breakPositions)].sort((a, b) => a - b);
        let result = '', lastIdx = 0;
        for (const bIdx of uniqueBreaks) {
            if (bIdx - lastIdx >= 2) {
                result += core.slice(lastIdx, bIdx) + SHY;
                lastIdx = bIdx;
            }
        }
        result += core.slice(lastIdx);
        return prefix + result + suffix;
    }

    function applySpanishSyllabification(text, enabled = true) {
        if (!enabled) return text.replace(/­/g, '');
        return text
            .split(' ')
            .map(token => token.includes(NBSP)
                ? token.split(NBSP).map(sub => syllabifySpanishWord(sub)).join(NBSP)
                : syllabifySpanishWord(token))
            .join(' ');
    }

    // \b no reconoce letras acentuadas; se usa un lookbehind Unicode.
    const BIND_WORDS_RE = /(?<![\p{L}\p{N}])(de|la|el|en|y|e|o|u|a|un|una|los|las|del|al|por|con|sin|que|su|sus|mi|tu|se|no|ni|es|son|fue|N\.º|FIG\.|VOL\.|PÁG\.)\s+/giu;

    function preventOrphansLine(rawLine, isHeading, balance, hyphens) {
        const finish = (t) => (isHeading ? t : applySpanishSyllabification(t, hyphens));
        let clean = normalizeText(rawLine);
        if (!clean || !balance) return finish(clean);

        clean = clean.replace(BIND_WORDS_RE, '$1' + NBSP);
        const words = clean.split(' ');
        if (words.length >= 3) {
            const last = words.pop(), secondLast = words.pop();
            // Dos palabras pegadas ya evitan la huérfana; si ya son largas por pegarse a artículos («que cuesta la reconstrucción»),
            // encadenarlas crea un bloque que no cabe en cajas estrechas y se sale por el lado.
            words.push(secondLast.length + last.length > MAX_GLUED_TAIL ? secondLast : secondLast + NBSP + last);
            if (secondLast.length + last.length > MAX_GLUED_TAIL) words.push(last);
            clean = words.join(' ');
        } else if (words.length === 2) {
            clean = words[0] + NBSP + words[1];
        }
        return finish(clean);
    }

    function preventOrphans(rawText, isHeading = false, opts = {}) {
        if (!rawText) return '';
        const balance = opts.balance !== false;
        const hyphens = opts.hyphens !== false;
        const s = String(rawText);
        if (s.includes('\n')) {
            const multi = normalizeEditableText(s);
            if (!multi) return '';
            return multi.split('\n').map(line => (line ? preventOrphansLine(line, isHeading, balance, hyphens) : '')).join('\n');
        }
        return preventOrphansLine(s, isHeading, balance, hyphens);
    }

    // Quita comillas angulares/rectas envolventes para que una plantilla pueda añadir las suyas sin duplicarlas.
    function unquote(text) {
        return String(text == null ? '' : text).trim().replace(/^[«"“]+s*/, '').replace(/s*[»"”]+$/, '');
    }

    const DROP_CAP_STYLES = ['auto', 'none', '2line', '3line', 'box', 'leadin'];
    const DROP_CAP_LABELS = {
        auto: 'Automático (según estilo)',
        none: 'Sin capitular',
        '2line': 'Capitular 2 líneas',
        '3line': 'Capitular 3 líneas',
        box: 'Capitular en caja (acento)',
        leadin: 'Versalitas de arranque'
    };

    /**
     * Decide el tratamiento de arranque de párrafo según la regla editorial de cada estilo/retícula/modo.
     * Devuelve { effective: 'none'|'2line'|'3line'|'box'|'leadin', reason: string }.
     */
    function resolveDropCapStyle({
        dropCap = true,
        dropCapStyle = 'auto',
        fontPair = 'highcontrast',
        gridFamily = 'modular',
        paperFormat = 'a4',
        mode = 'editorial'
    } = {}) {
        if (!dropCap || dropCapStyle === 'none') {
            return { effective: 'none', reason: 'Desactivada manualmente' };
        }
        if (dropCapStyle === '2line' || dropCapStyle === '3line' || dropCapStyle === 'box' || dropCapStyle === 'leadin') {
            return { effective: dropCapStyle, reason: 'Selección manual' };
        }
        // Modo automático ('auto'): criterio editorial según formato, retícula y tendencia tipográfica.
        if (mode === 'social') return { effective: 'none', reason: 'Redes sociales (texto breve)' };
        if (mode === 'infographic') return { effective: 'none', reason: 'Infografía (bloques de datos)' };
        if (mode === 'zine' || paperFormat === 'a7') return { effective: 'none', reason: 'Formato compacto A7 / fanzine' };
        if (['riot', 'brutalist', 'constructivist', 'streetwear', 'collage', 'brockmann'].includes(gridFamily)) {
            return { effective: 'none', reason: 'Retícula vanguardista / estructural' };
        }
        if (gridFamily === 'vandegraaf') return { effective: '3line', reason: 'Canónica Medieval · 3 líneas' };
        if (gridFamily === 'asymmetric_column') {
            return fontPair === 'swiss'
                ? { effective: 'leadin', reason: 'Marginalia suiza · versalitas' }
                : { effective: '2line', reason: 'Marginalia editorial · 2 líneas' };
        }
        if (['classic', 'editorial', 'avant'].includes(fontPair)) {
            return { effective: '2line', reason: 'Estilo editorial clásico · 2 líneas' };
        }
        if (fontPair === 'swiss') return { effective: 'none', reason: 'Estilo Suizo · sin capitular' };
        return { effective: 'none', reason: 'Estilo contemporáneo / experimental' };
    }

    /**
     * Calcula el índice final del arranque de 1–3 palabras (sin contar SHY en el largo visible),
     * cortando antes de salto de línea, en <= 26 caracteres visibles (mín. 1 palabra) o tras [.!?:;…].
     */
    function findLeadInEnd(text) {
        const s = String(text == null ? '' : text);
        const nl = s.indexOf('\n');
        const line = nl >= 0 ? s.slice(0, nl) : s;
        if (!line) return 0;
        const re = /[^\s\u00a0]+/g;
        let words = 0;
        let lastEnd = 0;
        let match;
        while ((match = re.exec(line)) && words < 3) {
            const end = match.index + match[0].length;
            const visLen = line.slice(0, end).replace(/\u00ad/g, '').length;
            if (words >= 1 && visLen > 26) break;
            lastEnd = end;
            words++;
            if (/[.!?:;…]$/.test(match[0])) break;
        }
        return lastEnd;
    }

    // Capitular o arranque como elementos reales (un ::first-letter no se serializa al exportar a imagen).
    function dropCapHtml(text, style = null) {
        const s = String(text == null ? '' : text);
        if (style === 'none' || style === false) return escapeHtml(s);
        if (!s) return '';
        const trimmedStart = s.replace(/^\n+/, '');
        if (!trimmedStart) return '';
        if (style === 'leadin') {
            const end = findLeadInEnd(trimmedStart);
            if (!end) return escapeHtml(trimmedStart);
            return `<span class="ed-leadin-words">${escapeHtml(trimmedStart.slice(0, end))}</span>${escapeHtml(trimmedStart.slice(end))}`;
        }
        const chars = Array.from(trimmedStart);
        if (style === '2line' || style === '3line' || style === 'box') {
            return `<span class="ed-dropcap-char ed-dc-${style}">${escapeHtml(chars[0])}</span>${escapeHtml(chars.slice(1).join(''))}`;
        }
        return `<span class="ed-dropcap-char">${escapeHtml(chars[0])}</span>${escapeHtml(chars.slice(1).join(''))}`;
    }

    // Transformador de titulares para estilos híbridos. Devuelve HTML con todo el texto escapado.
    function formatExperimentalHeadline(rawText, styleMode, opts = {}) {
        const cleanText = preventOrphans(rawText, true, opts);
        const edition = Number.isFinite(opts.edition) ? opts.edition : 1;
        const totalTokens = cleanText.split(/[\s\n]+/).filter(Boolean).length;
        const formatLine = (line, startIdx) => {
            if (!line) return '';
            const tokens = line.split(' ');
            if (styleMode === 'highcontrast') {
                return tokens.map((token, i) => {
                    const idx = startIdx + i;
                    const t = escapeHtml(token);
                    if (idx % 2 === 1 || token.length > 7) {
                        return `<span class="hybrid-italic-accent font-normal lowercase">${t}</span>`;
                    }
                    return `<span class="hybrid-block-accent">${t}</span>`;
                }).join(' ');
            }
            if (styleMode === 'brutalist_exp') {
                return tokens.map(token => {
                    if (token.length >= 5) {
                        const mid = Math.floor(token.length / 2);
                        const part1 = escapeHtml(token.slice(0, mid));
                        const part2 = escapeHtml(token.slice(mid));
                        return `<span class="font-brutalist font-extrabold uppercase tracking-tighter">${part1}<span class="brutalist-char-mix">${part2}</span></span>`;
                    }
                    return `<span class="font-heavyblock uppercase">${escapeHtml(token)}</span>`;
                }).join(' ');
            }
            if (styleMode === 'hybrid_max') {
                return tokens.map((token, i) => {
                    const idx = startIdx + i;
                    const t = escapeHtml(token);
                    if (idx === 0 && totalTokens > 1) {
                        return `<span class="font-heavyblock uppercase tracking-tight">${t}</span> <span class="maximalist-pill">ED.0${edition}</span>`;
                    }
                    if (idx % 2 === 1) {
                        return `<span class="hybrid-italic-accent underline decoration-amber-500/70 decoration-1 underline-offset-4">${t}</span>`;
                    }
                    return `<span class="font-grotesk font-bold uppercase tracking-tighter">${t}</span>`;
                }).join(' ');
            }
            return escapeHtml(line);
        };

        if (cleanText.includes('\n')) {
            let offset = 0;
            return cleanText.split('\n').map(line => {
                const out = formatLine(line, offset);
                if (line) offset += line.split(' ').length;
                return out;
            }).join('\n');
        }
        return formatLine(cleanText, 0);
    }

    return {
        escapeHtml,
        esc: escapeHtml,
        safeUrl,
        attrUrl,
        normalizeText,
        normalizeEditableText,
        syllabifySpanishWord,
        applySpanishSyllabification,
        preventOrphans,
        DROP_CAP_STYLES,
        DROP_CAP_LABELS,
        resolveDropCapStyle,
        findLeadInEnd,
        dropCapHtml,
        unquote,
        formatExperimentalHeadline
    };
});
