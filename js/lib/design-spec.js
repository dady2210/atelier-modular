// Especificación estructurada DesignSpec para Automated Art Direction Engine.
// Contrato JSON validado entre el Director de Arte / IA y el motor determinista de Atelier Modular.
// Puro (UMD, sin DOM): se carga en navegador y se prueba directamente en Node.
(function (root, factory) {
    const isNode = typeof module === 'object' && module.exports;
    const api = factory(
        isNode ? require('./text.js') : root,
        isNode ? require('./project.js') : root,
        isNode ? require('./magazine.js') : root,
        isNode ? require('./overprint.js') : root,
        isNode ? require('./fonts.js') : root,
        isNode ? require('./richtext.js') : root
    );
    if (isNode) module.exports = api;
    else Object.assign(root, api);
})(typeof self !== 'undefined' ? self : globalThis, function (textLib, projectLib, magLib, overprintLib, fontsLib, richLib) {
    const safeUrl = (textLib && textLib.safeUrl) || ((v) => (typeof v === 'string' && /^https?:\/\//i.test(v) ? v : ''));
    const normalizeHex = (projectLib && projectLib.normalizeHex) || ((v) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v.trim()) ? v.trim().toLowerCase() : null));
    const sanitizeBlockStyle = projectLib && projectLib.sanitizeBlockStyle;
    const sanitizeTrendFonts = projectLib && projectLib.sanitizeTrendFonts;
    const sanitizeProject = projectLib && projectLib.sanitizeProject;
    const MODULE_KEYS = (projectLib && projectLib.MODULE_KEYS) || ['masthead', 'headline', 'deck', 'heroImg', 'secondaryImg', 'body1', 'quote', 'colophon'];
    const INFOGRAPHIC_MODULE_KEYS = (projectLib && projectLib.INFOGRAPHIC_MODULE_KEYS) || ['kpiStrip', 'chartPrimary', 'chartSecondary', 'dataTimeline'];
    const ALL_MODULE_KEYS = (projectLib && projectLib.ALL_MODULE_KEYS) || [...MODULE_KEYS, ...INFOGRAPHIC_MODULE_KEYS];
    const MODULE_FIELDS = (projectLib && projectLib.MODULE_FIELDS) || {};
    const FONT_PAIRS = (projectLib && projectLib.FONT_PAIRS) || ['highcontrast', 'brutalist_exp', 'hybrid_max', 'classic', 'swiss', 'brutalist', 'avant', 'editorial'];
    const TEXT_ALIGNS = (projectLib && projectLib.TEXT_ALIGNS) || ['left', 'center', 'right', 'justify', 'justify-center', 'justify-right', 'justify-all'];
    const sanitizeRichRuns = richLib && richLib.sanitizeRichRuns;
    const createOverprintItem = overprintLib && overprintLib.createOverprintItem;
    const sanitizeOverprints = overprintLib && overprintLib.sanitizeOverprints;
    const OVERPRINT_KIND_IDS = (overprintLib && overprintLib.OVERPRINT_KIND_IDS) || ['serial', 'barcode', 'qr', 'target', 'arrow', 'tape', 'scrap', 'marker', 'sticker', 'svg'];
    const MAG_MIN = (magLib && magLib.MAGAZINE_MIN_PAGES) || 2;
    const MAG_MAX = (magLib && magLib.MAGAZINE_MAX_PAGES) || 16;
    const normalizeMagCount = (magLib && magLib.normalizeMagazineCount) || ((n) => (Number.isInteger(n) && n >= MAG_MIN && n <= MAG_MAX ? n : 4));

    const DESIGN_SPEC_VERSION = 1;
    const PUBLICATION_MODES = ['editorial', 'magazine', 'zine', 'social', 'infographic'];
    const PAGE_ROLES = ['cover', 'toc', 'opener', 'feature', 'photo_essay', 'data_spread', 'quote_feature', 'manifesto', 'editorial_mix', 'rest', 'closing', 'back', 'single'];
    const DENSITY_LEVELS = ['airy', 'balanced', 'dense', 'monumental'];
    const ELEMENT_TYPES = [...ALL_MODULE_KEYS, 'overprint'];
    const DESIGN_DECORATIVES = ['rules', 'folios', 'registration', 'tape', 'stickers', 'geometric_blocks', 'dropcap_box', 'minimal'];
    const DROP_CAP_STYLE_VALUES = ['auto', 'none', '2line', '3line', 'box', 'leadin'];
    const IMAGE_FILTERS = ['normal', 'bw', 'duotone'];
    const GRID_MATRICES = [[4, 6], [6, 8], [4, 5], [4, 8]];
    const SOCIAL_KINDS = ['carousel', 'story_single', 'story_series', 'reel'];
    const SOCIAL_CONT_STYLES = ['swiss_flow', 'editorial_ribbon', 'diagonal_vanguard', 'typo_bridge'];
    const INFOG_FORMATS = ['poster_a4', 'poster_a3', 'long_vertical', 'ig_feed', 'ig_carousel', 'ig_story'];
    const INFOG_STYLES = ['editorial_swiss', 'isotype_poster', 'data_zine', 'monograph_dark', 'tech_press', 'magazine_atlas'];
    const INFOG_PALETTES = ['editorial_ink', 'okabe_ito', 'diverging_editorial', 'tech_cyan_coral', 'atlas_terracotta'];
    const CHART_TYPES = ['bars', 'lollipop', 'donut', 'waffle', 'isotype', 'slope', 'radial', 'isometric', 'storyboard', 'proportional', 'anatomy', 'treemap', 'sankey', 'pyramid', 'scatter', 'heatmap', 'area', 'geo'];

    const DEFAULT_PAPER_FORMATS = ['a4', 'a3', 'a5', 'letter', 'tabloid', 'square', 'a7', 'a4l', 'a3l', 'ig_portrait', 'ig_story', 'infog_tall', 'infog_wide'];
    const DEFAULT_GRID_FAMILIES = ['modular', 'vandegraaf', 'asymmetric_column', 'constructivist', 'brutalist', 'collage', 'streetwear', 'riot', 'brockmann'];
    const DEFAULT_PAPER_TONES = ['white', 'cream', 'blush', 'sage', 'black', 'navy'];
    const DEFAULT_THEMES = ['architecture', 'art', 'fashion', 'music', 'technology'];

    const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
    const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const round4 = (n) => Math.round(n * 10000) / 10000;
    const cleanStr = (v, max = 200) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max) : '');
    const cleanId = (v, fb = '', max = 64) => {
        if (typeof v !== 'string') return fb;
        const s = v.trim().replace(/[^a-z0-9_.:-]/gi, '').slice(0, max);
        return s || fb;
    };

    function resolveCtx(ctx = {}) {
        return {
            paperFormats: Array.isArray(ctx.paperFormats) && ctx.paperFormats.length ? ctx.paperFormats : DEFAULT_PAPER_FORMATS,
            gridFamilies: Array.isArray(ctx.gridFamilies) && ctx.gridFamilies.length ? ctx.gridFamilies : DEFAULT_GRID_FAMILIES,
            paperTones: Array.isArray(ctx.paperTones) && ctx.paperTones.length ? ctx.paperTones : DEFAULT_PAPER_TONES,
            themes: Array.isArray(ctx.themes) && ctx.themes.length ? ctx.themes : DEFAULT_THEMES
        };
    }

    /**
     * Traduce un rectángulo normalizado { x, y, w, h } en [0..1] a una ranura entera 1-based { c, cs, r, rs }
     * garantizada dentro de la retícula [1..cols, 1..rows].
     */
    function normalizedRectToGridSlot(rect, cols = 4, rows = 6) {
        const C = Math.max(1, Math.round(cols) || 4);
        const R = Math.max(1, Math.round(rows) || 6);
        if (!isObj(rect)) return { c: 1, cs: 1, r: 1, rs: 1 };
        const x = Number.isFinite(rect.x) ? clamp(rect.x, 0, 0.9999) : 0;
        const y = Number.isFinite(rect.y) ? clamp(rect.y, 0, 0.9999) : 0;
        const w = Number.isFinite(rect.w) ? clamp(rect.w, 0.01, 1) : 1 / C;
        const h = Number.isFinite(rect.h) ? clamp(rect.h, 0.01, 1) : 1 / R;
        const c = clamp(Math.floor(x * C) + 1, 1, C);
        const cs = clamp(Math.round(w * C), 1, C - c + 1);
        const r = clamp(Math.floor(y * R) + 1, 1, R);
        const rs = clamp(Math.round(h * R), 1, R - r + 1);
        return { c, cs, r, rs };
    }

    /** Inversa determinista: ranura entera { c, cs, r, rs } → rectángulo normalizado { x, y, w, h }. */
    function gridSlotToNormalizedRect(slot, cols = 4, rows = 6) {
        const C = Math.max(1, Math.round(cols) || 4);
        const R = Math.max(1, Math.round(rows) || 6);
        if (!isObj(slot)) return { x: 0, y: 0, w: 1, h: 1 };
        const c = clamp(Math.round(slot.c) || 1, 1, C);
        const r = clamp(Math.round(slot.r) || 1, 1, R);
        const cs = clamp(Math.round(slot.cs) || 1, 1, C - c + 1);
        const rs = clamp(Math.round(slot.rs) || 1, 1, R - r + 1);
        return {
            x: round4((c - 1) / C),
            y: round4((r - 1) / R),
            w: round4(cs / C),
            h: round4(rs / R)
        };
    }

    function normalizeMatrix(cols, rows, warn) {
        const found = GRID_MATRICES.find(([c, r]) => c === cols && r === rows);
        if (found) return { cols: found[0], rows: found[1] };
        if (cols !== undefined || rows !== undefined) warn('designSystem.cols/rows ajustados a matriz 4×6');
        return { cols: 4, rows: 6 };
    }

    function sanitizeContentForModule(type, rawContent, warn, label) {
        const out = {};
        if (!isObj(rawContent)) return out;
        const allowed = MODULE_FIELDS[type] || [];
        for (const f of allowed) {
            if (!hasOwn(rawContent, f)) continue;
            const v = rawContent[f];
            if (f === 'url') {
                const u = safeUrl(v);
                if (u) out.url = u.slice(0, 12 * 1024 * 1024);
                else if (v) warn(`${label}.content.url descartada: URL no permitida`);
            } else if (f === 'bankId') {
                if (typeof v === 'string' && /^[a-z0-9_-]{1,40}$/.test(v)) out.bankId = v;
                else if (v) warn(`${label}.content.bankId ignorado: identificador inválido`);
            } else if (f === 'chartType') {
                if (CHART_TYPES.includes(v)) out.chartType = v;
                else if (v) warn(`${label}.content.chartType ignorado: tipo no admitido`);
            } else if (typeof v === 'string') {
                out[f] = v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, 20000);
            }
        }
        if ((type === 'heroImg' || type === 'secondaryImg') && isObj(rawContent.credit)) {
            const cr = rawContent.credit;
            const title = cleanStr(cr.title, 140);
            const source = safeUrl(cr.source);
            if (title && source) {
                out.credit = {
                    title,
                    author: cleanStr(cr.author, 100) || 'Wikimedia Commons',
                    license: cleanStr(cr.license, 60) || 'Wikimedia',
                    source
                };
            }
        }
        if (type === 'kpiStrip' && Array.isArray(rawContent.items)) {
            out.items = rawContent.items.slice(0, 4).filter(isObj).map(it => ({
                value: cleanStr(typeof it.value === 'string' ? it.value : String(it.value ?? ''), 24),
                label: cleanStr(it.label, 60),
                delta: cleanStr(it.delta, 24)
            }));
        }
        if ((type === 'chartPrimary' || type === 'chartSecondary') && Array.isArray(rawContent.series)) {
            out.series = rawContent.series.slice(0, 12).filter(isObj).map(s => {
                const row = {
                    label: cleanStr(s.label, 40) || 'Serie',
                    value: (typeof s.value === 'number' && Number.isFinite(s.value) && s.value >= 0) ? s.value : 0
                };
                if (typeof s.value2 === 'number' && Number.isFinite(s.value2) && s.value2 >= 0) row.value2 = s.value2;
                if (s.highlight === true) row.highlight = true;
                return row;
            });
        }
        if ((type === 'chartPrimary' || type === 'chartSecondary') && typeof rawContent.iconId === 'string' && /^[a-z0-9_-]{1,40}$/i.test(rawContent.iconId)) {
            out.iconId = rawContent.iconId;
        }
        if (type === 'dataTimeline' && Array.isArray(rawContent.steps)) {
            out.steps = rawContent.steps.slice(0, 5).filter(isObj).map(st => ({
                marker: cleanStr(st.marker, 16),
                title: cleanStr(st.title, 60),
                detail: cleanStr(st.detail, 140)
            }));
        }
        return out;
    }

    /** Sobresalida de una caja hacia el borde de la hoja (px de diseño, enteros 0..600), solo por los lados en que toca el borde de la retícula. */
    function sanitizeElementOverhang(raw, slot, cols, rows) {
        if (!isObj(raw) || !slot) return null;
        const num = (v) => (Number.isFinite(v) ? clamp(Math.round(v), 0, 600) : 0);
        const out = {};
        if (num(raw.t) && slot.r === 1) out.t = num(raw.t);
        if (num(raw.b) && slot.r + slot.rs - 1 === rows) out.b = num(raw.b);
        if (num(raw.l) && slot.c === 1) out.l = num(raw.l);
        if (num(raw.r) && slot.c + slot.cs - 1 === cols) out.r = num(raw.r);
        return Object.keys(out).length ? out : null;
    }

    function sanitizeSlotDirect(slot, cols, rows) {
        if (!isObj(slot)) return null;
        if (!['c', 'cs', 'r', 'rs'].every(k => Number.isInteger(slot[k]) && slot[k] >= 1)) return null;
        const c = clamp(slot.c, 1, cols);
        const r = clamp(slot.r, 1, rows);
        const cs = clamp(slot.cs, 1, cols - c + 1);
        const rs = clamp(slot.rs, 1, rows - r + 1);
        return { c, cs, r, rs };
    }

    function sanitizeElementSpec(raw, cols, rows, idx, warn, pageLabel) {
        const lbl = `${pageLabel}.elements[${idx}]`;
        if (!isObj(raw)) { warn(`${lbl} ignorado: no es un objeto`); return null; }
        const type = ELEMENT_TYPES.includes(raw.type) ? raw.type : null;
        if (!type) { warn(`${lbl} ignorado: tipo "${String(raw.type || '')}" no admitido`); return null; }

        if (type === 'overprint') {
            // Un spec ya validado trae el elemento resuelto en `overprint`: se usa como base para que validar de nuevo (p. ej. tras
            // aplicar correcciones de calidad) no pierda tamaño, capa, forma ni color. Los campos explícitos de `raw` mandan.
            const base = isObj(raw.overprint) ? raw.overprint : {};
            const pick = (k) => (raw[k] !== undefined ? raw[k] : base[k]);
            const kind = OVERPRINT_KIND_IDS.includes(raw.overprintKind || raw.kind || base.kind) ? (raw.overprintKind || raw.kind || base.kind) : 'serial';
            const px = isObj(raw.position)
                ? (raw.position.x > 1 ? raw.position.x : raw.position.x * 100)
                : (typeof raw.x === 'number' ? raw.x : 50);
            const py = isObj(raw.position)
                ? (raw.position.y > 1 ? raw.position.y : raw.position.y * 100)
                : (typeof raw.y === 'number' ? raw.y : 50);
            // Primitivas geométricas: pueden ir en cualquier punto del lienzo y llevan caja (size normalizado 0..1 o w/h en %).
            const freeKind = ['rule', 'shape', 'band', 'folio'].includes(kind);
            const pct = (v) => (typeof v === 'number' && Number.isFinite(v) ? (v <= 1 ? v * 100 : v) : undefined);
            const boxW = isObj(raw.size) ? pct(raw.size.w) : (raw.w !== undefined ? pct(raw.w) : (typeof base.w === 'number' ? base.w : undefined));
            const boxH = isObj(raw.size) ? pct(raw.size.h) : (raw.h !== undefined ? pct(raw.h) : (typeof base.h === 'number' ? base.h : undefined));
            const item = createOverprintItem
                ? createOverprintItem(kind, {
                    id: cleanId(raw.id, `ov_${idx}`, 32),
                    x: Number.isFinite(px) ? clamp(px, freeKind ? 0 : 4, freeKind ? 100 : 96) : 50,
                    y: Number.isFinite(py) ? clamp(py, freeKind ? 0 : 4, freeKind ? 100 : 96) : 50,
                    w: boxW,
                    h: boxH,
                    layer: pick('layer'),
                    shape: pick('shape'),
                    outline: pick('outline') === true,
                    scale: typeof pick('scale') === 'number' && Number.isFinite(pick('scale')) ? clamp(pick('scale'), 0.4, 2.5) : undefined,
                    rot: typeof pick('rot') === 'number' && Number.isFinite(pick('rot')) ? clamp(pick('rot'), -180, 180) : undefined,
                    text: typeof pick('text') === 'string' ? pick('text') : undefined,
                    url: (typeof pick('url') === 'string' && /^https?:\/\//i.test(pick('url').trim())) ? pick('url').trim() : undefined,
                    color: typeof pick('color') === 'string' ? (normalizeHex(pick('color')) || undefined) : undefined,
                    opacity: typeof pick('opacity') === 'number' && Number.isFinite(pick('opacity')) ? clamp(pick('opacity'), 0.15, 1) : undefined,
                    iconId: pick('iconId'),
                    customSvg: pick('customSvg')
                })
                : { id: cleanId(raw.id, `ov_${idx}`, 32), kind, x: clamp(px || 50, 4, 96), y: clamp(py || 50, 4, 96), scale: 1, rot: 0, text: '', url: '', color: null, opacity: 0.96 };
            return {
                id: item.id,
                type: 'overprint',
                overprintKind: item.kind,
                overprint: item,
                position: { x: round4(item.x / 100), y: round4(item.y / 100) },
                priority: Number.isInteger(raw.priority) ? clamp(raw.priority, 1, 10) : 5
            };
        }

        // Elemento modular editorial o infográfico
        let slot = null;
        let normalizedRect = null;
        if (isObj(raw.slot)) {
            slot = sanitizeSlotDirect(raw.slot, cols, rows);
            if (!slot) warn(`${lbl}.slot ajustado a 1×1`);
        }
        if (!slot && isObj(raw.rect)) {
            slot = normalizedRectToGridSlot(raw.rect, cols, rows);
            normalizedRect = gridSlotToNormalizedRect(slot, cols, rows);
        }
        if (!slot && isObj(raw.position) && isObj(raw.size)) {
            slot = normalizedRectToGridSlot({
                x: raw.position.x,
                y: raw.position.y,
                w: raw.size.w,
                h: raw.size.h
            }, cols, rows);
            normalizedRect = gridSlotToNormalizedRect(slot, cols, rows);
        }
        if (!normalizedRect && slot) normalizedRect = gridSlotToNormalizedRect(slot, cols, rows);

        const content = sanitizeContentForModule(type, raw.content, warn, lbl);
        const elem = {
            id: cleanId(raw.id, `${type}_${idx}`, 48),
            type,
            content,
            priority: Number.isInteger(raw.priority) ? clamp(raw.priority, 1, 10) : 5,
            locked: raw.locked === true
        };
        if (slot) elem.slot = slot;
        if (normalizedRect) elem.rect = normalizedRect;
        const over = slot ? sanitizeElementOverhang(raw.overhang, slot, cols, rows) : null;
        if (over) elem.overhang = over;

        if (isObj(raw.style) && sanitizeBlockStyle) {
            const st = sanitizeBlockStyle(raw.style, warn, `${lbl}.style`);
            if (Object.keys(st).length) elem.style = st;
        }
        if (isObj(raw.fieldStyles) && sanitizeBlockStyle) {
            const fsOut = {};
            const allowedFields = MODULE_FIELDS[type] || [];
            for (const f of allowedFields) {
                if (!isObj(raw.fieldStyles[f])) continue;
                const fst = sanitizeBlockStyle(raw.fieldStyles[f], warn, `${lbl}.fieldStyles.${f}`);
                if (Object.keys(fst).length) fsOut[f] = fst;
            }
            if (Object.keys(fsOut).length) elem.fieldStyles = fsOut;
        }
        if (isObj(raw.rich) && sanitizeRichRuns) {
            const richOut = {};
            const allowedFields = MODULE_FIELDS[type] || [];
            for (const f of allowedFields) {
                if (!Array.isArray(raw.rich[f])) continue;
                const maxLen = typeof content[f] === 'string' ? content[f].length : 20000;
                const runs = sanitizeRichRuns(raw.rich[f], maxLen, warn, `${lbl}.rich.${f}`);
                if (runs.length) richOut[f] = runs;
            }
            if (Object.keys(richOut).length) elem.rich = richOut;
        }
        if ((type === 'heroImg' || type === 'secondaryImg') && isObj(raw.crop)) {
            const cx = typeof raw.crop.x === 'number' && Number.isFinite(raw.crop.x) ? clamp(raw.crop.x, 0, 100) : 50;
            const cy = typeof raw.crop.y === 'number' && Number.isFinite(raw.crop.y) ? clamp(raw.crop.y, 0, 100) : 50;
            const cz = typeof raw.crop.zoom === 'number' && Number.isFinite(raw.crop.zoom) ? clamp(raw.crop.zoom, 1, 3) : 1;
            elem.crop = { x: Math.round(cx), y: Math.round(cy), zoom: Math.round(cz * 100) / 100 };
        }
        return elem;
    }

    function normalizePageCountForMode(mode, requested, infogFormat) {
        const n = Number.isInteger(requested) ? requested : 1;
        if (mode === 'zine') return 9;
        if (mode === 'magazine') return clamp(n, MAG_MIN, MAG_MAX);
        if (mode === 'social') return clamp(n, 1, 10);
        if (mode === 'infographic') {
            if (infogFormat === 'ig_carousel') return clamp(n, 3, 10);
            if (infogFormat === 'ig_feed' || infogFormat === 'ig_story') return 1;
            return clamp(n, 1, 2);
        }
        return clamp(n, 1, 2);
    }

    /**
     * Valida y normaliza un DesignSpec completo (`document`, `designSystem`, `pages[]`).
     * Nunca lanza excepciones ni muta el objeto recibido.
     * Devuelve { ok, spec, errors, warnings }.
     */
    function validateDesignSpec(raw, ctx = {}) {
        const errors = [];
        const warnings = [];
        const warn = (m) => warnings.push(m);
        const rctx = resolveCtx(ctx);

        if (!isObj(raw)) {
            return { ok: false, spec: null, errors: ['DesignSpec debe ser un objeto JSON'], warnings };
        }
        if (!isObj(raw.document) && !Array.isArray(raw.pages)) {
            return { ok: false, spec: null, errors: ['DesignSpec requiere al menos "document" o "pages"'], warnings };
        }

        const rawDoc = isObj(raw.document) ? raw.document : {};
        const rawSys = isObj(raw.designSystem) ? raw.designSystem : {};
        const rawPages = Array.isArray(raw.pages) ? raw.pages : [];

        // 1. DocumentSpec
        const mode = PUBLICATION_MODES.includes(rawDoc.mode) ? rawDoc.mode : 'editorial';
        if (hasOwn(rawDoc, 'mode') && rawDoc.mode !== mode) warn(`document.mode "${rawDoc.mode}" ajustado a "editorial"`);

        const infogFormat = INFOG_FORMATS.includes(rawDoc.infographicFormat) ? rawDoc.infographicFormat : 'poster_a4';
        const socialKind = SOCIAL_KINDS.includes(rawDoc.socialKind) ? rawDoc.socialKind : 'carousel';
        const requestedCount = Number.isInteger(rawDoc.pageCount) ? rawDoc.pageCount : Math.max(1, rawPages.length || (mode === 'magazine' ? 4 : (mode === 'zine' ? 9 : 1)));
        const pageCount = normalizePageCountForMode(mode, requestedCount, infogFormat);
        if (hasOwn(rawDoc, 'pageCount') && rawDoc.pageCount !== pageCount) {
            warn(`document.pageCount ajustado a ${pageCount} para el modo "${mode}"`);
        }

        const defaultPaperFmt = mode === 'social'
            ? (socialKind === 'carousel' ? 'ig_portrait' : 'ig_story')
            : (mode === 'zine' ? 'a7' : (mode === 'infographic' && infogFormat.startsWith('ig_') ? (infogFormat === 'ig_story' ? 'ig_story' : 'ig_portrait') : 'a4'));
        const paperFormat = rctx.paperFormats.includes(rawDoc.paperFormat) ? rawDoc.paperFormat : defaultPaperFmt;
        if (hasOwn(rawDoc, 'paperFormat') && rawDoc.paperFormat !== paperFormat) warn(`document.paperFormat ajustado a "${paperFormat}"`);

        const theme = rctx.themes.includes(rawDoc.theme) ? rawDoc.theme : (rctx.themes[0] || 'architecture');
        const documentSpec = {
            id: cleanId(rawDoc.id, 'spec_' + (Date.now().toString(36)), 64),
            title: cleanStr(rawDoc.title, 120) || 'Publicación editorial',
            conceptId: cleanId(rawDoc.conceptId, 'custom', 64),
            conceptName: cleanStr(rawDoc.conceptName, 80) || 'Dirección personalizada',
            conceptSummary: cleanStr(rawDoc.conceptSummary, 280),
            mode,
            paperFormat,
            pageCount,
            theme,
            objective: cleanStr(rawDoc.objective, 160),
            audience: cleanStr(rawDoc.audience, 120),
            narrative: cleanStr(rawDoc.narrative, 280),
            referenceIds: Array.isArray(rawDoc.referenceIds)
                ? rawDoc.referenceIds.slice(0, 24).map(id => cleanId(id, '', 64)).filter(Boolean)
                : [],
            generatedAt: (typeof rawDoc.generatedAt === 'number' && Number.isFinite(rawDoc.generatedAt) && rawDoc.generatedAt >= 0) ? Math.floor(rawDoc.generatedAt) : 0
        };
        if (mode === 'social') {
            documentSpec.socialKind = socialKind;
            documentSpec.continuous = typeof rawDoc.continuous === 'boolean' ? rawDoc.continuous : (socialKind === 'carousel' || socialKind === 'story_series');
            documentSpec.continuityStyle = SOCIAL_CONT_STYLES.includes(rawDoc.continuityStyle) ? rawDoc.continuityStyle : 'swiss_flow';
            // Coreografía de fotos puente (Fase 5): solo claves bridge-N con valores acotados; lo demás se descarta.
            if (isObj(rawDoc.bridgeOverrides)) {
                const bo = {};
                Object.keys(rawDoc.bridgeOverrides).slice(0, 12).forEach(key => {
                    if (!/^bridge-[0-8]$/.test(key) || !isObj(rawDoc.bridgeOverrides[key])) return;
                    const v = rawDoc.bridgeOverrides[key];
                    if (v.hidden === true) { bo[key] = { hidden: true }; return; }
                    const int = (x, lo, hi, d) => (Number.isInteger(x) ? clamp(x, lo, hi) : d);
                    const r = int(v.r, 1, 6, 4);
                    bo[key] = { r, rs: int(v.rs, 1, 7 - r, Math.min(3, 7 - r)), leftCols: int(v.leftCols, 1, 4, 2), rightCols: int(v.rightCols, 1, 4, 2), hidden: false };
                });
                if (Object.keys(bo).length) documentSpec.bridgeOverrides = bo;
            }
        }
        if (mode === 'infographic') {
            documentSpec.infographicFormat = infogFormat;
            documentSpec.infographicStyle = INFOG_STYLES.includes(rawDoc.infographicStyle) ? rawDoc.infographicStyle : 'editorial_swiss';
            documentSpec.dataPalette = INFOG_PALETTES.includes(rawDoc.dataPalette) ? rawDoc.dataPalette : 'editorial_ink';
            documentSpec.orientation = (!infogFormat.startsWith('ig_') && rawDoc.orientation === 'landscape') ? 'landscape' : 'portrait';
        }

        // 2. DesignSystem
        const matrix = normalizeMatrix(rawSys.cols, rawSys.rows, warn);
        const gridFamily = rctx.gridFamilies.includes(rawSys.gridFamily) ? rawSys.gridFamily : 'modular';
        if (hasOwn(rawSys, 'gridFamily') && rawSys.gridFamily !== gridFamily) warn(`designSystem.gridFamily ajustado a "${gridFamily}"`);
        const fontPair = FONT_PAIRS.includes(rawSys.fontPair) ? rawSys.fontPair : 'highcontrast';
        if (hasOwn(rawSys, 'fontPair') && rawSys.fontPair !== fontPair) warn(`designSystem.fontPair ajustado a "${fontPair}"`);
        const paperTheme = rctx.paperTones.includes(rawSys.paperTheme) ? rawSys.paperTheme : 'white';
        const customPaperBg = rawSys.customPaperBg ? normalizeHex(rawSys.customPaperBg) : null;
        if (rawSys.customPaperBg && !customPaperBg) warn('designSystem.customPaperBg ignorado: color inválido');
        const accentColor = (rawSys.accentColor && normalizeHex(rawSys.accentColor)) || '#f59e0b';
        if (rawSys.accentColor && !normalizeHex(rawSys.accentColor)) warn('designSystem.accentColor ajustado a #f59e0b');
        const bodyAlign = TEXT_ALIGNS.includes(rawSys.bodyAlign) ? rawSys.bodyAlign : 'left';
        const dropCapStyle = DROP_CAP_STYLE_VALUES.includes(rawSys.dropCapStyle) ? rawSys.dropCapStyle : 'auto';
        const imageFilter = IMAGE_FILTERS.includes(rawSys.imageFilter) ? rawSys.imageFilter : 'normal';
        const trendFonts = sanitizeTrendFonts ? sanitizeTrendFonts(rawSys.trendFonts, warn) : null;
        const density = DENSITY_LEVELS.includes(rawSys.density) ? rawSys.density : 'balanced';
        const decoratives = Array.isArray(rawSys.decoratives)
            ? [...new Set(rawSys.decoratives.filter(d => DESIGN_DECORATIVES.includes(d)))]
            : ['rules', 'folios'];

        const designSystem = {
            gridFamily,
            cols: matrix.cols,
            rows: matrix.rows,
            gap: Number.isInteger(rawSys.gap) ? clamp(rawSys.gap, 0, 24) : 10,
            margin: Number.isInteger(rawSys.margin) ? clamp(rawSys.margin, 8, 44) : 22,
            baselineStep: Number.isInteger(rawSys.baselineStep) ? clamp(rawSys.baselineStep, 8, 32) : 18,
            showBaselineSubgrid: typeof rawSys.showBaselineSubgrid === 'boolean' ? rawSys.showBaselineSubgrid : true,
            snapToBaseline: typeof rawSys.snapToBaseline === 'boolean' ? rawSys.snapToBaseline : true,
            paperTheme,
            customPaperBg,
            accentColor,
            accentName: cleanStr(rawSys.accentName, 40) || 'Acento Editorial',
            imageFilter,
            fontPair,
            trendFonts,
            tracking: (typeof rawSys.tracking === 'number' && Number.isFinite(rawSys.tracking)) ? clamp(rawSys.tracking, -0.08, 0.15) : 0,
            leading: (typeof rawSys.leading === 'number' && Number.isFinite(rawSys.leading)) ? clamp(rawSys.leading, 0.8, 2.2) : 1.38,
            wordSpacing: (typeof rawSys.wordSpacing === 'number' && Number.isFinite(rawSys.wordSpacing)) ? clamp(rawSys.wordSpacing, -0.06, 0.15) : 0,
            bodyAlign,
            hyphens: typeof rawSys.hyphens === 'boolean' ? rawSys.hyphens : true,
            balance: typeof rawSys.balance === 'boolean' ? rawSys.balance : true,
            dropCap: typeof rawSys.dropCap === 'boolean' ? rawSys.dropCap : dropCapStyle !== 'none',
            dropCapStyle,
            density,
            decoratives
        };

        // 3. PageSpec[] + ElementSpec[]
        const pages = [];
        for (let i = 0; i < pageCount; i++) {
            const rp = isObj(rawPages[i]) ? rawPages[i] : {};
            const defaultRole = i === 0 ? 'cover' : (i === pageCount - 1 && pageCount > 1 ? 'back' : 'feature');
            const role = PAGE_ROLES.includes(rp.role) ? rp.role : defaultRole;
            if (hasOwn(rp, 'role') && rp.role !== role) warn(`pages[${i}].role ajustado a "${role}"`);
            const pageDensity = DENSITY_LEVELS.includes(rp.density) ? rp.density : designSystem.density;
            const elems = [];
            if (Array.isArray(rp.elements)) {
                rp.elements.slice(0, 40).forEach((re, ei) => {
                    const cleanEl = sanitizeElementSpec(re, designSystem.cols, designSystem.rows, ei, warn, `pages[${i}]`);
                    if (cleanEl) elems.push(cleanEl);
                });
            }
            const pageSpec = {
                number: i + 1,
                role,
                title: cleanStr(rp.title, 80) || `Página ${i + 1}`,
                density: pageDensity,
                templateIndex: Number.isInteger(rp.templateIndex) ? clamp(rp.templateIndex, 0, 50) : (i % 5),
                mirrorHorizontal: typeof rp.mirrorHorizontal === 'boolean' ? rp.mirrorHorizontal : (i % 2 === 1),
                gridFamily: rctx.gridFamilies.includes(rp.gridFamily) ? rp.gridFamily : undefined,
                continuityNote: cleanStr(rp.continuityNote, 180),
                elements: elems
            };
            if (!pageSpec.gridFamily) delete pageSpec.gridFamily;
            pages.push(pageSpec);
        }

        if (!pages.length) {
            errors.push('DesignSpec no contiene páginas válidas');
            return { ok: false, spec: null, errors, warnings };
        }

        const spec = {
            version: DESIGN_SPEC_VERSION,
            document: documentSpec,
            designSystem,
            pages
        };
        return { ok: true, spec, errors, warnings };
    }

    function compilePageSpecToAtelierPage(pageSpec, designSystem) {
        const modules = {};
        const currentSlots = {};
        const overprints = [];
        for (const el of pageSpec.elements) {
            if (el.type === 'overprint') {
                if (overprints.length < 24 && el.overprint) overprints.push(Object.assign({}, el.overprint));
                continue;
            }
            const mod = Object.assign({ id: el.type, locked: !!el.locked }, el.content);
            if (el.style) mod.style = Object.assign({}, el.style);
            if (el.fieldStyles) mod.fieldStyles = JSON.parse(JSON.stringify(el.fieldStyles));
            if (el.rich) mod.rich = JSON.parse(JSON.stringify(el.rich));
            if (el.crop) mod.crop = Object.assign({}, el.crop);
            if (el.overhang) mod.overhang = Object.assign({}, el.overhang);
            modules[el.type] = mod;
            if (el.slot) currentSlots[el.type] = { c: el.slot.c, cs: el.slot.cs, r: el.slot.r, rs: el.slot.rs };
        }
        return {
            currentTemplateIndex: clamp(pageSpec.templateIndex || 0, 0, 50),
            mirrorHorizontal: !!pageSpec.mirrorHorizontal,
            modules,
            currentSlots,
            overprints
        };
    }

    function buildArtDirectionMeta(spec) {
        return {
            version: spec.version,
            specId: spec.document.id,
            conceptId: spec.document.conceptId,
            conceptName: spec.document.conceptName,
            conceptSummary: spec.document.conceptSummary,
            mode: spec.document.mode,
            pageCount: spec.document.pageCount,
            narrative: spec.document.narrative,
            pageRoles: spec.pages.map(p => p.role),
            referenceIds: spec.document.referenceIds.slice(0, 24),
            generatedAt: spec.document.generatedAt || 0
        };
    }

    /**
     * Compila deterministamente un DesignSpec validado en un payload nativo de Atelier Modular,
     * y lo re-valida con `sanitizeProject()` para garantizar compatibilidad total.
     */
    function compileDesignSpecToProjectPatch(rawSpec, ctx = {}) {
        const rctx = resolveCtx(ctx);
        const val = validateDesignSpec(rawSpec, rctx);
        if (!val.ok) {
            return { ok: false, payload: null, spec: null, errors: val.errors, warnings: val.warnings };
        }
        const spec = val.spec;
        const doc = spec.document;
        const sys = spec.designSystem;
        const compiled = spec.pages.map(p => compilePageSpecToAtelierPage(p, sys));

        const payload = {
            cols: sys.cols,
            rows: sys.rows,
            gap: sys.gap,
            margin: sys.margin,
            baselineStep: sys.baselineStep,
            showBaselineSubgrid: sys.showBaselineSubgrid,
            snapToBaseline: sys.snapToBaseline,
            paperTheme: sys.paperTheme,
            customPaperBg: sys.customPaperBg,
            accentColor: sys.accentColor,
            accentName: sys.accentName,
            imageFilter: sys.imageFilter,
            fontPair: sys.fontPair,
            trendFonts: sys.trendFonts ? JSON.parse(JSON.stringify(sys.trendFonts)) : null,
            tracking: sys.tracking,
            leading: sys.leading,
            wordSpacing: sys.wordSpacing,
            bodyAlign: sys.bodyAlign,
            hyphens: sys.hyphens,
            balance: sys.balance,
            dropCap: sys.dropCap,
            dropCapStyle: sys.dropCapStyle,
            paperFormat: doc.paperFormat,
            gridFamily: sys.gridFamily,
            currentTheme: doc.theme,
            zine: null,
            magazine: null,
            social: null,
            infographic: null,
            artDirection: buildArtDirectionMeta(spec)
        };

        const applyRootPage = (p) => {
            payload.currentTemplateIndex = p.currentTemplateIndex;
            payload.mirrorHorizontal = p.mirrorHorizontal;
            payload.modules = p.modules;
            payload.currentSlots = p.currentSlots;
            payload.overprints = p.overprints;
        };

        if (doc.mode === 'magazine') {
            const count = normalizeMagCount(doc.pageCount);
            payload.viewMode = 'single';
            applyRootPage(compiled[0]);
            if (compiled[1]) payload.left = compiled[1];
            payload.magazine = {
                count,
                spread: 0,
                saved: { viewMode: 'single', pageRight: compiled[0], pageLeft: compiled[1] || compiled[0] },
                pages: compiled.slice(0, count).map((p, i) => (i === 0 ? null : p))
            };
        } else if (doc.mode === 'zine') {
            payload.viewMode = 'single';
            applyRootPage(compiled[0]);
            payload.zine = {
                cur: 0,
                saved: {
                    paperFormat: doc.paperFormat,
                    baselineStep: sys.baselineStep,
                    margin: sys.margin,
                    gap: sys.gap,
                    cols: sys.cols,
                    rows: sys.rows,
                    viewMode: 'single',
                    pageRight: compiled[0]
                },
                panels: compiled.slice(0, 9).map((p, i) => (i === 0 ? null : p))
            };
        } else if (doc.mode === 'social') {
            const kind = doc.socialKind || 'carousel';
            const count = kind === 'story_single' ? 1 : clamp(doc.pageCount, 1, 10);
            payload.viewMode = 'single';
            applyRootPage(compiled[0]);
            payload.social = {
                kind,
                count,
                cur: 0,
                continuous: !!doc.continuous,
                continuityStyle: doc.continuityStyle || 'swiss_flow',
                showSafeZones: true,
                respectSafeZones: true,
                bridgeOverrides: isObj(doc.bridgeOverrides) ? JSON.parse(JSON.stringify(doc.bridgeOverrides)) : {},
                saved: {
                    paperFormat: doc.paperFormat,
                    baselineStep: sys.baselineStep,
                    margin: sys.margin,
                    gap: sys.gap,
                    cols: sys.cols,
                    rows: sys.rows,
                    viewMode: 'single',
                    pageRight: compiled[0]
                },
                slides: compiled.slice(0, count).map((p, i) => (i === 0 ? null : p))
            };
        } else if (doc.mode === 'infographic') {
            const fmt = doc.infographicFormat || 'poster_a4';
            const isIg = fmt.startsWith('ig_');
            const spread = !isIg && compiled.length === 2;
            const count = fmt === 'ig_carousel' ? clamp(compiled.length, 3, 10) : 1;
            payload.viewMode = spread ? 'spread' : 'single';
            if (spread) {
                payload.left = compiled[0];
                applyRootPage(compiled[1]);
            } else {
                applyRootPage(compiled[0]);
            }
            payload.infographic = {
                format: fmt,
                orientation: isIg ? 'portrait' : (doc.orientation || 'portrait'),
                spread,
                style: doc.infographicStyle || 'editorial_swiss',
                dataPalette: doc.dataPalette || 'editorial_ink',
                count,
                cur: 0,
                showSafeZones: true,
                saved: {
                    paperFormat: doc.paperFormat,
                    baselineStep: sys.baselineStep,
                    margin: sys.margin,
                    gap: sys.gap,
                    cols: sys.cols,
                    rows: sys.rows,
                    viewMode: spread ? 'spread' : 'single',
                    pageRight: spread ? compiled[1] : compiled[0]
                },
                slides: count === 1 ? [null] : compiled.slice(0, count).map((p, i) => (i === 0 ? null : p))
            };
        } else if (compiled.length >= 2) {
            payload.viewMode = 'spread';
            payload.left = compiled[0];
            applyRootPage(compiled[1]);
        } else {
            payload.viewMode = 'single';
            applyRootPage(compiled[0]);
        }

        const warnings = val.warnings.slice();
        if (sanitizeProject) {
            const checked = sanitizeProject(payload, rctx);
            if (!checked.ok) {
                return { ok: false, payload: null, spec, errors: checked.warnings, warnings };
            }
            if (checked.warnings.length) warnings.push(...checked.warnings);
            return { ok: true, payload: checked.state, spec, errors: [], warnings };
        }
        return { ok: true, payload, spec, errors: [], warnings };
    }

    function pageRecordToElements(record, cols, rows) {
        const elems = [];
        const mods = (record && isObj(record.modules)) ? record.modules : {};
        const slots = (record && isObj(record.currentSlots)) ? record.currentSlots : {};
        const keys = [...new Set([...Object.keys(slots), ...Object.keys(mods)])];
        keys.forEach((key, idx) => {
            if (!ALL_MODULE_KEYS.includes(key)) return;
            const mod = isObj(mods[key]) ? mods[key] : {};
            const slot = slots[key];
            if (!slot && !Object.keys(mod).length) return;
            const content = {};
            (MODULE_FIELDS[key] || []).forEach(f => { if (hasOwn(mod, f)) content[f] = mod[f]; });
            if (key === 'kpiStrip' && Array.isArray(mod.items)) content.items = mod.items;
            if ((key === 'chartPrimary' || key === 'chartSecondary') && Array.isArray(mod.series)) content.series = mod.series;
            if ((key === 'chartPrimary' || key === 'chartSecondary') && mod.iconId) content.iconId = mod.iconId;
            if (key === 'dataTimeline' && Array.isArray(mod.steps)) content.steps = mod.steps;
            if ((key === 'heroImg' || key === 'secondaryImg') && isObj(mod.credit)) content.credit = mod.credit;
            const el = { id: `${key}_${idx}`, type: key, content, locked: mod.locked === true };
            if (slot) {
                el.slot = { c: slot.c, cs: slot.cs, r: slot.r, rs: slot.rs };
                el.rect = gridSlotToNormalizedRect(slot, cols, rows);
            }
            if (isObj(mod.style) && Object.keys(mod.style).length) el.style = mod.style;
            if (isObj(mod.fieldStyles) && Object.keys(mod.fieldStyles).length) el.fieldStyles = mod.fieldStyles;
            if (isObj(mod.rich) && Object.keys(mod.rich).length) el.rich = mod.rich;
            if (isObj(mod.crop)) el.crop = mod.crop;
            if (isObj(mod.overhang) && slot) { const ov = sanitizeElementOverhang(mod.overhang, slot, cols, rows); if (ov) el.overhang = ov; }
            elems.push(el);
        });
        if (record && Array.isArray(record.overprints)) {
            record.overprints.forEach((ov, idx) => {
                if (!isObj(ov)) return;
                elems.push({
                    id: ov.id || `ov_${idx}`,
                    type: 'overprint',
                    overprintKind: ov.kind,
                    x: ov.x,
                    y: ov.y,
                    scale: ov.scale,
                    rot: ov.rot,
                    text: ov.text,
                    url: ov.url,
                    color: ov.color,
                    opacity: ov.opacity,
                    iconId: ov.iconId,
                    customSvg: ov.customSvg
                });
            });
        }
        return elems;
    }

    /** Conversor inverso: extrae un DesignSpec validado desde un estado/payload existente de Atelier Modular. */
    function extractDesignSpecFromState(doc, opts = {}) {
        const src = isObj(doc) ? doc : {};
        const cols = Number.isInteger(src.cols) ? src.cols : 4;
        const rows = Number.isInteger(src.rows) ? src.rows : 6;
        const meta = isObj(src.artDirection) ? src.artDirection : {};
        const rootRec = {
            currentTemplateIndex: src.currentTemplateIndex || 0,
            mirrorHorizontal: !!src.mirrorHorizontal,
            modules: src.modules || {},
            currentSlots: src.currentSlots || {},
            overprints: src.overprints || []
        };

        let mode = 'editorial';
        let rawPages = [];
        const extraDoc = {};

        if (isObj(src.magazine)) {
            mode = 'magazine';
            const count = normalizeMagCount(src.magazine.count);
            for (let i = 0; i < count; i++) {
                const rec = (i === 0 && !src.magazine.pages[0]) ? rootRec : (src.magazine.pages[i] || rootRec);
                const role = (meta.pageRoles && meta.pageRoles[i]) || (i === 0 ? 'cover' : (i === count - 1 ? 'back' : 'feature'));
                rawPages.push({ number: i + 1, role, templateIndex: rec.currentTemplateIndex || 0, mirrorHorizontal: !!rec.mirrorHorizontal, elements: pageRecordToElements(rec, cols, rows) });
            }
        } else if (isObj(src.zine)) {
            mode = 'zine';
            for (let i = 0; i < 9; i++) {
                const rec = (i === (src.zine.cur || 0)) ? rootRec : ((src.zine.panels && src.zine.panels[i]) || rootRec);
                rawPages.push({ number: i + 1, role: i === 0 ? 'cover' : (i === 7 ? 'back' : (i === 8 ? 'manifesto' : 'feature')), templateIndex: rec.currentTemplateIndex || 0, mirrorHorizontal: !!rec.mirrorHorizontal, elements: pageRecordToElements(rec, cols, rows) });
            }
        } else if (isObj(src.social)) {
            mode = 'social';
            extraDoc.socialKind = src.social.kind || 'carousel';
            extraDoc.continuous = !!src.social.continuous;
            extraDoc.continuityStyle = src.social.continuityStyle || 'swiss_flow';
            const count = clamp(src.social.count || 1, 1, 10);
            for (let i = 0; i < count; i++) {
                const rec = (i === (src.social.cur || 0)) ? rootRec : ((src.social.slides && src.social.slides[i]) || rootRec);
                rawPages.push({ number: i + 1, role: i === 0 ? 'cover' : (i === count - 1 ? 'closing' : 'feature'), templateIndex: rec.currentTemplateIndex || 0, mirrorHorizontal: !!rec.mirrorHorizontal, elements: pageRecordToElements(rec, cols, rows) });
            }
        } else if (isObj(src.infographic)) {
            mode = 'infographic';
            extraDoc.infographicFormat = src.infographic.format || 'poster_a4';
            extraDoc.infographicStyle = src.infographic.style || 'editorial_swiss';
            extraDoc.dataPalette = src.infographic.dataPalette || 'editorial_ink';
            extraDoc.orientation = src.infographic.orientation || 'portrait';
            if (src.infographic.spread && isObj(src.left)) {
                rawPages.push({ number: 1, role: 'data_spread', templateIndex: src.left.currentTemplateIndex || 0, mirrorHorizontal: !!src.left.mirrorHorizontal, elements: pageRecordToElements(src.left, cols, rows) });
                rawPages.push({ number: 2, role: 'data_spread', templateIndex: rootRec.currentTemplateIndex || 0, mirrorHorizontal: !!rootRec.mirrorHorizontal, elements: pageRecordToElements(rootRec, cols, rows) });
            } else {
                const count = src.infographic.format === 'ig_carousel' ? clamp(src.infographic.count || 5, 3, 10) : 1;
                for (let i = 0; i < count; i++) {
                    const rec = (i === (src.infographic.cur || 0)) ? rootRec : ((src.infographic.slides && src.infographic.slides[i]) || rootRec);
                    rawPages.push({ number: i + 1, role: 'data_spread', templateIndex: rec.currentTemplateIndex || 0, mirrorHorizontal: !!rec.mirrorHorizontal, elements: pageRecordToElements(rec, cols, rows) });
                }
            }
        } else if (src.viewMode === 'spread' && isObj(src.left)) {
            rawPages.push({ number: 1, role: (meta.pageRoles && meta.pageRoles[0]) || 'opener', templateIndex: src.left.currentTemplateIndex || 0, mirrorHorizontal: !!src.left.mirrorHorizontal, elements: pageRecordToElements(src.left, cols, rows) });
            rawPages.push({ number: 2, role: (meta.pageRoles && meta.pageRoles[1]) || 'feature', templateIndex: rootRec.currentTemplateIndex || 0, mirrorHorizontal: !!rootRec.mirrorHorizontal, elements: pageRecordToElements(rootRec, cols, rows) });
        } else {
            rawPages.push({ number: 1, role: (meta.pageRoles && meta.pageRoles[0]) || 'cover', templateIndex: rootRec.currentTemplateIndex || 0, mirrorHorizontal: !!rootRec.mirrorHorizontal, elements: pageRecordToElements(rootRec, cols, rows) });
        }

        const raw = {
            version: DESIGN_SPEC_VERSION,
            document: Object.assign({
                id: meta.specId || 'extracted',
                title: (rootRec.modules.masthead && rootRec.modules.masthead.pub) || 'Publicación editorial',
                conceptId: meta.conceptId || 'atelier',
                conceptName: meta.conceptName || 'Atelier Modular',
                conceptSummary: meta.conceptSummary || '',
                mode,
                paperFormat: src.paperFormat || 'a4',
                pageCount: rawPages.length,
                theme: src.currentTheme || 'architecture',
                narrative: meta.narrative || '',
                referenceIds: meta.referenceIds || [],
                generatedAt: meta.generatedAt || 0
            }, extraDoc),
            designSystem: {
                gridFamily: src.gridFamily || 'modular',
                cols,
                rows,
                gap: src.gap,
                margin: src.margin,
                baselineStep: src.baselineStep,
                showBaselineSubgrid: src.showBaselineSubgrid,
                snapToBaseline: src.snapToBaseline,
                paperTheme: src.paperTheme || 'white',
                customPaperBg: src.customPaperBg || null,
                accentColor: src.accentColor || '#f59e0b',
                accentName: src.accentName || 'Acento',
                imageFilter: src.imageFilter || 'normal',
                fontPair: src.fontPair || 'highcontrast',
                trendFonts: src.trendFonts || null,
                tracking: src.tracking,
                leading: src.leading,
                wordSpacing: src.wordSpacing,
                bodyAlign: src.bodyAlign || 'left',
                hyphens: src.hyphens,
                balance: src.balance,
                dropCap: src.dropCap,
                dropCapStyle: src.dropCapStyle || 'auto'
            },
            pages: rawPages
        };
        return validateDesignSpec(raw, opts.ctx || {}).spec;
    }

    return {
        DESIGN_SPEC_VERSION,
        PUBLICATION_MODES,
        PAGE_ROLES,
        DENSITY_LEVELS,
        ELEMENT_TYPES,
        DESIGN_DECORATIVES,
        normalizedRectToGridSlot,
        gridSlotToNormalizedRect,
        validateDesignSpec,
        compileDesignSpecToProjectPatch,
        extractDesignSpecFromState
    };
});
