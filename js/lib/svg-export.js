// Utilidades puras de serialización a SVG editable (Illustrator / Figma / Inkscape).
// Sin DOM; probado con Node.
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    } else {
        Object.assign(root, api);
    }
})(typeof self !== 'undefined' ? self : globalThis, function () {
    const XML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

    function svgEscape(value) {
        return String(value == null ? '' : value).replace(/[&<>"']/g, ch => XML_ESCAPES[ch]);
    }

    function fmt(n, digits = 2) {
        const v = Number(n);
        if (!Number.isFinite(v)) return '0';
        return String(Number(v.toFixed(digits)));
    }

    function svgColorHex(c) {
        if (!c || typeof c !== 'object') return '#000000';
        const h = (v) => Math.max(0, Math.min(255, Math.round(Number(v) || 0))).toString(16).padStart(2, '0');
        return `#${h(c.r)}${h(c.g)}${h(c.b)}`;
    }

    function svgColorAttrs(c, prefix = 'fill') {
        if (!c || typeof c !== 'object' || c.a <= 0) return `${prefix}="none"`;
        const hex = svgColorHex(c);
        const op = c.a !== undefined && c.a < 0.999 ? ` ${prefix}-opacity="${fmt(c.a, 3)}"` : '';
        return `${prefix}="${hex}"${op}`;
    }

    function buildSvgHeader(wPt, hPt, opts = {}) {
        const w = fmt(wPt);
        const h = fmt(hPt);
        const widthAttr = opts.wMm ? `${fmt(opts.wMm)}mm` : `${w}pt`;
        const heightAttr = opts.hMm ? `${fmt(opts.hMm)}mm` : `${h}pt`;
        const title = opts.title ? `<title>${svgEscape(opts.title)}</title>\n` : '';
        const defs = opts.defs ? `<defs>\n${opts.defs}\n</defs>\n` : '';
        return `<?xml version="1.0" encoding="UTF-8"?>\n` +
            `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${widthAttr}" height="${heightAttr}" viewBox="0 0 ${w} ${h}">\n` +
            title + defs;
    }

    function svgRectNode(opts = {}) {
        const attrs = [
            `x="${fmt(opts.x || 0)}"`,
            `y="${fmt(opts.y || 0)}"`,
            `width="${fmt(Math.max(0, opts.w || 0))}"`,
            `height="${fmt(Math.max(0, opts.h || 0))}"`
        ];
        if (opts.rx > 0) attrs.push(`rx="${fmt(opts.rx)}"`, `ry="${fmt(opts.rx)}"`);
        if (opts.fill) attrs.push(typeof opts.fill === 'string' ? `fill="${svgEscape(opts.fill)}"` : svgColorAttrs(opts.fill, 'fill'));
        else attrs.push('fill="none"');
        if (opts.stroke) {
            attrs.push(typeof opts.stroke === 'string' ? `stroke="${svgEscape(opts.stroke)}"` : svgColorAttrs(opts.stroke, 'stroke'));
            attrs.push(`stroke-width="${fmt(opts.strokeWidth || 1)}"`);
        }
        if (opts.transform) attrs.push(`transform="${svgEscape(opts.transform)}"`);
        return `<rect ${attrs.join(' ')}/>`;
    }

    function svgTextNode(text, opts = {}) {
        const attrs = [
            `x="${fmt(opts.x || 0)}"`,
            `y="${fmt(opts.y || 0)}"`,
            `font-family="${svgEscape(opts.fontFamily || 'Helvetica, Arial, sans-serif')}"`,
            `font-size="${fmt(opts.fontSize || 10)}"`
        ];
        if (opts.fontWeight && opts.fontWeight !== 400 && opts.fontWeight !== '400') attrs.push(`font-weight="${svgEscape(opts.fontWeight)}"`);
        if (opts.fontStyle && opts.fontStyle !== 'normal') attrs.push(`font-style="${svgEscape(opts.fontStyle)}"`);
        if (opts.fill) attrs.push(typeof opts.fill === 'string' ? `fill="${svgEscape(opts.fill)}"` : svgColorAttrs(opts.fill, 'fill'));
        if (opts.letterSpacing && Math.abs(opts.letterSpacing) > 0.01) attrs.push(`letter-spacing="${fmt(opts.letterSpacing, 2)}"`);
        if (opts.textDecoration && opts.textDecoration !== 'none') attrs.push(`text-decoration="${svgEscape(opts.textDecoration)}"`);
        if (opts.textAnchor && opts.textAnchor !== 'start') attrs.push(`text-anchor="${svgEscape(opts.textAnchor)}"`);
        if (opts.textLength > 0) attrs.push(`textLength="${fmt(opts.textLength)}"`, 'lengthAdjust="spacing"');
        if (opts.transform) attrs.push(`transform="${svgEscape(opts.transform)}"`);
        attrs.push('xml:space="preserve"');
        return `<text ${attrs.join(' ')}>${svgEscape(text)}</text>`;
    }

    function svgImageNode(href, box, opts = {}) {
        if (!href || !box || box.w <= 0 || box.h <= 0) return '';
        const par = opts.preserveAspectRatio || 'none';
        const attrs = [
            `x="${fmt(box.x)}"`,
            `y="${fmt(box.y)}"`,
            `width="${fmt(box.w)}"`,
            `height="${fmt(box.h)}"`,
            `href="${svgEscape(href)}"`,
            `preserveAspectRatio="${svgEscape(par)}"`
        ];
        if (opts.clipPath) attrs.push(`clip-path="${svgEscape(opts.clipPath)}"`);
        return `<image ${attrs.join(' ')}/>`;
    }

    /**
     * Extrae el contenido vectorial interno de un <svg> (infográfico u overprint) y lo escala dentro de `box`
     * sin rasterizarlo, para que Illustrator/Figma/Inkscape puedan editar cada forma y texto.
     */
    function extractNestedSvgGroup(rawSvgXml, box) {
        if (!rawSvgXml || !box || box.w <= 0 || box.h <= 0) return '';
        const xml = String(rawSvgXml).trim();
        const openMatch = xml.match(/^<svg\b([^>]*)>/i);
        const closeIdx = xml.lastIndexOf('</svg>');
        if (!openMatch || closeIdx < 0) return '';
        const openAttrs = openMatch[1];
        const inner = xml.slice(openMatch[0].length, closeIdx);
        // Sanitización básica por defensa en profundidad
        const safeInner = inner.replace(/<script\b[\s\S]*?<\/script>/gi, '').replace(/\son[a-z]+\s*=\s*["'][^"']*["']/gi, '');

        const vbMatch = openAttrs.match(/viewBox\s*=\s*["']([^"']+)["']/i);
        const wMatch = openAttrs.match(/\bwidth\s*=\s*["']([\d.]+)/i);
        const hMatch = openAttrs.match(/\bheight\s*=\s*["']([\d.]+)/i);
        let vw = wMatch ? parseFloat(wMatch[1]) : 100;
        let vh = hMatch ? parseFloat(hMatch[1]) : 100;
        let vx = 0, vy = 0;
        if (vbMatch) {
            const parts = vbMatch[1].trim().split(/[\s,]+/).map(Number);
            if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
                [vx, vy, vw, vh] = parts;
            }
        }
        const scale = Math.min(box.w / vw, box.h / vh);
        const dx = box.x + (box.w - vw * scale) / 2 - vx * scale;
        const dy = box.y + (box.h - vh * scale) / 2 - vy * scale;
        return `<g transform="translate(${fmt(dx)} ${fmt(dy)}) scale(${fmt(scale, 4)})">${safeInner}</g>`;
    }

    return {
        svgEscape,
        svgColorHex,
        svgColorAttrs,
        buildSvgHeader,
        svgRectNode,
        svgTextNode,
        svgImageNode,
        extractNestedSvgGroup
    };
});
