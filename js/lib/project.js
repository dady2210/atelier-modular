// Lógica pura del proyecto: validación de JSON importado/guardado, historial (deshacer/rehacer)
// y selección de textos por temática. Sin DOM; se prueba con Node.
(function (root, factory) {
    const isNode = typeof module === 'object' && module.exports;
    const api = factory(
        isNode ? require('./text.js') : root,
        isNode ? require('./svg-library.js') : root,
        isNode ? require('./fonts.js') : root,
        isNode ? require('./richtext.js') : root
    );
    if (isNode) {
        module.exports = api;
    } else {
        Object.assign(root, api);
    }
})(typeof self !== 'undefined' ? self : globalThis, function (textLib, svgLib, fontsLib, richLib) {
    const { safeUrl } = textLib;
    const sanitizeSvgMarkup = svgLib && svgLib.sanitizeSvgMarkup;
    const isValidFontFamilyName = fontsLib && fontsLib.isValidFontFamilyName;
    const normalizeFontFamilyName = fontsLib && fontsLib.normalizeFontFamilyName;
    const OFFLINE_FALLBACK_KEYS = (fontsLib && Array.isArray(fontsLib.OFFLINE_FALLBACK_KEYS)) ? fontsLib.OFFLINE_FALLBACK_KEYS : [];
    const sanitizeRichRuns = richLib && richLib.sanitizeRichRuns;

    const MODULE_KEYS = ['masthead', 'headline', 'deck', 'heroImg', 'secondaryImg', 'body1', 'quote', 'colophon'];
    const INFOGRAPHIC_MODULE_KEYS = ['kpiStrip', 'chartPrimary', 'chartSecondary', 'dataTimeline'];
    const ALL_MODULE_KEYS = [...MODULE_KEYS, ...INFOGRAPHIC_MODULE_KEYS];
    const INFOGRAPHIC_CHART_IDS = ['bars', 'lollipop', 'donut', 'waffle', 'isotype', 'slope', 'radial', 'isometric', 'storyboard', 'proportional', 'anatomy', 'treemap', 'sankey', 'pyramid', 'scatter', 'heatmap', 'area', 'geo'];
    const INFOGRAPHIC_FORMAT_LIST = ['poster_a4', 'poster_a3', 'long_vertical', 'ig_feed', 'ig_carousel', 'ig_story'];
    const INFOGRAPHIC_STYLE_LIST = ['editorial_swiss', 'isotype_poster', 'data_zine', 'monograph_dark', 'tech_press', 'magazine_atlas'];
    const INFOGRAPHIC_PALETTE_LIST = ['editorial_ink', 'okabe_ito', 'diverging_editorial', 'tech_cyan_coral', 'atlas_terracotta'];

    // Campos de texto permitidos por módulo.
    const MODULE_FIELDS = {
        masthead: ['pub', 'issue', 'date', 'meta'],
        headline: ['text'],
        deck: ['kicker', 'text'],
        heroImg: ['url', 'caption', 'bankId'],
        secondaryImg: ['url', 'caption', 'bankId'],
        body1: ['text'],
        quote: ['text', 'author'],
        colophon: ['title', 'text'],
        kpiStrip: ['title'],
        chartPrimary: ['chartType', 'title', 'subtitle', 'unit', 'note'],
        chartSecondary: ['chartType', 'title', 'subtitle', 'unit', 'note'],
        dataTimeline: ['title']
    };

    const FONT_PAIRS = ['highcontrast', 'brutalist_exp', 'hybrid_max', 'classic', 'swiss', 'brutalist', 'avant', 'editorial'];
    const DROP_CAP_STYLE_VALUES = ['auto', 'none', '2line', '3line', 'box', 'leadin'];
    const PHOTO_TEXT_SHIELDS = ['frosted', 'scrim', 'gradient', 'highlight', 'knockout', 'none'];
    const BLOCK_BACKDROPS = ['auto', ...PHOTO_TEXT_SHIELDS];
    const MAX_IMAGE_DATA_LENGTH = 4 * 1024 * 1024;
    const SAFE_FREE_IMAGE_RE = /^(?:https?:\/\/|blob:|data:image\/(?:png|jpeg|jpg|webp|gif);base64,[a-z0-9+/=]+$)/i;
    const GRID_MATRICES = [[4, 6], [6, 8], [4, 5], [4, 8]]; // las dos últimas son de la familia Müller-Brockmann
    const MAX_TEXT_LENGTH = 20000;
    const MAX_URL_LENGTH = 12 * 1024 * 1024;

    const BOOLEAN_KEYS = [
        'showGridGuides', 'lockModeActive', 'hyphens', 'balance', 'dropCap',
        'showBaselineGrid', 'showRulers', 'showBaselineSubgrid', 'snapToBaseline'
    ];

    // [min, max, entero?]
    const NUMBER_RANGES = {
        gap: [0, 24, true],
        margin: [8, 44, true],
        tracking: [-0.08, 0.15, false],
        leading: [0.8, 2.2, false],
        wordSpacing: [-0.06, 0.15, false],
        baselineStep: [8, 32, true]
    };

    const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
    const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

    function normalizeHex(value) {
        if (typeof value !== 'string') return null;
        const m = value.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
        if (!m) return null;
        let hex = m[1].toLowerCase();
        if (hex.length === 3) hex = hex.split('').map(c => c + c).join('');
        return '#' + hex;
    }

    // Tipografías asignables a un bloque (deben coincidir con BLOCK_FONT_CHOICES de js/data/layouts.js; hay una prueba).
    const BLOCK_FONTS = ['inter', 'space grotesk', 'oswald', 'anton', 'syne', 'playfair display', 'merriweather', 'cormorant garamond', 'cinzel', 'jetbrains mono'];
    const TEXT_ALIGNS = ['left', 'center', 'right', 'justify', 'justify-center', 'justify-right', 'justify-all'];
    const TEXT_WEIGHTS = [300, 400, 500, 600, 700, 800, 900];
    const TEXT_TRANSFORMS = ['none', 'uppercase', 'lowercase', 'capitalize'];

    /**
     * Ajustes propios de un bloque que sustituyen a los del documento: tipografía, tamaño, interlineado, peso, cursiva,
     * subrayado, tachado, mayúsculas, espaciado, alineación, silabeo, equilibrado y colores/relleno/radio/borde.
     * Solo se conservan los campos válidos; devuelve null si no queda ninguno.
     */
    function sanitizeBlockStyle(input, warn) {
        if (!isPlainObject(input)) { warn('style ignorado: no es un objeto'); return null; }
        const out = {};
        const num = (key, min, max, roundInt = false, step = null) => {
            if (!hasOwn(input, key)) return;
            const v = input[key];
            if (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max && (!roundInt || Number.isInteger(v))) {
                if (roundInt) out[key] = v;
                else if (step) out[key] = Math.round(v / step) * step;
                else out[key] = Math.round(v * 1000) / 1000;
            } else {
                warn('style.' + key + ' ignorado: valor fuera de rango');
            }
        };
        num('tracking', -0.08, 0.15);
        num('wordSpacing', -0.06, 0.15);
        num('pad', 0, 24, true);
        num('radius', 0, 16, true);
        num('size', 6, 96, false, 0.5);
        num('lineHeight', 0.8, 2.2, false, 0.01);
        num('columnGap', 6, 32, true);
        num('backdropOpacity', 0.15, 0.98, false, 0.01);
        num('backdropBlur', 0, 20, true);
        if (hasOwn(input, 'columns')) {
            if (typeof input.columns === 'number' && Number.isInteger(input.columns) && [1, 2, 3].includes(input.columns)) out.columns = input.columns;
            else warn('style.columns ignorado: debe ser 1, 2 o 3');
        }
        if (hasOwn(input, 'backdrop')) {
            if (BLOCK_BACKDROPS.includes(input.backdrop)) out.backdrop = input.backdrop;
            else warn('style.backdrop ignorado: valor no permitido');
        }
        if (hasOwn(input, 'weight')) {
            if (typeof input.weight === 'number' && Number.isInteger(input.weight) && TEXT_WEIGHTS.includes(input.weight)) out.weight = input.weight;
            else warn('style.weight ignorado: peso no admitido');
        }
        if (hasOwn(input, 'transform')) {
            if (TEXT_TRANSFORMS.includes(input.transform)) out.transform = input.transform;
            else warn('style.transform ignorado: valor no permitido');
        }
        if (hasOwn(input, 'font')) {
            if (BLOCK_FONTS.includes(input.font)) out.font = input.font;
            else warn('style.font ignorado: tipografía no admitida');
        }
        if (hasOwn(input, 'fontFamily')) {
            const cleanFam = normalizeFontFamilyName ? normalizeFontFamilyName(input.fontFamily) : null;
            if (cleanFam) out.fontFamily = cleanFam;
            else warn('style.fontFamily ignorado: nombre de fuente no válido');
        }
        if (hasOwn(input, 'fontSource')) {
            if (['builtin', 'google', 'system'].includes(input.fontSource)) out.fontSource = input.fontSource;
            else warn('style.fontSource ignorado: origen no admitido');
        }
        if (hasOwn(input, 'fontFallback')) {
            if (OFFLINE_FALLBACK_KEYS.includes(input.fontFallback)) out.fontFallback = input.fontFallback;
            else warn('style.fontFallback ignorado: respaldo no admitido');
        }
        if (hasOwn(input, 'align')) {
            if (TEXT_ALIGNS.includes(input.align)) out.align = input.align;
            else warn('style.align ignorado: valor no permitido');
        }
        ['bg', 'fg'].forEach(k => {
            if (!hasOwn(input, k)) return;
            const hex = normalizeHex(input[k]);
            if (hex) out[k] = hex;
            else warn('style.' + k + ' ignorado: color no válido');
        });
        ['hyphens', 'balance', 'italic', 'underline', 'strike', 'border'].forEach(k => {
            if (!hasOwn(input, k)) return;
            if (typeof input[k] === 'boolean') out[k] = input[k];
            else warn('style.' + k + ' ignorado: debe ser booleano');
        });
        return Object.keys(out).length ? out : null;
    }

    const OVERHANG_SIDES = ['t', 'r', 'b', 'l'];
    const MAX_OVERHANG = 600;

    /** Cuánto invade un módulo el margen de la hoja por cada lado (px de diseño, enteros ≥ 0). null si no invade nada. */
    function sanitizeOverhang(input) {
        if (!isPlainObject(input)) return null;
        const out = {};
        for (const side of OVERHANG_SIDES) {
            const v = input[side];
            if (v === undefined || v === 0) continue;
            if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) return null;
            const n = Math.min(MAX_OVERHANG, Math.round(v));
            if (n > 0) out[side] = n;
        }
        return Object.keys(out).length ? out : null;
    }

    function sanitizeModule(key, input, warn) {
        const out = {};
        if (!isPlainObject(input)) {
            warn(`módulo "${key}" ignorado: no es un objeto`);
            return out;
        }
        for (const field of MODULE_FIELDS[key]) {
            if (!hasOwn(input, field)) continue;
            const v = input[field];
            if (typeof v !== 'string') {
                warn(`${key}.${field} ignorado: debe ser texto`);
                continue;
            }
            if (field === 'bankId') {
                // Identificador de una foto del banco de imágenes: solo letras minúsculas, números y guiones.
                if (/^[a-z0-9-]{1,40}$/.test(v)) out.bankId = v;
                else warn(key + '.bankId ignorado: identificador no válido');
            } else if (field === 'url') {
                if (v.length > MAX_URL_LENGTH) { warn(`${key}.url ignorado: demasiado grande`); continue; }
                const safe = safeUrl(v);
                if (!safe) { warn(`${key}.url ignorado: URL no permitida`); continue; }
                out.url = safe;
            } else {
                out[field] = v.slice(0, MAX_TEXT_LENGTH);
            }
        }
        if (hasOwn(input, 'locked')) {
            if (typeof input.locked === 'boolean') out.locked = input.locked;
            else warn(`${key}.locked ignorado: debe ser booleano`);
        }
        if (key === 'body1' && typeof input.customEdited === 'boolean') out.customEdited = input.customEdited;
        if (hasOwn(input, 'overhang')) {
            const oh = sanitizeOverhang(input.overhang);
            if (oh) out.overhang = oh;
            else if (input.overhang !== null) warn(`${key}.overhang ignorado: valores no válidos`);
        }
        if (hasOwn(input, 'style')) {
            const style = sanitizeBlockStyle(input.style, (m) => warn(key + '.' + m));
            if (style) out.style = style;
        }
        if (hasOwn(input, 'fieldStyles')) {
            if (isPlainObject(input.fieldStyles)) {
                const allowed = MODULE_FIELDS[key].filter(f => !['url', 'bankId', 'chartType'].includes(f));
                const fsOut = {};
                for (const [f, val] of Object.entries(input.fieldStyles)) {
                    if (!allowed.includes(f)) {
                        warn(`${key}.fieldStyles.${f} ignorado: campo no editable`);
                        continue;
                    }
                    const st = sanitizeBlockStyle(val, (m) => warn(`${key}.fieldStyles.${f}.${m}`));
                    if (st) fsOut[f] = st;
                }
                if (Object.keys(fsOut).length) out.fieldStyles = fsOut;
            } else {
                warn(`${key}.fieldStyles ignorado: no es un objeto`);
            }
        }
        if (hasOwn(input, 'rich') && sanitizeRichRuns) {
            if (isPlainObject(input.rich)) {
                const allowed = MODULE_FIELDS[key].filter(f => !['url', 'bankId', 'chartType'].includes(f));
                const richOut = {};
                for (const [f, arr] of Object.entries(input.rich)) {
                    if (!allowed.includes(f)) {
                        warn(`${key}.rich.${f} ignorado: campo no editable`);
                        continue;
                    }
                    const refText = typeof out[f] === 'string' ? out[f] : (typeof input[f] === 'string' ? input[f] : '');
                    const maxLen = refText.length || MAX_TEXT_LENGTH;
                    const cleanRuns = sanitizeRichRuns(arr, maxLen);
                    if (cleanRuns.length) richOut[f] = cleanRuns;
                }
                if (Object.keys(richOut).length) out.rich = richOut;
            } else {
                warn(`${key}.rich ignorado: no es un objeto`);
            }
        }
        if ((key === 'heroImg' || key === 'secondaryImg') && hasOwn(input, 'crop')) {
            if (isPlainObject(input.crop)) {
                const { x, y, zoom } = input.crop;
                const ok = typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= 100
                    && typeof y === 'number' && Number.isFinite(y) && y >= 0 && y <= 100
                    && typeof zoom === 'number' && Number.isFinite(zoom) && zoom >= 1 && zoom <= 3;
                if (ok) {
                    const rx = Math.round(x), ry = Math.round(y), rz = Math.round(zoom * 100) / 100;
                    if (rx !== 50 || ry !== 50 || rz !== 1) out.crop = { x: rx, y: ry, zoom: rz };
                } else {
                    warn(`${key}.crop ignorado: valores fuera de rango`);
                }
            } else {
                warn(`${key}.crop ignorado: no es un objeto`);
            }
        }
        if ((key === 'heroImg' || key === 'secondaryImg') && hasOwn(input, 'credit')) {
            if (isPlainObject(input.credit)) {
                const c = input.credit;
                const src = typeof c.source === 'string' ? safeUrl(c.source) : '';
                const cleanUrl = /^https?:\/\//i.test(src) ? src : '';
                const title = typeof c.title === 'string' ? c.title.trim().slice(0, 160) : '';
                const author = typeof c.author === 'string' ? c.author.trim().slice(0, 160) : '';
                const license = typeof c.license === 'string' ? c.license.trim().slice(0, 80) : '';
                if (title && cleanUrl) out.credit = { title, author: author || 'Wikimedia Commons', license: license || 'Wikimedia', source: cleanUrl };
                else warn(`${key}.credit ignorado: datos incompletos`);
            } else {
                warn(`${key}.credit ignorado: no es un objeto`);
            }
        }
        if (key === 'kpiStrip' && hasOwn(input, 'items')) {
            if (Array.isArray(input.items)) {
                out.items = input.items.slice(0, 4).filter(isPlainObject).map(it => ({
                    value: typeof it.value === 'string' ? it.value.slice(0, 24) : String(it.value ?? '').slice(0, 24),
                    label: typeof it.label === 'string' ? it.label.slice(0, 60) : '',
                    delta: typeof it.delta === 'string' ? it.delta.slice(0, 24) : ''
                }));
            } else warn(`${key}.items ignorado: no es una lista`);
        }
        if ((key === 'chartPrimary' || key === 'chartSecondary')) {
            if (out.chartType && !INFOGRAPHIC_CHART_IDS.includes(out.chartType)) {
                warn(`${key}.chartType ignorado: tipo no admitido`);
                delete out.chartType;
            }
            if (hasOwn(input, 'iconId')) {
                if (typeof input.iconId === 'string' && /^[a-z0-9_-]{1,40}$/i.test(input.iconId)) out.iconId = input.iconId;
                else if (input.iconId !== null && input.iconId !== '') warn(`${key}.iconId ignorado: identificador no válido`);
            }
            if (hasOwn(input, 'customSvg') && isPlainObject(input.customSvg) && typeof input.customSvg.inner === 'string') {
                const vb = typeof input.customSvg.viewBox === 'string' ? input.customSvg.viewBox.trim().replace(/"/g, '') : '0 0 24 24';
                const safe = sanitizeSvgMarkup ? sanitizeSvgMarkup(`<svg viewBox="${vb}">${input.customSvg.inner}</svg>`) : null;
                if (safe && safe.ok) {
                    out.customSvg = {
                        viewBox: safe.viewBox,
                        inner: safe.inner,
                        name: typeof input.customSvg.name === 'string' ? input.customSvg.name.slice(0, 60) : 'SVG'
                    };
                } else {
                    warn(`${key}.customSvg ignorado: SVG no válido o vacío tras sanitizar`);
                }
            }
            if (hasOwn(input, 'series')) {
                if (Array.isArray(input.series)) {
                    out.series = input.series.slice(0, 12).filter(isPlainObject).map(s => {
                        const row = {
                            label: typeof s.label === 'string' ? s.label.slice(0, 40) : 'Serie',
                            value: (typeof s.value === 'number' && Number.isFinite(s.value) && s.value >= 0) ? s.value : 0
                        };
                        if (typeof s.value2 === 'number' && Number.isFinite(s.value2) && s.value2 >= 0) row.value2 = s.value2;
                        if (s.highlight === true) row.highlight = true;
                        return row;
                    });
                } else warn(`${key}.series ignorado: no es una lista`);
            }
        }
        if (key === 'dataTimeline' && hasOwn(input, 'steps')) {
            if (Array.isArray(input.steps)) {
                out.steps = input.steps.slice(0, 5).filter(isPlainObject).map(st => ({
                    marker: typeof st.marker === 'string' ? st.marker.slice(0, 16) : '',
                    title: typeof st.title === 'string' ? st.title.slice(0, 60) : '',
                    detail: typeof st.detail === 'string' ? st.detail.slice(0, 140) : ''
                }));
            } else warn(`${key}.steps ignorado: no es una lista`);
        }
        return out;
    }

    function sanitizeSlots(input, cols, rows, warn) {
        if (!isPlainObject(input)) { warn('currentSlots ignorado: no es un objeto'); return null; }
        const out = {};
        for (const key of ALL_MODULE_KEYS) {
            if (!hasOwn(input, key)) continue;
            const s = input[key];
            const ok = isPlainObject(s)
                && ['c', 'cs', 'r', 'rs'].every(f => Number.isInteger(s[f]) && s[f] >= 1)
                && s.c + s.cs - 1 <= cols
                && s.r + s.rs - 1 <= rows;
            if (!ok) {
                warn(`currentSlots ignorado: la posición de "${key}" es inválida`);
                return null;
            }
            out[key] = { c: s.c, cs: s.cs, r: s.r, rs: s.rs };
        }
        return Object.keys(out).length ? out : null;
    }

    const OVERPRINT_KINDS = ['serial', 'barcode', 'qr', 'target', 'arrow', 'tape', 'scrap', 'marker', 'sticker', 'svg', 'image', 'rule', 'shape', 'band', 'folio'];
    const OVERPRINT_FREE_KINDS = ['image', 'rule', 'shape', 'band', 'folio'];
    const OVERPRINT_BOX_DEFAULTS = { rule: [2, 0.1, 60, 0.4], shape: [2, 0.5, 24, 17], band: [10, 2, 100, 6] };
    const RISO_INK_LIST = ['fluo_pink', 'federal_blue', 'sunflower', 'teal', 'bright_red', 'kelly_green', 'violet', 'fluo_orange', 'mint', 'black'];

    function sanitizePageOverprints(raw, warn, label) {
        if (!Array.isArray(raw)) { warn(label + 'overprints ignorado: no es una lista'); return null; }
        const out = [];
        const clamp = (v, lo, hi, fb) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : fb);
        for (const item of raw.slice(0, 24)) {
            if (!isPlainObject(item) || !OVERPRINT_KINDS.includes(item.kind)) continue;
            const isImg = item.kind === 'image';
            const isFree = OVERPRINT_FREE_KINDS.includes(item.kind);
            if (isImg) {
                const rawImgUrl = typeof item.imgUrl === 'string' ? item.imgUrl.trim() : '';
                const imgOk = !!rawImgUrl && rawImgUrl.length <= MAX_IMAGE_DATA_LENGTH && (
                    rawImgUrl.startsWith('data:')
                        ? SAFE_FREE_IMAGE_RE.test(rawImgUrl)
                        : (/^https?:\/\//i.test(rawImgUrl) || /^blob:/i.test(rawImgUrl))
                );
                if (!imgOk) continue;
            }
            const urlOk = typeof item.url === 'string' && /^https?:\/\//i.test(item.url.trim());
            const color = typeof item.color === 'string' ? normalizeHex(item.color) : null;
            const entry = {
                id: typeof item.id === 'string' && item.id.trim() ? item.id.trim().slice(0, 32) : 'ov_' + out.length,
                kind: item.kind,
                x: clamp(item.x, isFree ? 0 : 4, isFree ? 100 : 96, 50),
                y: clamp(item.y, isFree ? 0 : 4, isFree ? 100 : 96, 50),
                scale: clamp(item.scale, 0.4, 2.5, 1),
                rot: clamp(item.rot, -180, 180, 0),
                text: typeof item.text === 'string' ? item.text.slice(0, 80) : '',
                url: urlOk ? item.url.trim().slice(0, 160) : '',
                color,
                opacity: clamp(item.opacity, 0.15, 1, isImg ? 1 : 0.96)
            };
            if (isImg) {
                entry.imgUrl = item.imgUrl.trim();
                entry.w = clamp(item.w, 6, 100, 36);
                entry.h = clamp(item.h, 6, 100, 28);
                entry.fit = item.fit === 'contain' ? 'contain' : 'cover';
                entry.cropX = clamp(item.cropX, 0, 100, 50);
                entry.cropY = clamp(item.cropY, 0, 100, 50);
                entry.cropZoom = clamp(item.cropZoom, 1, 3, 1);
                entry.radius = Math.round(clamp(item.radius, 0, 50, 0));
                entry.filter = ['inherit', 'normal', 'bw', 'duotone'].includes(item.filter) ? item.filter : 'inherit';
                entry.layer = item.layer === 'back' ? 'back' : 'front';
                entry.blend = ['normal', 'multiply', 'screen'].includes(item.blend) ? item.blend : 'normal';
                entry.shadow = !!item.shadow;
                entry.border = !!item.border;
            }
            if (OVERPRINT_BOX_DEFAULTS[item.kind]) {
                const [minW, minH, defW, defH] = OVERPRINT_BOX_DEFAULTS[item.kind];
                entry.w = clamp(item.w, minW, 100, defW);
                entry.h = clamp(item.h, minH, 100, defH);
                entry.layer = item.layer === 'front' ? 'front' : (item.layer === 'back' || item.kind !== 'rule' ? 'back' : 'front');
                if (item.kind === 'shape') {
                    entry.shape = item.shape === 'circle' ? 'circle' : 'rect';
                    entry.outline = !!item.outline;
                }
            }
            if (typeof item.iconId === 'string' && /^[a-z0-9_-]{1,40}$/i.test(item.iconId)) {
                entry.iconId = item.iconId;
            }
            if (isPlainObject(item.customSvg) && typeof item.customSvg.inner === 'string') {
                const vb = typeof item.customSvg.viewBox === 'string' ? item.customSvg.viewBox.trim().replace(/"/g, '') : '0 0 24 24';
                const safe = sanitizeSvgMarkup ? sanitizeSvgMarkup(`<svg viewBox="${vb}">${item.customSvg.inner}</svg>`) : null;
                if (safe && safe.ok) {
                    entry.customSvg = {
                        viewBox: safe.viewBox,
                        inner: safe.inner,
                        name: typeof item.customSvg.name === 'string' ? item.customSvg.name.slice(0, 60) : 'SVG'
                    };
                }
            }
            out.push(entry);
        }
        return out;
    }

    function sanitizeTrendFonts(raw, warn) {
        if (raw === null || raw === undefined) return null;
        if (!isPlainObject(raw)) { warn('trendFonts ignorado: no es un objeto'); return null; }
        const out = {};
        ['display', 'body', 'deck'].forEach(role => {
            if (!hasOwn(raw, role) || raw[role] === null || raw[role] === undefined) return;
            const entry = raw[role];
            if (typeof entry === 'string') {
                const clean = normalizeFontFamilyName ? normalizeFontFamilyName(entry) : null;
                if (clean) out[role] = { name: clean, source: 'google' };
                else warn(`trendFonts.${role} ignorado: nombre no válido`);
                return;
            }
            if (isPlainObject(entry)) {
                const clean = normalizeFontFamilyName ? normalizeFontFamilyName(entry.name) : null;
                if (!clean) { warn(`trendFonts.${role}.name ignorado: nombre no válido`); return; }
                const item = { name: clean };
                if (['builtin', 'google', 'system'].includes(entry.source)) item.source = entry.source;
                if (OFFLINE_FALLBACK_KEYS.includes(entry.fallbackKey)) item.fallbackKey = entry.fallbackKey;
                out[role] = item;
            } else {
                warn(`trendFonts.${role} ignorado: formato no válido`);
            }
        });
        return Object.keys(out).length ? out : null;
    }

    function sanitizeRisoBlock(raw, warn) {
        if (!isPlainObject(raw)) { warn('riso ignorado: no es un objeto'); return null; }
        const clamp = (v, lo, hi, fb) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : fb);
        const inks = [];
        if (Array.isArray(raw.inks)) {
            for (const id of raw.inks) {
                if (RISO_INK_LIST.includes(id) && !inks.includes(id)) inks.push(id);
                if (inks.length === 3) break;
            }
        }
        while (inks.length < 2) {
            const fb = inks.includes('fluo_pink') ? 'federal_blue' : 'fluo_pink';
            inks.push(fb);
        }
        return {
            enabled: typeof raw.enabled === 'boolean' ? raw.enabled : false,
            inks,
            offsetXMm: Math.round(clamp(raw.offsetXMm, -3, 3, 0.8) * 10) / 10,
            offsetYMm: Math.round(clamp(raw.offsetYMm, -3, 3, 0.5) * 10) / 10,
            opacity: Math.round(clamp(raw.opacity, 0.35, 1, 0.88) * 100) / 100,
            grain: typeof raw.grain === 'boolean' ? raw.grain : true
        };
    }

    /** Valida los datos de una página: módulos, ranuras, plantilla, espejo y pegatinas overprint. */
    function sanitizePage(src, cols, rows, warn, label) {
        const out = {};
        if (hasOwn(src, 'modules')) {
            if (isPlainObject(src.modules)) {
                out.modules = {};
                for (const key of ALL_MODULE_KEYS) {
                    if (hasOwn(src.modules, key)) out.modules[key] = sanitizeModule(key, src.modules[key], (m) => warn(label + m));
                }
            } else {
                warn(label + 'modules ignorado: no es un objeto');
            }
        }
        if (hasOwn(src, 'currentSlots')) {
            const slots = sanitizeSlots(src.currentSlots, cols, rows, (m) => warn(label + m));
            if (slots) out.currentSlots = slots;
        }
        if (hasOwn(src, 'currentTemplateIndex')) {
            const v = src.currentTemplateIndex;
            if (Number.isInteger(v) && v >= 0 && v <= 50) out.currentTemplateIndex = v;
            else warn(label + 'currentTemplateIndex ignorado: valor fuera de rango');
        }
        if (hasOwn(src, 'mirrorHorizontal')) {
            if (typeof src.mirrorHorizontal === 'boolean') out.mirrorHorizontal = src.mirrorHorizontal;
            else warn(label + 'mirrorHorizontal ignorado: debe ser booleano');
        }
        if (hasOwn(src, 'overprints')) {
            const ovs = sanitizePageOverprints(src.overprints, warn, label);
            if (ovs) out.overprints = ovs;
        }
        return out;
    }

    const ZINE_PANEL_COUNT = 9; // 8 páginas + el reverso (cartel)
    const MAGAZINE_MIN_PAGES = 2;
    const MAGAZINE_MAX_PAGES = 16;
    const ART_DIRECTION_MODES = ['editorial', 'magazine', 'zine', 'social', 'infographic'];
    const ART_DIRECTION_ROLES = ['cover', 'toc', 'opener', 'feature', 'photo_essay', 'data_spread', 'quote_feature', 'manifesto', 'editorial_mix', 'rest', 'closing', 'back', 'single'];
    const SOCIAL_MODES = ['carousel', 'story_single', 'story_series', 'reel'];
    const SOCIAL_MAX_COUNT = 10;
    const SOCIAL_CONTINUITY_STYLES = ['swiss_flow', 'editorial_ribbon', 'diagonal_vanguard', 'typo_bridge'];

    /** Valida el modo Redes Sociales: tipo, cantidad de placas, continuidad, zonas seguras y placas. */
    function sanitizeSocial(raw, ctx, warn) {
        if (!isPlainObject(raw)) { warn('social ignorado: no es un objeto'); return null; }
        const kind = SOCIAL_MODES.includes(raw.kind) ? raw.kind : 'carousel';
        if (hasOwn(raw, 'kind') && raw.kind !== kind) warn('social.kind ignorado: formato no admitido');
        const rawCount = Number.isInteger(raw.count) && raw.count >= 1 && raw.count <= SOCIAL_MAX_COUNT ? raw.count : (kind === 'story_single' ? 1 : (kind === 'reel' ? 3 : 5));
        const count = kind === 'story_single' ? 1 : rawCount;
        if (hasOwn(raw, 'count') && raw.count !== count) warn('social.count ajustado al rango permitido');
        const cur = Number.isInteger(raw.cur) && raw.cur >= 0 && raw.cur < count ? raw.cur : 0;
        if (hasOwn(raw, 'cur') && cur !== raw.cur) warn('social.cur ignorado: valor fuera de rango');
        const defaultCont = kind === 'carousel' || kind === 'story_series';
        const continuous = typeof raw.continuous === 'boolean' ? raw.continuous : defaultCont;
        const continuityStyle = SOCIAL_CONTINUITY_STYLES.includes(raw.continuityStyle) ? raw.continuityStyle : 'swiss_flow';
        if (hasOwn(raw, 'continuityStyle') && raw.continuityStyle !== continuityStyle) warn('social.continuityStyle ignorado: estilo no admitido');

        const sv = isPlainObject(raw.saved) ? raw.saved : {};
        const saved = {};
        const inRange = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
        const keep = (key, ok) => {
            if (!hasOwn(sv, key)) return;
            if (ok) saved[key] = sv[key]; else warn('social.saved.' + key + ' ignorado: valor no válido');
        };
        keep('paperFormat', ctx.paperFormats.includes(sv.paperFormat));
        keep('baselineStep', inRange(sv.baselineStep, 8, 32));
        keep('margin', inRange(sv.margin, 8, 44));
        keep('gap', inRange(sv.gap, 0, 24));
        keep('viewMode', sv.viewMode === 'single' || sv.viewMode === 'spread');
        const pair = GRID_MATRICES.find(([c, r]) => c === sv.cols && r === sv.rows);
        const [scols, srows] = pair || [4, 6];
        if (pair) { saved.cols = scols; saved.rows = srows; }
        else if (hasOwn(sv, 'cols') || hasOwn(sv, 'rows')) warn('social.saved.cols/rows ignorados: matriz no soportada');
        if (isPlainObject(sv.pageRight)) saved.pageRight = sanitizePage(sv.pageRight, scols, srows, warn, 'social.saved.right: ');
        else if (hasOwn(sv, 'pageRight')) warn('social.saved.pageRight ignorado: no es un objeto');
        if (isPlainObject(sv.pageLeft)) saved.pageLeft = sanitizePage(sv.pageLeft, scols, srows, warn, 'social.saved.left: ');
        else if (hasOwn(sv, 'pageLeft')) warn('social.saved.pageLeft ignorado: no es un objeto');

        const slides = new Array(count).fill(null);
        if (Array.isArray(raw.slides)) {
            raw.slides.slice(0, count).forEach((s, i) => {
                if (i === cur || s === null || s === undefined) return;
                if (!isPlainObject(s)) { warn(`social.slides[${i}] ignorado: no es un objeto`); return; }
                slides[i] = sanitizePage(s, ctx.cols, ctx.rows, warn, `social.slides[${i}]: `);
            });
        }
        const bridgeOverrides = {};
        if (hasOwn(raw, 'bridgeOverrides')) {
            if (!isPlainObject(raw.bridgeOverrides)) {
                warn('social.bridgeOverrides ignorado: no es un objeto');
            } else {
                Object.keys(raw.bridgeOverrides).slice(0, SOCIAL_MAX_COUNT).forEach(key => {
                    if (!/^bridge-\d+$/.test(key)) { warn(`social.bridgeOverrides.${key} ignorado: clave no válida`); return; }
                    const entry = raw.bridgeOverrides[key];
                    if (!isPlainObject(entry)) { warn(`social.bridgeOverrides.${key} ignorado: no es un objeto`); return; }
                    const clean = {};
                    if (hasOwn(entry, 'r')) {
                        if (inRange(entry.r, 1, 6)) clean.r = entry.r;
                        else warn(`social.bridgeOverrides.${key}.r ignorado: fuera de rango (1..6)`);
                    }
                    if (hasOwn(entry, 'rs')) {
                        const maxRs = clean.r ? (7 - clean.r) : 6;
                        if (inRange(entry.rs, 1, maxRs)) clean.rs = entry.rs;
                        else warn(`social.bridgeOverrides.${key}.rs ignorado: fuera de rango (1..${maxRs})`);
                    }
                    if (hasOwn(entry, 'leftCols')) {
                        if (inRange(entry.leftCols, 1, 4)) clean.leftCols = entry.leftCols;
                        else warn(`social.bridgeOverrides.${key}.leftCols ignorado: fuera de rango (1..4)`);
                    }
                    if (hasOwn(entry, 'rightCols')) {
                        if (inRange(entry.rightCols, 1, 4)) clean.rightCols = entry.rightCols;
                        else warn(`social.bridgeOverrides.${key}.rightCols ignorado: fuera de rango (1..4)`);
                    }
                    if (hasOwn(entry, 'hidden')) {
                        if (typeof entry.hidden === 'boolean') clean.hidden = entry.hidden;
                        else warn(`social.bridgeOverrides.${key}.hidden ignorado: debe ser booleano`);
                    }
                    if (Object.keys(clean).length) bridgeOverrides[key] = clean;
                });
            }
        }
        return {
            kind,
            count,
            cur,
            continuous,
            continuityStyle,
            showSafeZones: typeof raw.showSafeZones === 'boolean' ? raw.showSafeZones : true,
            respectSafeZones: typeof raw.respectSafeZones === 'boolean' ? raw.respectSafeZones : true,
            bridgeOverrides,
            saved,
            slides
        };
    }

    /** Valida el modo Infografía: formato, estilo, paleta de datos, cantidad de placas y datos guardados. */
    function sanitizeInfographic(raw, ctx, warn) {
        if (!isPlainObject(raw)) { warn('infographic ignorado: no es un objeto'); return null; }
        const format = INFOGRAPHIC_FORMAT_LIST.includes(raw.format) ? raw.format : 'poster_a4';
        if (hasOwn(raw, 'format') && raw.format !== format) warn('infographic.format ignorado: formato no admitido');
        const style = INFOGRAPHIC_STYLE_LIST.includes(raw.style) ? raw.style : 'editorial_swiss';
        if (hasOwn(raw, 'style') && raw.style !== style) warn('infographic.style ignorado: estilo no admitido');
        const dataPalette = INFOGRAPHIC_PALETTE_LIST.includes(raw.dataPalette) ? raw.dataPalette : 'editorial_ink';
        if (hasOwn(raw, 'dataPalette') && raw.dataPalette !== dataPalette) warn('infographic.dataPalette ignorado: paleta no admitida');
        const rawCount = Number.isInteger(raw.count) && raw.count >= 1 && raw.count <= 10 ? raw.count : (format === 'ig_carousel' ? 5 : 1);
        const count = format === 'ig_carousel' ? Math.max(3, rawCount) : 1;
        const cur = Number.isInteger(raw.cur) && raw.cur >= 0 && raw.cur < count ? raw.cur : 0;
        const isIg = format.startsWith('ig_');
        const orientation = isIg ? 'portrait' : (raw.orientation === 'landscape' ? 'landscape' : 'portrait');
        if (!isIg && hasOwn(raw, 'orientation') && raw.orientation !== 'portrait' && raw.orientation !== 'landscape') {
            warn('infographic.orientation ignorado: valor no admitido');
        }
        const spread = isIg ? false : raw.spread === true;
        if (!isIg && hasOwn(raw, 'spread') && typeof raw.spread !== 'boolean') {
            warn('infographic.spread ignorado: debe ser booleano');
        }

        const sv = isPlainObject(raw.saved) ? raw.saved : {};
        const saved = {};
        const inRange = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
        const keep = (key, ok) => {
            if (!hasOwn(sv, key)) return;
            if (ok) saved[key] = sv[key]; else warn('infographic.saved.' + key + ' ignorado: valor no válido');
        };
        keep('paperFormat', ctx.paperFormats.includes(sv.paperFormat));
        keep('baselineStep', inRange(sv.baselineStep, 8, 32));
        keep('margin', inRange(sv.margin, 8, 44));
        keep('gap', inRange(sv.gap, 0, 24));
        keep('viewMode', sv.viewMode === 'single' || sv.viewMode === 'spread');
        const pair = GRID_MATRICES.find(([c, r]) => c === sv.cols && r === sv.rows);
        const [scols, srows] = pair || [4, 6];
        if (pair) { saved.cols = scols; saved.rows = srows; }
        if (isPlainObject(sv.pageRight)) saved.pageRight = sanitizePage(sv.pageRight, scols, srows, warn, 'infographic.saved.right: ');
        if (isPlainObject(sv.pageLeft)) saved.pageLeft = sanitizePage(sv.pageLeft, scols, srows, warn, 'infographic.saved.left: ');

        const slides = new Array(count).fill(null);
        if (Array.isArray(raw.slides)) {
            raw.slides.slice(0, count).forEach((p, i) => {
                if (i === cur || p === null || p === undefined) return;
                if (!isPlainObject(p)) { warn(`infographic.slides[${i}] ignorado: no es un objeto`); return; }
                slides[i] = sanitizePage(p, ctx.cols, ctx.rows, warn, `infographic.slides[${i}]: `);
            });
        }
        return {
            format,
            orientation,
            spread,
            style,
            dataPalette,
            count,
            cur,
            showSafeZones: typeof raw.showSafeZones === 'boolean' ? raw.showSafeZones : true,
            saved,
            slides
        };
    }

    /**
     * Valida los metadatos opcionales del Automated Art Direction Engine (DesignSpec aplicado).
     * Permite `null` para poder limpiar o deshacer una dirección de arte sin afectar proyectos previos.
     */
    function sanitizeArtDirectionMeta(raw, warn) {
        if (raw === null) return null;
        if (!isPlainObject(raw)) { warn('artDirection ignorado: no es un objeto'); return undefined; }
        const cleanId = (v, fb = '', max = 64) => (typeof v === 'string' ? v.trim().replace(/[^a-z0-9_.:-]/gi, '').slice(0, max) : fb) || fb;
        const cleanTxt = (v, max = 280) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max) : '');
        const mode = ART_DIRECTION_MODES.includes(raw.mode) ? raw.mode : 'editorial';
        if (hasOwn(raw, 'mode') && raw.mode !== mode) warn('artDirection.mode ignorado: modo no admitido');
        const pageCount = Number.isInteger(raw.pageCount) && raw.pageCount >= 1 && raw.pageCount <= MAGAZINE_MAX_PAGES ? raw.pageCount : 1;
        const version = Number.isInteger(raw.version) && raw.version >= 1 && raw.version <= 10 ? raw.version : 1;
        const pageRoles = Array.isArray(raw.pageRoles)
            ? raw.pageRoles.slice(0, MAGAZINE_MAX_PAGES).filter(r => typeof r === 'string' && ART_DIRECTION_ROLES.includes(r))
            : [];
        const referenceIds = Array.isArray(raw.referenceIds)
            ? raw.referenceIds.slice(0, 24).map(id => cleanId(id, '', 64)).filter(Boolean)
            : [];
        const generatedAt = (typeof raw.generatedAt === 'number' && Number.isFinite(raw.generatedAt) && raw.generatedAt >= 0) ? Math.floor(raw.generatedAt) : 0;
        return {
            version,
            specId: cleanId(raw.specId, '', 64),
            conceptId: cleanId(raw.conceptId, '', 64),
            conceptName: cleanTxt(raw.conceptName, 80),
            conceptSummary: cleanTxt(raw.conceptSummary, 280),
            mode,
            pageCount,
            narrative: cleanTxt(raw.narrative, 280),
            pageRoles,
            referenceIds,
            generatedAt
        };
    }

    /**
     * Valida el modo revista multipágina: extensión (2..16), pliego activo, estado guardado anterior y páginas.
     */
    function sanitizeMagazine(raw, ctx, warn) {
        if (!isPlainObject(raw)) { warn('magazine ignorado: no es un objeto'); return null; }
        const validCount = Number.isInteger(raw.count) && raw.count >= MAGAZINE_MIN_PAGES && raw.count <= MAGAZINE_MAX_PAGES;
        const count = validCount ? raw.count : 4;
        if (hasOwn(raw, 'count') && !validCount) warn('magazine.count ignorado: extensión no admitida');
        const maxSpread = Math.floor(count / 2);
        const spread = Number.isInteger(raw.spread) && raw.spread >= 0 && raw.spread <= maxSpread ? raw.spread : 0;
        if (hasOwn(raw, 'spread') && spread !== raw.spread) warn('magazine.spread ignorado: valor fuera de rango');

        const sv = isPlainObject(raw.saved) ? raw.saved : {};
        const saved = {};
        if (sv.viewMode === 'single' || sv.viewMode === 'spread') saved.viewMode = sv.viewMode;
        else if (hasOwn(sv, 'viewMode')) warn('magazine.saved.viewMode ignorado: valor no válido');
        if (isPlainObject(sv.pageRight)) saved.pageRight = sanitizePage(sv.pageRight, ctx.cols, ctx.rows, warn, 'magazine.saved.right: ');
        else if (hasOwn(sv, 'pageRight')) warn('magazine.saved.pageRight ignorado: no es un objeto');
        if (isPlainObject(sv.pageLeft)) saved.pageLeft = sanitizePage(sv.pageLeft, ctx.cols, ctx.rows, warn, 'magazine.saved.left: ');
        else if (hasOwn(sv, 'pageLeft')) warn('magazine.saved.pageLeft ignorado: no es un objeto');

        const pages = new Array(count).fill(null);
        if (Array.isArray(raw.pages)) {
            raw.pages.slice(0, count).forEach((p, i) => {
                if (p === null || p === undefined) return;
                if (!isPlainObject(p)) { warn(`magazine.pages[${i}] ignorado: no es un objeto`); return; }
                pages[i] = sanitizePage(p, ctx.cols, ctx.rows, warn, `magazine.pages[${i}]: `);
            });
        }
        return { count, spread, saved, pages };
    }

    /**
     * Valida el modo fanzine: panel activo, ajustes del documento anterior (para poder salir del modo) y
     * los datos de los 9 paneles (el activo va a null: sus datos viven en la raíz del proyecto).
     */
    function sanitizeZine(raw, ctx, warn) {
        if (!isPlainObject(raw)) { warn('zine ignorado: no es un objeto'); return null; }
        const out = { cur: 0, saved: {}, panels: new Array(ZINE_PANEL_COUNT).fill(null) };
        if (Number.isInteger(raw.cur) && raw.cur >= 0 && raw.cur < ZINE_PANEL_COUNT) out.cur = raw.cur;
        else if (hasOwn(raw, 'cur')) warn('zine.cur ignorado: valor fuera de rango');

        const sv = isPlainObject(raw.saved) ? raw.saved : {};
        const inRange = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
        const keep = (key, ok) => {
            if (!hasOwn(sv, key)) return;
            if (ok) out.saved[key] = sv[key]; else warn('zine.saved.' + key + ' ignorado: valor no válido');
        };
        keep('paperFormat', ctx.paperFormats.includes(sv.paperFormat));
        keep('baselineStep', inRange(sv.baselineStep, 8, 32));
        keep('margin', inRange(sv.margin, 8, 44));
        keep('gap', inRange(sv.gap, 0, 24));
        keep('viewMode', sv.viewMode === 'single' || sv.viewMode === 'spread');
        const pair = GRID_MATRICES.find(([c, r]) => c === sv.cols && r === sv.rows);
        const [scols, srows] = pair || [4, 6];
        if (pair) { out.saved.cols = scols; out.saved.rows = srows; }
        else if (hasOwn(sv, 'cols') || hasOwn(sv, 'rows')) warn('zine.saved.cols/rows ignorados: matriz no soportada');
        if (isPlainObject(sv.page)) out.saved.page = sanitizePage(sv.page, scols, srows, warn, 'zine.saved: ');
        else if (hasOwn(sv, 'page')) warn('zine.saved.page ignorado: no es un objeto');

        if (Array.isArray(raw.panels)) {
            raw.panels.slice(0, ZINE_PANEL_COUNT).forEach((p, i) => {
                if (i === out.cur || p === null || p === undefined) return;
                if (!isPlainObject(p)) { warn(`zine.panels[${i}] ignorado: no es un objeto`); return; }
                out.panels[i] = sanitizePage(p, ctx.cols, ctx.rows, warn, `zine.panels[${i}]: `);
            });
        }
        return out;
    }

    /**
     * Valida y depura un proyecto (importado o leído de localStorage).
     * Solo conserva claves conocidas con tipo y rango válidos; nunca copia claves arbitrarias.
     *
     * ctx: { paperFormats: string[], gridFamilies: string[], themes: string[], paperTones: string[] }
     * Devuelve { ok, state, warnings }.
     */
    function sanitizeProject(raw, ctx) {
        const warnings = [];
        const warn = (m) => warnings.push(m);
        const fail = (m) => ({ ok: false, state: {}, warnings: [m] });

        if (!isPlainObject(raw)) return fail('El archivo no contiene un proyecto válido');
        const src = isPlainObject(raw.state) ? raw.state : raw;
        const out = {};

        // Matriz de la retícula (se valida el par completo).
        let cols = 4, rows = 6;
        if (hasOwn(src, 'cols') || hasOwn(src, 'rows')) {
            const pair = GRID_MATRICES.find(([c, r]) => c === src.cols && r === src.rows);
            if (pair) { [cols, rows] = pair; out.cols = cols; out.rows = rows; }
            else warn('cols/rows ignorados: matriz no soportada');
        }

        for (const [key, [min, max, int]] of Object.entries(NUMBER_RANGES)) {
            if (!hasOwn(src, key)) continue;
            const v = src[key];
            if (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max && (!int || Number.isInteger(v))) out[key] = v;
            else warn(`${key} ignorado: valor fuera de rango`);
        }

        for (const key of BOOLEAN_KEYS) {
            if (!hasOwn(src, key)) continue;
            if (typeof src[key] === 'boolean') out[key] = src[key];
            else warn(`${key} ignorado: debe ser booleano`);
        }

        const enums = {
            paperTheme: ctx.paperTones,
            fontPair: FONT_PAIRS,
            bodyAlign: TEXT_ALIGNS,
            dropCapStyle: DROP_CAP_STYLE_VALUES,
            photoTextShield: PHOTO_TEXT_SHIELDS,
            imageFilter: ['normal', 'bw', 'duotone'],
            viewMode: ['single', 'spread'],
            paperFormat: ctx.paperFormats,
            gridFamily: ctx.gridFamilies,
            currentTheme: ctx.themes
        };
        for (const [key, allowed] of Object.entries(enums)) {
            if (!hasOwn(src, key)) continue;
            if (allowed.includes(src[key])) out[key] = src[key];
            else warn(`${key} ignorado: valor no permitido`);
        }

        if (hasOwn(src, 'accentColor')) {
            const hex = normalizeHex(src.accentColor);
            if (hex) out.accentColor = hex;
            else warn('accentColor ignorado: color no válido');
        }
        if (hasOwn(src, 'accentName') && typeof src.accentName === 'string') {
            out.accentName = src.accentName.slice(0, 40);
        }
        if (hasOwn(src, 'customPaperBg')) {
            if (src.customPaperBg === null) out.customPaperBg = null;
            else {
                const hex = normalizeHex(src.customPaperBg);
                if (hex) out.customPaperBg = hex;
                else warn('customPaperBg ignorado: color no válido');
            }
        }

        // Página principal (raíz) y página izquierda del doble pliego (state.left)
        Object.assign(out, sanitizePage(src, cols, rows, warn, ''));
        if (hasOwn(src, 'left')) {
            if (isPlainObject(src.left)) {
                const left = sanitizePage(src.left, cols, rows, warn, 'left: ');
                if (Object.keys(left).length) out.left = left;
            } else {
                warn('left ignorado: no es un objeto');
            }
        }

        if (hasOwn(src, 'riso')) {
            const riso = sanitizeRisoBlock(src.riso, warn);
            if (riso) out.riso = riso;
        }
        if (hasOwn(src, 'trendFonts')) {
            out.trendFonts = sanitizeTrendFonts(src.trendFonts, warn);
        }
        if (hasOwn(src, 'artDirection')) {
            const ad = sanitizeArtDirectionMeta(src.artDirection, warn);
            if (ad !== undefined) out.artDirection = ad;
        }

        // Modo fanzine y modo revista: null = desactivado (necesario para que deshacer pueda salir del modo).
        if (hasOwn(src, 'zine')) {
            if (src.zine === null) out.zine = null;
            else {
                const zine = sanitizeZine(src.zine, { paperFormats: ctx.paperFormats, cols, rows }, warn);
                if (zine) out.zine = zine;
            }
        }
        if (hasOwn(src, 'magazine')) {
            if (src.magazine === null) out.magazine = null;
            else if (out.zine) warn('magazine ignorado: incompatible con zine activo');
            else {
                const magazine = sanitizeMagazine(src.magazine, { cols, rows }, warn);
                if (magazine) out.magazine = magazine;
            }
        }
        if (hasOwn(src, 'social')) {
            if (src.social === null) out.social = null;
            else if (out.zine || out.magazine) warn('social ignorado: incompatible con zine o revista activos');
            else {
                const social = sanitizeSocial(src.social, { paperFormats: ctx.paperFormats, cols, rows }, warn);
                if (social) out.social = social;
            }
        }
        if (hasOwn(src, 'infographic')) {
            if (src.infographic === null) out.infographic = null;
            else if (out.zine || out.magazine || out.social) warn('infographic ignorado: incompatible con zine, revista o redes activos');
            else {
                const infographic = sanitizeInfographic(src.infographic, { paperFormats: ctx.paperFormats, cols, rows }, warn);
                if (infographic) out.infographic = infographic;
            }
        }

        // Invariante entre modo activo y vista simple/doble pliego.
        if (out.zine) {
            out.viewMode = 'single';
        } else if (out.social) {
            out.viewMode = 'single';
        } else if (out.infographic) {
            const isIg = out.infographic.format.startsWith('ig_');
            if (isIg) {
                out.infographic.spread = false;
                out.viewMode = 'single';
            } else if (out.viewMode === 'spread' && !hasOwn(src.infographic, 'spread')) {
                out.infographic.spread = true;
            } else {
                out.viewMode = out.infographic.spread ? 'spread' : 'single';
            }
        }

        const recognised = Object.keys(out).length > 0;
        if (!recognised) return fail('El archivo no contiene datos de proyecto reconocibles');
        return { ok: true, state: out, warnings };
    }

    /**
     * Coloca una plantilla (definida sobre 4×6) en la matriz activa.
     * opts: { cols, rows, mirror, isLocked(key), prevSlots, prevCols, prevRows }
     * Los módulos bloqueados conservan su posición (reescalada si cambia la matriz).
     */
    function computeTemplateSlots(baseSlots, opts) {
        const { cols, rows, mirror, native = false, isLocked = () => false, prevSlots = {}, prevCols = cols, prevRows = rows } = opts;
        const scaleC = cols / 4;
        const scaleR = rows / 6;
        const next = {};

        Object.keys(baseSlots).forEach(key => {
            const prev = prevSlots[key];
            if (prev && isLocked(key)) {
                if (prevCols !== cols || prevRows !== rows) {
                    const scC = cols / prevCols;
                    const scR = rows / prevRows;
                    const cStart = Math.max(1, Math.min(cols, Math.round((prev.c - 1) * scC) + 1));
                    const cEnd = Math.max(cStart, Math.min(cols, Math.round((prev.c - 1 + prev.cs) * scC)));
                    const rStart = Math.max(1, Math.min(rows, Math.round((prev.r - 1) * scR) + 1));
                    const rEnd = Math.max(rStart, Math.min(rows, Math.round((prev.r - 1 + prev.rs) * scR)));
                    next[key] = { c: cStart, cs: Math.max(1, cEnd - cStart + 1), r: rStart, rs: Math.max(1, rEnd - rStart + 1) };
                } else {
                    next[key] = { c: prev.c, cs: prev.cs, r: prev.r, rs: prev.rs };
                }
                return;
            }
            const s = baseSlots[key];
            if (native) {
                // Plantilla escrita ya para esta matriz: solo se espeja sobre las columnas reales.
                next[key] = { c: mirror ? cols - (s.c + s.cs - 1) + 1 : s.c, cs: s.cs, r: s.r, rs: s.rs };
                return;
            }
            const c = mirror ? 4 - (s.c + s.cs - 1) + 1 : s.c;
            if (cols === 6 && rows === 8) {
                const cStart = Math.round((c - 1) * scaleC) + 1;
                const cEnd = Math.round((c - 1 + s.cs) * scaleC);
                const rStart = Math.round((s.r - 1) * scaleR) + 1;
                const rEnd = Math.round((s.r - 1 + s.rs) * scaleR);
                next[key] = { c: cStart, cs: Math.max(1, cEnd - cStart + 1), r: rStart, rs: Math.max(1, rEnd - rStart + 1) };
            } else {
                next[key] = { c, cs: s.cs, r: s.r, rs: s.rs };
            }
        });
        return next;
    }

    /** Historial lineal con límite. Guarda instantáneas opacas. */
    function createHistory(limit = 60) {
        let stack = [];
        let idx = -1;
        return {
            push(snapshot) {
                stack = stack.slice(0, idx + 1);
                stack.push(snapshot);
                if (stack.length > limit) stack.shift();
                idx = stack.length - 1;
            },
            undo() { return idx > 0 ? stack[--idx] : null; },
            redo() { return idx < stack.length - 1 ? stack[++idx] : null; },
            canUndo() { return idx > 0; },
            canRedo() { return idx < stack.length - 1; },
            current() { return idx >= 0 ? stack[idx] : null; },
            size() { return stack.length; },
            clear() { stack = []; idx = -1; }
        };
    }

    /**
     * Calcula los textos de una temática. Devuelve solo los módulos que tienen datos en la temática.
     * rng: () => número en [0,1). shuffleBody: mezcla todas las frases del cuerpo.
     */
    function buildThemeTexts(theme, rng = Math.random, opts = {}) {
        const avoid = opts.avoid || {};
        // Elige un elemento; si coincide con el que ya usa la otra página (avoid), toma el siguiente.
        const pick = (arr, avoidValue) => {
            if (!Array.isArray(arr) || !arr.length) return null;
            let i = Math.floor(rng() * arr.length);
            if (arr.length > 1 && avoidValue !== undefined && JSON.stringify(arr[i]) === JSON.stringify(avoidValue)) i = (i + 1) % arr.length;
            return arr[i];
        };
        const patch = {};

        const m = pick(theme.mastheads, avoid.masthead && { pub: avoid.masthead.pub, issue: avoid.masthead.issue, date: avoid.masthead.date, price: avoid.masthead.meta });
        if (m) patch.masthead = { pub: m.pub, issue: m.issue, date: m.date, meta: m.price };

        const h = pick(theme.headlines, avoid.headline && avoid.headline.text);
        if (h) patch.headline = { text: h };

        const d = pick(theme.decks, avoid.deck && avoid.deck.text);
        if (d) patch.deck = { text: d };

        const q = pick(theme.quotes, avoid.quote && { text: avoid.quote.text, author: avoid.quote.author });
        if (q) patch.quote = { text: q.text, author: q.author };

        const c = pick(theme.colophons, avoid.colophon && { title: avoid.colophon.title, text: avoid.colophon.text });
        if (c) patch.colophon = { title: c.title, text: c.text };

        if (Array.isArray(theme.bodySentences) && theme.bodySentences.length) {
            const sentences = opts.shuffleBody
                ? [...theme.bodySentences].map(s => [rng(), s]).sort((a, b) => a[0] - b[0]).map(p => p[1])
                : theme.bodySentences.slice(0, 6);
            patch.body1 = { text: sentences.join(' ') };
        }
        return patch;
    }

    // ---- Edición libre de módulos: geometría de la retícula --------------------------------------------------
    // Todo en coordenadas de la retícula (columna/fila 1-based). Los tamaños de pista vienen del navegador.

    const clampInt = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

    /** Índice (1-based) de la pista que contiene el desplazamiento; los canales se reparten entre las pistas vecinas. */
    function trackAt(tracks, gap, offset) {
        let pos = 0;
        for (let i = 0; i < tracks.length; i++) {
            const end = pos + tracks[i];
            if (offset < end + gap / 2) return i + 1;
            pos = end + gap;
        }
        return tracks.length;
    }

    /** Posición y tamaño (px) de 'count' pistas a partir de 'start' (1-based). */
    function trackSpan(tracks, gap, start, count) {
        let offset = 0;
        for (let i = 0; i < start - 1; i++) offset += tracks[i] + gap;
        let size = 0;
        for (let i = start - 1; i < start - 1 + count && i < tracks.length; i++) size += tracks[i] + (i > start - 1 ? gap : 0);
        return { offset, size };
    }

    /** Mueve un módulo conservando su tamaño. 'at' = celda bajo el puntero; 'grab' = desplazamiento de agarre dentro del módulo. */
    function moveSlot(slot, at, grab, cols, rows) {
        return {
            c: clampInt(at.col - grab.col, 1, cols - slot.cs + 1),
            cs: slot.cs,
            r: clampInt(at.row - grab.row, 1, rows - slot.rs + 1),
            rs: slot.rs
        };
    }

    /**
     * Redimensiona arrastrando un borde o esquina ('n','s','e','w' y combinaciones: 'se', 'nw'…).
     * El borde arrastrado se ajusta a la celda bajo el puntero sin cruzar el borde opuesto; mínimo 1×1.
     */
    function resizeSlot(slot, handle, at, cols, rows) {
        let left = slot.c, top = slot.r;
        let right = slot.c + slot.cs - 1, bottom = slot.r + slot.rs - 1;
        if (handle.includes('w')) left = clampInt(at.col, 1, right);
        if (handle.includes('e')) right = clampInt(at.col, left, cols);
        if (handle.includes('n')) top = clampInt(at.row, 1, bottom);
        if (handle.includes('s')) bottom = clampInt(at.row, top, rows);
        return { c: left, cs: right - left + 1, r: top, rs: bottom - top + 1 };
    }

    /**
     * El margen solo se puede invadir por los lados del módulo que tocan el borde de la retícula: un módulo que ya no
     * llega al borde pierde ese lado. Devuelve {t,r,b,l} (solo los lados con valor) o null.
     */
    function normalizeOverhang(slot, over, cols, rows) {
        const o = sanitizeOverhang(over);
        if (!o || !slot) return null;
        const out = {};
        if (o.t && slot.r === 1) out.t = o.t;
        if (o.b && slot.r + slot.rs - 1 === rows) out.b = o.b;
        if (o.l && slot.c === 1) out.l = o.l;
        if (o.r && slot.c + slot.cs - 1 === cols) out.r = o.r;
        return Object.keys(out).length ? out : null;
    }

    /** Distancia (px, entera) que el puntero ha pasado del borde de la retícula hacia el borde de la hoja, acotada. */
    function overhangAmount(pointer, edge, max, dir) {
        const d = Math.round(dir * (pointer - edge));
        if (!Number.isFinite(d)) return 0;
        return Math.max(0, Math.min(Math.max(0, Math.round(max)), d));
    }

    function slotsOverlap(a, b) {
        return a.c < b.c + b.cs && b.c < a.c + a.cs && a.r < b.r + b.rs && b.r < a.r + a.rs;
    }

    function slotsEqual(a, b) {
        return a.c === b.c && a.cs === b.cs && a.r === b.r && a.rs === b.rs;
    }

    // ---- Diseños (favoritos) -------------------------------------------------------------------------------
    // Un diseño es la parte "de estilo" del documento: tipografía, retícula, plantillas, papel y paleta.
    // No incluye textos ni fotos: se puede aplicar a cualquier contenido.
    const DESIGN_KEYS = [
        'cols', 'rows', 'gap', 'margin', 'paperTheme', 'fontPair', 'tracking', 'leading', 'wordSpacing',
        'bodyAlign', 'hyphens', 'balance', 'dropCap', 'dropCapStyle', 'photoTextShield', 'accentColor', 'accentName', 'imageFilter',
        'paperFormat', 'baselineStep', 'showBaselineSubgrid', 'snapToBaseline', 'gridFamily',
        'currentTemplateIndex', 'mirrorHorizontal'
    ];
    const MAX_FAVORITES = 40;
    const MAX_THUMB_LENGTH = 120 * 1024;
    const THUMB_RE = /^data:image\/(?:jpeg|png|webp);base64,[a-z0-9+/=]+$/i;
    const FAVORITE_ID_RE = /^[a-z0-9_]{1,40}$/i;

    const clonePlain = (v) => JSON.parse(JSON.stringify(v));

    /** Extrae el diseño de un documento (estado o payload). */
    function extractDesign(doc) {
        const design = {};
        DESIGN_KEYS.forEach(k => { if (doc[k] !== undefined) design[k] = doc[k]; });
        if (doc.customPaperBg !== undefined) design.customPaperBg = doc.customPaperBg;
        if (doc.trendFonts !== undefined) design.trendFonts = doc.trendFonts ? clonePlain(doc.trendFonts) : null;
        if (doc.currentSlots) design.currentSlots = clonePlain(doc.currentSlots);
        if (doc.zine && Array.isArray(doc.zine.panels)) {
            const cur = Number.isInteger(doc.zine.cur) ? doc.zine.cur : 0;
            design.zine = {
                cur,
                panels: doc.zine.panels.map((p, i) => {
                    if (i === cur || !p) return null;
                    return {
                        currentTemplateIndex: p.currentTemplateIndex,
                        mirrorHorizontal: !!p.mirrorHorizontal,
                        currentSlots: clonePlain(p.currentSlots || {})
                    };
                })
            };
        }
        if (doc.left) {
            design.left = {
                currentTemplateIndex: doc.left.currentTemplateIndex,
                mirrorHorizontal: doc.left.mirrorHorizontal,
                currentSlots: clonePlain(doc.left.currentSlots || {})
            };
        }
        return design;
    }

    /** Valida un diseño guardado: reutiliza las reglas del proyecto y descarta textos/fotos. */
    function sanitizeDesign(raw, ctx) {
        const r = sanitizeProject(raw, ctx);
        if (!r.ok) return { ok: false, design: {}, warnings: r.warnings };
        const design = {};
        DESIGN_KEYS.forEach(k => { if (r.state[k] !== undefined) design[k] = r.state[k]; });
        if (hasOwn(r.state, 'customPaperBg')) design.customPaperBg = r.state.customPaperBg;
        if (hasOwn(r.state, 'trendFonts')) design.trendFonts = r.state.trendFonts ? clonePlain(r.state.trendFonts) : null;
        if (r.state.currentSlots) design.currentSlots = r.state.currentSlots;
        if (r.state.zine) {
            const panels = r.state.zine.panels.map(p => {
                if (!p) return null;
                const { modules, ...layout } = p;
                return Object.keys(layout).length ? layout : null;
            });
            design.zine = { cur: r.state.zine.cur, panels };
        }
        if (r.state.left) {
            const { modules, ...layout } = r.state.left;
            if (Object.keys(layout).length) design.left = layout;
        }
        return { ok: Object.keys(design).length > 0, design, warnings: r.warnings };
    }

    /** JSON con claves ordenadas: permite comparar diseños sin depender del orden de las propiedades. */
    function stableStringify(value) {
        if (Array.isArray(value)) return '[' + value.map(stableStringify).join(',') + ']';
        if (value && typeof value === 'object') {
            return '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + stableStringify(value[k])).join(',') + '}';
        }
        return JSON.stringify(value);
    }

    /** Valida la lista de favoritos leída de localStorage. Descarta entradas corruptas sin tumbar el resto. */
    function sanitizeFavorites(list, ctx, limit = MAX_FAVORITES) {
        if (!Array.isArray(list)) return [];
        const seen = new Set();
        const out = [];
        for (const item of list) {
            if (out.length >= limit) break;
            if (!isPlainObject(item) || typeof item.id !== 'string' || !FAVORITE_ID_RE.test(item.id) || seen.has(item.id)) continue;
            const result = sanitizeDesign(item.design, ctx);
            if (!result.ok) continue;
            seen.add(item.id);
            out.push({
                id: item.id,
                name: (typeof item.name === 'string' && item.name.trim() ? item.name.trim() : 'Favorito').slice(0, 60),
                created: Number.isFinite(item.created) ? item.created : 0,
                design: result.design,
                thumb: typeof item.thumb === 'string' && item.thumb.length <= MAX_THUMB_LENGTH && THUMB_RE.test(item.thumb) ? item.thumb : null
            });
        }
        return out;
    }

    // ---- Recuento de diseños posibles en el modo aleatorio -------------------------------------------------------

    /**
     * Cuántos diseños distintos puede producir el cambio aleatorio (Espacio en presentación):
     *   estilo tipográfico × paleta × (familia de retícula × plantilla × espejo) [× plantilla de la hoja izquierda en pliego].
     * En pliego la hoja izquierda lleva siempre una plantilla distinta de la derecha (si la familia tiene más de una)
     * y la composición contraria.
     *
     * templatesPerFamily: nº de plantillas de cada familia, p. ej. [5, 2, 2, 2, 1].
     */
    function countDesignCombinations({ fonts, palettes, templatesPerFamily }, spread = false) {
        let layouts = 0;
        for (const n of templatesPerFamily) {
            const right = n * 2; // plantilla × espejo
            layouts += spread ? right * Math.max(n - 1, 1) : right;
        }
        return { fonts, palettes, layouts, total: fonts * palettes * layouts };
    }

    /** Claves de módulos de texto que se solapan con fotos del layout o zonas de imagen extra (p. ej. fotos puente). */
    function findTextImageOverlaps(slots, extraImageZones = []) {
        if (!slots || typeof slots !== 'object') return [];
        const textKeys = ['masthead', 'headline', 'deck', 'body1', 'quote', 'colophon'];
        const imgKeys = ['heroImg', 'secondaryImg'];
        const zones = [];
        imgKeys.forEach(k => { if (slots[k]) zones.push(slots[k]); });
        if (Array.isArray(extraImageZones)) {
            extraImageZones.forEach(z => { if (z) zones.push(z); });
        }
        if (!zones.length) return [];
        return textKeys.filter(k => slots[k] && zones.some(z => slotsOverlap(slots[k], z)));
    }

    /** Calcula la proporción [0..1] del área de `a` cubierta por `b`. Acepta `{left,top,right,bottom}` o `{x,y,width,height}`. */
    function rectOverlapRatio(a, b) {
        if (!a || !b) return 0;
        const norm = (r) => {
            const x1 = Number.isFinite(r.left) ? r.left : (Number.isFinite(r.x) ? r.x : 0);
            const y1 = Number.isFinite(r.top) ? r.top : (Number.isFinite(r.y) ? r.y : 0);
            const x2 = Number.isFinite(r.right) ? r.right : x1 + (Number.isFinite(r.width) ? r.width : 0);
            const y2 = Number.isFinite(r.bottom) ? r.bottom : y1 + (Number.isFinite(r.height) ? r.height : 0);
            return { x1, y1, x2, y2 };
        };
        const ra = norm(a);
        const rb = norm(b);
        const areaA = Math.max(0, ra.x2 - ra.x1) * Math.max(0, ra.y2 - ra.y1);
        const areaB = Math.max(0, rb.x2 - rb.x1) * Math.max(0, rb.y2 - rb.y1);
        if (areaA <= 0 || areaB <= 0) return 0;
        const ix = Math.max(0, Math.min(ra.x2, rb.x2) - Math.max(ra.x1, rb.x1));
        const iy = Math.max(0, Math.min(ra.y2, rb.y2) - Math.max(ra.y1, rb.y1));
        return Math.min(1, (ix * iy) / areaA);
    }

    const SHIELD_DARK = [10, 10, 12];
    const SHIELD_LIGHT_TEXT = '#fafafa';

    /**
     * Estilo de un escudo de legibilidad para texto sobre foto. Puro: devuelve valores CSS listos para aplicar
     * (o null si no hay escudo). paper/ink son [r,g,b]; opacity y blur son opcionales (se acotan).
     * 'pdfBg' es el relleno plano equivalente que usan las exportaciones que no soportan degradados ni desenfoque.
     */
    function computeShieldStyle(kind, opts = {}) {
        if (!PHOTO_TEXT_SHIELDS.includes(kind) || kind === 'none') return null;
        const paper = Array.isArray(opts.paper) ? opts.paper : [255, 255, 255];
        const ink = Array.isArray(opts.ink) ? opts.ink : [9, 9, 11];
        const num = (v, lo, hi, fb) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : fb);
        const rgba = (c, a) => `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${Math.round(a * 1000) / 1000})`;
        const hex = (c) => '#' + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
        const out = { kind, bg: null, image: null, blur: null, fg: hex(ink), textShadow: null, border: null, pad: true, pdfBg: null };
        if (kind === 'frosted') {
            const op = num(opts.opacity, 0.15, 0.98, 0.62);
            const bl = Math.round(num(opts.blur, 0, 20, 8));
            out.bg = rgba(paper, op);
            out.blur = bl > 0 ? `blur(${bl}px) saturate(1.15)` : null;
            out.border = rgba(ink, 0.1);
            out.pdfBg = out.bg;
        } else if (kind === 'scrim') {
            const op = num(opts.opacity, 0.15, 0.98, 0.55);
            out.bg = rgba(SHIELD_DARK, op);
            out.fg = SHIELD_LIGHT_TEXT;
            out.pdfBg = out.bg;
        } else if (kind === 'gradient') {
            const op = num(opts.opacity, 0.15, 0.98, 0.8);
            out.image = `linear-gradient(to top, ${rgba(SHIELD_DARK, op)} 0%, ${rgba(SHIELD_DARK, op * 0.6)} 55%, ${rgba(SHIELD_DARK, 0)} 100%)`;
            out.fg = SHIELD_LIGHT_TEXT;
            out.pdfBg = rgba(SHIELD_DARK, op * 0.5);
        } else if (kind === 'highlight') {
            const op = num(opts.opacity, 0.15, 0.98, 0.94);
            out.bg = rgba(paper, op);
            out.pdfBg = out.bg;
        } else if (kind === 'knockout') {
            const op = num(opts.opacity, 0.15, 0.98, 0.9);
            out.textShadow = `0 0 2px ${rgba(paper, op)}, 0 0 8px ${rgba(paper, op)}, 0 0 16px ${rgba(paper, op * 0.8)}`;
            out.pad = false;
        }
        return out;
    }

    return {
        computeShieldStyle,
        countDesignCombinations,
        trackAt,
        trackSpan,
        moveSlot,
        resizeSlot,
        slotsOverlap,
        slotsEqual,
        findTextImageOverlaps,
        rectOverlapRatio,
        PHOTO_TEXT_SHIELDS,
        BLOCK_BACKDROPS,
        DESIGN_KEYS,
        MAX_FAVORITES,
        extractDesign,
        sanitizeDesign,
        stableStringify,
        sanitizeFavorites,
        MODULE_KEYS,
        INFOGRAPHIC_MODULE_KEYS,
        ALL_MODULE_KEYS,
        MODULE_FIELDS,
        computeTemplateSlots,
        FONT_PAIRS,
        TEXT_ALIGNS,
        normalizeHex,
        sanitizeProject,
        sanitizeOverhang,
        normalizeOverhang,
        overhangAmount,
        ZINE_PANEL_COUNT,
        BLOCK_FONTS,
        sanitizeBlockStyle,
        sanitizeTrendFonts,
        createHistory,
        buildThemeTexts
    };
});
