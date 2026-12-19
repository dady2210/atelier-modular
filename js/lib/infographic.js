// Lógica pura del modo Infografía: formatos, estilos creativos, paletas accesibles (Okabe-Ito),
// 18 gráficos vectoriales SVG (Tufte, Cairo, Meirelles, Neurath/ISOTYPE + prensa técnica + mapas),
// KPIs, cronologías, datasets temáticos, parsers de editor/IA y auditoría de rigor infográfico. Sin DOM; probado en Node.
(function (root, factory) {
    const isNode = typeof module === 'object' && module.exports;
    const api = factory(isNode ? require('./text.js') : root, isNode ? require('./svg-library.js') : root);
    if (isNode) {
        module.exports = api;
    } else {
        Object.assign(root, api);
    }
})(typeof self !== 'undefined' ? self : globalThis, function (textLib, svgLib) {
    const escapeHtml = (textLib && textLib.escapeHtml) || (v => String(v == null ? '' : v)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'));
    const matchSvgIcon = svgLib && svgLib.matchSvgIcon;
    const renderSvgIconSnippet = svgLib && svgLib.renderSvgIconSnippet;

    // ---- Formatos, estilos creativos y paletas de datos --------------------------------------------
    const INFOGRAPHIC_FORMATS = {
        poster_a4: {
            id: 'poster_a4',
            label: 'A4',
            longLabel: 'Lámina A4 (210×297 mm)',
            paperFormat: 'a4',
            landscapePaperFormat: 'a4l',
            supportsLandscape: true,
            supportsSpread: true,
            baselineStep: 16,
            margin: 20,
            gap: 10,
            defaultCount: 1,
            isIg: false,
            desc: 'Lámina editorial A4 lista para imprimir o compartir (vertical, horizontal o doble página).'
        },
        poster_a3: {
            id: 'poster_a3',
            label: 'A3',
            longLabel: 'Póster A3 (297×420 mm)',
            paperFormat: 'a3',
            landscapePaperFormat: 'a3l',
            supportsLandscape: true,
            supportsSpread: true,
            baselineStep: 18,
            margin: 26,
            gap: 12,
            defaultCount: 1,
            isIg: false,
            desc: 'Gran formato A3 con espacio para atlas visual, anatomías y múltiples series.'
        },
        long_vertical: {
            id: 'long_vertical',
            label: '2:3 Larga',
            longLabel: 'Infografía Larga (210×340 mm)',
            paperFormat: 'infog_tall',
            landscapePaperFormat: 'infog_wide',
            supportsLandscape: true,
            supportsSpread: true,
            baselineStep: 16,
            margin: 20,
            gap: 10,
            defaultCount: 1,
            isIg: false,
            desc: 'Lámina 2:3 extendida (o panorámica 3:2 en horizontal) para recorridos y cronologías.'
        },
        ig_feed: {
            id: 'ig_feed',
            label: 'IG 4:5',
            longLabel: 'IG Feed 4:5 (1080×1350 px)',
            paperFormat: 'ig_portrait',
            landscapePaperFormat: null,
            supportsLandscape: false,
            supportsSpread: false,
            baselineStep: 16,
            margin: 24,
            gap: 10,
            defaultCount: 1,
            isIg: true,
            wPx: 1080,
            hPx: 1350,
            safeInsets: { top: 24, right: 24, bottom: 24, left: 24 },
            desc: 'Infografía única 4:5 optimizada para feed de Instagram (zona segura 1012×1350 px).'
        },
        ig_carousel: {
            id: 'ig_carousel',
            label: 'Carrusel IG',
            longLabel: 'Carrusel Infográfico 4:5 (1080×1350 px)',
            paperFormat: 'ig_portrait',
            landscapePaperFormat: null,
            supportsLandscape: false,
            supportsSpread: false,
            baselineStep: 16,
            margin: 24,
            gap: 10,
            defaultCount: 5,
            minCount: 3,
            maxCount: 10,
            isIg: true,
            wPx: 1080,
            hPx: 1350,
            safeInsets: { top: 24, right: 24, bottom: 24, left: 24 },
            desc: 'Secuencia narrativa de 3 a 10 placas infográficas 4:5 listas para deslizar.'
        },
        ig_story: {
            id: 'ig_story',
            label: 'Historia 9:16',
            longLabel: 'Historia Infográfica 9:16 (1080×1920 px)',
            paperFormat: 'ig_story',
            landscapePaperFormat: null,
            supportsLandscape: false,
            supportsSpread: false,
            baselineStep: 18,
            margin: 28,
            gap: 10,
            defaultCount: 1,
            isIg: true,
            wPx: 1080,
            hPx: 1920,
            safeInsets: { top: 125, right: 28, bottom: 170, left: 28 },
            desc: 'Infografía vertical 9:16 respetando la UI superior (250 px) e inferior (340 px).'
        }
    };
    const INFOGRAPHIC_FORMAT_IDS = Object.keys(INFOGRAPHIC_FORMATS);

    const INFOGRAPHIC_STYLES = {
        editorial_swiss: {
            id: 'editorial_swiss',
            label: 'Prensa Suiza',
            desc: 'Máximo data-ink ratio (Tufte/Brockmann): filetes precisos, etiquetas directas y cifras tabulares.'
        },
        isotype_poster: {
            id: 'isotype_poster',
            label: 'Cartel ISOTYPE',
            desc: 'Inspirado en Otto Neurath y Nigel Holmes: alto impacto cromático, pictogramas y bloques geométricos.'
        },
        data_zine: {
            id: 'data_zine',
            label: 'Data-Zine',
            desc: 'Estética editorial contemporánea con marcos rotulados, cintas y acentos expresivos.'
        },
        monograph_dark: {
            id: 'monograph_dark',
            label: 'Atlas Científico',
            desc: 'Lámina de atlas técnico con retícula analítica fina, bordes de precisión y jerarquía calma.'
        },
        tech_press: {
            id: 'tech_press',
            label: 'Prensa Técnica',
            desc: 'Corte editorial cian/coral inspirado en infografía periodística (isometrías, viñetas y pines).'
        },
        magazine_atlas: {
            id: 'magazine_atlas',
            label: 'Atlas Revista',
            desc: 'Reportaje visual de doble página en paleta cálida terracota/petróleo y retícula editorial.'
        }
    };
    const INFOGRAPHIC_STYLE_IDS = Object.keys(INFOGRAPHIC_STYLES);

    const INFOGRAPHIC_DATA_PALETTES = {
        editorial_ink: {
            id: 'editorial_ink',
            label: 'Tinta Editorial',
            desc: 'Tinta acento activa + escala tonal del papel (máxima sobriedad Tufte).',
            colors: null
        },
        okabe_ito: {
            id: 'okabe_ito',
            label: 'Okabe-Ito (Accesible)',
            desc: 'Estándar universitario seguro para daltonismo (6 tintas distinguibles).',
            colors: ['#E69F00', '#56B4E9', '#009E73', '#0072B2', '#D55E00', '#CC79A7']
        },
        diverging_editorial: {
            id: 'diverging_editorial',
            label: 'Divergente Prensa',
            desc: 'Contraste editorial cálido/frío ideal para comparativas y tendencias.',
            colors: ['#d97706', '#0f766e', '#be123c', '#1d4ed8', '#6d28d9', '#475569']
        },
        tech_cyan_coral: {
            id: 'tech_cyan_coral',
            label: 'Cian & Coral (Prensa)',
            desc: 'Paleta de infografía periodística: cian técnico, coral alerta, petróleo y gris acero.',
            colors: ['#0891b2', '#f43f5e', '#0e7490', '#38bdf8', '#fb7185', '#334155']
        },
        atlas_terracotta: {
            id: 'atlas_terracotta',
            label: 'Atlas Terracota',
            desc: 'Tonos de magazine impreso: terracota, salvia, ocre, pizarra y granate.',
            colors: ['#c2410c', '#0f766e', '#b45309', '#334155', '#be185d', '#4d7c0f']
        }
    };
    const INFOGRAPHIC_DATA_PALETTE_IDS = Object.keys(INFOGRAPHIC_DATA_PALETTES);

    const INFOGRAPHIC_CHART_TYPES = {
        bars: { id: 'bars', label: 'Barras', desc: 'Comparación exacta desde base 0.' },
        lollipop: { id: 'lollipop', label: 'Lollipop', desc: 'Aguja fina y nodo circular (estilo NYT).' },
        donut: { id: 'donut', label: 'Anillo (Donut)', desc: 'Proporción parte-todo (máx. 6 porciones).' },
        waffle: { id: 'waffle', label: 'Waffle 10×10', desc: 'Matriz de 100 celdas para porcentajes claros.' },
        isotype: { id: 'isotype', label: 'ISOTYPE', desc: 'Pictograma de unidades (Otto Neurath).' },
        slope: { id: 'slope', label: 'Pendiente (Slope)', desc: 'Evolución A → B (Edward Tufte).' },
        radial: { id: 'radial', label: 'Radar', desc: 'Perfil multivariable sobre retícula concéntrica.' },
        isometric: { id: 'isometric', label: 'Isométrico 3D', desc: 'Bloques en perspectiva axonométrica con pines y leyenda.' },
        storyboard: { id: 'storyboard', label: 'Viñetas (1–6)', desc: 'Secuencia en paneles numerados con indicador de nivel.' },
        proportional: { id: 'proportional', label: 'Proporcional', desc: 'Círculos comparativos escalados por área (√valor).' },
        anatomy: { id: 'anatomy', label: 'Anatomía', desc: 'Corte esquemático central con pines A–F y líneas guía.' },
        treemap: { id: 'treemap', label: 'Treemap', desc: 'Bloques jerárquicos proporcionales al área total.' },
        sankey: { id: 'sankey', label: 'Flujo (Sankey)', desc: 'Cintas Bézier desde el origen hacia cada categoría.' },
        pyramid: { id: 'pyramid', label: 'Pirámide / Capas', desc: 'Estratos o embudo apilado ordenado de base a cima.' },
        scatter: { id: 'scatter', label: 'Dispersión XY', desc: 'Relación entre dos variables (usar A=x>y).' },
        heatmap: { id: 'heatmap', label: 'Mapa de calor', desc: 'Matriz de intensidad secuencial con escala de color.' },
        area: { id: 'area', label: 'Área / Línea', desc: 'Evolución temporal continua desde base 0.' },
        geo: { id: 'geo', label: 'Mapa / Silueta', desc: 'Silueta geográfica offline con pines proporcionales.' }
    };
    const INFOGRAPHIC_CHART_TYPE_IDS = Object.keys(INFOGRAPHIC_CHART_TYPES);

    // ---- Utilidades de color -----------------------------------------------------------------------
    function hexToRgb(hex) {
        const clean = String(hex || '').trim().replace(/^#/, '');
        if (/^[0-9a-f]{3}$/i.test(clean)) {
            return clean.split('').map(c => parseInt(c + c, 16));
        }
        if (/^[0-9a-f]{6}$/i.test(clean)) {
            return [parseInt(clean.slice(0, 2), 16), parseInt(clean.slice(2, 4), 16), parseInt(clean.slice(4, 6), 16)];
        }
        return [24, 24, 27];
    }

    function rgbToHex(r, g, b) {
        const h = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
        return `#${h(r)}${h(g)}${h(b)}`;
    }

    function mixHex(a, b, t) {
        const ra = hexToRgb(a), rb = hexToRgb(b);
        const k = Math.max(0, Math.min(1, t));
        return rgbToHex(ra[0] + (rb[0] - ra[0]) * k, ra[1] + (rb[1] - ra[1]) * k, ra[2] + (rb[2] - ra[2]) * k);
    }

    function rgbaStr(hex, alpha) {
        const [r, g, b] = hexToRgb(hex);
        return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
    }

    function resolveInfographicPalette(paletteId, { accent = '#f59e0b', ink = '#18181b', paper = '#ffffff', isLight = true } = {}) {
        const def = INFOGRAPHIC_DATA_PALETTES[paletteId];
        if (def && Array.isArray(def.colors)) return def.colors.slice();
        return [
            accent,
            mixHex(ink, paper, isLight ? 0.22 : 0.28),
            mixHex(accent, ink, 0.42),
            mixHex(ink, paper, isLight ? 0.44 : 0.48),
            mixHex(accent, paper, 0.35),
            mixHex(ink, paper, isLight ? 0.62 : 0.62)
        ];
    }

    function normalizeInfographicFormat(id) {
        return INFOGRAPHIC_FORMATS[id] ? id : 'poster_a4';
    }
    function normalizeInfographicOrientation(orientation, format = 'poster_a4') {
        const spec = INFOGRAPHIC_FORMATS[normalizeInfographicFormat(format)];
        if (spec.isIg || !spec.supportsLandscape) return 'portrait';
        return orientation === 'landscape' ? 'landscape' : 'portrait';
    }
    function resolveInfographicPaperFormat(format, orientation = 'portrait') {
        const spec = INFOGRAPHIC_FORMATS[normalizeInfographicFormat(format)];
        const ori = normalizeInfographicOrientation(orientation, spec.id);
        return (ori === 'landscape' && spec.landscapePaperFormat) ? spec.landscapePaperFormat : spec.paperFormat;
    }
    function normalizeInfographicStyle(id) {
        return INFOGRAPHIC_STYLES[id] ? id : 'editorial_swiss';
    }
    function normalizeInfographicDataPalette(id) {
        return INFOGRAPHIC_DATA_PALETTES[id] ? id : 'editorial_ink';
    }
    function normalizeInfographicCount(format, count) {
        const spec = INFOGRAPHIC_FORMATS[normalizeInfographicFormat(format)];
        if (spec.id !== 'ig_carousel') return 1;
        const n = parseInt(count, 10);
        if (!Number.isFinite(n)) return spec.defaultCount;
        return Math.max(spec.minCount || 3, Math.min(spec.maxCount || 10, n));
    }

    // ---- Formateo de números y truncado seguro -----------------------------------------------------
    function numVal(v, fallback = 0) {
        const n = typeof v === 'number' ? v : parseFloat(String(v == null ? '' : v).replace(',', '.'));
        return Number.isFinite(n) ? n : fallback;
    }

    function fmtNum(v) {
        const n = numVal(v, 0);
        if (Math.abs(n) >= 100 || Math.abs(n - Math.round(n)) < 0.05) return String(Math.round(n));
        return n.toFixed(1).replace('.', ',');
    }

    function shortLabel(text, maxLen = 18) {
        const s = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
        return s.length > maxLen ? s.slice(0, maxLen - 1).trimEnd() + '…' : s;
    }

    function isCompactUnit(unit) {
        const u = String(unit == null ? '' : unit).trim();
        if (!u) return true;
        return u.length <= 3 && !/\s/.test(u);
    }

    function formatInlineValue(v, unit) {
        const num = fmtNum(v);
        const u = String(unit == null ? '' : unit).trim();
        if (!u || !isCompactUnit(u)) return num;
        if (u === '%' || u.length === 1) return `${num}${u}`;
        return `${num} ${u}`;
    }

    function estimateTextWidth(str, fontSize) {
        return Array.from(String(str || '')).length * fontSize * 0.62;
    }

    function normalizeSeries(series, chartType) {
        const list = Array.isArray(series) ? series : [];
        const clean = list
            .filter(item => item && typeof item === 'object')
            .map((item, idx) => {
                const label = String(item.label || `Serie ${idx + 1}`).trim().slice(0, 40);
                const value = Math.max(0, numVal(item.value, 0));
                const value2 = item.value2 !== undefined && item.value2 !== null && item.value2 !== ''
                    ? Math.max(0, numVal(item.value2, value))
                    : (chartType === 'slope' ? Math.max(0, numVal(item.prev, Math.round(value * 0.7))) : undefined);
                const out = { label, value };
                if (value2 !== undefined) out.value2 = value2;
                if (item.highlight) out.highlight = true;
                return out;
            })
            .slice(0, 12);
        return clean;
    }

    // ---- 7 Gráficos SVG vectoriales (colores resueltos explícitamente, sin var(--*)) --------------
    function renderBarsSvg(series, { unit, palette, ink, muted, style }) {
        const W = 360, H = 200;
        const maxVal = Math.max(1, ...series.map(s => s.value));
        const valLabels = series.map(s => formatInlineValue(s.value, unit));
        const maxValWidth = Math.max(...valLabels.map(l => estimateTextWidth(l, 9.5)), estimateTextWidth(formatInlineValue(maxVal, unit), 8.5));
        const padL = 104;
        const padR = Math.max(38, Math.min(82, Math.ceil(maxValWidth + 16)));
        const padT = 14, padB = 20;
        const plotW = Math.max(110, W - padL - padR);
        const plotH = H - padT - padB;
        const rowH = plotH / Math.max(1, series.length);
        const barH = Math.max(8, Math.min(22, rowH * 0.62));
        const hasHighlight = series.some(s => s.highlight);
        const rx = style === 'editorial_swiss' ? 0 : (style === 'data_zine' ? 3 : 2);

        const tickStops = plotW >= 140 ? [0, 0.5, 1] : [0, 1];
        const ticks = tickStops.map(f => {
            const x = padL + plotW * f;
            const label = f === 0 ? '0' : formatInlineValue(maxVal * f, unit);
            return `<line x1="${x.toFixed(1)}" y1="${padT - 2}" x2="${x.toFixed(1)}" y2="${(H - padB).toFixed(1)}" stroke="${rgbaStr(ink, f === 0 ? 0.55 : 0.14)}" stroke-width="${f === 0 ? 1.1 : 0.7}"${f === 0 ? '' : ' stroke-dasharray="2 3"'}/>` +
                `<text x="${x.toFixed(1)}" y="${(H - 5).toFixed(1)}" text-anchor="${f === 0 ? 'start' : (f === 1 ? 'end' : 'middle')}" font-family="JetBrains Mono, monospace" font-size="8.2" fill="${muted}">${escapeHtml(label)}</text>`;
        }).join('');

        const bars = series.map((s, i) => {
            const cy = padT + rowH * i + rowH / 2;
            const w = Math.max(2, (s.value / maxVal) * plotW);
            const col = palette.length === 6 && palette[0] === '#E69F00'
                ? palette[i % palette.length]
                : (hasHighlight ? (s.highlight ? palette[0] : palette[1]) : (i === 0 ? palette[0] : palette[Math.min(i, palette.length - 1)]));
            const valStr = valLabels[i];
            const tx = Math.min(W - 6, padL + w + 6);
            return `<text x="${(padL - 8).toFixed(1)}" y="${(cy + 3.5).toFixed(1)}" text-anchor="end" font-family="Inter, sans-serif" font-size="9.5" font-weight="${s.highlight || i === 0 ? '700' : '500'}" fill="${ink}">${escapeHtml(shortLabel(s.label, 15))}</text>` +
                `<rect x="${padL}" y="${(cy - barH / 2).toFixed(1)}" width="${w.toFixed(1)}" height="${barH.toFixed(1)}" rx="${rx}" fill="${col}"/>` +
                `<text x="${tx.toFixed(1)}" y="${(cy + 3.5).toFixed(1)}" font-family="JetBrains Mono, monospace" font-size="9.2" font-weight="700" fill="${ink}">${escapeHtml(valStr)}</text>`;
        }).join('');

        return { W, H, body: ticks + bars };
    }

    function renderLollipopSvg(series, { unit, palette, ink, paper, muted }) {
        const W = 360, H = 200;
        const maxVal = Math.max(1, ...series.map(s => s.value));
        const valLabels = series.map(s => formatInlineValue(s.value, unit));
        const maxValWidth = Math.max(...valLabels.map(l => estimateTextWidth(l, 9.2)));
        const padL = 104;
        const padR = Math.max(42, Math.min(82, Math.ceil(maxValWidth + 20)));
        const padT = 16, padB = 20;
        const plotW = Math.max(110, W - padL - padR);
        const plotH = H - padT - padB;
        const rowH = plotH / Math.max(1, series.length);

        const base = `<line x1="${padL}" y1="${padT - 2}" x2="${padL}" y2="${H - padB}" stroke="${rgbaStr(ink, 0.55)}" stroke-width="1.1"/>` +
            `<line x1="${padL + plotW * 0.5}" y1="${padT - 2}" x2="${padL + plotW * 0.5}" y2="${H - padB}" stroke="${rgbaStr(ink, 0.14)}" stroke-width="0.7" stroke-dasharray="2 3"/>` +
            `<text x="${padL}" y="${H - 5}" font-family="JetBrains Mono, monospace" font-size="8.2" fill="${muted}">0</text>` +
            `<text x="${padL + plotW}" y="${H - 5}" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="8.2" fill="${muted}">${escapeHtml(formatInlineValue(maxVal, unit))}</text>`;

        const items = series.map((s, i) => {
            const cy = padT + rowH * i + rowH / 2;
            const x = padL + (s.value / maxVal) * plotW;
            const col = palette[i % palette.length];
            const valStr = valLabels[i];
            return `<text x="${padL - 8}" y="${(cy + 3.5).toFixed(1)}" text-anchor="end" font-family="Inter, sans-serif" font-size="9.5" font-weight="${i === 0 || s.highlight ? '700' : '500'}" fill="${ink}">${escapeHtml(shortLabel(s.label, 15))}</text>` +
                `<line x1="${padL}" y1="${cy.toFixed(1)}" x2="${x.toFixed(1)}" y2="${cy.toFixed(1)}" stroke="${rgbaStr(col, 0.78)}" stroke-width="2.4"/>` +
                `<circle cx="${x.toFixed(1)}" cy="${cy.toFixed(1)}" r="5.6" fill="${col}" stroke="${paper}" stroke-width="1.5"/>` +
                `<text x="${(x + 9).toFixed(1)}" y="${(cy + 3.5).toFixed(1)}" font-family="JetBrains Mono, monospace" font-size="9.2" font-weight="700" fill="${ink}">${escapeHtml(valStr)}</text>`;
        }).join('');

        return { W, H, body: base + items };
    }

    function renderDonutSvg(series, { unit, palette, ink, paper, muted }) {
        const W = 360, H = 200;
        const cx = 104, cy = 100, r = 68;
        const strokeW = 24;
        const circ = 2 * Math.PI * r;
        const total = Math.max(0.001, series.reduce((acc, s) => acc + Math.max(0, s.value), 0));

        let offset = 0;
        const arcs = series.map((s, i) => {
            const frac = Math.max(0, s.value) / total;
            const dash = frac * circ;
            const gap = series.length > 1 ? 1.8 : 0;
            const col = palette[i % palette.length];
            const el = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${col}" stroke-width="${strokeW}" stroke-dasharray="${Math.max(0.5, dash - gap).toFixed(2)} ${circ.toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 ${cx} ${cy})"/>`;
            offset += dash;
            return el;
        }).join('');

        const track = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${rgbaStr(ink, 0.08)}" stroke-width="${strokeW}"/>`;
        const topItem = series.slice().sort((a, b) => b.value - a.value)[0] || { label: '', value: 0 };
        const centerPct = unit === '%' ? `${fmtNum(topItem.value)}%` : `${Math.round((topItem.value / total) * 100)}%`;
        const center = `<circle cx="${cx}" cy="${cy}" r="${r - strokeW / 2 - 2}" fill="${paper}"/>` +
            `<text x="${cx}" y="${cy - 2}" text-anchor="middle" font-family="Inter, sans-serif" font-size="22" font-weight="800" fill="${ink}">${escapeHtml(centerPct)}</text>` +
            `<text x="${cx}" y="${cy + 14}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="8" fill="${muted}">${escapeHtml(shortLabel(topItem.label, 14).toUpperCase())}</text>`;

        const legY0 = Math.max(24, (H - series.length * 24) / 2 + 12);
        const legend = series.slice(0, 7).map((s, i) => {
            const y = legY0 + i * 24;
            const pct = Math.round((s.value / total) * 100);
            const col = palette[i % palette.length];
            return `<rect x="200" y="${(y - 8).toFixed(1)}" width="10" height="10" rx="2" fill="${col}"/>` +
                `<text x="216" y="${y.toFixed(1)}" font-family="Inter, sans-serif" font-size="9.5" font-weight="600" fill="${ink}">${escapeHtml(shortLabel(s.label, 16))}</text>` +
                `<text x="348" y="${y.toFixed(1)}" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="9" font-weight="700" fill="${muted}">${escapeHtml(unit === '%' ? `${fmtNum(s.value)}%` : `${pct}%`)}</text>`;
        }).join('');

        return { W, H, body: track + arcs + center + legend };
    }

    function renderWaffleSvg(series, { unit, palette, ink, muted }) {
        const W = 360, H = 200;
        const size = 14, gap = 3, cols = 10, rows = 10;
        const gridX = 18, gridY = 16;
        const total = series.reduce((a, s) => a + Math.max(0, s.value), 0);
        const isSinglePct = series.length === 1 || (unit === '%' && total <= 100.5 && series[0] && series[0].value > 0);
        const cells = [];
        if (series.length === 1) {
            const n = Math.max(0, Math.min(100, Math.round(series[0].value)));
            for (let i = 0; i < n; i++) cells.push(palette[0]);
            while (cells.length < 100) cells.push(rgbaStr(ink, 0.1));
        } else {
            const denom = (isSinglePct && total <= 100.5) ? 100 : Math.max(1, total);
            series.forEach((s, idx) => {
                const count = Math.round((Math.max(0, s.value) / denom) * 100);
                for (let k = 0; k < count && cells.length < 100; k++) cells.push(palette[idx % palette.length]);
            });
            while (cells.length < 100) cells.push(rgbaStr(ink, 0.1));
        }

        let rects = '';
        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                // Rellenado de abajo hacia arriba (lectura natural de cantidad)
                const idx = (rows - 1 - r) * cols + c;
                const x = gridX + c * (size + gap);
                const y = gridY + r * (size + gap);
                rects += `<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="2" fill="${cells[idx]}"/>`;
            }
        }

        const primary = series[0] || { label: 'Dato', value: 0 };
        const pctDisplay = unit === '%' ? `${fmtNum(primary.value)}%` : `${Math.round((primary.value / Math.max(1, total)) * 100)}%`;
        const sideX = 204;
        const head = `<text x="${sideX}" y="46" font-family="Inter, sans-serif" font-size="30" font-weight="900" fill="${palette[0]}">${escapeHtml(pctDisplay)}</text>` +
            `<text x="${sideX}" y="62" font-family="Inter, sans-serif" font-size="9.5" font-weight="600" fill="${ink}">${escapeHtml(shortLabel(primary.label, 20))}</text>` +
            `<line x1="${sideX}" y1="74" x2="346" y2="74" stroke="${rgbaStr(ink, 0.2)}" stroke-width="1"/>`;
        const legend = series.slice(0, 5).map((s, i) => {
            const y = 92 + i * 20;
            const labelVal = formatInlineValue(s.value, unit);
            return `<rect x="${sideX}" y="${y - 8}" width="9" height="9" rx="1.5" fill="${palette[i % palette.length]}"/>` +
                `<text x="${sideX + 14}" y="${y}" font-family="Inter, sans-serif" font-size="9" fill="${ink}">${escapeHtml(shortLabel(s.label, 13))}</text>` +
                `<text x="348" y="${y}" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="8.6" font-weight="700" fill="${muted}">${escapeHtml(labelVal)}</text>`;
        }).join('');

        return { W, H, body: rects + head + legend };
    }

    function renderIsotypeSvg(series, { unit, palette, ink, muted, chartTitle = '', iconId = null, customSvg = null }) {
        const W = 360, H = 200;
        const iconsMax = 10;
        const maxVal = Math.max(1, ...series.map(s => s.value));
        const valLabels = series.slice(0, 6).map(s => formatInlineValue(s.value, unit));
        const maxValWidth = Math.max(...valLabels.map(l => estimateTextWidth(l, 9.2)), 14);
        const padL = 96;
        const padR = Math.max(38, Math.min(72, Math.ceil(maxValWidth + 14)));
        const padT = 14, padB = 26;
        const plotW = Math.max(140, W - padL - padR - 8);
        const plotH = H - padT - padB;
        const rowH = plotH / Math.max(1, series.length);
        const stepX = plotW / iconsMax;
        const iconSize = Math.min(15.5, Math.max(9.5, stepX - 2.2));
        const iconScale = Math.min(1, (stepX - 2.5) / 11);

        const defaultIcon = customSvg || iconId || null;
        const resolveRowIcon = (label) => {
            if (customSvg) return customSvg;
            if (iconId) return iconId;
            if (matchSvgIcon) return matchSvgIcon(`${label} ${chartTitle}`, { fallbackId: 'body-person' });
            return null;
        };

        const drawGlyph = (iconObj, x, y, fill, opacity = 1, sz = iconSize) => {
            if (renderSvgIconSnippet && iconObj) {
                return renderSvgIconSnippet(iconObj, { x, y, size: sz, color: fill, opacity });
            }
            const op = opacity < 1 ? ` opacity="${opacity.toFixed(2)}"` : '';
            const sc = Math.min(1, sz / 12);
            return `<g transform="translate(${x.toFixed(1)},${y.toFixed(1)}) scale(${sc.toFixed(2)})"${op}>` +
                `<circle cx="6.5" cy="3.6" r="2.9" fill="${fill}"/>` +
                `<path d="M2.2 15.5 L2.2 9.4 Q2.2 7.2 4.4 7.2 L8.6 7.2 Q10.8 7.2 10.8 9.4 L10.8 15.5 Z" fill="${fill}"/>` +
                `</g>`;
        };

        const rows = series.slice(0, 6).map((s, i) => {
            const cy = padT + rowH * i + rowH / 2;
            const yTop = cy - iconSize / 2;
            const exact = (s.value / maxVal) * iconsMax;
            const full = Math.floor(exact + 0.001);
            const hasHalf = (exact - full) >= 0.3;
            const col = palette[i % palette.length];
            const rowIcon = resolveRowIcon(s.label);
            let glyphs = '';
            for (let k = 0; k < iconsMax; k++) {
                const gx = padL + k * stepX;
                if (k < full) glyphs += drawGlyph(rowIcon, gx, yTop, col, 1);
                else if (k === full && hasHalf) glyphs += drawGlyph(rowIcon, gx, yTop, col, 0.45);
                else glyphs += drawGlyph(rowIcon, gx, yTop, rgbaStr(ink, 0.16), 1);
            }
            const valStr = valLabels[i];
            return `<text x="${padL - 8}" y="${(cy + 3.5).toFixed(1)}" text-anchor="end" font-family="Inter, sans-serif" font-size="9.2" font-weight="${i === 0 ? '700' : '500'}" fill="${ink}">${escapeHtml(shortLabel(s.label, 14))}</text>` +
                glyphs +
                `<text x="${W - 8}" y="${(cy + 3.5).toFixed(1)}" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="9.0" font-weight="700" fill="${ink}">${escapeHtml(valStr)}</text>`;
        }).join('');

        const scalePerIcon = maxVal / iconsMax;
        const unitShort = isCompactUnit(unit) && unit ? (unit === '%' || unit.length === 1 ? unit : ' ' + unit) : ' u.';
        const legendTxt = shortLabel(`1 icono ≈ ${fmtNum(scalePerIcon)}${unitShort} · base 0 (ISOTYPE)`, 44);
        const keyIcon = defaultIcon || resolveRowIcon(series[0] ? series[0].label : chartTitle);
        const keyLine = `<line x1="${padL}" y1="${H - 19}" x2="${W - 8}" y2="${H - 19}" stroke="${rgbaStr(ink, 0.18)}" stroke-width="0.8"/>` +
            drawGlyph(keyIcon, padL, H - 16, palette[0], 1, 12.5 * Math.max(0.85, iconScale)) +
            `<text x="${padL + 16}" y="${H - 6}" font-family="JetBrains Mono, monospace" font-size="7.8" fill="${muted}">${escapeHtml(legendTxt)}</text>`;

        return { W, H, body: rows + keyLine };
    }

    function renderSlopeSvg(series, { unit, palette, ink, paper, muted, subtitle }) {
        const W = 360, H = 200;
        const x1 = 108, x2 = 252, padT = 28, padB = 18;
        const plotH = H - padT - padB;
        const pairs = series.slice(0, 6).map(s => ({
            label: s.label,
            a: s.value,
            b: s.value2 !== undefined ? s.value2 : Math.round(s.value * 1.15)
        }));
        const allVals = pairs.flatMap(p => [p.a, p.b]);
        const maxVal = Math.max(1, ...allVals);
        const minVal = Math.min(0, ...allVals);
        const span = Math.max(1, maxVal - minVal);
        const yOf = (v) => padT + plotH - ((v - minVal) / span) * plotH;

        const parts = String(subtitle || 'Antes → Ahora').split(/→|->|>|\//).map(t => t.trim()).filter(Boolean);
        const leftTitle = (parts[0] || 'BASE').slice(0, 14).toUpperCase();
        const rightTitle = (parts[1] || 'ACTUAL').slice(0, 14).toUpperCase();

        const guides = `<line x1="${x1}" y1="${padT - 8}" x2="${x1}" y2="${H - padB + 4}" stroke="${rgbaStr(ink, 0.25)}" stroke-width="1"/>` +
            `<line x1="${x2}" y1="${padT - 8}" x2="${x2}" y2="${H - padB + 4}" stroke="${rgbaStr(ink, 0.25)}" stroke-width="1"/>` +
            `<text x="${x1}" y="13" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="8.8" font-weight="700" fill="${muted}">${escapeHtml(leftTitle)}</text>` +
            `<text x="${x2}" y="13" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="8.8" font-weight="700" fill="${palette[0]}">${escapeHtml(rightTitle)}</text>`;

        let maxDeltaIdx = 0;
        let maxDelta = -1;
        pairs.forEach((p, idx) => {
            const d = Math.abs(p.b - p.a);
            if (d > maxDelta) { maxDelta = d; maxDeltaIdx = idx; }
        });

        // Evitar colisiones simples en etiquetas laterales
        const sortY = (side) => pairs.map((p, i) => ({ i, y: yOf(side === 'a' ? p.a : p.b) })).sort((u, v) => u.y - v.y);
        const spread = (arr) => {
            for (let k = 1; k < arr.length; k++) {
                if (arr[k].y - arr[k - 1].y < 16) arr[k].y = Math.min(H - padB, arr[k - 1].y + 16);
            }
            return Object.fromEntries(arr.map(x => [x.i, x.y]));
        };
        const lyMap = spread(sortY('a'));
        const ryMap = spread(sortY('b'));

        const lines = pairs.map((p, i) => {
            const y1 = yOf(p.a), y2 = yOf(p.b);
            const col = i === maxDeltaIdx ? palette[0] : palette[i % palette.length];
            const lw = i === maxDeltaIdx ? 2.6 : 1.7;
            return `<line x1="${x1}" y1="${y1.toFixed(1)}" x2="${x2}" y2="${y2.toFixed(1)}" stroke="${col}" stroke-width="${lw}"/>` +
                `<circle cx="${x1}" cy="${y1.toFixed(1)}" r="4" fill="${paper}" stroke="${col}" stroke-width="2"/>` +
                `<circle cx="${x2}" cy="${y2.toFixed(1)}" r="4.5" fill="${col}"/>` +
                `<text x="${x1 - 8}" y="${(lyMap[i] + 3.5).toFixed(1)}" text-anchor="end" font-family="Inter, sans-serif" font-size="8.4" font-weight="${i === maxDeltaIdx ? '700' : '500'}" fill="${ink}">${escapeHtml(shortLabel(p.label, 12))} ${escapeHtml(formatInlineValue(p.a, unit))}</text>` +
                `<text x="${x2 + 8}" y="${(ryMap[i] + 3.5).toFixed(1)}" text-anchor="start" font-family="JetBrains Mono, monospace" font-size="8.6" font-weight="700" fill="${col}">${escapeHtml(formatInlineValue(p.b, unit))}</text>`;
        }).join('');

        return { W, H, body: guides + lines };
    }

    function renderRadialSvg(series, { unit, palette, ink, paper, muted }) {
        const W = 360, H = 200;
        const cx = 180, cy = 102, R = 60;
        const items = series.slice(0, 6);
        while (items.length < 3) items.push({ label: '—', value: 0 });
        const maxVal = Math.max(100, ...items.map(s => s.value));
        const n = items.length;
        const pt = (idx, frac) => {
            const ang = -Math.PI / 2 + (idx * 2 * Math.PI) / n;
            return [cx + Math.cos(ang) * R * frac, cy + Math.sin(ang) * R * frac];
        };

        const rings = [0.25, 0.5, 0.75, 1].map(f => {
            const pts = items.map((_, i) => pt(i, f).map(v => v.toFixed(1)).join(',')).join(' ');
            return `<polygon points="${pts}" fill="none" stroke="${rgbaStr(ink, f === 1 ? 0.35 : 0.14)}" stroke-width="${f === 1 ? 1.1 : 0.7}"/>`;
        }).join('');

        const spokes = items.map((s, i) => {
            const [x, y] = pt(i, 1);
            const [lx, ly] = pt(i, 1.24);
            const clampedY = Math.max(12, Math.min(H - 16, ly));
            const anchor = Math.abs(lx - cx) < 10 ? 'middle' : (lx > cx ? 'start' : 'end');
            return `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${rgbaStr(ink, 0.18)}" stroke-width="0.8"/>` +
                `<text x="${lx.toFixed(1)}" y="${(clampedY + 2).toFixed(1)}" text-anchor="${anchor}" font-family="Inter, sans-serif" font-size="8.6" font-weight="600" fill="${ink}">${escapeHtml(shortLabel(s.label, 12))}</text>` +
                `<text x="${lx.toFixed(1)}" y="${(clampedY + 11.5).toFixed(1)}" text-anchor="${anchor}" font-family="JetBrains Mono, monospace" font-size="7.8" fill="${muted}">${escapeHtml(formatInlineValue(s.value, unit))}</text>`;
        }).join('');

        const dataPts = items.map((s, i) => pt(i, Math.max(0.05, s.value / maxVal)).map(v => v.toFixed(1)).join(',')).join(' ');
        const poly = `<polygon points="${dataPts}" fill="${rgbaStr(palette[0], 0.28)}" stroke="${palette[0]}" stroke-width="2.2"/>`;
        const dots = items.map((s, i) => {
            const [x, y] = pt(i, Math.max(0.05, s.value / maxVal));
            return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.6" fill="${palette[0]}" stroke="${paper}" stroke-width="1.2"/>`;
        }).join('');

        return { W, H, body: rings + spokes + poly + dots };
    }

    function renderIsometricSvg(series, { unit, palette, ink, paper, muted }) {
        const W = 360, H = 210;
        const items = series.slice(0, 6);
        const maxVal = Math.max(1e-6, ...items.map(s => s.value));
        const n = items.length;
        // Proyección axonométrica simple (x: 16..206, y: 20..192); leyenda numerada a la derecha (x: 218..352)
        const baseY = 172;
        const stepX = n > 1 ? Math.min(28, 128 / n) : 28;
        const stepY = n > 1 ? Math.min(10, 42 / n) : 8;
        const startX = 28;
        const bw = 18;
        const depth = 11;
        const skewY = 6;
        const maxH = 88;

        // Rejilla de base isométrica sutil
        const plateRightX = startX + n * stepX + bw + 12;
        const plateTopY = baseY - n * stepY - 12;
        const plate = `<polygon points="${startX - 10},${baseY + 8} ${plateRightX - 10},${plateTopY + 20} ${plateRightX + 18},${plateTopY + 34} ${startX + 18},${baseY + 22}" fill="${rgbaStr(ink, 0.04)}" stroke="${rgbaStr(ink, 0.16)}" stroke-width="0.8" stroke-dasharray="3,2"/>`;

        const bars = [];
        const legend = [];
        // Dibujar de atrás hacia adelante para correcta oclusión
        for (let i = n - 1; i >= 0; i--) {
            const s = items[i];
            const col = palette[i % palette.length];
            const topCol = mixHex(col, '#ffffff', 0.28);
            const sideCol = mixHex(col, '#000000', 0.24);
            const h = Math.max(10, (s.value / maxVal) * maxH);
            const x = startX + i * stepX;
            const y = baseY - (n - 1 - i) * stepY;
            const topY = y - h;

            // Cara frontal (izquierda)
            bars.push(`<polygon points="${x},${topY} ${x + bw},${topY + skewY} ${x + bw},${y + skewY} ${x},${y}" fill="${col}" stroke="${paper}" stroke-width="0.6"/>`);
            // Cara lateral (derecha)
            bars.push(`<polygon points="${x + bw},${topY + skewY} ${x + bw + depth},${topY + skewY - 5} ${x + bw + depth},${y + skewY - 5} ${x + bw},${y + skewY}" fill="${sideCol}" stroke="${paper}" stroke-width="0.6"/>`);
            // Cara superior
            bars.push(`<polygon points="${x},${topY} ${x + depth},${topY - 5} ${x + bw + depth},${topY + skewY - 5} ${x + bw},${topY + skewY}" fill="${topCol}" stroke="${paper}" stroke-width="0.6"/>`);
            // Pin numerado
            const pinX = x + bw / 2 + 4;
            const pinY = Math.max(16, topY - 12);
            bars.push(`<line x1="${pinX}" y1="${pinY + 6}" x2="${pinX}" y2="${topY}" stroke="${ink}" stroke-width="0.7" stroke-dasharray="2,1"/>`);
            bars.push(`<circle cx="${pinX}" cy="${pinY}" r="6.5" fill="${ink}"/>`);
            bars.push(`<text x="${pinX}" y="${pinY + 2.6}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="7.2" font-weight="700" fill="${paper}">${i + 1}</text>`);
        }

        const legStartY = Math.max(22, (H - n * 27) / 2 + 8);
        items.forEach((s, i) => {
            const col = palette[i % palette.length];
            const ly = legStartY + i * 27;
            legend.push(`<circle cx="222" cy="${ly}" r="6" fill="${col}"/>`);
            legend.push(`<text x="222" y="${ly + 2.5}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="6.8" font-weight="700" fill="${paper}">${i + 1}</text>`);
            legend.push(`<text x="233" y="${ly - 1}" font-family="Inter, sans-serif" font-size="8" font-weight="600" fill="${ink}">${escapeHtml(shortLabel(s.label, 14))}</text>`);
            legend.push(`<text x="233" y="${ly + 9}" font-family="JetBrains Mono, monospace" font-size="7.8" font-weight="700" fill="${col}">${escapeHtml(formatInlineValue(s.value, unit))}</text>`);
        });

        const foot = `<text x="16" y="202" font-family="JetBrains Mono, monospace" font-size="6.2" fill="${muted}">Proyección axonométrica · altura proporcional (base 0)</text>`;
        return { W, H, body: plate + bars.join('') + `<line x1="210" y1="14" x2="210" y2="190" stroke="${rgbaStr(ink, 0.14)}" stroke-width="0.8"/>` + legend.join('') + foot };
    }

    function renderStoryboardSvg(series, { unit, palette, ink, paper, muted, chartTitle = '', iconId = null, customSvg = null }) {
        const W = 360, H = 210;
        const items = series.slice(0, 6);
        const maxVal = Math.max(1e-6, ...items.map(s => s.value));
        const cols = items.length <= 4 ? 2 : 3;
        const rows = Math.ceil(items.length / cols);
        const padX = 10, padY = 10, gapX = 10, gapY = 10;
        const cellW = (W - padX * 2 - gapX * (cols - 1)) / cols;
        const cellH = (H - padY * 2 - gapY * (rows - 1) - 10) / rows;

        const panels = items.map((s, i) => {
            const c = i % cols;
            const r = Math.floor(i / cols);
            const x = padX + c * (cellW + gapX);
            const y = padY + r * (cellH + gapY);
            const col = palette[i % palette.length];
            const frac = Math.max(0.06, Math.min(1, s.value / maxVal));

            // Mini diagrama técnico de nivel + icono temático dentro de cada viñeta
            const diaX = x + 10;
            const diaY = y + 20;
            const diaW = cellW - 20;
            const diaH = Math.max(22, cellH - 44);
            const cylW = Math.min(34, diaW * 0.42);
            const cylX = diaX + (diaW - cylW) / 2;
            const fillH = Math.max(3, frac * (diaH - 6));

            const panelIcon = customSvg || iconId || (matchSvgIcon ? matchSvgIcon(`${s.label} ${chartTitle}`, { fallbackId: 'sci-chart-bar' }) : null);
            const iconSz = Math.min(20, diaH * 0.62);
            const iconHtml = (renderSvgIconSnippet && panelIcon)
                ? renderSvgIconSnippet(panelIcon, { x: diaX + 2, y: diaY + (diaH - iconSz) / 2, size: iconSz, color: col, opacity: 0.9 })
                : '';

            const arrow = (c < cols - 1 && i < items.length - 1)
                ? `<polygon points="${(x + cellW + 2).toFixed(1)},${(y + cellH / 2 - 4).toFixed(1)} ${(x + cellW + 8).toFixed(1)},${(y + cellH / 2).toFixed(1)} ${(x + cellW + 2).toFixed(1)},${(y + cellH / 2 + 4).toFixed(1)}" fill="${rgbaStr(ink, 0.45)}"/>`
                : '';

            return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${cellW.toFixed(1)}" height="${cellH.toFixed(1)}" rx="2" fill="${rgbaStr(col, 0.06)}" stroke="${rgbaStr(ink, 0.55)}" stroke-width="1"/>` +
                `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="15" height="14" fill="${ink}"/>` +
                `<text x="${(x + 7.5).toFixed(1)}" y="${(y + 10).toFixed(1)}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="8" font-weight="700" fill="${paper}">${i + 1}</text>` +
                `<text x="${(x + cellW - 5).toFixed(1)}" y="${(y + 10).toFixed(1)}" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="7.6" font-weight="700" fill="${col}">${escapeHtml(formatInlineValue(s.value, unit))}</text>` +
                iconHtml +
                // Esquema de tanque/nivel técnico con retícula
                `<rect x="${cylX.toFixed(1)}" y="${diaY.toFixed(1)}" width="${cylW.toFixed(1)}" height="${diaH.toFixed(1)}" rx="3" fill="${paper}" stroke="${rgbaStr(ink, 0.4)}" stroke-width="0.9"/>` +
                `<rect x="${(cylX + 3).toFixed(1)}" y="${(diaY + diaH - 3 - fillH).toFixed(1)}" width="${(cylW - 6).toFixed(1)}" height="${fillH.toFixed(1)}" rx="1" fill="${col}"/>` +
                `<line x1="${(cylX + cylW + 3).toFixed(1)}" y1="${(diaY + diaH / 2).toFixed(1)}" x2="${(diaX + diaW - 2).toFixed(1)}" y2="${(diaY + diaH / 2).toFixed(1)}" stroke="${rgbaStr(ink, 0.25)}" stroke-width="0.7" stroke-dasharray="2,1"/>` +
                `<text x="${(x + cellW / 2).toFixed(1)}" y="${(y + cellH - 6).toFixed(1)}" text-anchor="middle" font-family="Inter, sans-serif" font-size="7.4" font-weight="600" fill="${ink}">${escapeHtml(shortLabel(s.label, cols === 3 ? 11 : 18))}</text>` +
                arrow;
        }).join('');

        const foot = `<text x="10" y="203" font-family="JetBrains Mono, monospace" font-size="6.1" fill="${muted}">Secuencia en viñetas · nivel proporcional desde base 0</text>`;
        return { W, H, body: panels + foot };
    }

    function renderProportionalSvg(series, { unit, palette, ink, paper, muted }) {
        const W = 360, H = 210;
        const items = series.slice(0, 5);
        const maxVal = Math.max(1e-6, ...items.map(s => s.value));
        const maxR = Math.min(44, 130 / Math.max(2, items.length));
        const radii = items.map(s => Math.max(6, Math.sqrt(Math.max(0, s.value) / maxVal) * maxR));
        const baseLine = 112;
        const totalDiam = radii.reduce((a, r) => a + r * 2, 0);
        const availW = 312;
        const scaleDown = totalDiam > availW ? availW / totalDiam : 1;
        const rScaled = radii.map(r => r * scaleDown);
        const gap = Math.min(18, Math.max(6, (availW - rScaled.reduce((a, r) => a + r * 2, 0)) / Math.max(1, items.length + 1)));

        let curX = 24 + gap;
        const els = [`<line x1="16" y1="${baseLine}" x2="344" y2="${baseLine}" stroke="${rgbaStr(ink, 0.35)}" stroke-width="0.9"/>`];
        items.forEach((s, i) => {
            const r = rScaled[i];
            const cx = curX + r;
            const cy = baseLine - r;
            curX += r * 2 + gap;
            const col = palette[i % palette.length];
            const isUp = i % 2 === 0;
            const pinY = isUp ? Math.max(24, cy - r - 18) : baseLine + 24 + (i > 2 ? 12 : 0);
            const anchor = cx < 54 ? 'start' : (cx > 306 ? 'end' : 'middle');
            const tx = cx < 54 ? Math.max(12, cx - 8) : (cx > 306 ? Math.min(348, cx + 8) : cx);

            els.push(`<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" fill="${rgbaStr(col, 0.25)}" stroke="${col}" stroke-width="1.8"/>`);
            els.push(`<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="2" fill="${col}"/>`);
            if (isUp) {
                els.push(`<line x1="${cx.toFixed(1)}" y1="${(cy - r).toFixed(1)}" x2="${cx.toFixed(1)}" y2="${(pinY + 6).toFixed(1)}" stroke="${rgbaStr(ink, 0.45)}" stroke-width="0.7" stroke-dasharray="2,1"/>`);
                els.push(`<text x="${tx.toFixed(1)}" y="${(pinY - 5).toFixed(1)}" text-anchor="${anchor}" font-family="Inter, sans-serif" font-size="7.6" font-weight="600" fill="${ink}">${escapeHtml(shortLabel(s.label, 12))}</text>`);
                els.push(`<text x="${tx.toFixed(1)}" y="${(pinY + 4.5).toFixed(1)}" text-anchor="${anchor}" font-family="JetBrains Mono, monospace" font-size="7.8" font-weight="700" fill="${col}">${escapeHtml(formatInlineValue(s.value, unit))}</text>`);
            } else {
                els.push(`<line x1="${cx.toFixed(1)}" y1="${baseLine}" x2="${cx.toFixed(1)}" y2="${(pinY - 9).toFixed(1)}" stroke="${rgbaStr(ink, 0.45)}" stroke-width="0.7" stroke-dasharray="2,1"/>`);
                els.push(`<text x="${tx.toFixed(1)}" y="${pinY.toFixed(1)}" text-anchor="${anchor}" font-family="Inter, sans-serif" font-size="7.6" font-weight="600" fill="${ink}">${escapeHtml(shortLabel(s.label, 12))}</text>`);
                els.push(`<text x="${tx.toFixed(1)}" y="${(pinY + 9.5).toFixed(1)}" text-anchor="${anchor}" font-family="JetBrains Mono, monospace" font-size="7.8" font-weight="700" fill="${col}">${escapeHtml(formatInlineValue(s.value, unit))}</text>`);
            }
        });

        const foot = `<text x="16" y="201" font-family="JetBrains Mono, monospace" font-size="6.1" fill="${muted}">Escala por área proporcional (√valor · base 0 · Tufte/Cairo)</text>`;
        return { W, H, body: els.join('') + foot };
    }

    function renderAnatomySvg(series, { unit, palette, ink, paper, muted, chartTitle = '', iconId = null, customSvg = null }) {
        const W = 360, H = 210;
        const items = series.slice(0, 6);
        const maxVal = Math.max(1e-6, ...items.map(s => s.value));
        const letters = ['A', 'B', 'C', 'D', 'E', 'F'];

        // Esquema central tipo corte técnico / reactor (x: 132..228, y: 22..182) con silueta SVG temática
        const bx = 132, by = 22, bw = 96, bh = 160;
        const cx = 180;
        const centerIcon = customSvg || iconId || (matchSvgIcon ? matchSvgIcon(`${chartTitle} ${items.map(i => i.label).join(' ')}`, { fallbackId: 'sci-atom' }) : null);
        const bgIconHtml = (renderSvgIconSnippet && centerIcon)
            ? renderSvgIconSnippet(centerIcon, { x: cx - 34, y: by + bh / 2 - 34, size: 68, color: palette[0], opacity: 0.22 })
            : '';

        const shell =
            `<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="6" fill="${rgbaStr(ink, 0.04)}" stroke="${ink}" stroke-width="1.2"/>` +
            `<rect x="${bx + 10}" y="${by + 10}" width="${bw - 20}" height="${bh - 20}" rx="4" fill="${paper}" stroke="${rgbaStr(ink, 0.35)}" stroke-width="0.9" stroke-dasharray="3,2"/>` +
            `<line x1="${cx}" y1="${by - 6}" x2="${cx}" y2="${by + bh + 6}" stroke="${rgbaStr(ink, 0.25)}" stroke-width="0.7" stroke-dasharray="4,2"/>` +
            bgIconHtml;

        // Bandas internas de corte proporcionales
        const bandGap = 4;
        const bandH = Math.max(12, (bh - 32 - bandGap * Math.max(0, items.length - 1)) / Math.max(1, items.length));
        const layers = [];
        const callouts = [];

        items.forEach((s, i) => {
            const col = palette[i % palette.length];
            const ly = by + 16 + i * (bandH + bandGap);
            const midY = ly + bandH / 2;
            const frac = Math.max(0.18, s.value / maxVal);
            const lw = (bw - 32) * frac;
            const lx = cx - lw / 2;
            layers.push(`<rect x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" width="${lw.toFixed(1)}" height="${bandH.toFixed(1)}" rx="2" fill="${rgbaStr(col, 0.28)}" stroke="${col}" stroke-width="1.1"/>`);

            const isLeft = i % 2 === 0;
            const pinX = isLeft ? bx + 16 : bx + bw - 16;
            const elbowX = isLeft ? bx - 12 : bx + bw + 12;
            const endX = isLeft ? 106 : 254;
            const txtX = isLeft ? 102 : 258;
            const anchor = isLeft ? 'end' : 'start';

            callouts.push(`<polyline points="${pinX},${midY.toFixed(1)} ${elbowX},${midY.toFixed(1)} ${endX},${midY.toFixed(1)}" fill="none" stroke="${col}" stroke-width="1"/>`);
            callouts.push(`<circle cx="${pinX}" cy="${midY.toFixed(1)}" r="6" fill="${col}" stroke="${paper}" stroke-width="1"/>`);
            callouts.push(`<text x="${pinX}" y="${(midY + 2.4).toFixed(1)}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="6.8" font-weight="700" fill="${paper}">${letters[i]}</text>`);
            callouts.push(`<text x="${txtX}" y="${(midY - 1.5).toFixed(1)}" text-anchor="${anchor}" font-family="Inter, sans-serif" font-size="7.6" font-weight="600" fill="${ink}">${escapeHtml(shortLabel(s.label, 14))}</text>`);
            callouts.push(`<text x="${txtX}" y="${(midY + 8.5).toFixed(1)}" text-anchor="${anchor}" font-family="JetBrains Mono, monospace" font-size="7.5" font-weight="700" fill="${col}">${escapeHtml(formatInlineValue(s.value, unit))}</text>`);
        });

        const foot = `<text x="180" y="201" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="6.1" fill="${muted}">Corte anatómico esquemático · pines A–${letters[Math.max(0, items.length - 1)]} (base 0)</text>`;
        return { W, H, body: shell + layers.join('') + callouts.join('') + foot };
    }

    // ---- 7 nuevas visualizaciones paramétricas SVG (Treemap, Sankey, Pirámide, Dispersión, Calor, Área, Geo) ----
    function renderTreemapSvg(series, { unit, palette, ink, paper, muted }) {
        const W = 360, H = 210;
        const items = series.slice(0, 8).map((s, i) => ({ label: s.label, value: Math.max(0.01, s.value), raw: s.value, idx: i })).sort((a, b) => b.value - a.value);
        const rects = [];
        const split = (list, x, y, w, h) => {
            if (!list.length) return;
            if (list.length === 1) { rects.push({ ...list[0], x, y, w, h }); return; }
            const total = list.reduce((a, b) => a + b.value, 0);
            let acc = 0, cut = 1;
            for (let i = 0; i < list.length - 1; i++) {
                acc += list[i].value;
                cut = i + 1;
                if (acc >= total * 0.45) break;
            }
            const frac = acc / Math.max(1e-6, total);
            const g1 = list.slice(0, cut), g2 = list.slice(cut);
            if (w >= h) {
                const w1 = w * frac;
                split(g1, x, y, w1, h);
                split(g2, x + w1, y, w - w1, h);
            } else {
                const h1 = h * frac;
                split(g1, x, y, w, h1);
                split(g2, x, y + h1, w, h - h1);
            }
        };
        split(items, 10, 10, 340, 174);
        const tiles = rects.map(r => {
            const col = palette[r.idx % palette.length];
            const fg = wcagRatio(col, '#ffffff') >= 3.2 ? '#ffffff' : '#111115';
            const pad = 1.5;
            const rw = Math.max(1, r.w - pad * 2), rh = Math.max(1, r.h - pad * 2);
            let labelHtml = '';
            if (rw >= 46 && rh >= 28) {
                const maxCh = Math.max(5, Math.floor((rw - 8) / 5.0));
                labelHtml = `<text x="${(r.x + pad + 5).toFixed(1)}" y="${(r.y + pad + 12).toFixed(1)}" font-family="Inter, sans-serif" font-size="8" font-weight="700" fill="${fg}">${escapeHtml(shortLabel(r.label, maxCh))}</text>` +
                    `<text x="${(r.x + pad + 5).toFixed(1)}" y="${(r.y + pad + 23).toFixed(1)}" font-family="JetBrains Mono, monospace" font-size="8.2" font-weight="700" fill="${fg}" opacity="0.92">${escapeHtml(formatInlineValue(r.raw, unit))}</text>`;
            }
            return `<rect x="${(r.x + pad).toFixed(1)}" y="${(r.y + pad).toFixed(1)}" width="${rw.toFixed(1)}" height="${rh.toFixed(1)}" rx="2" fill="${col}" stroke="${paper}" stroke-width="1"/>` + labelHtml;
        }).join('');
        const foot = `<text x="10" y="201" font-family="JetBrains Mono, monospace" font-size="6.1" fill="${muted}">Treemap proporcional · área = valor / total (base 0)</text>`;
        return { W, H, body: tiles + foot };
    }

    function renderSankeySvg(series, { unit, palette, ink, paper, muted }) {
        const W = 360, H = 210;
        const items = series.slice(0, 6);
        const total = Math.max(1e-6, items.reduce((a, s) => a + Math.max(0.01, s.value), 0));
        const srcX = 20, srcW = 20, dstX = 212, dstW = 18;
        const topY = 26, availH = 152, gap = 6;
        const usableH = availH - gap * Math.max(0, items.length - 1);

        let srcCurY = topY;
        let dstCurY = topY;
        const flows = [];
        const nodes = [];
        const totalH = items.reduce((a, s) => a + (Math.max(0.01, s.value) / total) * usableH, 0);
        nodes.push(`<rect x="${srcX}" y="${topY}" width="${srcW}" height="${totalH.toFixed(1)}" rx="2" fill="${ink}"/>`);
        nodes.push(`<text x="${srcX + srcW / 2}" y="18" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="6.8" font-weight="700" fill="${ink}">TOTAL</text>`);

        items.forEach((s, i) => {
            const val = Math.max(0.01, s.value);
            const h = Math.max(6, (val / total) * usableH);
            const col = palette[i % palette.length];
            const sy0 = srcCurY, sy1 = srcCurY + h;
            const dy0 = dstCurY, dy1 = dstCurY + h;
            const mx = (srcX + srcW + dstX) / 2;
            flows.push(`<path d="M${srcX + srcW},${sy0.toFixed(1)} C${mx},${sy0.toFixed(1)} ${mx},${dy0.toFixed(1)} ${dstX},${dy0.toFixed(1)} L${dstX},${dy1.toFixed(1)} C${mx},${dy1.toFixed(1)} ${mx},${sy1.toFixed(1)} ${srcX + srcW},${sy1.toFixed(1)} Z" fill="${rgbaStr(col, 0.34)}" stroke="${rgbaStr(col, 0.55)}" stroke-width="0.6"/>`);
            nodes.push(`<rect x="${dstX}" y="${dy0.toFixed(1)}" width="${dstW}" height="${h.toFixed(1)}" rx="1.5" fill="${col}" stroke="${paper}" stroke-width="0.5"/>`);
            const midY = (dy0 + dy1) / 2 + 2.8;
            nodes.push(`<text x="${dstX + dstW + 6}" y="${midY.toFixed(1)}" font-family="Inter, sans-serif" font-size="7.6" font-weight="600" fill="${ink}">${escapeHtml(shortLabel(s.label, 12))}</text>`);
            nodes.push(`<text x="350" y="${midY.toFixed(1)}" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="7.6" font-weight="700" fill="${col}">${escapeHtml(formatInlineValue(s.value, unit))}</text>`);
            srcCurY += h;
            dstCurY += h + gap;
        });

        const foot = `<text x="20" y="201" font-family="JetBrains Mono, monospace" font-size="6.1" fill="${muted}">Flujo Sankey · espesor proporcional a cada categoría</text>`;
        return { W, H, body: flows.join('') + nodes.join('') + foot };
    }

    function renderPyramidSvg(series, { unit, palette, ink, paper, muted }) {
        const W = 360, H = 210;
        const items = series.slice(0, 6).slice().sort((a, b) => a.value - b.value);
        const n = Math.max(1, items.length);
        const cx = 122, topY = 18, botY = 180;
        const layerH = (botY - topY) / n;
        const minHW = 18, maxHW = 96;

        const layers = items.map((s, i) => {
            const y0 = topY + i * layerH;
            const y1 = y0 + layerH - 2.5;
            const hw0 = minHW + ((maxHW - minHW) * i) / n;
            const hw1 = minHW + ((maxHW - minHW) * (i + 1)) / n;
            const col = palette[i % palette.length];
            const midY = (y0 + y1) / 2;
            const edgeX = cx + (hw0 + hw1) / 2;
            return `<polygon points="${(cx - hw0).toFixed(1)},${y0.toFixed(1)} ${(cx + hw0).toFixed(1)},${y0.toFixed(1)} ${(cx + hw1).toFixed(1)},${y1.toFixed(1)} ${(cx - hw1).toFixed(1)},${y1.toFixed(1)}" fill="${col}" stroke="${paper}" stroke-width="1"/>` +
                `<text x="${cx}" y="${(midY + 2.8).toFixed(1)}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="7.6" font-weight="700" fill="${wcagRatio(col, '#ffffff') >= 3.2 ? '#ffffff' : '#111115'}">${i + 1}</text>` +
                `<line x1="${(edgeX + 2).toFixed(1)}" y1="${midY.toFixed(1)}" x2="228" y2="${midY.toFixed(1)}" stroke="${rgbaStr(ink, 0.35)}" stroke-width="0.8" stroke-dasharray="2,1"/>` +
                `<text x="232" y="${(midY - 0.5).toFixed(1)}" font-family="Inter, sans-serif" font-size="7.8" font-weight="600" fill="${ink}">${escapeHtml(shortLabel(s.label, 14))}</text>` +
                `<text x="232" y="${(midY + 8.5).toFixed(1)}" font-family="JetBrains Mono, monospace" font-size="7.5" font-weight="700" fill="${col}">${escapeHtml(formatInlineValue(s.value, unit))}</text>`;
        }).join('');

        const foot = `<text x="16" y="201" font-family="JetBrains Mono, monospace" font-size="6.1" fill="${muted}">Pirámide jerárquica · capas ordenadas de cima a base</text>`;
        return { W, H, body: layers + foot };
    }

    function renderScatterSvg(series, { unit, palette, ink, paper, muted }) {
        const W = 360, H = 210;
        const items = series.slice(0, 8);
        const pts = items.map((s, i) => ({
            label: s.label,
            x: s.value,
            y: s.value2 !== undefined ? s.value2 : Math.round((i + 1) * (100 / Math.max(1, items.length)) * 0.8 + (s.value % 25)),
            i
        }));
        const maxX = Math.max(10, ...pts.map(p => p.x)) * 1.1;
        const maxY = Math.max(10, ...pts.map(p => p.y)) * 1.1;
        const px0 = 42, px1 = 338, py0 = 16, py1 = 166;
        const mapX = (v) => px0 + (Math.max(0, v) / maxX) * (px1 - px0);
        const mapY = (v) => py1 - (Math.max(0, v) / maxY) * (py1 - py0);

        let grid = '';
        for (let k = 0; k <= 4; k++) {
            const frac = k / 4;
            const gy = py1 - frac * (py1 - py0);
            const gx = px0 + frac * (px1 - px0);
            grid += `<line x1="${px0}" y1="${gy.toFixed(1)}" x2="${px1}" y2="${gy.toFixed(1)}" stroke="${rgbaStr(ink, k === 0 ? 0.45 : 0.1)}" stroke-width="${k === 0 ? 1 : 0.7}"/>`;
            grid += `<line x1="${gx.toFixed(1)}" y1="${py0}" x2="${gx.toFixed(1)}" y2="${py1}" stroke="${rgbaStr(ink, k === 0 ? 0.45 : 0.1)}" stroke-width="${k === 0 ? 1 : 0.7}"/>`;
            grid += `<text x="${px0 - 6}" y="${(gy + 2.5).toFixed(1)}" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="6.8" fill="${muted}">${fmtNum(maxY * frac)}</text>`;
            grid += `<text x="${gx.toFixed(1)}" y="${py1 + 12}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="6.8" fill="${muted}">${fmtNum(maxX * frac)}</text>`;
        }
        const trend = `<line x1="${px0}" y1="${py1}" x2="${px1}" y2="${py0 + 8}" stroke="${rgbaStr(palette[0], 0.35)}" stroke-width="1" stroke-dasharray="3,3"/>`;
        const dots = pts.map(p => {
            const cx = mapX(p.x), cy = mapY(p.y);
            const col = palette[p.i % palette.length];
            const alignEnd = cx > 270;
            const lx = alignEnd ? cx - 7 : cx + 7;
            const ly = Math.max(py0 + 8, Math.min(py1 - 4, cy + 2.5));
            return `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="4.8" fill="${col}" stroke="${paper}" stroke-width="1.2"/>` +
                `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="${alignEnd ? 'end' : 'start'}" font-family="Inter, sans-serif" font-size="7.1" font-weight="600" fill="${ink}">${escapeHtml(shortLabel(p.label, 10))}</text>`;
        }).join('');

        const foot = `<text x="${px0}" y="201" font-family="JetBrains Mono, monospace" font-size="6.1" fill="${muted}">Dispersión XY (base 0,0) · unidad ref.: ${escapeHtml(shortLabel(unit || 'u.', 10))}</text>`;
        return { W, H, body: grid + trend + dots + foot };
    }

    function renderHeatmapSvg(series, { unit, palette, ink, paper, muted }) {
        const W = 360, H = 210;
        const rows = series.slice(0, 6);
        const colNames = ['Q1', 'Q2', 'Q3', 'Q4'];
        const x0 = 96, y0 = 26, gridW = 248, gridH = 140;
        const cw = gridW / colNames.length;
        const rh = gridH / Math.max(1, rows.length);
        const cellsData = rows.map((s, r) => [0.55, 0.78, 0.92, 1.0].map((m, c) => Math.max(0, s.value * (m - (r % 2) * 0.08 + (c === 2 && r % 3 === 0 ? 0.12 : 0)))));
        const maxV = Math.max(1e-6, ...cellsData.flat());

        let body = colNames.map((cn, c) =>
            `<text x="${(x0 + c * cw + cw / 2).toFixed(1)}" y="18" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="7.8" font-weight="700" fill="${ink}">${cn}</text>`
        ).join('');

        rows.forEach((s, r) => {
            const ry = y0 + r * rh;
            body += `<text x="${x0 - 8}" y="${(ry + rh / 2 + 2.8).toFixed(1)}" text-anchor="end" font-family="Inter, sans-serif" font-size="7.8" font-weight="600" fill="${ink}">${escapeHtml(shortLabel(s.label, 14))}</text>`;
            colNames.forEach((_, c) => {
                const v = cellsData[r][c];
                const t = Math.max(0.08, Math.min(1, v / maxV));
                const fill = mixHex(paper, palette[0], t);
                const fg = wcagRatio(fill, '#ffffff') >= 3.2 ? '#ffffff' : '#111115';
                const cx = x0 + c * cw;
                body += `<rect x="${(cx + 1.5).toFixed(1)}" y="${(ry + 1.5).toFixed(1)}" width="${(cw - 3).toFixed(1)}" height="${(rh - 3).toFixed(1)}" rx="2" fill="${fill}"/>` +
                    `<text x="${(cx + cw / 2).toFixed(1)}" y="${(ry + rh / 2 + 2.8).toFixed(1)}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="7.5" font-weight="700" fill="${fg}">${escapeHtml(formatInlineValue(v, unit))}</text>`;
            });
        });

        // Barra de escala secuencial
        const legY = 178;
        for (let i = 0; i < 6; i++) {
            const t = (i + 0.5) / 6;
            body += `<rect x="${x0 + i * 16}" y="${legY}" width="15" height="7" fill="${mixHex(paper, palette[0], t)}"/>`;
        }
        body += `<text x="${x0}" y="199" font-family="JetBrains Mono, monospace" font-size="6.1" fill="${muted}">Escala secuencial: menor → mayor intensidad</text>`;
        return { W, H, body };
    }

    function renderAreaSvg(series, { unit, palette, ink, paper, muted }) {
        const W = 360, H = 210;
        const items = series.slice(0, 8);
        const maxVal = Math.max(1e-6, ...items.map(s => s.value)) * 1.12;
        const px0 = 38, px1 = 342, py0 = 20, py1 = 166;
        const stepX = items.length > 1 ? (px1 - px0) / (items.length - 1) : 0;

        let grid = '';
        for (let k = 0; k <= 4; k++) {
            const frac = k / 4;
            const gy = py1 - frac * (py1 - py0);
            grid += `<line x1="${px0}" y1="${gy.toFixed(1)}" x2="${px1}" y2="${gy.toFixed(1)}" stroke="${rgbaStr(ink, k === 0 ? 0.5 : 0.12)}" stroke-width="${k === 0 ? 1 : 0.7}"/>`;
            grid += `<text x="${px0 - 6}" y="${(gy + 2.5).toFixed(1)}" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="6.8" fill="${muted}">${fmtNum(maxVal * frac)}</text>`;
        }
        const pts = items.map((s, i) => ({
            x: items.length > 1 ? px0 + i * stepX : (px0 + px1) / 2,
            y: py1 - (Math.max(0, s.value) / maxVal) * (py1 - py0),
            s, i
        }));
        const linePath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
        const areaPath = pts.length > 1
            ? `${linePath} L${pts[pts.length - 1].x.toFixed(1)},${py1} L${pts[0].x.toFixed(1)},${py1} Z`
            : '';
        const peak = pts.reduce((a, b) => (b.s.value > a.s.value ? b : a), pts[0]);
        const dots = pts.map(p => {
            const anchor = p.i === 0 ? 'start' : (p.i === pts.length - 1 ? 'end' : 'middle');
            return `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${p === peak ? 4.4 : 3.1}" fill="${palette[0]}" stroke="${paper}" stroke-width="1.2"/>` +
                `<text x="${p.x.toFixed(1)}" y="${py1 + 13}" text-anchor="${anchor}" font-family="Inter, sans-serif" font-size="6.9" font-weight="600" fill="${ink}">${escapeHtml(shortLabel(p.s.label, 9))}</text>`;
        }).join('');
        const peakLbl = `<text x="${Math.max(px0 + 18, Math.min(px1 - 18, peak.x)).toFixed(1)}" y="${Math.max(12, peak.y - 8).toFixed(1)}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="7.8" font-weight="700" fill="${palette[0]}">${escapeHtml(formatInlineValue(peak.s.value, unit))}</text>`;
        const foot = `<text x="${px0}" y="201" font-family="JetBrains Mono, monospace" font-size="6.1" fill="${muted}">Serie temporal de área · base 0 obligatoria</text>`;
        return {
            W, H,
            body: grid + (areaPath ? `<path d="${areaPath}" fill="${rgbaStr(palette[0], 0.22)}"/>` : '') +
                `<path d="${linePath}" fill="none" stroke="${palette[0]}" stroke-width="2.2" stroke-linejoin="round"/>` + dots + peakLbl + foot
        };
    }

    // Siluetas geométricas vectoriales offline para mapas temáticos (x: 10..216, y: 16..182)
    const GEO_SILHOUETTES = {
        world: {
            label: 'Mapa mundial esquemático',
            path: 'M18,52 L54,36 L82,42 L74,72 L56,88 L36,80 Z M60,96 L88,104 L94,142 L74,174 L60,164 L54,126 Z M104,40 L146,34 L152,64 L124,72 L104,64 Z M104,76 L142,76 L154,116 L132,158 L112,154 L100,112 Z M148,38 L204,42 L212,78 L186,104 L152,86 Z M174,122 L206,126 L210,154 L182,158 Z',
            pins: [[50, 58], [76, 134], [126, 54], [126, 114], [178, 68], [192, 140]]
        },
        south_america: {
            label: 'Sudamérica esquemática',
            path: 'M82,22 L124,28 L162,62 L148,106 L124,144 L98,178 L80,174 L76,124 L62,76 Z',
            pins: [[96, 44], [134, 72], [96, 94], [116, 120], [92, 152], [106, 62]]
        },
        europe: {
            label: 'Europa esquemática',
            path: 'M46,144 L70,118 L66,86 L92,50 L132,32 L176,42 L194,88 L178,128 L152,152 L116,142 L86,158 Z',
            pins: [[78, 122], [112, 92], [150, 74], [134, 126], [112, 54], [166, 108]]
        },
        north_america: {
            label: 'Norteamérica esquemática',
            path: 'M32,46 L112,24 L178,34 L164,86 L138,118 L128,158 L108,166 L96,122 L54,104 Z',
            pins: [[76, 62], [142, 68], [102, 96], [122, 138], [60, 86], [134, 48]]
        },
        asia: {
            label: 'Asia esquemática',
            path: 'M32,58 L98,28 L194,34 L208,82 L172,118 L142,154 L106,136 L74,142 L44,104 Z',
            pins: [[76, 78], [134, 62], [174, 76], [128, 118], [96, 116], [158, 102]]
        },
        africa: {
            label: 'África esquemática',
            path: 'M62,36 L140,30 L170,74 L152,116 L124,174 L94,168 L84,116 L48,92 Z',
            pins: [[96, 56], [136, 74], [92, 98], [126, 118], [108, 148], [120, 48]]
        }
    };

    function pickGeoRegion(chartTitle, series) {
        const hay = `${chartTitle} ${(series || []).map(s => s.label).join(' ')}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
        if (/argentina|brasil|chile|andes|patagonia|sudamerica|uruguay|peru|colombia|huemul|yaguarete/.test(hay)) return GEO_SILHOUETTES.south_america;
        if (/europa|espana|francia|alemania|italia|nordic|berlin|madrid|paris/.test(hay)) return GEO_SILHOUETTES.europe;
        if (/eeuu|usa|mexico|canada|norteamerica|nueva york|california/.test(hay)) return GEO_SILHOUETTES.north_america;
        if (/asia|japon|tokio|china|india|corea|fukushima/.test(hay)) return GEO_SILHOUETTES.asia;
        if (/africa|nilo|sahara|kenia|egipto/.test(hay)) return GEO_SILHOUETTES.africa;
        return GEO_SILHOUETTES.world;
    }

    function renderGeoSvg(series, { unit, palette, ink, paper, muted, chartTitle = '' }) {
        const W = 360, H = 210;
        const items = series.slice(0, 6);
        const maxVal = Math.max(1e-6, ...items.map(s => s.value));
        const region = pickGeoRegion(chartTitle, items);

        const bgMap = `<path d="${region.path}" fill="${rgbaStr(ink, 0.08)}" stroke="${rgbaStr(ink, 0.42)}" stroke-width="1" stroke-linejoin="round"/>`;
        const pins = items.map((s, i) => {
            const [px, py] = region.pins[i % region.pins.length];
            const col = palette[i % palette.length];
            const r = Math.max(6, Math.sqrt(Math.max(0, s.value) / maxVal) * 14);
            return `<circle cx="${px}" cy="${py}" r="${r.toFixed(1)}" fill="${rgbaStr(col, 0.35)}" stroke="${col}" stroke-width="1.3"/>` +
                `<circle cx="${px}" cy="${py}" r="5" fill="${col}" stroke="${paper}" stroke-width="0.9"/>` +
                `<text x="${px}" y="${py + 2.3}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="6.2" font-weight="700" fill="${paper}">${i + 1}</text>`;
        }).join('');

        const legY0 = Math.max(24, (H - items.length * 25) / 2 + 8);
        const legend = items.map((s, i) => {
            const ly = legY0 + i * 25;
            const col = palette[i % palette.length];
            return `<circle cx="228" cy="${ly}" r="5.5" fill="${col}"/>` +
                `<text x="228" y="${ly + 2.3}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="6.5" font-weight="700" fill="${paper}">${i + 1}</text>` +
                `<text x="238" y="${ly - 0.8}" font-family="Inter, sans-serif" font-size="7.8" font-weight="600" fill="${ink}">${escapeHtml(shortLabel(s.label, 14))}</text>` +
                `<text x="238" y="${ly + 8.5}" font-family="JetBrains Mono, monospace" font-size="7.4" font-weight="700" fill="${col}">${escapeHtml(formatInlineValue(s.value, unit))}</text>`;
        }).join('');

        const foot = `<text x="12" y="201" font-family="JetBrains Mono, monospace" font-size="6.1" fill="${muted}">${escapeHtml(region.label)} · pines proporcionales (√valor)</text>`;
        return { W, H, body: bgMap + pins + `<line x1="216" y1="16" x2="216" y2="188" stroke="${rgbaStr(ink, 0.14)}" stroke-width="0.8"/>` + legend + foot };
    }

    function renderInfographicChartSvg(chart, opts = {}) {
        const type = INFOGRAPHIC_CHART_TYPES[chart && chart.chartType] ? chart.chartType : 'bars';
        const palette = Array.isArray(opts.palette) && opts.palette.length ? opts.palette : resolveInfographicPalette('editorial_ink', opts);
        const ink = opts.ink || '#18181b';
        const paper = opts.paper || '#ffffff';
        const muted = opts.muted || '#52525b';
        const style = opts.style || 'editorial_swiss';
        const unit = chart && chart.unit !== undefined ? String(chart.unit).slice(0, 32) : '';
        const series = normalizeSeries(chart && chart.series, type);
        const safeSeries = series.length ? series : [{ label: 'Sin datos', value: 0 }];

        const ctx = {
            unit, palette, ink, paper, muted, style,
            subtitle: chart && chart.subtitle,
            chartTitle: (chart && chart.title) || '',
            iconId: (chart && chart.iconId) || null,
            customSvg: (chart && chart.customSvg) || null
        };
        let res;
        if (type === 'lollipop') res = renderLollipopSvg(safeSeries, ctx);
        else if (type === 'donut') res = renderDonutSvg(safeSeries, ctx);
        else if (type === 'waffle') res = renderWaffleSvg(safeSeries, ctx);
        else if (type === 'isotype') res = renderIsotypeSvg(safeSeries, ctx);
        else if (type === 'slope') res = renderSlopeSvg(safeSeries, ctx);
        else if (type === 'radial') res = renderRadialSvg(safeSeries, ctx);
        else if (type === 'isometric') res = renderIsometricSvg(safeSeries, ctx);
        else if (type === 'storyboard') res = renderStoryboardSvg(safeSeries, ctx);
        else if (type === 'proportional') res = renderProportionalSvg(safeSeries, ctx);
        else if (type === 'anatomy') res = renderAnatomySvg(safeSeries, ctx);
        else if (type === 'treemap') res = renderTreemapSvg(safeSeries, ctx);
        else if (type === 'sankey') res = renderSankeySvg(safeSeries, ctx);
        else if (type === 'pyramid') res = renderPyramidSvg(safeSeries, ctx);
        else if (type === 'scatter') res = renderScatterSvg(safeSeries, ctx);
        else if (type === 'heatmap') res = renderHeatmapSvg(safeSeries, ctx);
        else if (type === 'area') res = renderAreaSvg(safeSeries, ctx);
        else if (type === 'geo') res = renderGeoSvg(safeSeries, ctx);
        else res = renderBarsSvg(safeSeries, ctx);

        const titleTxt = escapeHtml((chart && chart.title) || 'Gráfico de datos');
        return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${res.W} ${res.H}" width="${res.W}" height="${res.H}" role="img" aria-label="${titleTxt}" preserveAspectRatio="xMidYMid meet" class="infographic-svg w-full h-full block"><title>${titleTxt}</title>${res.body}</svg>`;
    }

    // ---- Renderizadores puros de KPIs y Timeline ----------------------------------------------------
    function renderKpiStripHtml(mod, { accent = '#f59e0b', ink = '#18181b', paper = '#ffffff', muted = '#52525b', style = 'editorial_swiss', slot = {} } = {}) {
        const items = Array.isArray(mod && mod.items) && mod.items.length ? mod.items.slice(0, 4) : [{ value: '—', label: 'Sin métrica', delta: '' }];
        const cols = (slot.cs && slot.cs <= 1) ? 1 : (items.length <= 2 ? items.length : (slot.rs && slot.rs >= 2 && items.length === 4 ? 2 : Math.min(items.length, 4)));
        const cardStyle = style === 'isotype_poster'
            ? `background-color:${rgbaStr(accent, 0.12)};border-left:3px solid ${accent};`
            : (style === 'data_zine'
                ? `border:1.5px solid ${rgbaStr(ink, 0.78)};background-color:${rgbaStr(paper, 0.9)};`
                : `border-top:2px solid ${accent};background-color:${rgbaStr(ink, 0.03)};`);
        const cards = items.map((it, idx) => {
            const val = escapeHtml(String(it.value || '0').slice(0, 18));
            const label = escapeHtml(String(it.label || '').slice(0, 56));
            const delta = String(it.delta || '').trim().slice(0, 28);
            const longDelta = delta.length > 10;
            const deltaBg = delta.startsWith('−') || delta.startsWith('-') ? rgbaStr(ink, 0.12) : rgbaStr(accent, 0.22);
            const kd = `onkeydown="if(typeof handleEditableKeyDown==='function')handleEditableKeyDown(event,this)"`;
            const deltaHtml = delta ? `<span contenteditable="true" ${kd} onblur="if(typeof updateInfographicItemField==='function')updateInfographicItemField('kpiStrip',${idx},'delta',this.innerText,this)" class="ed-editable-field infographic-kpi-delta inline-block px-1 py-0.5 rounded font-mono font-bold leading-tight max-w-full break-words" style="background-color:${deltaBg};color:${ink};">${escapeHtml(delta)}</span>` : '';
            const barW = Math.max(24, 92 - idx * 18);
            const headRow = longDelta
                ? `<div class="flex flex-col items-start gap-0.5 min-w-0">` +
                      `<span contenteditable="true" ${kd} onblur="if(typeof updateInfographicItemField==='function')updateInfographicItemField('kpiStrip',${idx},'value',this.innerText,this)" class="ed-editable-field infographic-kpi-val font-black leading-none tracking-tight max-w-full break-words" style="color:${idx === 0 ? accent : ink};">${val}</span>` +
                      deltaHtml +
                  `</div>`
                : `<div class="flex items-start justify-between gap-1 min-w-0 flex-wrap">` +
                      `<span contenteditable="true" ${kd} onblur="if(typeof updateInfographicItemField==='function')updateInfographicItemField('kpiStrip',${idx},'value',this.innerText,this)" class="ed-editable-field infographic-kpi-val font-black leading-none tracking-tight" style="color:${idx === 0 ? accent : ink};">${val}</span>` +
                      deltaHtml +
                  `</div>`;
            return `<div class="infographic-kpi-card flex flex-col justify-between p-1.5 min-w-0 min-h-0 overflow-hidden" style="${cardStyle}">` +
                headRow +
                `<div contenteditable="true" ${kd} onblur="if(typeof updateInfographicItemField==='function')updateInfographicItemField('kpiStrip',${idx},'label',this.innerText,this)" class="ed-editable-field infographic-kpi-label font-mono uppercase tracking-wide leading-tight mt-0.5 break-words" style="color:${muted};">${label}</div>` +
                `<div class="w-full h-[2px] mt-1 shrink-0" style="background-color:${rgbaStr(ink, 0.12)};"><div class="h-full" style="width:${barW}%;background-color:${idx === 0 ? accent : rgbaStr(ink, 0.55)};"></div></div>` +
            `</div>`;
        }).join('');

        const title = mod && mod.title ? `<div data-field="title" contenteditable="true" onkeydown="if(typeof handleEditableKeyDown==='function')handleEditableKeyDown(event,this)" onblur="if(typeof updateModuleField==='function')updateModuleField('kpiStrip','title',this.innerText,this)" class="ed-editable-field w-full font-mono text-[6.8px] font-bold uppercase tracking-wider mb-1 shrink-0 break-words" style="color:${muted};">${escapeHtml(mod.title)}</div>` : '';
        return `<div class="infographic-card flex flex-col w-full h-full min-h-0 overflow-hidden">${title}<div data-fit-role="infog-kpi" class="grid gap-1.5 flex-1 min-h-0 overflow-hidden" style="grid-template-columns:repeat(${cols},minmax(0,1fr));">${cards}</div></div>`;
    }

    function renderDataTimelineHtml(mod, { accent = '#f59e0b', ink = '#18181b', muted = '#52525b', style = 'editorial_swiss', slot = {} } = {}) {
        const steps = Array.isArray(mod && mod.steps) && mod.steps.length ? mod.steps.slice(0, 5) : [{ marker: '01', title: 'Hito', detail: '' }];
        const vertical = (slot.rs || 1) >= (slot.cs || 1) * 1.15;
        const kd = `onkeydown="if(typeof handleEditableKeyDown==='function')handleEditableKeyDown(event,this)"`;
        const title = mod && mod.title ? `<div class="font-mono text-[6.8px] font-bold uppercase tracking-wider mb-1 shrink-0 flex items-center gap-1.5" style="color:${muted};"><span class="inline-block w-2 h-2 shrink-0" style="background-color:${accent};"></span><span data-field="title" contenteditable="true" ${kd} onblur="if(typeof updateModuleField==='function')updateModuleField('dataTimeline','title',this.innerText,this)" class="ed-editable-field min-w-0 flex-1 break-words">${escapeHtml(mod.title)}</span></div>` : '';

        if (vertical) {
            const rows = steps.map((st, idx) => {
                const isLast = idx === steps.length - 1;
                return `<div class="flex gap-2 min-w-0 flex-1 min-h-0">` +
                    `<div class="flex flex-col items-center shrink-0 w-9">` +
                        `<span contenteditable="true" ${kd} onblur="if(typeof updateInfographicItemField==='function')updateInfographicItemField('dataTimeline',${idx},'marker',this.innerText,this)" class="ed-editable-field px-1 py-0.5 rounded font-mono text-[6.5px] font-bold leading-none text-center w-full break-words" style="background-color:${idx === 0 ? accent : rgbaStr(ink, 0.12)};color:${idx === 0 ? '#09090b' : ink};">${escapeHtml(String(st.marker || idx + 1).slice(0, 10))}</span>` +
                        (isLast ? '' : `<div class="infographic-timeline-spine w-[1.5px] flex-1 my-0.5" style="background-color:${rgbaStr(ink, 0.22)};"></div>`) +
                    `</div>` +
                    `<div class="min-w-0 flex-1 pb-0.5">` +
                        `<div contenteditable="true" ${kd} onblur="if(typeof updateInfographicItemField==='function')updateInfographicItemField('dataTimeline',${idx},'title',this.innerText,this)" class="ed-editable-field infographic-tl-title font-bold leading-tight break-words" style="color:${ink};">${escapeHtml(String(st.title || '').slice(0, 60))}</div>` +
                        (st.detail ? `<div contenteditable="true" ${kd} onblur="if(typeof updateInfographicItemField==='function')updateInfographicItemField('dataTimeline',${idx},'detail',this.innerText,this)" class="ed-editable-field infographic-tl-detail leading-snug break-words" style="color:${muted};">${escapeHtml(String(st.detail).slice(0, 140))}</div>` : '') +
                    `</div>` +
                `</div>`;
            }).join('');
            return `<div class="infographic-card flex flex-col w-full h-full min-h-0 overflow-hidden p-1.5" style="border-top:1.5px solid ${rgbaStr(ink, style === 'data_zine' ? 0.85 : 0.25)};">${title}<div data-fit-role="infog-timeline" class="flex flex-col flex-1 min-h-0 overflow-hidden">${rows}</div></div>`;
        }

        const cols = steps.length;
        const items = steps.map((st, idx) => {
            return `<div class="flex flex-col min-w-0 min-h-0 overflow-hidden relative">` +
                `<div class="flex items-center gap-1 mb-0.5 shrink-0">` +
                    `<span contenteditable="true" ${kd} onblur="if(typeof updateInfographicItemField==='function')updateInfographicItemField('dataTimeline',${idx},'marker',this.innerText,this)" class="ed-editable-field px-1 py-0.5 rounded font-mono text-[6.3px] font-bold leading-none shrink-0 break-words" style="background-color:${idx === 0 ? accent : rgbaStr(ink, 0.12)};color:${idx === 0 ? '#09090b' : ink};">${escapeHtml(String(st.marker || idx + 1).slice(0, 10))}</span>` +
                    (idx < cols - 1 ? `<span class="h-[1.5px] flex-1" style="background-color:${rgbaStr(ink, 0.22)};"></span>` : '') +
                `</div>` +
                `<div contenteditable="true" ${kd} onblur="if(typeof updateInfographicItemField==='function')updateInfographicItemField('dataTimeline',${idx},'title',this.innerText,this)" class="ed-editable-field infographic-tl-title font-bold leading-tight break-words" style="color:${ink};">${escapeHtml(String(st.title || '').slice(0, 48))}</div>` +
                (st.detail ? `<div contenteditable="true" ${kd} onblur="if(typeof updateInfographicItemField==='function')updateInfographicItemField('dataTimeline',${idx},'detail',this.innerText,this)" class="ed-editable-field infographic-tl-detail leading-snug break-words mt-0.5" style="color:${muted};">${escapeHtml(String(st.detail).slice(0, 120))}</div>` : '') +
            `</div>`;
        }).join('');
        return `<div class="infographic-card flex flex-col w-full h-full min-h-0 overflow-hidden p-1.5" style="border-top:1.5px solid ${rgbaStr(ink, style === 'data_zine' ? 0.85 : 0.25)};">${title}<div data-fit-role="infog-timeline" class="grid gap-1.5 flex-1 min-h-0 overflow-hidden" style="grid-template-columns:repeat(${cols},minmax(0,1fr));">${items}</div></div>`;
    }

    // ---- Plantillas infográficas (retícula 4×6 sin solapamientos) ----------------------------------
    const INFOGRAPHIC_TEMPLATES = {
        single: [
            {
                name: 'Atlas Analítico',
                slots: {
                    masthead:       { c: 1, cs: 4, r: 1, rs: 1 },
                    headline:       { c: 1, cs: 3, r: 2, rs: 1 },
                    deck:           { c: 4, cs: 1, r: 2, rs: 1 },
                    kpiStrip:       { c: 1, cs: 4, r: 3, rs: 1 },
                    chartPrimary:   { c: 1, cs: 2, r: 4, rs: 2 },
                    chartSecondary: { c: 3, cs: 2, r: 4, rs: 2 },
                    dataTimeline:   { c: 1, cs: 3, r: 6, rs: 1 },
                    colophon:       { c: 4, cs: 1, r: 6, rs: 1 }
                }
            },
            {
                name: 'Cartel ISOTYPE & Foto',
                slots: {
                    masthead:       { c: 1, cs: 4, r: 1, rs: 1 },
                    headline:       { c: 1, cs: 2, r: 2, rs: 1 },
                    heroImg:        { c: 3, cs: 2, r: 2, rs: 2 },
                    kpiStrip:       { c: 1, cs: 2, r: 3, rs: 1 },
                    chartPrimary:   { c: 1, cs: 4, r: 4, rs: 2 },
                    chartSecondary: { c: 1, cs: 2, r: 6, rs: 1 },
                    colophon:       { c: 3, cs: 2, r: 6, rs: 1 }
                }
            },
            {
                name: 'Comparativa Tufte',
                slots: {
                    headline:       { c: 1, cs: 4, r: 1, rs: 1 },
                    deck:           { c: 1, cs: 2, r: 2, rs: 1 },
                    kpiStrip:       { c: 3, cs: 2, r: 2, rs: 1 },
                    chartPrimary:   { c: 1, cs: 2, r: 3, rs: 3 },
                    chartSecondary: { c: 3, cs: 2, r: 3, rs: 2 },
                    quote:          { c: 3, cs: 2, r: 5, rs: 1 },
                    dataTimeline:   { c: 1, cs: 3, r: 6, rs: 1 },
                    colophon:       { c: 4, cs: 1, r: 6, rs: 1 }
                }
            },
            {
                name: 'Cronología & Proceso',
                slots: {
                    masthead:     { c: 1, cs: 4, r: 1, rs: 1 },
                    headline:     { c: 1, cs: 4, r: 2, rs: 1 },
                    dataTimeline: { c: 1, cs: 2, r: 3, rs: 3 },
                    chartPrimary: { c: 3, cs: 2, r: 3, rs: 2 },
                    body1:        { c: 3, cs: 2, r: 5, rs: 1 },
                    kpiStrip:     { c: 1, cs: 3, r: 6, rs: 1 },
                    colophon:     { c: 4, cs: 1, r: 6, rs: 1 }
                }
            },
            {
                name: 'Resumen Monumental',
                slots: {
                    headline:       { c: 1, cs: 4, r: 1, rs: 1 },
                    kpiStrip:       { c: 1, cs: 4, r: 2, rs: 1 },
                    chartPrimary:   { c: 1, cs: 4, r: 3, rs: 2 },
                    chartSecondary: { c: 1, cs: 2, r: 5, rs: 1 },
                    heroImg:        { c: 3, cs: 2, r: 5, rs: 1 },
                    quote:          { c: 1, cs: 3, r: 6, rs: 1 },
                    colophon:       { c: 4, cs: 1, r: 6, rs: 1 }
                }
            },
            {
                name: 'Anatomía & Viñetas (Domestika)',
                slots: {
                    masthead:       { c: 1, cs: 4, r: 1, rs: 1 },
                    headline:       { c: 1, cs: 4, r: 2, rs: 1 },
                    chartPrimary:   { c: 1, cs: 2, r: 3, rs: 2 },
                    chartSecondary: { c: 3, cs: 2, r: 3, rs: 2 },
                    kpiStrip:       { c: 1, cs: 2, r: 5, rs: 1 },
                    dataTimeline:   { c: 3, cs: 2, r: 5, rs: 1 },
                    quote:          { c: 1, cs: 2, r: 6, rs: 1 },
                    colophon:       { c: 3, cs: 2, r: 6, rs: 1 }
                }
            },
            {
                name: 'Reportaje Visual & Datos',
                slots: {
                    headline:       { c: 1, cs: 4, r: 1, rs: 1 },
                    deck:           { c: 1, cs: 2, r: 2, rs: 1 },
                    kpiStrip:       { c: 3, cs: 2, r: 2, rs: 1 },
                    chartPrimary:   { c: 1, cs: 3, r: 3, rs: 2 },
                    heroImg:        { c: 4, cs: 1, r: 3, rs: 2 },
                    chartSecondary: { c: 1, cs: 2, r: 5, rs: 2 },
                    dataTimeline:   { c: 3, cs: 2, r: 5, rs: 1 },
                    colophon:       { c: 3, cs: 2, r: 6, rs: 1 }
                }
            }
        ],
        landscape: [
            {
                name: 'Atlas Técnico Panorámico',
                slots: {
                    masthead:       { c: 1, cs: 4, r: 1, rs: 1 },
                    headline:       { c: 1, cs: 2, r: 2, rs: 1 },
                    kpiStrip:       { c: 3, cs: 2, r: 2, rs: 1 },
                    chartPrimary:   { c: 1, cs: 2, r: 3, rs: 3 },
                    chartSecondary: { c: 3, cs: 2, r: 3, rs: 2 },
                    dataTimeline:   { c: 3, cs: 2, r: 5, rs: 1 },
                    deck:           { c: 1, cs: 2, r: 6, rs: 1 },
                    colophon:       { c: 3, cs: 2, r: 6, rs: 1 }
                }
            },
            {
                name: 'Cronología & Corte 3D',
                slots: {
                    headline:       { c: 1, cs: 4, r: 1, rs: 1 },
                    chartPrimary:   { c: 1, cs: 2, r: 2, rs: 3 },
                    dataTimeline:   { c: 3, cs: 2, r: 2, rs: 2 },
                    chartSecondary: { c: 3, cs: 2, r: 4, rs: 2 },
                    kpiStrip:       { c: 1, cs: 2, r: 5, rs: 1 },
                    quote:          { c: 1, cs: 2, r: 6, rs: 1 },
                    colophon:       { c: 3, cs: 2, r: 6, rs: 1 }
                }
            },
            {
                name: 'Revista Comparativa',
                slots: {
                    masthead:       { c: 1, cs: 4, r: 1, rs: 1 },
                    headline:       { c: 1, cs: 2, r: 2, rs: 1 },
                    deck:           { c: 3, cs: 2, r: 2, rs: 1 },
                    chartPrimary:   { c: 1, cs: 2, r: 3, rs: 2 },
                    chartSecondary: { c: 3, cs: 2, r: 3, rs: 2 },
                    body1:          { c: 1, cs: 2, r: 5, rs: 1 },
                    kpiStrip:       { c: 3, cs: 2, r: 5, rs: 1 },
                    quote:          { c: 1, cs: 2, r: 6, rs: 1 },
                    colophon:       { c: 3, cs: 2, r: 6, rs: 1 }
                }
            },
            {
                name: 'Mesa de Datos & Foto',
                slots: {
                    headline:       { c: 1, cs: 4, r: 1, rs: 1 },
                    heroImg:        { c: 1, cs: 1, r: 2, rs: 3 },
                    chartPrimary:   { c: 2, cs: 3, r: 2, rs: 3 },
                    kpiStrip:       { c: 1, cs: 2, r: 5, rs: 1 },
                    chartSecondary: { c: 3, cs: 2, r: 5, rs: 2 },
                    colophon:       { c: 1, cs: 2, r: 6, rs: 1 }
                }
            }
        ],
        spread_left: [
            {
                name: 'Apertura & Corte Principal',
                slots: {
                    masthead:     { c: 1, cs: 4, r: 1, rs: 1 },
                    headline:     { c: 1, cs: 4, r: 2, rs: 1 },
                    deck:         { c: 1, cs: 2, r: 3, rs: 1 },
                    kpiStrip:     { c: 3, cs: 2, r: 3, rs: 1 },
                    chartPrimary: { c: 1, cs: 4, r: 4, rs: 3 }
                }
            },
            {
                name: 'Contexto & Anatomía',
                slots: {
                    headline:     { c: 1, cs: 4, r: 1, rs: 1 },
                    body1:        { c: 1, cs: 2, r: 2, rs: 2 },
                    heroImg:      { c: 3, cs: 2, r: 2, rs: 2 },
                    chartPrimary: { c: 1, cs: 4, r: 4, rs: 3 }
                }
            },
            {
                name: 'Portada Atlas Doble',
                slots: {
                    masthead:       { c: 1, cs: 4, r: 1, rs: 1 },
                    headline:       { c: 1, cs: 4, r: 2, rs: 2 },
                    deck:           { c: 1, cs: 2, r: 4, rs: 1 },
                    kpiStrip:       { c: 3, cs: 2, r: 4, rs: 1 },
                    chartSecondary: { c: 1, cs: 2, r: 5, rs: 2 },
                    heroImg:        { c: 3, cs: 2, r: 5, rs: 2 }
                }
            }
        ],
        spread_right: [
            {
                name: 'Secuencia & Comparativa',
                slots: {
                    dataTimeline:   { c: 1, cs: 4, r: 1, rs: 2 },
                    chartPrimary:   { c: 1, cs: 2, r: 3, rs: 2 },
                    chartSecondary: { c: 3, cs: 2, r: 3, rs: 2 },
                    quote:          { c: 1, cs: 2, r: 5, rs: 1 },
                    kpiStrip:       { c: 3, cs: 2, r: 5, rs: 1 },
                    colophon:       { c: 1, cs: 4, r: 6, rs: 1 }
                }
            },
            {
                name: 'Impacto & Proporciones',
                slots: {
                    headline:       { c: 1, cs: 4, r: 1, rs: 1 },
                    chartPrimary:   { c: 1, cs: 4, r: 2, rs: 2 },
                    chartSecondary: { c: 1, cs: 2, r: 4, rs: 2 },
                    dataTimeline:   { c: 3, cs: 2, r: 4, rs: 2 },
                    colophon:       { c: 1, cs: 4, r: 6, rs: 1 }
                }
            },
            {
                name: 'Cierre Visual & Fuentes',
                slots: {
                    headline:     { c: 1, cs: 4, r: 1, rs: 1 },
                    kpiStrip:     { c: 1, cs: 4, r: 2, rs: 1 },
                    chartPrimary: { c: 1, cs: 2, r: 3, rs: 2 },
                    body1:        { c: 3, cs: 2, r: 3, rs: 2 },
                    quote:        { c: 1, cs: 4, r: 5, rs: 1 },
                    colophon:     { c: 1, cs: 4, r: 6, rs: 1 }
                }
            }
        ],
        carousel: [
            {
                name: 'Portada Tesis & Cifra',
                slots: {
                    masthead: { c: 1, cs: 4, r: 1, rs: 1 },
                    headline: { c: 1, cs: 4, r: 2, rs: 2 },
                    kpiStrip: { c: 1, cs: 4, r: 4, rs: 1 },
                    deck:     { c: 1, cs: 4, r: 5, rs: 2 }
                }
            },
            {
                name: 'Hallazgo Principal',
                slots: {
                    deck:         { c: 1, cs: 4, r: 1, rs: 1 },
                    headline:     { c: 1, cs: 4, r: 2, rs: 1 },
                    chartPrimary: { c: 1, cs: 4, r: 3, rs: 3 },
                    colophon:     { c: 1, cs: 4, r: 6, rs: 1 }
                }
            },
            {
                name: 'Proporciones ISOTYPE',
                slots: {
                    headline:       { c: 1, cs: 4, r: 1, rs: 1 },
                    chartSecondary: { c: 1, cs: 4, r: 2, rs: 3 },
                    body1:          { c: 1, cs: 4, r: 5, rs: 2 }
                }
            },
            {
                name: 'Proceso & Hitos',
                slots: {
                    headline:     { c: 1, cs: 4, r: 1, rs: 1 },
                    dataTimeline: { c: 1, cs: 4, r: 2, rs: 4 },
                    colophon:     { c: 1, cs: 4, r: 6, rs: 1 }
                }
            },
            {
                name: 'Síntesis & Fuentes',
                slots: {
                    headline: { c: 1, cs: 4, r: 1, rs: 1 },
                    kpiStrip: { c: 1, cs: 4, r: 2, rs: 1 },
                    quote:    { c: 1, cs: 4, r: 3, rs: 2 },
                    colophon: { c: 1, cs: 4, r: 5, rs: 2 }
                }
            }
        ]
    };

    function infographicTemplatesFor(format, { orientation = 'portrait', spreadSide = null } = {}) {
        if (format === 'ig_carousel') return INFOGRAPHIC_TEMPLATES.carousel;
        if (spreadSide === 'left') return INFOGRAPHIC_TEMPLATES.spread_left;
        if (spreadSide === 'right') return INFOGRAPHIC_TEMPLATES.spread_right;
        if (orientation === 'landscape') return INFOGRAPHIC_TEMPLATES.landscape;
        return INFOGRAPHIC_TEMPLATES.single;
    }

    // ---- Datasets creativos de muestra por temática (verosímiles, bien citados como síntesis) ------
    const INFOGRAPHIC_THEME_DATASETS = {
        architecture: {
            masthead: { pub: 'ATLAS EDITORIAL', issue: 'INFOGRAFÍA N.º 01 — RETÍCULA', date: '2026', meta: 'SÍNTESIS VISUAL' },
            headline: 'LA RETÍCULA SUIZA MULTIPLICA LA LEGIBILIDAD',
            deck: 'Comparativa académica entre páginas modulares de 4–6 columnas y maquetaciones sin sistema de proporciones.',
            kpiStrip: {
                title: 'Indicadores clave de lectura editorial',
                items: [
                    { value: '+34 %', label: 'Velocidad de escaneo', delta: '↑ Tufte' },
                    { value: '62 ch', label: 'Medida óptima de línea', delta: '45–75' },
                    { value: '1:1,41', label: 'Proporción ISO A4 (√2)', delta: 'Exacta' }
                ]
            },
            chartPrimary: {
                chartType: 'bars',
                title: 'Retención visual por sistema de retícula',
                subtitle: 'Índice normalizado (base 0)',
                unit: '%',
                note: 'Base 0 obligatoria (Lie Factor = 1.0 · síntesis didáctica).',
                series: [
                    { label: 'Modular 4×6', value: 88, highlight: true },
                    { label: 'Brockmann', value: 84 },
                    { label: 'Van de Graaf', value: 79 },
                    { label: 'Marginalia', value: 72 },
                    { label: 'Sin retícula', value: 46 }
                ]
            },
            chartSecondary: {
                chartType: 'isotype',
                title: 'Preferencia en pruebas de lectura impresa',
                subtitle: 'Lectores cada 10 participantes',
                unit: '%',
                note: 'Inspirado en el lenguaje pictográfico ISOTYPE (O. Neurath).',
                series: [
                    { label: 'Claridad guía', value: 92 },
                    { label: 'Ritmo vertical', value: 81 },
                    { label: 'Contraste AA', value: 87 },
                    { label: 'Blanco activo', value: 74 }
                ]
            },
            dataTimeline: {
                title: 'Evolución del diseño de información',
                steps: [
                    { marker: '1928', title: 'Sistema ISOTYPE', detail: 'Otto Neurath formaliza pictogramas cuantitativos.' },
                    { marker: '1961', title: 'Grid Systems', detail: 'Müller-Brockmann ordena la página por líneas base.' },
                    { marker: '1983', title: 'Data-Ink Ratio', detail: 'Edward Tufte publica The Visual Display.' },
                    { marker: '2012', title: 'Functional Art', detail: 'Alberto Cairo une rigor estadístico y narrativa.' }
                ]
            },
            body1: 'Una infografía eficaz equilibra densidad y silencio visual: los datos exactos se agrupan por proximidad (Gestalt), las etiquetas se colocan junto a la serie sin leyendas lejanas y toda escala parte de cero.',
            quote: { text: '«La excelencia gráfica da al lector el mayor número de ideas en el menor tiempo y con la menor tinta.»', author: 'EDWARD TUFTE' },
            colophon: { title: 'FUENTES & METODOLOGÍA', text: 'Síntesis didáctica basada en E. Tufte (1983), J. Müller-Brockmann (1981), A. Cairo (2012) e I. Meirelles (2013). Valores ilustrativos con fines editoriales.' }
        },
        fashion: {
            masthead: { pub: 'DATA COUTURE', issue: 'INFORME TEXTIL N.º 04', date: '2026', meta: 'ANÁLISIS MATERIAL' },
            headline: 'DEL ATELIER A LA CALLE: ANATOMÍA DE LAS FIBRAS',
            deck: 'Participación global, huella hídrica comparativa y transición hacia tejidos regenerados en colecciones de autor.',
            kpiStrip: {
                title: 'Métricas del ciclo textil contemporáneo',
                items: [
                    { value: '68 %', label: 'Colecciones cápsula', delta: '+12 %' },
                    { value: '2,7 kL', label: 'Agua por prenda algodón', delta: '−28 %' },
                    { value: '4×', label: 'Vida útil con reparación', delta: 'Circular' }
                ]
            },
            chartPrimary: {
                chartType: 'donut',
                title: 'Composición estimada en pasarela independiente',
                subtitle: 'Porcentaje sobre colecciones',
                unit: '%',
                note: 'Máximo 5 categorías para claridad perceptual (Cairo).',
                series: [
                    { label: 'Lino / Algodón', value: 36, highlight: true },
                    { label: 'Lana regenerada', value: 24 },
                    { label: 'Seda de archivo', value: 16 },
                    { label: 'Biofibras', value: 14 },
                    { label: 'Sintético recicl.', value: 10 }
                ]
            },
            chartSecondary: {
                chartType: 'slope',
                title: 'Cambio de prácticas en talleres (2018 → 2026)',
                subtitle: '2018 → 2026',
                unit: '%',
                note: 'Gráfico de pendiente Tufte: el trazo acentuado marca la mayor variación.',
                series: [
                    { label: 'Trazabilidad', value: 28, value2: 76 },
                    { label: 'Tintes nat.', value: 19, value2: 52 },
                    { label: 'Stock muerto', value: 64, value2: 31 },
                    { label: 'Bajo pedido', value: 14, value2: 49 }
                ]
            },
            dataTimeline: {
                title: 'Ruta de una pieza de alta costura',
                steps: [
                    { marker: '01', title: 'Selección de fibra', detail: 'Trazabilidad y gramaje en origen.' },
                    { marker: '02', title: 'Patronaje 3D', detail: 'Mínimo desperdicio de corte en mesa.' },
                    { marker: '03', title: 'Confección manual', detail: 'Acabados reversibles para reparación.' },
                    { marker: '04', title: 'Archivo & reúso', detail: 'Pasaporte digital por prenda.' }
                ]
            },
            body1: 'Mostrar proporciones en un anillo de pocas porciones evita sobrecargar la memoria de trabajo. La pendiente comparativa revela de un vistazo qué indicadores subieron y cuáles descendieron.',
            quote: { text: '«La elegancia comienza cuando se elimina todo elemento decorativo que no comunica.»', author: 'CRISTÓBAL BALENCIAGA' },
            colophon: { title: 'FUENTES & METODOLOGÍA', text: 'Compendio ilustrativo editorial de tendencias de diseño textil circular y reportes sectoriales (referencia pedagógica, verificar cifras al publicar estudios reales).' }
        },
        music: {
            masthead: { pub: 'SONORA DATA', issue: 'DOSIER ACÚSTICO N.º 09', date: '2026', meta: 'AUDIO & CULTURA' },
            headline: 'ANATOMÍA DEL RITMO: DEL VINILO AL STREAMING',
            deck: 'Cómo evolucionaron la duración de las pistas, el rango dinámico y la vuelta del formato físico en la última década.',
            kpiStrip: {
                title: 'Pulso de la escucha musical',
                items: [
                    { value: '124 BPM', label: 'Tempo medio club', delta: '+6 BPM' },
                    { value: '2:58', label: 'Duración promedio pop', delta: '−38 s' },
                    { value: '38 %', label: 'Jóvenes con vinilo', delta: '+19 %' }
                ]
            },
            chartPrimary: {
                chartType: 'lollipop',
                title: 'Frecuencia de escucha por formato preferido',
                subtitle: 'Participación declarada',
                unit: '%',
                note: 'Gráfico lollipop: reduce tinta innecesaria respecto a barras gruesas.',
                series: [
                    { label: 'Streaming lossless', value: 64, highlight: true },
                    { label: 'Vinilo LP', value: 42 },
                    { label: 'Radio indep.', value: 31 },
                    { label: 'Casete edición', value: 18 },
                    { label: 'CD archivo', value: 14 }
                ]
            },
            chartSecondary: {
                chartType: 'waffle',
                title: 'Oyentes que descubren artistas por curaduría',
                subtitle: 'Cada celda = 1 %',
                unit: '%',
                note: 'Matriz 10×10: permite leer el porcentaje exacto contando bloques.',
                series: [
                    { label: 'Curaduría humana', value: 48, highlight: true },
                    { label: 'Algoritmo', value: 34 },
                    { label: 'Directo / club', value: 18 }
                ]
            },
            dataTimeline: {
                title: 'Línea de tiempo del formato sonoro',
                steps: [
                    { marker: '1948', title: 'Vinilo LP', detail: '33⅓ rpm consolida el álbum narrativo.' },
                    { marker: '1979', title: 'Casete portátil', detail: 'Nacen los mixtapes y fanzines sonoros.' },
                    { marker: '1999', title: 'MP3 & P2P', detail: 'Compresión digital transforma el archivo.' },
                    { marker: '2026', title: 'Híbrido físico', detail: 'Ediciones limitadas conviven con lossless.' }
                ]
            },
            body1: 'Cuando las etiquetas se integran al extremo de cada aguja lollipop, el lector no salta entre el gráfico y una leyenda distante. El resultado respira como una partitura editorial.',
            quote: { text: '«La música ambiental debe ser tan ignorable como interesante.»', author: 'BRIAN ENO' },
            colophon: { title: 'FUENTES & METODOLOGÍA', text: 'Visualización ilustrativa sobre formatos de escucha y curaduría musical contemporánea. Sustituir con cifras oficiales mediante el Editor de Datos o IA.' }
        },
        technology: {
            masthead: { pub: 'ÍNDICE DIGITAL', issue: 'REPORTE UX N.º 12', date: '2026', meta: 'SISTEMAS & DATOS' },
            headline: 'RENDIMIENTO, ACCESIBILIDAD Y PESO EN LA WEB',
            deck: 'Equilibrio medible entre tipografía expresiva, contraste WCAG AA y velocidad de carga en pantallas móviles.',
            kpiStrip: {
                title: 'Métricas clave de experiencia digital',
                items: [
                    { value: '96/100', label: 'Puntaje accesibilidad', delta: 'WCAG AA' },
                    { value: '1,2 s', label: 'Carga visual móvil', delta: '−41 %' },
                    { value: '4,5:1', label: 'Contraste mínimo texto', delta: 'Estándar' }
                ]
            },
            chartPrimary: {
                chartType: 'radial',
                title: 'Perfil multidimensional de calidad visual',
                subtitle: 'Escala 0–100',
                unit: ' pts',
                note: 'Radar comparativo para atributos simultáneos en igual escala.',
                series: [
                    { label: 'Legibilidad', value: 94, highlight: true },
                    { label: 'Contraste', value: 90 },
                    { label: 'Rapidez', value: 86 },
                    { label: 'Jerarquía', value: 92 },
                    { label: 'Síntesis', value: 82 }
                ]
            },
            chartSecondary: {
                chartType: 'bars',
                title: 'Ahorro de bytes por optimización de activos',
                subtitle: 'Reducción porcentual media',
                unit: '%',
                note: 'Datos sintéticos de laboratorio front-end.',
                series: [
                    { label: 'Subconjunto WOFF2', value: 78, highlight: true },
                    { label: 'Imágenes AVIF', value: 66 },
                    { label: 'SVG minificado', value: 54 },
                    { label: 'Lazy loading', value: 42 }
                ]
            },
            dataTimeline: {
                title: 'Proceso de validación técnica',
                steps: [
                    { marker: 'P1', title: 'Auditoría de datos', detail: 'Chequeo de unidades y línea base 0.' },
                    { marker: 'P2', title: 'Paleta daltónica', detail: 'Prueba Okabe-Ito y contraste WCAG.' },
                    { marker: 'P3', title: 'Maquetación modular', detail: 'Ritmo vertical y jerarquía móvil.' },
                    { marker: 'P4', title: 'Exportación exacta', detail: 'PDF vectorial y placas IG 1080 px.' }
                ]
            },
            body1: 'Las paletas seguras para daltonismo (como Okabe-Ito) aseguran que el significado de las categorías no dependa únicamente de distinguir rojo y verde en dispositivos móviles.',
            quote: { text: '«Un gráfico solo es útil si respeta la verdad de los números y la percepción humana.»', author: 'ALBERTO CAIRO' },
            colophon: { title: 'FUENTES & METODOLOGÍA', text: 'Marco técnico basado en WCAG 2.2 (W3C), paleta Okabe-Ito (2008) y principios de A. Cairo. Valores demostrativos editables en el panel Datos.' }
        },
        art: {
            masthead: { pub: 'ATLAS VISUAL', issue: 'CUADERNO GRÁFICO N.º 07', date: '2026', meta: 'TEORÍA DE FORMA' },
            headline: 'GEOMETRÍA DEL COLOR Y PESO PERCEPTUAL EN EL CARTEL',
            deck: 'Distribución de superficie cromática, contraste figura-fondo y balance asimétrico en gráfica contemporánea.',
            kpiStrip: {
                title: 'Equilibrio en cartel contemporáneo',
                items: [
                    { value: '60/30/10', label: 'Regla cromática base', delta: 'Clásica' },
                    { value: '7,8:1', label: 'Contraste figura/fondo', delta: 'AAA' },
                    { value: '3 niv.', label: 'Niveles de jerarquía', delta: 'Óptimo' }
                ]
            },
            chartPrimary: {
                chartType: 'waffle',
                title: 'Proporción recomendada de espacio en cartel',
                subtitle: '100 celdas = 100 % de la lámina',
                unit: '%',
                note: 'El blanco activo organiza la atención antes del color.',
                series: [
                    { label: 'Blanco activo', value: 52, highlight: true },
                    { label: 'Bloque imagen', value: 30 },
                    { label: 'Tipografía / dato', value: 18 }
                ]
            },
            chartSecondary: {
                chartType: 'donut',
                title: 'Recursos retóricos más efectivos en infografía',
                subtitle: 'Impacto en recordación',
                unit: '%',
                note: 'Síntesis pedagógica de comunicación visual.',
                series: [
                    { label: 'Escala extrema', value: 34, highlight: true },
                    { label: 'Color focal único', value: 28 },
                    { label: 'Pictograma', value: 22 },
                    { label: 'Cita / tesis', value: 16 }
                ]
            },
            dataTimeline: {
                title: 'Capas de lectura en el cartel',
                steps: [
                    { marker: '01', title: 'Impacto (3 m)', detail: 'Titular-tesis y silueta principal.' },
                    { marker: '02', title: 'Exploración (1 m)', detail: 'KPIs y gráfico comparativo central.' },
                    { marker: '03', title: 'Detalle (40 cm)', detail: 'Notas, fuentes y metodología.' }
                ]
            },
            body1: 'Isabel Meirelles propone elegir primero la estructura visual según la naturaleza de la información: jerarquía, relación, espacio o tiempo. El ornamento nunca debe competir con el hallazgo.',
            quote: { text: '«La visualización es una interfaz cognitiva entre datos complejos y comprensión humana.»', author: 'ISABEL MEIRELLES' },
            colophon: { title: 'FUENTES & METODOLOGÍA', text: 'Basado en I. Meirelles (Design for Information, 2013), E. Ruder (1967) y reglas clásicas de proporción cromática 60/30/10.' }
        }
    };

    function clone(v) {
        return JSON.parse(JSON.stringify(v));
    }

    function planInfographicDataset(themeId, { format = 'poster_a4', count = 1, spread = false } = {}) {
        const ds = clone(INFOGRAPHIC_THEME_DATASETS[themeId] || INFOGRAPHIC_THEME_DATASETS.architecture);
        if (spread && format !== 'ig_carousel' && format !== 'ig_feed' && format !== 'ig_story') {
            const left = clone(ds);
            left.masthead = Object.assign({}, ds.masthead, { meta: 'DOBLE PÁG. · 1 / 2' });
            left.chartPrimary = Object.assign({}, clone(ds.chartPrimary), { chartType: 'anatomy' });
            left.chartSecondary = Object.assign({}, clone(ds.chartSecondary), { chartType: 'proportional' });

            const right = clone(ds);
            right.masthead = Object.assign({}, ds.masthead, { meta: 'DOBLE PÁG. · 2 / 2' });
            right.headline = 'EN DETALLE: ' + ds.chartPrimary.title.toUpperCase();
            right.deck = 'Secuencia técnica, impacto comparativo y síntesis de fuentes.';
            right.chartPrimary = Object.assign({}, clone(ds.chartPrimary), { chartType: 'storyboard' });
            right.chartSecondary = Object.assign({}, clone(ds.chartSecondary), { chartType: 'isometric' });
            return [left, right];
        }
        if (format !== 'ig_carousel' || count <= 1) {
            return [ds];
        }
        const total = normalizeInfographicCount(format, count);
        const slides = [];
        for (let i = 0; i < total; i++) {
            const num = String(i + 1).padStart(2, '0');
            if (i === 0) {
                slides.push({
                    masthead: Object.assign({}, ds.masthead, { meta: `PLACA ${num} / ${String(total).padStart(2, '0')}` }),
                    headline: ds.headline,
                    deck: ds.deck + ' Deslizá para ver los datos →',
                    kpiStrip: clone(ds.kpiStrip),
                    chartPrimary: clone(ds.chartPrimary),
                    chartSecondary: clone(ds.chartSecondary),
                    dataTimeline: clone(ds.dataTimeline),
                    body1: ds.body1,
                    quote: clone(ds.quote),
                    colophon: clone(ds.colophon)
                });
            } else if (i === total - 1) {
                slides.push({
                    masthead: Object.assign({}, ds.masthead, { meta: 'CIERRE & FUENTES' }),
                    headline: 'SÍNTESIS & FUENTES DE LA INVESTIGACIÓN',
                    deck: 'Guardá esta lámina como referencia rápida.',
                    kpiStrip: clone(ds.kpiStrip),
                    chartPrimary: clone(ds.chartPrimary),
                    chartSecondary: clone(ds.chartSecondary),
                    dataTimeline: clone(ds.dataTimeline),
                    body1: ds.body1,
                    quote: clone(ds.quote),
                    colophon: clone(ds.colophon)
                });
            } else if (i === 1) {
                slides.push({
                    masthead: Object.assign({}, ds.masthead, { meta: `DATO 01 · ${num}/${String(total).padStart(2, '0')}` }),
                    headline: ds.chartPrimary.title.toUpperCase(),
                    deck: ds.chartPrimary.subtitle || 'Hallazgo principal de la serie.',
                    kpiStrip: clone(ds.kpiStrip),
                    chartPrimary: clone(ds.chartPrimary),
                    chartSecondary: clone(ds.chartSecondary),
                    dataTimeline: clone(ds.dataTimeline),
                    body1: ds.body1,
                    quote: clone(ds.quote),
                    colophon: Object.assign({}, ds.colophon, { text: ds.chartPrimary.note || ds.colophon.text })
                });
            } else if (i === 2) {
                slides.push({
                    masthead: Object.assign({}, ds.masthead, { meta: `DATO 02 · ${num}/${String(total).padStart(2, '0')}` }),
                    headline: ds.chartSecondary.title.toUpperCase(),
                    deck: ds.chartSecondary.subtitle || 'Proporción y lectura visual.',
                    kpiStrip: clone(ds.kpiStrip),
                    chartPrimary: clone(ds.chartPrimary),
                    chartSecondary: clone(ds.chartSecondary),
                    dataTimeline: clone(ds.dataTimeline),
                    body1: ds.body1,
                    quote: clone(ds.quote),
                    colophon: clone(ds.colophon)
                });
            } else {
                slides.push({
                    masthead: Object.assign({}, ds.masthead, { meta: `PROCESO · ${num}/${String(total).padStart(2, '0')}` }),
                    headline: ds.dataTimeline.title.toUpperCase(),
                    deck: 'Secuencia cronológica o metodológica paso a paso.',
                    kpiStrip: clone(ds.kpiStrip),
                    chartPrimary: clone(ds.chartPrimary),
                    chartSecondary: clone(ds.chartSecondary),
                    dataTimeline: clone(ds.dataTimeline),
                    body1: ds.body1,
                    quote: clone(ds.quote),
                    colophon: clone(ds.colophon)
                });
            }
        }
        return slides;
    }

    // ---- Parsers y serializadores (Editor de Datos + Contenido con IA) -----------------------------
    function parseSeriesLines(raw, chartType = 'bars') {
        const chunks = String(raw == null ? '' : raw)
            .split(/[;\r\n]+/)
            .map(s => s.trim())
            .filter(Boolean);
        const out = [];
        for (const line of chunks) {
            const m = line.match(/^([^=:]+?)\s*[=:]\s*(.+)$/);
            if (!m) continue;
            const label = m[1].trim().slice(0, 40);
            const rhs = m[2].trim();
            if (chartType === 'slope' || /→|->|>/.test(rhs)) {
                const pair = rhs.split(/\s*(?:→|->|>)\s*/);
                const v1 = parseFloat(String(pair[0] || '').replace(',', '.').replace(/[^0-9.-]/g, ''));
                const v2 = parseFloat(String(pair[1] || pair[0] || '').replace(',', '.').replace(/[^0-9.-]/g, ''));
                if (label && Number.isFinite(v1) && Number.isFinite(v2)) {
                    out.push({ label, value: Math.max(0, v1), value2: Math.max(0, v2) });
                }
            } else {
                const star = rhs.includes('*');
                const v = parseFloat(rhs.replace(',', '.').replace(/[^0-9.-]/g, ''));
                if (label && Number.isFinite(v)) {
                    const row = { label, value: Math.max(0, v) };
                    if (star) row.highlight = true;
                    out.push(row);
                }
            }
            if (out.length >= 12) break;
        }
        return out;
    }

    function formatSeriesLines(series, chartType = 'bars') {
        const list = normalizeSeries(series, chartType);
        return list.map(s => {
            if (chartType === 'slope') return `${s.label} = ${s.value} > ${s.value2 !== undefined ? s.value2 : s.value}`;
            return `${s.label} = ${s.value}${s.highlight ? ' *' : ''}`;
        }).join('\n');
    }

    function parseAiKpiField(raw) {
        const parts = String(raw == null ? '' : raw)
            .split(/[;\r\n]+/)
            .map(s => s.trim())
            .filter(Boolean);
        const items = [];
        for (const p of parts) {
            const segs = p.split('|').map(x => x.trim());
            if (!segs[0]) continue;
            items.push({
                value: segs[0].slice(0, 18),
                label: (segs[1] || 'Indicador').slice(0, 56),
                delta: (segs[2] || '').slice(0, 28)
            });
            if (items.length >= 4) break;
        }
        return items.length ? { items } : null;
    }

    function formatKpiLines(items) {
        return (Array.isArray(items) ? items : [])
            .map(it => [it.value || '', it.label || '', it.delta || ''].filter((v, idx) => idx < 2 || v).join(' | '))
            .join('\n');
    }

    const CHART_TYPE_ALIASES = {
        barras: 'bars', barra: 'bars', bars: 'bars', bar: 'bars',
        lollipop: 'lollipop', aguja: 'lollipop', puntos: 'lollipop',
        donut: 'donut', anillo: 'donut', torta: 'donut', pastel: 'donut', pie: 'donut',
        waffle: 'waffle', cuadricula: 'waffle', rejilla: 'waffle', matriz: 'waffle',
        isotype: 'isotype', isotipo: 'isotype', pictograma: 'isotype', pictogramas: 'isotype', iconos: 'isotype',
        slope: 'slope', pendiente: 'slope', comparativa: 'slope', antesdespues: 'slope',
        radial: 'radial', radar: 'radial', arana: 'radial', spider: 'radial',
        isometric: 'isometric', isometrico: 'isometric', axonometrico: 'isometric', '3d': 'isometric',
        storyboard: 'storyboard', vinetas: 'storyboard', vineta: 'storyboard', secuencia: 'storyboard', paneles: 'storyboard',
        proportional: 'proportional', proporcional: 'proportional', burbujas: 'proportional', circulos: 'proportional',
        anatomy: 'anatomy', anatomia: 'anatomy', corte: 'anatomy', despiece: 'anatomy', esquema: 'anatomy',
        treemap: 'treemap', mapaarbol: 'treemap', jerarquia: 'treemap', mosaico: 'treemap',
        sankey: 'sankey', flujo: 'sankey', flujos: 'sankey',
        pyramid: 'pyramid', piramide: 'pyramid', embudo: 'pyramid', funnel: 'pyramid', capas: 'pyramid',
        scatter: 'scatter', dispersion: 'scatter', xy: 'scatter', correlacion: 'scatter',
        heatmap: 'heatmap', calor: 'heatmap', mapadecalor: 'heatmap',
        area: 'area', linea: 'area', lineas: 'area', temporal: 'area', serie: 'area',
        geo: 'geo', mapa: 'geo', silueta: 'geo', regiones: 'geo', pais: 'geo'
    };

    function parseAiChartField(raw, fallbackType = 'bars') {
        const str = String(raw == null ? '' : raw).trim();
        if (!str) return null;
        const segs = str.split('|').map(x => x.trim());
        if (segs.length >= 4) {
            const typeKey = segs[0].normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, '');
            const chartType = CHART_TYPE_ALIASES[typeKey] || (INFOGRAPHIC_CHART_TYPES[fallbackType] ? fallbackType : 'bars');
            const title = segs[1].slice(0, 80) || 'Datos clave';
            const unit = segs[2].slice(0, 32);
            const series = parseSeriesLines(segs[3], chartType);
            const note = (segs[4] || '').slice(0, 180);
            if (series.length) {
                const subtitle = chartType === 'slope'
                    ? 'Base → Actual'
                    : (unit && !isCompactUnit(unit) ? `Unidad: ${unit}` : '');
                return { chartType, title, unit, note, series, subtitle };
            }
        }
        // Respaldo flexible si la IA omitió tuberías y solo envió "Etiqueta = 42; ..."
        const loose = parseSeriesLines(str, fallbackType);
        if (loose.length) {
            return { chartType: fallbackType, title: 'Serie de datos', unit: str.includes('%') ? '%' : '', note: '', series: loose, subtitle: '' };
        }
        return null;
    }

    function parseAiTimelineField(raw) {
        const parts = String(raw == null ? '' : raw)
            .split(/[;\r\n]+/)
            .map(s => s.trim())
            .filter(Boolean);
        const steps = [];
        for (const p of parts) {
            const segs = p.split('|').map(x => x.trim());
            if (segs.length >= 2) {
                steps.push({
                    marker: segs[0].slice(0, 10),
                    title: segs[1].slice(0, 48),
                    detail: (segs[2] || '').slice(0, 110)
                });
            } else {
                steps.push({
                    marker: String(steps.length + 1).padStart(2, '0'),
                    title: segs[0].slice(0, 48),
                    detail: ''
                });
            }
            if (steps.length >= 5) break;
        }
        return steps.length ? { steps } : null;
    }

    function formatTimelineLines(steps) {
        return (Array.isArray(steps) ? steps : [])
            .map(st => [st.marker || '', st.title || '', st.detail || ''].filter((v, idx) => idx < 2 || v).join(' | '))
            .join('\n');
    }

    // ---- Auditoría académica de Infografía (Tufte / Cairo / Meirelles / WCAG) ---------------------
    function wcagRatio(hexA, hexB) {
        const lum = (hex) => {
            const [r, g, b] = hexToRgb(hex).map(v => {
                const c = v / 255;
                return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
            });
            return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        const la = lum(hexA), lb = lum(hexB);
        return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
    }

    function evaluateInfographicAudit({ modules = {}, slots = {}, contrast = 12, format = 'poster_a4', safeZoneOk = true, overflowModules = [] } = {}) {
        const checks = [];
        const chartKeys = ['chartPrimary', 'chartSecondary'].filter(k => slots[k] && modules[k]);

        // 1. Integridad gráfica (Tufte: base 0 y valores finitos no negativos)
        let integrityOk = true;
        let badDetail = '';
        for (const k of chartKeys) {
            const ser = Array.isArray(modules[k].series) ? modules[k].series : [];
            if (!ser.length) { integrityOk = false; badDetail = `${k} sin series`; break; }
            const neg = ser.some(s => !Number.isFinite(numVal(s.value, NaN)) || numVal(s.value, 0) < 0);
            if (neg) { integrityOk = false; badDetail = 'Valores negativos o inválidos'; break; }
        }
        checks.push({
            id: 'integrity',
            label: 'Integridad gráfica (Tufte)',
            ok: integrityOk,
            detail: integrityOk ? 'Escalas lineales desde base 0 y series válidas.' : badDetail
        });

        // 2. Claridad perceptual (Cairo: ≤ 6 porciones en donut, ≤ 8 categorías en general)
        let clarityOk = true;
        let clarityDetail = 'Categorías contenidas (lectura rápida sin saturación).';
        for (const k of chartKeys) {
            const c = modules[k];
            const n = Array.isArray(c.series) ? c.series.length : 0;
            if (c.chartType === 'donut' && n > 6) {
                clarityOk = false;
                clarityDetail = `Anillo con ${n} porciones (máx. recomendado: 6).`;
                break;
            }
            if (n > 8) {
                clarityOk = false;
                clarityDetail = `${n} categorías en un gráfico (máx. recomendado: 8).`;
                break;
            }
        }
        checks.push({
            id: 'clarity',
            label: 'Claridad perceptual (Cairo)',
            ok: clarityOk,
            detail: clarityDetail
        });

        // 3. Jerarquía tesis + datos
        const hasHeadline = !!(slots.headline && modules.headline && String(modules.headline.text || '').trim().length >= 8);
        const hasData = !!(chartKeys.length || (slots.kpiStrip && modules.kpiStrip && Array.isArray(modules.kpiStrip.items) && modules.kpiStrip.items.length));
        const hierOk = hasHeadline && hasData;
        checks.push({
            id: 'hierarchy',
            label: 'Jerarquía tesis + datos',
            ok: hierOk,
            detail: hierOk ? 'Titular-tesis acompañado de datos visuales.' : 'Agregá titular y al menos un KPI o gráfico.'
        });

        // 4. Rigor de fuentes (obligatorio en infografía académica)
        const hasSource = !!(slots.colophon && modules.colophon && String(modules.colophon.text || '').trim().length >= 12);
        checks.push({
            id: 'sources',
            label: 'Fuentes y metodología',
            ok: hasSource,
            detail: hasSource ? 'Nota de fuentes/metodología visible.' : 'Incluí el módulo Colofón/Fuentes con al menos una referencia.'
        });

        // 5. Contraste WCAG AA
        const wcagOk = contrast >= 4.5;
        checks.push({
            id: 'contrast',
            label: 'Contraste WCAG AA',
            ok: wcagOk,
            detail: `${contrast.toFixed(1)}:1 ${wcagOk ? '(legible en móvil e impresión)' : '(inferior a 4.5:1)'}`
        });

        // 6. Zonas seguras IG si corresponde
        const spec = INFOGRAPHIC_FORMATS[normalizeInfographicFormat(format)];
        if (spec.isIg) {
            checks.push({
                id: 'safeZone',
                label: 'Zona segura Instagram',
                ok: !!safeZoneOk,
                detail: safeZoneOk ? `Contenido encajado para ${spec.wPx}×${spec.hPx} px.` : 'Revisá márgenes en vista previa IG.'
            });
        }

        // 7. Sin desbordes ni recortes de texto en módulos
        const ovList = Array.isArray(overflowModules) ? overflowModules : [];
        checks.push({
            id: 'overflow',
            label: 'Ajuste sin recortes',
            ok: ovList.length === 0,
            detail: ovList.length === 0
                ? 'Todos los textos, notas y fuentes caben dentro de su módulo.'
                : `Texto desbordado en: ${ovList.join(', ')}.`
        });

        const passed = checks.filter(c => c.ok).length;
        const score = Math.round((passed / checks.length) * 100);
        return { score, checks };
    }

    return {
        INFOGRAPHIC_FORMATS,
        INFOGRAPHIC_FORMAT_IDS,
        INFOGRAPHIC_STYLES,
        INFOGRAPHIC_STYLE_IDS,
        INFOGRAPHIC_DATA_PALETTES,
        INFOGRAPHIC_DATA_PALETTE_IDS,
        INFOGRAPHIC_CHART_TYPES,
        INFOGRAPHIC_CHART_TYPE_IDS,
        INFOGRAPHIC_TEMPLATES,
        INFOGRAPHIC_THEME_DATASETS,
        normalizeInfographicFormat,
        normalizeInfographicOrientation,
        resolveInfographicPaperFormat,
        normalizeInfographicStyle,
        normalizeInfographicDataPalette,
        normalizeInfographicCount,
        isCompactUnit,
        formatInlineValue,
        resolveInfographicPalette,
        infographicTemplatesFor,
        planInfographicDataset,
        renderInfographicChartSvg,
        renderKpiStripHtml,
        renderDataTimelineHtml,
        parseSeriesLines,
        formatSeriesLines,
        parseAiKpiField,
        formatKpiLines,
        parseAiChartField,
        parseAiTimelineField,
        formatTimelineLines,
        wcagRatio,
        evaluateInfographicAudit
    };
});
