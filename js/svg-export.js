// Exportación a SVG 100 % editable (capas semánticas, textos reales, gráficos vectoriales y fotos horneadas).
// Ideal para retocar composiciones en Figma, Illustrator o Inkscape.

const SVG_SKIP_SELECTOR = '.lock-btn-overlay, .module-grip, .module-tag, .module-handle, .module-ghost, .img-upload-btn, .social-bridge-ui, .overprint-controls, .overprint-handle, .overprint-snap-dot, .riso-sim-overlay, #bleed-marks-overlay, #social-safe-overlay, #inline-format-toolbar, #projects-modal, #art-direction-modal, [id$="guides"], [id$="baseline-grid"], script, style, button';

function svgBoxOf(el, ctx) {
    const r = el.getBoundingClientRect();
    return {
        x: (r.left - ctx.sheetRect.left) * ctx.k,
        y: (r.top - ctx.sheetRect.top) * ctx.k,
        w: r.width * ctx.k,
        h: r.height * ctx.k
    };
}

function pushClipDef(ctx, x, y, w, h, rx = 0) {
    const id = `clip_${++ctx.clipSeq}`;
    ctx.defs.push(`<clipPath id="${id}">${svgRectNode({ x, y, w, h, rx, fill: '#fff' })}</clipPath>`);
    return `url(#${id})`;
}

function svgEmitBackgroundAndBorders(el, cs, box, out, isRoot) {
    const radius = parseFloat(cs.borderTopLeftRadius) || 0;
    const isImageWrapper = /\bimg-mode-/.test(el.className || '');
    const bg = parseCssColor(cs.backgroundColor);
    if (!isImageWrapper && bg.a > 0 && box.w > 0 && box.h > 0) {
        out.push(svgRectNode({ x: box.x, y: box.y, w: box.w, h: box.h, rx: radius, fill: bg }));
    }
    if (isRoot) return;
    const sides = {
        top: [parseFloat(cs.borderTopWidth) || 0, cs.borderTopStyle, parseCssColor(cs.borderTopColor)],
        right: [parseFloat(cs.borderRightWidth) || 0, cs.borderRightStyle, parseCssColor(cs.borderRightColor)],
        bottom: [parseFloat(cs.borderBottomWidth) || 0, cs.borderBottomStyle, parseCssColor(cs.borderBottomColor)],
        left: [parseFloat(cs.borderLeftWidth) || 0, cs.borderLeftStyle, parseCssColor(cs.borderLeftColor)]
    };
    const visible = Object.entries(sides).filter(([, [w, style, c]]) => w > 0 && style !== 'none' && style !== 'hidden' && c.a > 0);
    if (!visible.length) return;
    const uniform = visible.length === 4 && visible.every(([, s]) => s[0] === visible[0][1][0] && s[2].r === visible[0][1][2].r && s[2].g === visible[0][1][2].g && s[2].b === visible[0][1][2].b);
    if (uniform) {
        const bw = visible[0][1][0];
        out.push(svgRectNode({
            x: box.x + bw / 2, y: box.y + bw / 2,
            w: Math.max(0, box.w - bw), h: Math.max(0, box.h - bw),
            rx: Math.max(0, radius - bw / 2),
            stroke: visible[0][1][2], strokeWidth: bw
        }));
        return;
    }
    visible.forEach(([side, [w, , c]]) => {
        if (side === 'top') out.push(svgRectNode({ x: box.x, y: box.y, w: box.w, h: w, fill: c }));
        else if (side === 'bottom') out.push(svgRectNode({ x: box.x, y: box.y + box.h - w, w: box.w, h: w, fill: c }));
        else if (side === 'left') out.push(svgRectNode({ x: box.x, y: box.y, w, h: box.h, fill: c }));
        else out.push(svgRectNode({ x: box.x + box.w - w, y: box.y, w, h: box.h, fill: c }));
    });
}

function svgEmitTextNode(node, ctx, out) {
    const parent = node.parentElement;
    const text = node.nodeValue;
    if (!parent || !/[^\s\u00a0\u00ad]/.test(text)) return;
    const cs = getComputedStyle(parent);
    if (cs.visibility === 'hidden' || cs.display === 'none') return;

    const size = parseFloat(cs.fontSize) || 10;
    const color = parseCssColor(cs.color);
    const ascent = (typeof fontMetricsFor === 'function' ? fontMetricsFor(parent).a : size * 0.78);
    const transform = cs.textTransform;
    const decoLine = cs.textDecorationLine || '';
    const deco = [decoLine.includes('underline') ? 'underline' : '', decoLine.includes('line-through') ? 'line-through' : ''].filter(Boolean).join(' ');
    const vertical = cs.writingMode === 'vertical-rl' || cs.writingMode === 'sideways-lr';
    const rotatedCCW = cs.writingMode === 'sideways-lr' || (cs.writingMode === 'vertical-rl' && cs.transform && cs.transform !== 'none');
    const ls = parseFloat(cs.letterSpacing) || 0;
    const fam = cs.fontFamily || 'Helvetica, Arial, sans-serif';
    const fw = cs.fontWeight || '400';
    const fs = cs.fontStyle || 'normal';
    const range = document.createRange();

    const applyTransform = (s) => {
        if (transform === 'uppercase') return s.toUpperCase();
        if (transform === 'lowercase') return s.toLowerCase();
        if (transform === 'capitalize') return s.replace(/(^|\s|[-–—/])(\p{L})/gu, (_, sep, ch) => sep + ch.toUpperCase());
        return s;
    };

    const wordRe = /[^\s\u00a0]+/g;
    const emitSeg = (seg) => {
        const str = applyTransform(seg.text);
        if (!str) return;
        ctx.textCount++;
        if (vertical && rotatedCCW) {
            const x = seg.left + ascent;
            const y = seg.bottom !== undefined ? seg.bottom : seg.top + (seg.right - seg.left);
            out.push(svgTextNode(str, {
                x, y, fontFamily: fam, fontSize: size, fontWeight: fw, fontStyle: fs,
                fill: color, letterSpacing: ls, textDecoration: deco,
                transform: `rotate(-90 ${x.toFixed(2)} ${y.toFixed(2)})`
            }));
        } else if (vertical) {
            const x = seg.right - ascent;
            const y = seg.top;
            out.push(svgTextNode(str, {
                x, y, fontFamily: fam, fontSize: size, fontWeight: fw, fontStyle: fs,
                fill: color, letterSpacing: ls, textDecoration: deco,
                transform: `rotate(90 ${x.toFixed(2)} ${y.toFixed(2)})`
            }));
        } else {
            out.push(svgTextNode(str, {
                x: seg.left, y: seg.top + ascent,
                fontFamily: fam, fontSize: size, fontWeight: fw, fontStyle: fs,
                fill: color, letterSpacing: ls, textDecoration: deco
            }));
        }
    };

    let m;
    while ((m = wordRe.exec(text))) {
        if (!m[0].includes('\u00ad')) {
            range.setStart(node, m.index);
            range.setEnd(node, m.index + m[0].length);
            const whole = Array.from(range.getClientRects()).filter(r => r.width > 0.1 && r.height > 0.1);
            if (whole.length === 1) {
                const r = whole[0];
                emitSeg({
                    text: m[0],
                    top: (r.top - ctx.sheetRect.top) * ctx.k,
                    bottom: (r.bottom - ctx.sheetRect.top) * ctx.k,
                    left: (r.left - ctx.sheetRect.left) * ctx.k,
                    right: (r.right - ctx.sheetRect.left) * ctx.k
                });
                continue;
            }
        }
        const chars = [];
        const toChar = (ch, r) => ({ ch, top: (r.top - ctx.sheetRect.top) * ctx.k, bottom: (r.bottom - ctx.sheetRect.top) * ctx.k, left: (r.left - ctx.sheetRect.left) * ctx.k, right: (r.right - ctx.sheetRect.left) * ctx.k, width: r.width * ctx.k });
        for (let i = 0; i < m[0].length; i++) {
            const ch = m[0][i];
            if (ch === '\u00ad') continue;
            range.setStart(node, m.index + i);
            range.setEnd(node, m.index + i + 1);
            const rects = Array.from(range.getClientRects());
            if (!rects.length) { chars.push({ ch, top: 0, left: 0, right: 0, width: 0 }); continue; }
            const first = rects[0], last = rects[rects.length - 1];
            if (rects.length > 1 && Math.abs(first.top - last.top) > 2) chars.push(toChar('\u00ad', first));
            chars.push(toChar(ch, last));
        }
        for (const seg of splitWordByLines(chars, size * 0.3)) emitSeg(seg);
    }
}

async function svgWalkElement(el, ctx, out, isRoot = false) {
    if (!el || (el.matches && el.matches(SVG_SKIP_SELECTOR))) return;
    const cs = getComputedStyle(el);
    if (cs.display === 'none') return;
    const box = svgBoxOf(el, ctx);
    const tilt = ctx.tilts.get(el) || 0;
    const isModule = !!(el.classList && el.classList.contains('module-cell'));
    const isBridge = !!(el.classList && el.classList.contains('social-bridge-frame'));
    const isOverprint = !!(el.classList && el.classList.contains('overprint-item'));
    const localOut = [];

    const openAttrs = [];
    if (isModule) openAttrs.push(`id="mod-${svgEscape(el.getAttribute('data-mod-key') || 'item')}"`, `data-module="${svgEscape(el.getAttribute('data-mod-key') || '')}"`);
    else if (isBridge) openAttrs.push(`data-bridge="${svgEscape(el.getAttribute('data-bridge-id') || '')}"`);
    else if (isOverprint) openAttrs.push('data-overprint="1"');
    if (tilt) {
        const cx = box.x + box.w / 2;
        const cy = box.y + box.h / 2;
        openAttrs.push(`transform="rotate(${tilt.toFixed(2)} ${cx.toFixed(2)} ${cy.toFixed(2)})"`);
    }
    if (!isRoot && (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') && box.w > 0 && box.h > 0 && !(el.classList && el.classList.contains('ed-editable-field'))) {
        const radius = parseFloat(cs.borderTopLeftRadius) || 0;
        openAttrs.push(`clip-path="${pushClipDef(ctx, box.x, box.y, box.w, box.h, radius)}"`);
    }

    if (el.classList && el.classList.contains('ed-rt')) {
        const rtBg = parseCssColor(cs.backgroundColor);
        if (rtBg.a > 0) {
            Array.from(el.getClientRects()).filter(r => r.width > 0.3 && r.height > 0.3).forEach(r => {
                localOut.push(svgRectNode({ x: (r.left - ctx.sheetRect.left) * ctx.k, y: (r.top - ctx.sheetRect.top) * ctx.k, w: r.width * ctx.k, h: r.height * ctx.k, rx: 1.5, fill: rtBg }));
            });
        }
    } else {
        svgEmitBackgroundAndBorders(el, cs, box, localOut, isRoot);
    }

    if (el.tagName === 'IMG') {
        const frameBox = el.parentElement && el.parentElement.classList.contains('img-frame') ? svgBoxOf(el.parentElement, ctx) : box;
        if (frameBox.w >= 1 && frameBox.h >= 1) {
            try {
                let dataUrl = '';
                if (el.classList && el.classList.contains('overprint-qr-img')) {
                    dataUrl = el.currentSrc || el.src || '';
                } else {
                    const risoCfg = typeof activeRisoBakeConfig === 'function' ? activeRisoBakeConfig() : null;
                    const needsAlpha = parseFloat((el.dataset && el.dataset.radius) || '0') > 0 || (el.dataset && el.dataset.fit === 'contain');
                    dataUrl = await bakeImageElement(el, Math.min(2.5, 1600 / Math.max(frameBox.w, frameBox.h)), state.imageFilter, state.accentColor, !paperIsLight(), needsAlpha ? 'image/png' : 'image/jpeg', 0.90, risoCfg);
                }
                if (dataUrl) {
                    localOut.push(svgImageNode(dataUrl, frameBox, { preserveAspectRatio: 'none' }));
                    ctx.imageCount++;
                }
            } catch (err) {
                console.warn('Imagen omitida en SVG editable:', err);
            }
        }
    } else if (el.tagName && el.tagName.toLowerCase() === 'svg') {
        const xml = new XMLSerializer().serializeToString(el);
        const nested = extractNestedSvgGroup(xml, box);
        if (nested) {
            localOut.push(nested);
            ctx.vectorCount++;
        }
    } else {
        for (const child of Array.from(el.childNodes)) {
            if (child.nodeType === Node.TEXT_NODE) svgEmitTextNode(child, ctx, localOut);
            else if (child.nodeType === Node.ELEMENT_NODE) await svgWalkElement(child, ctx, localOut, false);
        }
    }

    if (openAttrs.length) {
        out.push(`<g ${openAttrs.join(' ')}>\n${localOut.join('\n')}\n</g>`);
    } else if (localOut.length) {
        out.push(...localOut);
    }
}

async function buildEditableSvgString(opts = {}) {
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    if (typeof hydrateDocumentImages === 'function') await hydrateDocumentImages();
    fitAllTextModules();

    const pages = activePages();
    const size = getSheetDesignSize();
    const fmt = PAPER_FORMATS[state.paperFormat] || PAPER_FORMATS.a4;
    const isSpread = pages.length > 1;
    const totalW = isSpread ? size.w * 2 : size.w;
    const totalH = size.h;
    const totalWMm = isSpread ? fmt.wMm * 2 : fmt.wMm;
    const totalHMm = fmt.hMm;

    const defs = [];
    const fontCss = typeof getEmbeddedFontCss === 'function' ? await getEmbeddedFontCss().catch(() => '') : '';
    if (fontCss && opts.embedFonts !== false) {
        defs.push(`<style type="text/css"><![CDATA[\n${fontCss}\n]]></style>`);
    }

    const paperBg = paperTone().bg || '#ffffff';
    const layerPaper = [svgRectNode({ x: 0, y: 0, w: totalW, h: totalH, fill: paperBg })];
    const layerPages = [];
    let textCount = 0, imageCount = 0, vectorCount = 0, moduleCount = 0;

    for (let pi = 0; pi < pages.length; pi++) {
        const pageKey = pages[pi];
        const sheet = pageEl(pageKey, 'sheet');
        if (!sheet) continue;
        const rotatedEls = Array.from(sheet.querySelectorAll('.module-cell, .collage-tape, .overprint-item'));
        const saved = rotatedEls.map(c => [c, c.style.rotate]);
        const tilts = new Map(saved.filter(([, r]) => r).map(([c, r]) => [c, parseFloat(r) || 0]));
        rotatedEls.forEach(c => { c.style.rotate = ''; });
        const pageOut = [];
        const ctx = {
            k: 1 / view.scale,
            sheetRect: sheet.getBoundingClientRect(),
            tilts,
            defs,
            clipSeq: pi * 1000,
            textCount: 0,
            imageCount: 0,
            vectorCount: 0
        };
        try {
            moduleCount += sheet.querySelectorAll('.module-cell').length;
            await svgWalkElement(sheet, ctx, pageOut, true);
        } finally {
            saved.forEach(([c, r]) => { c.style.rotate = r; });
        }
        textCount += ctx.textCount;
        imageCount += ctx.imageCount;
        vectorCount += ctx.vectorCount;
        const offsetX = pi * size.w;
        layerPages.push(`<g id="page-${pageKey}" transform="translate(${offsetX.toFixed(2)} 0)">\n${pageOut.join('\n')}\n</g>`);
    }

    const svg = buildSvgHeader(totalW, totalH, {
        wMm: totalWMm,
        hMm: totalHMm,
        title: `Atelier Modular — ${state.currentTheme}`,
        defs: defs.join('\n')
    }) +
        `<g id="layer-paper">\n${layerPaper.join('\n')}\n</g>\n` +
        `<g id="layer-modules">\n${layerPages.join('\n')}\n</g>\n` +
        `</svg>`;
    return { svg, textCount, imageCount, vectorCount, moduleCount, pages: pages.length };
}

async function exportPageAsSVG() {
    if (typeof exporting !== 'undefined' && exporting) return;
    if (typeof exporting !== 'undefined') exporting = true;
    showToast('Generando SVG editable…');
    try {
        const res = await buildEditableSvgString();
        const mode = zineActive() ? 'fanzine' : ((typeof magazineActive === 'function' && magazineActive()) ? 'revista' : ((typeof socialActive === 'function' && socialActive()) ? 'redes' : ((typeof infographicActive === 'function' && infographicActive()) ? 'infografia' : 'editorial')));
        downloadBlob(new Blob([res.svg], { type: 'image/svg+xml;charset=utf-8' }), `atelier-${mode}-${state.currentTheme}-${Date.now()}.svg`);
        showToast(`SVG editable (${Math.round(res.svg.length / 1024)} KB · ${res.moduleCount} mód. · ${res.textCount} textos)`);
    } catch (err) {
        console.error('Error al exportar SVG:', err);
        showToast('Error al exportar SVG');
    } finally {
        if (typeof exporting !== 'undefined') exporting = false;
    }
}
