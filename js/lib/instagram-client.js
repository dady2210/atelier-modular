// Lógica pura del cliente de publicación a Instagram (UMD, sin DOM; probado en Node).
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    } else {
        Object.assign(root, api);
    }
})(typeof self !== 'undefined' ? self : globalThis, function () {

    const IG_MAX_CAPTION_CHARS = 2200;
    const IG_MAX_HASHTAGS = 30;
    const IG_MAX_CAROUSEL_ITEMS = 10;
    const IG_MAX_ALT_TEXT_CHARS = 1000;
    const IG_DEFAULT_BRIDGE_URL = 'http://127.0.0.1:3847';
    const LOOPBACK_URL_RE = /^http:\/\/(?:127\.0\.0\.1|localhost)(?::(\d{1,5}))?\/?$/i;

    function normalizeBridgeUrl(raw) {
        const val = String(raw || '').trim();
        if (!val) return IG_DEFAULT_BRIDGE_URL;
        const m = LOOPBACK_URL_RE.exec(val);
        if (!m) {
            throw new Error('La URL del puente debe ser local (http://127.0.0.1:puerto o http://localhost:puerto).');
        }
        if (m[1]) {
            const port = parseInt(m[1], 10);
            if (!Number.isFinite(port) || port < 1 || port > 65535) {
                throw new Error('El puerto del puente local no es válido.');
            }
        }
        return val.replace(/\/+$/, '');
    }

    function resolveInstagramPublishMode(socialKind, slideCount) {
        const count = Number(slideCount) || 1;
        if (socialKind === 'story_single' || socialKind === 'story_series' || socialKind === 'reel') {
            return 'story';
        }
        return count >= 2 ? 'carousel' : 'single';
    }

    function cleanSingleLine(text, maxLen = 140) {
        const out = String(text || '')
            .replace(/\s+/g, ' ')
            .replace(/[­]/g, '')
            .trim();
        if (!out) return '';
        return out.length > maxLen ? out.slice(0, maxLen - 1).trimEnd() + '…' : out;
    }

    function slugHashtag(text) {
        return String(text || '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '')
            .slice(0, 24);
    }

    function fitRectContain(srcW, srcH, dstW, dstH, pad = 0) {
        const sw = Math.max(1, Number(srcW) || 1);
        const sh = Math.max(1, Number(srcH) || 1);
        const availW = Math.max(1, (Number(dstW) || 1080) - pad * 2);
        const availH = Math.max(1, (Number(dstH) || 1350) - pad * 2);
        const scale = Math.min(availW / sw, availH / sh);
        const w = Math.round(sw * scale);
        const h = Math.round(sh * scale);
        return {
            x: Math.round(((Number(dstW) || 1080) - w) / 2),
            y: Math.round(((Number(dstH) || 1350) - h) / 2),
            w,
            h,
            scale
        };
    }

    function buildSuggestedCaption({ slides = [], themeName = '', kind = 'carousel', continuous = false, source = 'social' } = {}) {
        const list = Array.isArray(slides) ? slides : [];
        const firstMods = (list[0] && list[0].modules) || {};
        const lastMods = (list.length > 1 && list[list.length - 1] && list[list.length - 1].modules) || {};

        const headline = cleanSingleLine(firstMods.headline && firstMods.headline.text, 120);
        const deck = cleanSingleLine(firstMods.deck && firstMods.deck.text, 220);
        const cta = cleanSingleLine((lastMods.quote && lastMods.quote.text) || (lastMods.headline && lastMods.headline.text), 140);

        const lines = [];
        if (headline) lines.push(headline);
        if (deck && deck !== headline) {
            lines.push('');
            lines.push(deck);
        }
        if (source === 'infographic' && firstMods.kpiStrip && Array.isArray(firstMods.kpiStrip.items) && firstMods.kpiStrip.items.length) {
            lines.push('');
            lines.push(firstMods.kpiStrip.items.slice(0, 3).map(it => `• ${it.value} — ${it.label}`).join('\n'));
        }
        if (source === 'infographic' && firstMods.colophon && firstMods.colophon.text) {
            const srcLine = cleanSingleLine(firstMods.colophon.text, 180);
            if (srcLine) {
                lines.push('');
                lines.push(`Fuentes: ${srcLine}`);
            }
        }
        if (source === 'zine' && list.length >= 2) {
            lines.push('');
            lines.push(`Fanzine de ${list.length} páginas: deslizá para leerlo completo (Portada → Contraportada).`);
        } else if (kind === 'carousel' && list.length >= 2) {
            lines.push('');
            lines.push(continuous
                ? `Deslizá para recorrer el pliego editorial continuo (${list.length} placas).`
                : `Deslizá para ver las ${list.length} placas.`);
        }
        if (cta && cta !== headline && cta !== deck && source === 'social') {
            lines.push('');
            lines.push(cta);
        }

        const tags = ['#diseñoeditorial', '#tipografia'];
        if (source === 'infographic') tags.push('#infografia', '#datos', '#visualizaciondedatos');
        else if (source === 'zine') tags.push('#fanzine', '#zine', '#publicacionindependiente');
        const themeTag = slugHashtag(themeName);
        if (themeTag) tags.push(`#${themeTag}`);
        if (kind === 'carousel') tags.push('#carrusel');
        tags.push('#ateliermodular');
        const uniqueTags = Array.from(new Set(tags));
        lines.push('');
        lines.push(uniqueTags.join(' '));

        return lines.join('\n').trim().slice(0, IG_MAX_CAPTION_CHARS);
    }

    function buildSlideAltText(slideModules, index, total) {
        const m = slideModules || {};
        const head = cleanSingleLine(m.headline && m.headline.text, 180);
        const deck = cleanSingleLine(m.deck && m.deck.text, 220);
        const quote = cleanSingleLine(m.quote && m.quote.text, 200);
        const prefix = total > 1 ? `Placa ${index + 1} de ${total}` : 'Publicación';
        const parts = [];
        if (head) parts.push(head);
        if (deck && deck !== head) parts.push(deck);
        else if (quote && quote !== head) parts.push(quote);
        const body = parts.length ? parts.join(' — ') : 'Composición editorial de Atelier Modular';
        return `${prefix}: ${body}`.slice(0, IG_MAX_ALT_TEXT_CHARS);
    }

    function countHashtags(caption) {
        const matches = String(caption || '').match(/(?:^|\s)#[a-zA-Z0-9_\u00C0-\u024F]+/g);
        return matches ? matches.length : 0;
    }

    function validateInstagramCaption(caption) {
        const str = String(caption || '');
        const chars = str.length;
        const hashtags = countHashtags(str);
        const errors = [];
        if (chars > IG_MAX_CAPTION_CHARS) {
            errors.push(`Supera el límite de ${IG_MAX_CAPTION_CHARS} caracteres (${chars}).`);
        }
        if (hashtags > IG_MAX_HASHTAGS) {
            errors.push(`Supera el máximo de ${IG_MAX_HASHTAGS} hashtags (${hashtags}).`);
        }
        return {
            ok: errors.length === 0,
            chars,
            remaining: IG_MAX_CAPTION_CHARS - chars,
            hashtags,
            errors
        };
    }

    return {
        IG_MAX_CAPTION_CHARS,
        IG_MAX_HASHTAGS,
        IG_MAX_CAROUSEL_ITEMS,
        IG_MAX_ALT_TEXT_CHARS,
        IG_DEFAULT_BRIDGE_URL,
        normalizeBridgeUrl,
        resolveInstagramPublishMode,
        fitRectContain,
        buildSuggestedCaption,
        buildSlideAltText,
        countHashtags,
        validateInstagramCaption
    };
});
