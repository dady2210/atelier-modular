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
            words.push(secondLast + NBSP + last);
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

    // Capitular como elemento real (un ::first-letter no se serializa al exportar a imagen).
    function dropCapHtml(text) {
        const s = String(text == null ? '' : text);
        if (!s) return '';
        const trimmedStart = s.replace(/^\n+/, '');
        if (!trimmedStart) return '';
        const chars = Array.from(trimmedStart);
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
        dropCapHtml,
        unquote,
        formatExperimentalHeadline
    };
});
