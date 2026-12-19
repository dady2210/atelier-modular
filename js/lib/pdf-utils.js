// Utilidades puras para el exportador PDF: colores CSS, selección de tipografía (algoritmo de coincidencia de
// fuentes de CSS), trazados con esquinas redondeadas, matrices de rotación y agrupación de caracteres por línea.
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    } else {
        Object.assign(root, api);
    }
})(typeof self !== 'undefined' ? self : globalThis, function () {

    /** Convierte un color CSS calculado (rgb/rgba, con coma o con espacio y /, o #hex) a {r,g,b} 0-255 y a 0-1. */
    function parseCssColor(input) {
        const s = String(input == null ? '' : input).trim().toLowerCase();
        if (!s || s === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };

        const hex = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/);
        if (hex) {
            let h = hex[1];
            if (h.length === 3) h = h.split('').map(c => c + c).join('');
            const n = parseInt(h, 16);
            return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: 1 };
        }

        const fn = s.match(/^rgba?\(\s*([^)]+)\)$/);
        if (!fn) return { r: 0, g: 0, b: 0, a: 1 };
        const parts = fn[1].split(/[\s,\/]+/).filter(Boolean);
        const channel = (v) => (v.endsWith('%') ? Math.round(parseFloat(v) * 2.55) : Math.round(parseFloat(v)));
        const alpha = parts[3] === undefined ? 1 : (parts[3].endsWith('%') ? parseFloat(parts[3]) / 100 : parseFloat(parts[3]));
        const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : lo));
        return { r: clamp(channel(parts[0]), 0, 255), g: clamp(channel(parts[1]), 0, 255), b: clamp(channel(parts[2]), 0, 255), a: clamp(alpha, 0, 1) };
    }

    // Tipografías web de la aplicación, con los pesos que realmente se cargan en la página (ver <link> de Google Fonts)
    // y su equivalente estático en @fontsource (para incrustarlas en el PDF).
    const PDF_FONT_FAMILIES = {
        'anton': { id: 'anton', normal: [400], italic: [] },
        'cinzel': { id: 'cinzel', normal: [700, 900], italic: [] },
        'cormorant garamond': { id: 'cormorant-garamond', normal: [600], italic: [400, 600, 700] },
        'inter': { id: 'inter', normal: [300, 400, 500, 600, 700], italic: [] },
        'jetbrains mono': { id: 'jetbrains-mono', normal: [400, 500], italic: [] },
        'merriweather': { id: 'merriweather', normal: [300, 400, 700], italic: [300] },
        'oswald': { id: 'oswald', normal: [500, 700], italic: [] },
        'playfair display': { id: 'playfair-display', normal: [400, 600, 800], italic: [400, 600] },
        'space grotesk': { id: 'space-grotesk', normal: [400, 500, 700], italic: [] },
        'syne': { id: 'syne', normal: [700, 800], italic: [] }
    };

    /** Primer nombre de familia de una lista font-family de CSS, sin comillas y en minúsculas. */
    function firstFamily(fontFamily) {
        const first = String(fontFamily || '').split(',')[0] || '';
        return first.replace(/["']/g, '').trim().toLowerCase();
    }

    /** Coincidencia de peso según CSS Fonts: devuelve el peso disponible que usaría el navegador. */
    function matchWeight(available, desired) {
        if (!available.length) return null;
        if (available.includes(desired)) return desired;
        const asc = [...available].sort((a, b) => a - b);
        const desc = [...asc].reverse();
        const pickFirst = (list, pred) => list.find(pred);
        let found;
        if (desired >= 400 && desired <= 500) {
            found = pickFirst(asc, w => w >= desired && w <= 500) ?? pickFirst(desc, w => w < desired) ?? pickFirst(asc, w => w > 500);
        } else if (desired < 400) {
            found = pickFirst(desc, w => w <= desired) ?? pickFirst(asc, w => w > desired);
        } else {
            found = pickFirst(asc, w => w >= desired) ?? pickFirst(desc, w => w < desired);
        }
        return found ?? null;
    }

    /**
     * Elige la cara de una familia para (peso, estilo). Si se pide cursiva y la familia no la tiene, se usa la normal
     * con cursiva sintética (faux), igual que haría el navegador.
     * Devuelve { id, weight, style, faux } o null si la familia no es conocida.
     */
    function pickFontFace(fontFamily, weight, style) {
        const entry = PDF_FONT_FAMILIES[firstFamily(fontFamily)];
        if (!entry) return null;
        const wantsItalic = style === 'italic' || style === 'oblique';
        const w = Number.isFinite(parseInt(weight, 10)) ? parseInt(weight, 10) : (weight === 'bold' ? 700 : 400);
        if (wantsItalic && entry.italic.length) {
            return { id: entry.id, weight: matchWeight(entry.italic, w), style: 'italic', faux: false };
        }
        return { id: entry.id, weight: matchWeight(entry.normal, w), style: 'normal', faux: wantsItalic };
    }

    function fontFileUrl(face, version = '5') {
        return 'https://cdn.jsdelivr.net/npm/@fontsource/' + face.id + '@' + version + '/files/' + face.id + '-latin-' + face.weight + '-' + face.style + '.woff';
    }

    /** Trazado SVG de un rectángulo con esquinas redondeadas (origen en 0,0; coordenadas SVG con y hacia abajo). */
    function roundedRectPath(w, h, r) {
        const k = Math.max(0, Math.min(r, w / 2, h / 2));
        const f = (n) => +n.toFixed(3);
        if (k === 0) return `M0 0H${f(w)}V${f(h)}H0Z`;
        return `M${f(k)} 0H${f(w - k)}A${f(k)} ${f(k)} 0 0 1 ${f(w)} ${f(k)}V${f(h - k)}A${f(k)} ${f(k)} 0 0 1 ${f(w - k)} ${f(h)}H${f(k)}A${f(k)} ${f(k)} 0 0 1 0 ${f(h - k)}V${f(k)}A${f(k)} ${f(k)} 0 0 1 ${f(k)} 0Z`;
    }

    /**
     * Matriz [a b c d e f] (espacio PDF, y hacia arriba) que gira un ángulo CSS (positivo = sentido horario en pantalla)
     * alrededor de (cx, cy) dado también en espacio PDF.
     */
    function rotationAbout(cx, cy, cssDegrees) {
        const rad = (-cssDegrees * Math.PI) / 180; // en y-arriba, el sentido horario es negativo
        const cos = Math.cos(rad), sin = Math.sin(rad);
        return [cos, sin, -sin, cos, cx - cos * cx + sin * cy, cy - sin * cx - cos * cy];
    }

    /** Aplica una matriz [a b c d e f] a un punto. */
    function applyMatrix(m, x, y) {
        return { x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] };
    }

    /**
     * Divide los caracteres de una palabra en tramos por línea a partir de sus rectángulos individuales.
     * chars: [{ ch, top, left, right, width }] en orden. Los caracteres sin anchura (guion blando invisible,
     * caracteres de control) se descartan, salvo un guion blando con anchura: es el guion visible del corte de línea.
     * Devuelve [{ text, left, right, top, hyphen }].
     */
    function splitWordByLines(chars, tolerance = 2) {
        const segments = [];
        for (const c of chars) {
            const visible = c.width > 0.05;
            if (c.ch === '­') {
                if (!visible) continue;
            } else if (!visible) {
                continue;
            }
            const last = segments[segments.length - 1];
            if (last && Math.abs(c.top - last.top) <= tolerance && c.left >= last.left - 0.5) {
                last.text += c.ch === '­' ? '-' : c.ch;
                last.right = Math.max(last.right, c.right);
                if (c.ch === '­') last.hyphen = true;
            } else {
                segments.push({ text: c.ch === '­' ? '-' : c.ch, left: c.left, right: c.right, top: c.top, hyphen: c.ch === '­' });
            }
        }
        return segments;
    }

    /** Espaciado entre caracteres (Tc) que iguala el ancho natural de un texto al medido en el navegador. */
    function characterSpacingFor(naturalWidth, measuredWidth, charCount, fontSize) {
        if (charCount < 2) return 0;
        const tc = (measuredWidth - naturalWidth) / (charCount - 1);
        // Un ajuste enorme indica una medida errónea (otra fuente, texto cortado): mejor no deformar.
        if (Math.abs(tc) > fontSize * 0.5) return 0;
        return Math.abs(tc) < 0.005 ? 0 : tc;
    }

    // ---- Opciones de impresión: sangrado, marcas de corte y color -----------------------------------------
    const MM_TO_PT = 72 / 25.4;
    const mmToPt = (mm) => mm * MM_TO_PT;
    const ptToMm = (pt) => pt / MM_TO_PT;
    const MARK_GAP_MIN_MM = 3;   // separación mínima entre la marca y el corte (las marcas nunca entran en el sangrado)
    const MARK_LENGTH_MM = 5;
    const BLEED_CHOICES_MM = [0, 3, 5];

    /** Opciones de exportación válidas a partir de cualquier entrada (por ejemplo, la guardada en el navegador). */
    function normalizePdfOptions(raw) {
        const o = raw && typeof raw === 'object' ? raw : {};
        const bleed = Number(o.bleedMm);
        return {
            bleedMm: Number.isFinite(bleed) ? Math.min(10, Math.max(0, Math.round(bleed * 2) / 2)) : 0,
            marks: o.marks === true,
            color: o.color === 'cmyk' ? 'cmyk' : 'rgb'
        };
    }

    /**
     * Geometría de la página PDF con sangrado y marcas. Coordenadas PDF (origen abajo a la izquierda, puntos).
     * El corte (trim) queda centrado en la página; el sangrado lo rodea y las marcas van por fuera del sangrado.
     */
    function bleedLayout(trimW, trimH, bleedPt, marks) {
        const gap = marks ? Math.max(bleedPt, mmToPt(MARK_GAP_MIN_MM)) : 0;
        const len = marks ? mmToPt(MARK_LENGTH_MM) : 0;
        const margin = marks ? gap + len : bleedPt;
        const pageW = trimW + 2 * margin;
        const pageH = trimH + 2 * margin;

        const lines = [];
        if (marks) {
            const xs = [[margin, -1], [margin + trimW, 1]]; // [x del corte, sentido hacia fuera]
            const ys = [[margin, -1], [margin + trimH, 1]];
            for (const [cx, dx] of xs) {
                for (const [cy, dy] of ys) {
                    lines.push([cx + dx * gap, cy, cx + dx * (gap + len), cy]); // horizontal
                    lines.push([cx, cy + dy * gap, cx, cy + dy * (gap + len)]); // vertical
                }
            }
        }
        return {
            margin, pageW, pageH, gap, len,
            offset: { x: margin, y: margin },
            mediaBox: [0, 0, pageW, pageH],
            trimBox: [margin, margin, trimW, trimH],
            bleedBox: [margin - bleedPt, margin - bleedPt, trimW + 2 * bleedPt, trimH + 2 * bleedPt],
            markLines: lines
        };
    }

    /** ¿Qué bordes de la hoja toca una caja? (coordenadas con y hacia abajo). */
    function touchesEdges(box, sheetW, sheetH, tol = 0.75) {
        return { l: box.x <= tol, t: box.y <= tol, r: box.x + box.w >= sheetW - tol, b: box.y + box.h >= sheetH - tol };
    }

    /** Amplía la caja hacia fuera en los bordes que toca (para que fondos y colores lleguen al sangrado). */
    function extendBox(box, edges, bleed) {
        const l = edges.l ? bleed : 0, t = edges.t ? bleed : 0, r = edges.r ? bleed : 0, b = edges.b ? bleed : 0;
        return { x: box.x - l, y: box.y - t, w: box.w + l + r, h: box.h + t + b };
    }

    /**
     * RGB → CMYK sin perfil ICC (conversión simple con reemplazo de componente gris).
     * Los neutros se llevan solo a negro (K) y los negros profundos a K=100 %, para que el texto negro no salga
     * de cuatro tintas. Devuelve componentes en 0..1.
     */
    function rgbToCmyk(r, g, b) {
        const R = r / 255, G = g / 255, B = b / 255;
        const max = Math.max(R, G, B), min = Math.min(R, G, B);
        if (max - min < 0.03) {
            const lum = (R + G + B) / 3;
            return { c: 0, m: 0, y: 0, k: lum <= 0.08 ? 1 : 1 - lum };
        }
        const k = 1 - max;
        const d = 1 - k;
        return { c: (1 - R - k) / d, m: (1 - G - k) / d, y: (1 - B - k) / d, k };
    }

    /** Píxeles RGBA → bytes CMYK (4 por píxel). La transparencia se ignora: las imágenes ya vienen sobre fondo. */
    function rgbaToCmykBytes(rgba) {
        const n = rgba.length / 4;
        const out = new Uint8Array(n * 4);
        for (let i = 0, j = 0; i < rgba.length; i += 4, j += 4) {
            const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2];
            const max = Math.max(r, g, b), min = Math.min(r, g, b);
            if (max - min < 8) { // neutro (≈ 0,03 · 255)
                const lum = (r + g + b) / 3;
                out[j + 3] = lum <= 20 ? 255 : 255 - Math.round(lum);
            } else {
                const k = 255 - max;
                const d = max || 1;
                out[j] = Math.round(((255 - r - k) * 255) / d);
                out[j + 1] = Math.round(((255 - g - k) * 255) / d);
                out[j + 2] = Math.round(((255 - b - k) * 255) / d);
                out[j + 3] = k;
            }
        }
        return out;
    }

    /** Luminancia relativa WCAG 2.2 de un color RGB (0..255). */
    function relativeLuminanceRgb(input) {
        const c = (input && typeof input === 'object' && 'r' in input) ? input : parseCssColor(input);
        const chan = (v) => {
            const s = Math.max(0, Math.min(1, (Number(v) || 0) / 255));
            return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
        };
        return 0.2126 * chan(c.r) + 0.7152 * chan(c.g) + 0.0722 * chan(c.b);
    }

    /** Compone un color rgba encima de un fondo opaco rgb/rgba. */
    function compositeRgbaOver(fgInput, bgInput) {
        const fg = (fgInput && typeof fgInput === 'object' && 'r' in fgInput) ? fgInput : parseCssColor(fgInput);
        const bg = (bgInput && typeof bgInput === 'object' && 'r' in bgInput) ? bgInput : parseCssColor(bgInput);
        const a = Math.max(0, Math.min(1, fg.a === undefined ? 1 : fg.a));
        const ba = Math.max(0, Math.min(1, bg.a === undefined ? 1 : bg.a));
        const outA = a + ba * (1 - a);
        if (outA <= 0) return { r: 255, g: 255, b: 255, a: 0 };
        return {
            r: Math.round((fg.r * a + bg.r * ba * (1 - a)) / outA),
            g: Math.round((fg.g * a + bg.g * ba * (1 - a)) / outA),
            b: Math.round((fg.b * a + bg.b * ba * (1 - a)) / outA),
            a: outA
        };
    }

    /** Relación de contraste WCAG 2.2 (1..21). */
    function contrastRatioRgb(fgInput, bgInput) {
        const l1 = relativeLuminanceRgb(fgInput);
        const l2 = relativeLuminanceRgb(bgInput);
        return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    }

    /** Mínimo de contraste WCAG AA según tamaño (pt) y peso. */
    function wcagMinRatio(fontSizePt, fontWeight = 400) {
        const s = Number(fontSizePt) || 10;
        const w = Number(fontWeight) || 400;
        return (s >= 18 || (s >= 14 && w >= 700)) ? 3.0 : 4.5;
    }

    /** URLs candidatas de @fontsource (WOFF1 estático) para incrustar una Google Font en PDF. */
    function buildGoogleFontUrls(slug, weight = 400, style = 'normal') {
        const clean = String(slug || '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '');
        if (!clean) return [];
        const w = Number.isFinite(parseInt(weight, 10)) ? parseInt(weight, 10) : 400;
        const st = style === 'italic' ? 'italic' : 'normal';
        const urls = [
            `https://cdn.jsdelivr.net/npm/@fontsource/${clean}@5/files/${clean}-latin-${w}-${st}.woff`,
            `https://cdn.jsdelivr.net/npm/@fontsource/${clean}/files/${clean}-latin-${w}-${st}.woff`
        ];
        if (w !== 400 || st !== 'normal') {
            urls.push(`https://cdn.jsdelivr.net/npm/@fontsource/${clean}@5/files/${clean}-latin-400-normal.woff`);
        }
        return urls;
    }

    return {
        MM_TO_PT, mmToPt, ptToMm, BLEED_CHOICES_MM, normalizePdfOptions, bleedLayout, touchesEdges, extendBox, rgbToCmyk, rgbaToCmykBytes,
        parseCssColor, relativeLuminanceRgb, compositeRgbaOver, contrastRatioRgb, wcagMinRatio, buildGoogleFontUrls,
        PDF_FONT_FAMILIES, firstFamily, matchWeight, pickFontFace, fontFileUrl,
        roundedRectPath, rotationAbout, applyMatrix, splitWordByLines, characterSpacingFor
    };
});
