// Lógica pura de búsqueda de fotografías editoriales en Wikipedia / Wikimedia Commons y reparto en módulos.
// Sin DOM ni red; se prueba directamente con Node en /tests.
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    } else {
        Object.assign(root, api);
    }
})(typeof self !== 'undefined' ? self : globalThis, function () {

    const PHOTO_EXT_RE = /\.(jpe?g|png|webp)$/i;
    const NON_PHOTO_RE = /(?:^|[_\s./-])(icon|icons|logo|logos|flag|flags|symbol|commons|wiki|wikipedia|wikimedia|edit|crystal|ambox|padlock|signature|autograph|firma|locator|map|mapa|coat[_\s-]of[_\s-]arms|escudo|bandera|diagram|chart|graph|question[_\s-]book|nuvola|gtk-|gnome-|fairuse|sound|audio|speaker|video|play|arrow|star|rating|blank|placeholder)(?:[_\s./-]|$)/i;

    function normalizeFold(s) {
        return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    }

    function normalizeFileTitle(title) {
        return String(title || '')
            .trim()
            .replace(/^(?:Archivo|File):/i, 'File:')
            .replace(/_/g, ' ');
    }

    function isCandidatePhotoTitle(title) {
        const clean = normalizeFileTitle(title).replace(/^File:/i, '');
        if (!clean || !PHOTO_EXT_RE.test(clean)) return false;
        return !NON_PHOTO_RE.test(clean);
    }

    /** Extrae títulos candidatos (primero la imagen principal y luego el resto) de una respuesta query de Wikipedia. */
    function extractWikiCandidates(wikiJson) {
        const pagesObj = wikiJson && wikiJson.query && wikiJson.query.pages;
        if (!pagesObj) return { leads: [], rest: [] };
        const pages = Object.values(pagesObj).sort((a, b) => (a.index || 999) - (b.index || 999));
        const leads = [];
        const rest = [];
        for (const p of pages) {
            if (p.pageimage) {
                const lead = normalizeFileTitle('File:' + p.pageimage);
                if (isCandidatePhotoTitle(lead)) leads.push(lead);
            }
            for (const im of (p.images || [])) {
                const t = normalizeFileTitle(im && im.title);
                if (isCandidatePhotoTitle(t)) rest.push(t);
            }
        }
        return { leads, rest };
    }

    /** Deduplica y ordena títulos priorizando la foto principal del artículo y coincidencias con la búsqueda. */
    function rankCandidateTitles(query, leads = [], rest = [], limit = 18) {
        const tokens = normalizeFold(query).split(/[^a-z0-9]+/).filter(w => w.length > 2);
        const leadSet = new Set();
        const unique = new Map();
        const add = (raw, isLead) => {
            const norm = normalizeFileTitle(raw);
            if (!isCandidatePhotoTitle(norm)) return;
            const key = norm.toLowerCase();
            if (isLead) leadSet.add(key);
            if (!unique.has(key)) unique.set(key, norm);
        };
        leads.forEach(t => add(t, true));
        rest.forEach(t => add(t, false));

        const score = (norm, idx) => {
            const key = norm.toLowerCase();
            const fold = normalizeFold(norm);
            let s = leadSet.has(key) ? 100 : 0;
            for (const tok of tokens) {
                if (fold.includes(tok)) s += 20;
            }
            if (/\.jpe?g$/i.test(norm)) s += 5;
            // Desempate determinista conservando el orden de aparición original.
            return s * 1000 - idx;
        };

        return Array.from(unique.values())
            .map((norm, idx) => ({ norm, s: score(norm, idx) }))
            .sort((a, b) => b.s - a.s)
            .slice(0, Math.max(1, limit))
            .map(x => x.norm);
    }

    function stripHtmlText(html) {
        return String(html || '')
            .replace(/<[^>]*>/g, ' ')
            .replace(/&amp;/gi, '&')
            .replace(/&quot;/gi, '"')
            .replace(/&#39;/gi, "'")
            .replace(/&lt;/gi, '<')
            .replace(/&gt;/gi, '>')
            .replace(/\s+/g, ' ')
            .trim();
    }

    function cleanPhotoTitle(title) {
        return normalizeFileTitle(title)
            .replace(/^File:/i, '')
            .replace(/\.(?:jpe?g|png|webp)$/i, '')
            .replace(/\s*\(\d+\)\s*$/, '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 80);
    }

    /** Filtra respuestas imageinfo (resolución mínima, formato raster, proporción válida) conservando el orden pedido. */
    function parseCommonsImageInfo(infoJson, orderedTitles = []) {
        const pages = Object.values((infoJson && infoJson.query && infoJson.query.pages) || {});
        const byKey = new Map();
        const allValid = [];

        for (const p of pages) {
            const ii = p && p.imageinfo && p.imageinfo[0];
            if (!ii || !/^image\/(?:jpeg|png|webp)$/i.test(ii.mime || '')) continue;
            if (!(ii.width >= 450 && ii.height >= 350)) continue;
            const ar = ii.width / ii.height;
            if (ar < 0.3 || ar > 3.2) continue;

            const ext = ii.extmetadata || {};
            const author = stripHtmlText(ext.Artist && ext.Artist.value).slice(0, 90) || 'Wikimedia Commons';
            const license = stripHtmlText(ext.LicenseShortName && ext.LicenseShortName.value).slice(0, 60) || 'Wikimedia';
            const norm = normalizeFileTitle(p.title);
            const title = cleanPhotoTitle(norm) || 'Fotografía';
            const source = ii.descriptionurl || ('https://commons.wikimedia.org/wiki/' + encodeURIComponent(norm.replace(/ /g, '_')));
            const url = ii.thumburl || ii.url;
            if (!url) continue;

            const item = {
                id: 'wiki-' + encodeURIComponent(norm.replace(/ /g, '_')),
                title,
                url,
                thumb: ii.thumburl || ii.url,
                w: ii.width,
                h: ii.height,
                author,
                license,
                source
            };
            byKey.set(norm.toLowerCase(), item);
            allValid.push(item);
        }

        if (!orderedTitles.length) return allValid;
        const ordered = [];
        const seen = new Set();
        for (const raw of orderedTitles) {
            const key = normalizeFileTitle(raw).toLowerCase();
            const item = byKey.get(key);
            if (item && !seen.has(key)) {
                seen.add(key);
                ordered.push(item);
            }
        }
        return ordered;
    }

    /** Asigna una lista de fotos a los módulos objetivo sin repetir hasta agotar las disponibles. */
    function distributePhotosToSlots(photos, targets) {
        if (!Array.isArray(photos) || !photos.length || !Array.isArray(targets) || !targets.length) return [];
        return targets.map((t, i) => ({
            page: t.page,
            key: t.key,
            photo: photos[i % photos.length]
        }));
    }

    return {
        normalizeFileTitle,
        isCandidatePhotoTitle,
        extractWikiCandidates,
        rankCandidateTitles,
        stripHtmlText,
        cleanPhotoTitle,
        parseCommonsImageInfo,
        distributePhotosToSlots
    };
});
