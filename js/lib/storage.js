// Utilidades puras de almacenamiento y metadatos de proyectos (sin DOM ni IndexedDB).
// Funciona en el navegador y en Node (tests).
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    } else {
        Object.assign(root, api);
    }
})(typeof self !== 'undefined' ? self : globalThis, function () {
    const MAX_PROJECT_NAME_LEN = 80;
    const MAX_THUMB_BYTES = 180 * 1024;
    const THUMB_DATA_RE = /^data:image\/(?:png|jpe?g|webp);base64,[a-z0-9+/=\s]+$/i;

    function makeProjectId(now = Date.now(), rand = Math.random()) {
        const ts = Math.max(0, Math.floor(Number(now) || 0)).toString(36);
        const r = Math.floor(Math.max(0, Math.min(0.999999, Number(rand) || 0)) * 0x100000).toString(36).padStart(4, '0');
        return `proj_${ts}_${r}`;
    }

    function formatBytes(bytes) {
        const n = Math.max(0, Number(bytes) || 0);
        if (n < 1024) return `${Math.round(n)} B`;
        if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`;
        return `${(n / (1024 * 1024)).toFixed(2)} MB`;
    }

    function detectProjectMode(payload) {
        if (!payload || typeof payload !== 'object') return 'Editorial';
        if (payload.zine) return 'Fanzine';
        if (payload.magazine) return 'Revista';
        if (payload.social) return 'Redes';
        if (payload.infographic) return 'Infografía';
        return 'Editorial';
    }

    function cleanSingleLine(str, maxLen) {
        return String(str == null ? '' : str)
            .replace(/\u00ad/g, '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, maxLen);
    }

    function defaultProjectTitle(payload) {
        if (!payload || typeof payload !== 'object') return 'Proyecto sin título';
        const mode = detectProjectMode(payload);
        const mods = payload.modules || {};
        const head = mods.headline && typeof mods.headline.text === 'string' ? cleanSingleLine(mods.headline.text, 56) : '';
        const pub = mods.masthead && typeof mods.masthead.pub === 'string' ? cleanSingleLine(mods.masthead.pub, 40) : '';
        const theme = typeof payload.currentTheme === 'string' ? payload.currentTheme : '';
        if (head) return mode !== 'Editorial' ? `${mode} · ${head}` : head;
        if (pub) return `${mode} · ${pub}`;
        return theme ? `${mode} · ${theme}` : `${mode} sin título`;
    }

    function countProjectPages(payload) {
        if (!payload || typeof payload !== 'object') return 1;
        if (payload.zine) return 9;
        if (payload.magazine && Number.isFinite(payload.magazine.count)) return payload.magazine.count;
        if (payload.social && Number.isFinite(payload.social.count)) return payload.social.count;
        if (payload.infographic) {
            if (payload.infographic.spread) return 2;
            return Number.isFinite(payload.infographic.count) ? payload.infographic.count : 1;
        }
        return payload.viewMode === 'spread' ? 2 : 1;
    }

    function estimatePayloadBytes(payload) {
        try {
            const json = JSON.stringify(payload || {});
            return typeof TextEncoder === 'function'
                ? new TextEncoder().encode(json).length
                : json.length;
        } catch (e) {
            return 0;
        }
    }

    function projectSummary(payload, knownBytes = null) {
        const mode = detectProjectMode(payload);
        const format = (payload && typeof payload.paperFormat === 'string' ? payload.paperFormat : 'a4').toUpperCase();
        const theme = (payload && typeof payload.currentTheme === 'string' ? payload.currentTheme : 'architecture');
        const pages = countProjectPages(payload);
        const bytes = Number.isFinite(knownBytes) && knownBytes >= 0 ? Math.round(knownBytes) : estimatePayloadBytes(payload);
        return { mode, format, theme, pages, bytes };
    }

    function sanitizeProjectRecord(raw) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
        const id = typeof raw.id === 'string' ? raw.id.trim() : '';
        if (!/^[a-zA-Z0-9_-]{4,64}$/.test(id)) return null;
        if (!raw.payload || typeof raw.payload !== 'object' || Array.isArray(raw.payload)) return null;

        const now = Date.now();
        const createdAt = Number.isFinite(raw.createdAt) && raw.createdAt > 0 ? Math.floor(raw.createdAt) : now;
        const updatedAt = Number.isFinite(raw.updatedAt) && raw.updatedAt > 0 ? Math.floor(raw.updatedAt) : createdAt;
        const sum = projectSummary(raw.payload, raw.bytes);
        const name = cleanSingleLine(raw.name, MAX_PROJECT_NAME_LEN) || defaultProjectTitle(raw.payload);
        let thumb = null;
        if (typeof raw.thumb === 'string' && raw.thumb.length <= MAX_THUMB_BYTES && THUMB_DATA_RE.test(raw.thumb.trim())) {
            thumb = raw.thumb.trim();
        }
        return {
            id,
            name,
            createdAt,
            updatedAt,
            mode: sum.mode,
            format: sum.format,
            theme: sum.theme,
            pages: sum.pages,
            bytes: sum.bytes,
            thumb,
            payload: raw.payload
        };
    }

    return {
        MAX_PROJECT_NAME_LEN,
        MAX_THUMB_BYTES,
        makeProjectId,
        formatBytes,
        detectProjectMode,
        defaultProjectTitle,
        projectSummary,
        sanitizeProjectRecord
    };
});
