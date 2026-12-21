// Exportación a PDF vectorial. Se recorre el DOM ya maquetado y se dibuja en el PDF con las posiciones exactas que
// calculó el navegador: texto real (tipografías incrustadas y seleccionables), fondos y filetes vectoriales, y las
// fotos con el tratamiento ya aplicado. En doble pliego se genera una página PDF por hoja (izquierda, derecha).
//
// Librerías: pdf-lib + fontkit (CDN). Las tipografías se descargan en su versión estática de @fontsource.

const PDF_IMAGE_DPI = 250;
const PDF_MAX_IMAGE_PX = 3200;
const fontBytesCache = new Map();

const PDF_SKIP_SELECTOR = '.lock-btn-overlay, .module-grip, .module-tag, .module-handle, .module-ghost, .img-upload-btn, .social-bridge-ui, .overprint-controls, .overprint-handle, .overprint-snap-dot, .riso-sim-overlay, #bleed-marks-overlay, #social-safe-overlay, #inline-format-toolbar, #projects-modal, #art-direction-modal, [id$="guides"], [id$="baseline-grid"], script, style, button';

// Registro de fuentes .ttf/.otf/.woff subidas por el usuario para incrustar en PDF (persistidas en IndexedDB).
const customPdfFonts = new Map(); // familyLower -> [{ family, weight, style, filename, bytesBase64 }]

function arrayBufferToBase64(buf) {
    const bytes = new Uint8Array(buf);
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
        bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
}

function base64ToUint8Array(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
}

function guessFontVariantFromName(filename) {
    const base = String(filename || '').replace(/\.(ttf|otf|woff2?)$/i, '');
    const low = base.toLowerCase();
    const style = /italic|oblique|cursiv/.test(low) ? 'italic' : 'normal';
    let weight = 400;
    if (/thin|hairline/.test(low)) weight = 100;
    else if (/extralight|ultralight/.test(low)) weight = 200;
    else if (/light/.test(low)) weight = 300;
    else if (/medium/.test(low)) weight = 500;
    else if (/semibold|demibold/.test(low)) weight = 600;
    else if (/extrabold|ultrabold/.test(low)) weight = 800;
    else if (/black|heavy/.test(low)) weight = 900;
    else if (/bold/.test(low)) weight = 700;
    const family = base
        .replace(/[-_ ](regular|bold|italic|oblique|medium|semibold|light|extralight|extrabold|black|heavy|thin|variablefont.*|vf|\d{3})+$/ig, '')
        .replace(/[-_]+/g, ' ')
        .trim() || base;
    return { family: (typeof normalizeFontFamilyName === 'function' ? normalizeFontFamilyName(family) : null) || family.slice(0, 60), weight, style };
}

async function persistCustomPdfFontsToIdb() {
    if (typeof idbSetKv !== 'function' || typeof idbAvailable !== 'function' || !idbAvailable()) return;
    const list = [];
    customPdfFonts.forEach(entries => entries.forEach(e => list.push(e)));
    await idbSetKv('custom_fonts', { fonts: list });
}

async function loadCustomPdfFontsFromIdb() {
    if (typeof idbGetKv !== 'function') return;
    const row = await idbGetKv('custom_fonts');
    if (!row || !Array.isArray(row.fonts)) return;
    customPdfFonts.clear();
    row.fonts.forEach(f => {
        if (!f || !f.family || !f.bytesBase64) return;
        const k = f.family.toLowerCase();
        if (!customPdfFonts.has(k)) customPdfFonts.set(k, []);
        customPdfFonts.get(k).push(f);
    });
    renderCustomPdfFontsBar();
}

function listCustomPdfFonts() {
    const out = [];
    customPdfFonts.forEach((entries, key) => {
        out.push({ key, family: entries[0].family, count: entries.length, variants: entries.map(e => `${e.weight}${e.style === 'italic' ? 'i' : ''}`).join(', ') });
    });
    return out;
}

function findCustomPdfFontBytes(familyLower, reqWeight = 400, reqStyle = 'normal') {
    const entries = customPdfFonts.get(String(familyLower || '').toLowerCase());
    if (!entries || !entries.length) return null;
    const matchingStyle = entries.filter(e => e.style === reqStyle);
    const pool = matchingStyle.length ? matchingStyle : entries;
    const best = pool.slice().sort((a, b) => Math.abs((a.weight || 400) - reqWeight) - Math.abs((b.weight || 400) - reqWeight))[0];
    try {
        return { bytes: base64ToUint8Array(best.bytesBase64), faux: reqStyle === 'italic' && best.style !== 'italic' };
    } catch (e) {
        return null;
    }
}

async function registerCustomPdfFontFiles(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return 0;
    let added = 0;
    for (const file of files) {
        if (!/\.(ttf|otf|woff)$/i.test(file.name)) continue;
        if (file.size > 6 * 1024 * 1024) continue;
        try {
            const buf = await file.arrayBuffer();
            const meta = guessFontVariantFromName(file.name);
            const k = meta.family.toLowerCase();
            if (!customPdfFonts.has(k)) customPdfFonts.set(k, []);
            const arr = customPdfFonts.get(k).filter(e => !(e.weight === meta.weight && e.style === meta.style));
            arr.push({
                family: meta.family,
                weight: meta.weight,
                style: meta.style,
                filename: file.name,
                bytesBase64: arrayBufferToBase64(buf)
            });
            customPdfFonts.set(k, arr);
            added++;
        } catch (err) {
            console.warn('No se pudo leer fuente personalizada:', file.name, err);
        }
    }
    if (added) {
        await persistCustomPdfFontsToIdb();
        renderCustomPdfFontsBar();
        if (typeof showToast === 'function') showToast(`${added} fuente(s) lista(s) para incrustar en PDF`);
        if (typeof runExportChecks === 'function' && !document.getElementById('pdf-modal')?.classList.contains('hidden')) {
            runExportChecks();
        }
    }
    return added;
}

async function removeCustomPdfFont(familyLower) {
    customPdfFonts.delete(String(familyLower || '').toLowerCase());
    await persistCustomPdfFontsToIdb();
    renderCustomPdfFontsBar();
    if (typeof runExportChecks === 'function' && !document.getElementById('pdf-modal')?.classList.contains('hidden')) {
        runExportChecks();
    }
}

function renderCustomPdfFontsBar() {
    const host = document.getElementById('pdf-custom-fonts-list');
    if (!host) return;
    const list = listCustomPdfFonts();
    if (!list.length) {
        host.innerHTML = '<span class="text-[10px] text-zinc-500">Ninguna subida. Las 10 integradas y Google Fonts se incrustan automáticamente online.</span>';
        return;
    }
    host.innerHTML = list.map(f =>
        `<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[9.5px] font-mono">` +
        `${escapeHtml(f.family)} (${escapeHtml(f.variants)})` +
        `<button type="button" onclick="removeCustomPdfFont('${escapeHtml(f.key)}')" aria-label="Quitar fuente" class="hover:text-white ml-0.5">×</button></span>`
    ).join('');
}

function pdfLibsAvailable() {
    return typeof PDFLib !== 'undefined' && typeof fontkit !== 'undefined';
}

async function fetchFontBytes(url, attempts = 3) {
    let lastError;
    for (let i = 0; i < attempts; i++) {
        try {
            const r = await fetch(url);
            if (!r.ok) throw new Error('HTTP ' + r.status + ' al descargar ' + url);
            return await r.arrayBuffer();
        } catch (err) {
            lastError = err;
            await new Promise(resolve => setTimeout(resolve, 300 * (i + 1)));
        }
    }
    throw lastError;
}

/** Descarga (con reintentos) y recuerda los bytes de una tipografía en memoria e IndexedDB (para uso offline futuro). */
function loadFontBytes(url, attempts = 3) {
    if (!fontBytesCache.has(url)) {
        const promise = (async () => {
            const idbKey = 'font_' + url.slice(-80).replace(/[^a-z0-9._-]/gi, '_');
            if (typeof idbGetKv === 'function' && typeof idbAvailable === 'function' && idbAvailable()) {
                try {
                    const cached = await idbGetKv(idbKey);
                    if (cached && cached.bytesBase64) return base64ToUint8Array(cached.bytesBase64).buffer;
                } catch (e) { /* reintentar red */ }
            }
            const buf = await fetchFontBytes(url, attempts);
            if (buf && buf.byteLength > 0 && buf.byteLength < 3 * 1024 * 1024 && typeof idbSetKv === 'function' && typeof idbAvailable === 'function' && idbAvailable()) {
                try { idbSetKv(idbKey, { bytesBase64: arrayBufferToBase64(buf) }); } catch (e) { /* opcional */ }
            }
            return buf;
        })().catch(err => { fontBytesCache.delete(url); throw err; });
        fontBytesCache.set(url, promise);
    }
    return fontBytesCache.get(url);
}

/** Tipografía PDF para un estilo calculado: TTF/OTF usuario → cara integrada → Google Font (@fontsource + caché IDB) → fuente local PC → respaldo estándar. */
async function pdfFontFor(ctx, cs) {
    const face = pickFontFace(cs.fontFamily, cs.fontWeight, cs.fontStyle);
    const offline = (typeof isFontOfflineMode === 'function')
        ? isFontOfflineMode()
        : (typeof navigator !== 'undefined' && navigator.onLine === false);
    const firstFam = String(cs.fontFamily || '').split(',')[0].replace(/["']/g, '').trim();
    const firstFamKey = firstFam.toLowerCase();
    const catalogFont = (!face && typeof findCatalogFont === 'function') ? findCatalogFont(firstFam) : null;
    const isDynamicGoogle = Boolean(catalogFont && catalogFont.source === 'google' && typeof normalizeFontFamilyName === 'function' && normalizeFontFamilyName(catalogFont.name));
    const reqWeight = parseInt(cs.fontWeight, 10) || (cs.fontWeight === 'bold' ? 700 : 400);
    const reqStyle = (cs.fontStyle === 'italic' || cs.fontStyle === 'oblique') ? 'italic' : 'normal';
    const stdName = (typeof pdfStandardFallbackFor === 'function')
        ? pdfStandardFallbackFor(cs.fontFamily, reqWeight, reqStyle)
        : 'Helvetica';

    const customMatch = customPdfFonts.has(firstFamKey) ? findCustomPdfFontBytes(firstFamKey, reqWeight, reqStyle) : null;
    const localHandles = (typeof fontsNetState !== 'undefined' && fontsNetState.localFontHandles)
        ? fontsNetState.localFontHandles.get(firstFamKey)
        : null;

    let key = 'fallback|' + stdName;
    if (customMatch) key = `custom|${firstFamKey}|${reqWeight}|${reqStyle}`;
    else if (face) key = `${face.id}|${face.weight}|${face.style}`;
    else if (isDynamicGoogle) key = `gf|${catalogFont.name.toLowerCase()}|${reqWeight}|${reqStyle}`;
    else if (localHandles && localHandles.length) key = `local|${firstFamKey}|${reqWeight}|${reqStyle}`;

    if (!ctx.fonts.has(key)) {
        ctx.fonts.set(key, (async () => {
            if (customMatch) {
                try {
                    return { font: await ctx.doc.embedFont(customMatch.bytes, { subset: true }), faux: customMatch.faux, fallback: false };
                } catch (err) {
                    console.warn('Fuente personalizada no incrustada:', firstFam, err);
                }
            }
            if (face) {
                const url = fontFileUrl(face);
                try {
                    const bytes = await loadFontBytes(url, offline ? 1 : 3);
                    return { font: await ctx.doc.embedFont(bytes, { subset: true }), faux: face.faux, fallback: false };
                } catch (err) {
                    console.warn('Tipografía no incrustada, se usa equivalente estándar:', key, err);
                }
            } else if (isDynamicGoogle) {
                const slug = catalogFont.name.toLowerCase().replace(/\s+/g, '-');
                const ws = Array.isArray(catalogFont.weights) && catalogFont.weights.length ? catalogFont.weights : [400];
                const bestW = (typeof matchWeight === 'function') ? (matchWeight(ws, reqWeight) || ws[0]) : ws[0];
                const style = (reqStyle === 'italic' && catalogFont.italic) ? 'italic' : 'normal';
                const faux = reqStyle === 'italic' && !catalogFont.italic;
                const urls = (typeof buildGoogleFontUrls === 'function')
                    ? buildGoogleFontUrls(slug, bestW, style)
                    : [`https://cdn.jsdelivr.net/npm/@fontsource/${slug}@5/files/${slug}-latin-${bestW}-${style}.woff`];
                for (const url of urls) {
                    try {
                        const bytes = await loadFontBytes(url, offline ? 1 : 2);
                        return { font: await ctx.doc.embedFont(bytes, { subset: true }), faux, fallback: false };
                    } catch (err) { /* probar siguiente URL */ }
                }
                console.warn('Google Font no incrustada desde @fontsource, se usa equivalente estándar:', slug);
            }
            if (localHandles && localHandles.length) {
                try {
                    const pick = localHandles.find(h => (reqStyle === 'italic' ? /italic|oblique/i.test(h.style || '') : !/italic|oblique/i.test(h.style || ''))) || localHandles[0];
                    const blob = await pick.blob();
                    const buf = await blob.arrayBuffer();
                    return { font: await ctx.doc.embedFont(buf, { subset: true }), faux: false, fallback: false };
                } catch (err) {
                    console.warn('Fuente local del sistema no incrustada:', firstFam, err);
                }
            }
            ctx.warnings.add(face ? face.id : (firstFam || cs.fontFamily));
            const stdEnum = (PDFLib.StandardFonts && PDFLib.StandardFonts[stdName]) || PDFLib.StandardFonts.Helvetica;
            return { font: await ctx.doc.embedFont(stdEnum), faux: false, fallback: true };
        })());
    }
    return ctx.fonts.get(key);
}

/** Helvetica solo codifica WinAnsi: se sustituye lo que no cabe para no abortar la exportación. */
const WIN_ANSI_EXTRA = new Set(['\u2013', '\u2014', '\u2018', '\u2019', '\u201c', '\u201d', '\u2022', '\u2026', '\u20ac', '\u2122']);
function toWinAnsi(text) {
    return Array.from(text).map(c => (c.codePointAt(0) <= 0xFF || WIN_ANSI_EXTRA.has(c) ? c : '?')).join('');
}

function dataUrlToBytes(dataUrl) {
    const bin = atob(dataUrl.slice(dataUrl.indexOf(',') + 1));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
}

/** Color pdf-lib en RGB o, para imprenta, en CMYK (conversión sin perfil ICC). */
function pdfColor(c, cmykMode) {
    if (!cmykMode) return PDFLib.rgb(c.r / 255, c.g / 255, c.b / 255);
    const k = rgbToCmyk(c.r, c.g, c.b);
    return PDFLib.cmyk(k.c, k.m, k.y, k.k);
}

// ---- Dibujo de un elemento ----------------------------------------------------------------------------
function elementBox(el, g) {
    const r = el.getBoundingClientRect();
    return { x: (r.left - g.sheetRect.left) * g.k, y: (r.top - g.sheetRect.top) * g.k, w: r.width * g.k, h: r.height * g.k };
}

function fillBox(g, box, color, radius) {
    if (color.a <= 0 || box.w <= 0 || box.h <= 0) return;
    const opts = { color: pdfColor(color, g.cmyk), opacity: color.a };
    if (radius > 0.5) {
        g.page.drawSvgPath(roundedRectPath(box.w, box.h, radius), { x: box.x, y: g.H - box.y, ...opts, borderWidth: 0 });
    } else {
        g.page.drawRectangle({ x: box.x, y: g.H - box.y - box.h, width: box.w, height: box.h, ...opts });
    }
}

function drawBackgroundAndBorders(el, cs, box, fullBox, g, isRoot) {
    const radius = parseFloat(cs.borderTopLeftRadius) || 0;
    const isImageWrapper = /\bimg-mode-/.test(el.className || '');
    let bgColor = parseCssColor(cs.backgroundColor);
    // El degradado de legibilidad no existe en el PDF: se sustituye por su relleno plano equivalente.
    const shieldFlat = el.getAttribute && el.getAttribute('data-shield-pdf');
    if (shieldFlat && bgColor.a <= 0) bgColor = parseCssColor(shieldFlat);
    if (!isImageWrapper) fillBox(g, fullBox, bgColor, radius);
    if (isRoot) return; // la hoja no lleva el filete ni la sombra de la vista

    const sides = {
        top: [parseFloat(cs.borderTopWidth) || 0, cs.borderTopStyle, parseCssColor(cs.borderTopColor)],
        right: [parseFloat(cs.borderRightWidth) || 0, cs.borderRightStyle, parseCssColor(cs.borderRightColor)],
        bottom: [parseFloat(cs.borderBottomWidth) || 0, cs.borderBottomStyle, parseCssColor(cs.borderBottomColor)],
        left: [parseFloat(cs.borderLeftWidth) || 0, cs.borderLeftStyle, parseCssColor(cs.borderLeftColor)]
    };
    const visible = Object.entries(sides).filter(([, [w, style, c]]) => w > 0 && style !== 'none' && style !== 'hidden' && c.a > 0);
    if (!visible.length) return;

    const uniform = visible.length === 4 && visible.every(([, s]) => s[0] === visible[0][1][0] && s[2].r === visible[0][1][2].r && s[2].g === visible[0][1][2].g && s[2].b === visible[0][1][2].b);
    if (uniform && radius > 0.5) {
        const bw = visible[0][1][0];
        const color = visible[0][1][2];
        g.page.drawSvgPath(roundedRectPath(box.w - bw, box.h - bw, Math.max(0, radius - bw / 2)), {
            x: box.x + bw / 2, y: g.H - box.y - bw / 2, borderColor: pdfColor(color, g.cmyk), borderWidth: bw, borderOpacity: color.a
        });
        return;
    }
    visible.forEach(([side, [w, , c]]) => {
        const strip = side === 'top' ? { x: box.x, y: box.y, w: box.w, h: w }
            : side === 'bottom' ? { x: box.x, y: box.y + box.h - w, w: box.w, h: w }
            : side === 'left' ? { x: box.x, y: box.y, w, h: box.h }
            : { x: box.x + box.w - w, y: box.y, w, h: box.h };
        fillBox(g, strip, c, 0);
    });
}

async function embedCmykImage(ctx, canvas) {
    const rgba = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    const stream = ctx.doc.context.flateStream(rgbaToCmykBytes(rgba), {
        Type: 'XObject', Subtype: 'Image', Width: canvas.width, Height: canvas.height,
        ColorSpace: 'DeviceCMYK', BitsPerComponent: 8
    });
    return ctx.doc.context.register(stream);
}

async function drawImageElement(img, box, g) {
    if (box.w < 1 || box.h < 1) return;
    try {
        if (img.classList && img.classList.contains('overprint-qr-img')) {
            const embedded = await g.ctx.doc.embedPng(dataUrlToBytes(img.currentSrc || img.src));
            g.page.drawImage(embedded, { x: box.x, y: g.H - box.y - box.h, width: box.w, height: box.h });
            return;
        }
        const pxPerPt = Math.min(PDF_IMAGE_DPI / 72, PDF_MAX_IMAGE_PX / Math.max(box.w, box.h));
        const risoCfg = typeof activeRisoBakeConfig === 'function' ? activeRisoBakeConfig() : null;
        if (g.cmyk) {
            const canvas = await bakeImageToCanvas(img, pxPerPt, state.imageFilter, state.accentColor, !paperIsLight(), '#ffffff', risoCfg);
            if (!canvas) return;
            const ref = await embedCmykImage(g.ctx, canvas);
            const name = g.page.node.newXObject('ImgCmyk', ref);
            g.page.pushOperators(
                PDFLib.pushGraphicsState(),
                PDFLib.concatTransformationMatrix(box.w, 0, 0, box.h, box.x, g.H - box.y - box.h),
                PDFLib.drawObject(name),
                PDFLib.popGraphicsState()
            );
        } else {
            // Con esquinas redondeadas o ajuste «entera» la foto lleva transparencia: PNG en lugar de JPEG.
            const needsAlpha = parseFloat(img.dataset.radius || '0') > 0 || img.dataset.fit === 'contain';
            const url = await bakeImageElement(img, pxPerPt, state.imageFilter, state.accentColor, !paperIsLight(), needsAlpha ? 'image/png' : 'image/jpeg', 0.92, risoCfg);
            if (!url) return;
            const embedded = needsAlpha ? await g.ctx.doc.embedPng(dataUrlToBytes(url)) : await g.ctx.doc.embedJpg(dataUrlToBytes(url));
            g.page.drawImage(embedded, { x: box.x, y: g.H - box.y - box.h, width: box.w, height: box.h });
        }
    } catch (err) {
        g.ctx.failedImages++;
        console.warn('Imagen omitida en el PDF:', err);
    }
}

async function drawTextNode(node, g) {
    const parent = node.parentElement;
    const text = node.nodeValue;
    if (!parent || !/[^\s\u00a0\u00ad]/.test(text)) return;
    const cs = getComputedStyle(parent);
    if (cs.visibility === 'hidden') return;

    const size = parseFloat(cs.fontSize) || 10;
    const { font, faux, fallback } = await pdfFontFor(g.ctx, cs);
    const color = parseCssColor(cs.color);
    const ascent = fontMetricsFor(parent).a;
    const transform = cs.textTransform;
    const decoLine = cs.textDecorationLine || '';
    const underline = decoLine.includes('underline');
    const strike = decoLine.includes('line-through');
    const decoColor = parseCssColor(cs.textDecorationColor);
    const vertical = cs.writingMode === 'vertical-rl' || cs.writingMode === 'sideways-lr';
    const rotatedCCW = cs.writingMode === 'sideways-lr' || (cs.writingMode === 'vertical-rl' && cs.transform && cs.transform !== 'none');
    const range = document.createRange();
    const wordRe = /[^\s\u00a0]+/g;

    const drawWordSegment = (seg) => {
        let str = seg.text;
        if (transform === 'uppercase') str = str.toUpperCase();
        else if (transform === 'lowercase') str = str.toLowerCase();
        else if (transform === 'capitalize') str = str.replace(/(^|\s|[-–—/])(\p{L})/gu, (_, sep, ch) => sep + ch.toUpperCase());
        if (fallback) str = toWinAnsi(str);
        if (!str) return;

        let natural;
        try { natural = font.widthOfTextAtSize(str, size); } catch (err) { str = toWinAnsi(str); natural = font.widthOfTextAtSize(str, size); }
        const segBottom = seg.bottom !== undefined ? seg.bottom : seg.top + natural;
        const measured = vertical ? (segBottom - seg.top) : (seg.right - seg.left);
        const tc = characterSpacingFor(natural, measured, Array.from(str).length, size);

        g.page.pushOperators(PDFLib.pushGraphicsState());
        if (tc) g.page.pushOperators(PDFLib.setCharacterSpacing(tc));
        if (vertical && rotatedCCW) {
            const x0 = seg.left + ascent;
            const y0 = g.H - segBottom;
            g.page.pushOperators(PDFLib.concatTransformationMatrix(0, 1, -1, 0, x0, y0));
            if (faux) g.page.pushOperators(PDFLib.concatTransformationMatrix(1, 0, 0.2, 1, 0, 0));
            g.page.drawText(str, { x: 0, y: 0, size, font, color: pdfColor(color, g.cmyk), opacity: color.a });
        } else if (vertical) {
            const x0 = seg.right - ascent;
            const y0 = g.H - seg.top;
            g.page.pushOperators(PDFLib.concatTransformationMatrix(0, -1, 1, 0, x0, y0));
            if (faux) g.page.pushOperators(PDFLib.concatTransformationMatrix(1, 0, 0.2, 1, 0, 0));
            g.page.drawText(str, { x: 0, y: 0, size, font, color: pdfColor(color, g.cmyk), opacity: color.a });
        } else {
            const baselineY = g.H - (seg.top + ascent);
            if (faux) g.page.pushOperators(PDFLib.concatTransformationMatrix(1, 0, 0.2, 1, -0.2 * baselineY, 0)); // cursiva sintética
            g.page.drawText(str, { x: seg.left, y: baselineY, size, font, color: pdfColor(color, g.cmyk), opacity: color.a });
        }
        g.page.pushOperators(PDFLib.popGraphicsState());

        if (underline && !vertical) {
            const baselineY = g.H - (seg.top + ascent);
            const dc = decoColor.a > 0 ? decoColor : color;
            g.page.drawRectangle({ x: seg.left, y: baselineY - size * 0.12, width: seg.right - seg.left, height: Math.max(0.4, size / 18), color: pdfColor(dc, g.cmyk), opacity: dc.a });
        }
        if (strike && !vertical) {
            const baselineY = g.H - (seg.top + ascent);
            const dc = decoColor.a > 0 ? decoColor : color;
            g.page.drawRectangle({ x: seg.left, y: baselineY + size * 0.28, width: seg.right - seg.left, height: Math.max(0.45, size / 18), color: pdfColor(dc, g.cmyk), opacity: dc.a });
        }
    };

    let m;
    while ((m = wordRe.exec(text))) {
        // Vía rápida: palabra sin guion blando que no se parte en dos líneas
        if (!m[0].includes('\u00ad')) {
            range.setStart(node, m.index);
            range.setEnd(node, m.index + m[0].length);
            const whole = Array.from(range.getClientRects()).filter(r => r.width > 0.1 && r.height > 0.1);
            if (whole.length === 1) {
                const r = whole[0];
                drawWordSegment({
                    text: m[0],
                    top: (r.top - g.sheetRect.top) * g.k,
                    bottom: (r.bottom - g.sheetRect.top) * g.k,
                    left: (r.left - g.sheetRect.left) * g.k,
                    right: (r.right - g.sheetRect.left) * g.k
                });
                continue;
            }
        }
        const chars = [];
        const toChar = (ch, r) => ({ ch, top: (r.top - g.sheetRect.top) * g.k, bottom: (r.bottom - g.sheetRect.top) * g.k, left: (r.left - g.sheetRect.left) * g.k, right: (r.right - g.sheetRect.left) * g.k, width: r.width * g.k });
        for (let i = 0; i < m[0].length; i++) {
            const ch = m[0][i];
            if (ch === '\u00ad') continue; // el guion de corte lo informa el carácter siguiente (ver abajo)
            range.setStart(node, m.index + i);
            range.setEnd(node, m.index + i + 1);
            const rects = Array.from(range.getClientRects());
            if (!rects.length) { chars.push({ ch, top: 0, left: 0, right: 0, width: 0 }); continue; }
            const first = rects[0], last = rects[rects.length - 1];
            // Tras un corte de palabra con guion blando, Chrome da dos rectángulos para la letra siguiente:
            // el primero es el guion visible (al final de la línea anterior) y el último es la letra.
            if (rects.length > 1 && Math.abs(first.top - last.top) > 2) chars.push(toChar('\u00ad', first));
            chars.push(toChar(ch, last));
        }
        for (const seg of splitWordByLines(chars, size * 0.3)) drawWordSegment(seg);
    }
}

async function drawSvgElement(svg, box, g) {
    if (box.w < 1 || box.h < 1) return;
    try {
        const xml = new XMLSerializer().serializeToString(svg);
        const dataUrl = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
        const img = await new Promise((resolve, reject) => {
            const el = new Image();
            el.onload = () => resolve(el);
            el.onerror = () => reject(new Error('SVG inválido para PDF'));
            el.src = dataUrl;
        });
        const scale = Math.min(3, PDF_MAX_IMAGE_PX / Math.max(box.w, box.h));
        const cw = Math.max(16, Math.round(box.w * scale));
        const ch = Math.max(16, Math.round(box.h * scale));
        const canvas = document.createElement('canvas');
        canvas.width = cw;
        canvas.height = ch;
        const cctx = canvas.getContext('2d');
        const vb = (svg.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number);
        const sw = vb.length === 4 && vb[2] > 0 ? vb[2] : (img.naturalWidth || cw);
        const sh = vb.length === 4 && vb[3] > 0 ? vb[3] : (img.naturalHeight || ch);
        const fit = Math.min(cw / sw, ch / sh);
        const dw = sw * fit, dh = sh * fit;
        if (g.cmyk) {
            cctx.fillStyle = paperTone().bg || '#ffffff';
            cctx.fillRect(0, 0, cw, ch);
        }
        cctx.drawImage(img, (cw - dw) / 2, (ch - dh) / 2, dw, dh);
        if (g.cmyk) {
            const ref = await embedCmykImage(g.ctx, canvas);
            const name = g.page.node.newXObject('SvgCmyk', ref);
            g.page.pushOperators(
                PDFLib.pushGraphicsState(),
                PDFLib.concatTransformationMatrix(box.w, 0, 0, box.h, box.x, g.H - box.y - box.h),
                PDFLib.drawObject(name),
                PDFLib.popGraphicsState()
            );
        } else {
            const embedded = await g.ctx.doc.embedPng(dataUrlToBytes(canvas.toDataURL('image/png')));
            g.page.drawImage(embedded, { x: box.x, y: g.H - box.y - box.h, width: box.w, height: box.h });
        }
    } catch (err) {
        g.ctx.failedImages++;
        console.warn('SVG infográfico omitido en PDF:', err);
    }
}

async function drawElementToPdf(el, g, isRoot = false, inTilt = false) {
    if (el.matches && el.matches(PDF_SKIP_SELECTOR)) return;
    const cs = getComputedStyle(el);
    if (cs.display === 'none') return;
    const box = elementBox(el, g);
    const tilt = g.tilts.get(el) || 0;
    // Sangrado: un fondo que toca el borde de la hoja continúa hacia fuera. Dentro de un módulo inclinado no se aplica.
    let edges = g.bleed > 0 && !tilt && !inTilt ? touchesEdges(box, g.W, g.H) : { l: false, t: false, r: false, b: false };
    // Fanzine: solo se extiende el sangrado por los bordes que son borde de la hoja (no hacia el panel vecino).
    if (g.edgeMask) edges = { l: edges.l && g.edgeMask.l, t: edges.t && g.edgeMask.t, r: edges.r && g.edgeMask.r, b: edges.b && g.edgeMask.b };
    const fullBox = extendBox(box, edges, g.bleed);

    let pushed = 0;
    if (tilt) {
        const cx = box.x + box.w / 2;
        const cyPdf = g.H - (box.y + box.h / 2);
        g.page.pushOperators(PDFLib.pushGraphicsState(), PDFLib.concatTransformationMatrix(...rotationAbout(cx, cyPdf, tilt)));
        pushed++;
    }
    if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') {
        const bl = parseFloat(cs.borderLeftWidth) || 0, bt = parseFloat(cs.borderTopWidth) || 0;
        const br = parseFloat(cs.borderRightWidth) || 0, bb = parseFloat(cs.borderBottomWidth) || 0;
        g.page.pushOperators(
            PDFLib.pushGraphicsState(),
            PDFLib.rectangle(fullBox.x + bl, g.H - fullBox.y - fullBox.h + bb, Math.max(0, fullBox.w - bl - br), Math.max(0, fullBox.h - bt - bb)),
            PDFLib.clip(),
            PDFLib.endPath()
        );
        pushed++;
    }

    if (el.classList && el.classList.contains('ed-rt')) {
        const rtBg = parseCssColor(cs.backgroundColor);
        if (rtBg.a > 0) {
            const rects = Array.from(el.getClientRects()).filter(r => r.width > 0.3 && r.height > 0.3);
            rects.forEach(r => {
                fillBox(g, { x: (r.left - g.sheetRect.left) * g.k, y: (r.top - g.sheetRect.top) * g.k, w: r.width * g.k, h: r.height * g.k }, rtBg, 1.5);
            });
        }
    } else {
        drawBackgroundAndBorders(el, cs, box, fullBox, g, isRoot);
    }

    if (el.tagName === 'IMG') {
        const frameBox = el.parentElement && el.parentElement.classList.contains('img-frame') ? elementBox(el.parentElement, g) : box;
        await drawImageElement(el, frameBox, g);
    } else if (el.tagName && el.tagName.toLowerCase() === 'svg' && el.classList && el.classList.contains('infographic-svg')) {
        await drawSvgElement(el, box, g);
    } else {
        for (const child of Array.from(el.childNodes)) {
            if (child.nodeType === Node.TEXT_NODE) await drawTextNode(child, g);
            else if (child.nodeType === Node.ELEMENT_NODE) await drawElementToPdf(child, g, false, inTilt || !!tilt);
        }
    }
    for (let i = 0; i < pushed; i++) g.page.pushOperators(PDFLib.popGraphicsState());
}

/** Dibuja una hoja en una página PDF. Los giros se retiran un momento para medir sin transformaciones. */
async function drawSheetToPdf(ctx, pdfPage, sheet, size, print) {
    const rotatedEls = Array.from(sheet.querySelectorAll('.module-cell, .collage-tape, .overprint-item'));
    const saved = rotatedEls.map(c => [c, c.style.rotate]);
    const tilts = new Map(saved.filter(([, r]) => r).map(([c, r]) => [c, parseFloat(r) || 0]));
    rotatedEls.forEach(c => { c.style.rotate = ''; });
    try {
        const g = {
            ctx, page: pdfPage, W: size.w, H: size.h, k: 1 / view.scale, sheetRect: sheet.getBoundingClientRect(), tilts,
            bleed: print.bleedPt, cmyk: print.cmyk, edgeMask: print.edgeMask
        };
        await drawElementToPdf(sheet, g, true);
    } finally {
        saved.forEach(([c, r]) => { c.style.rotate = r; });
    }
}

/** Marcas de corte y línea de información en la zona de registro (fuera del sangrado). */
async function drawPrintMarks(ctx, pdfPage, layout, pageLabel, print, trimMm) {
    const registration = print.cmyk ? PDFLib.cmyk(1, 1, 1, 1) : PDFLib.rgb(0, 0, 0);
    for (const [x1, y1, x2, y2] of layout.markLines) {
        pdfPage.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: 0.25, color: registration });
    }
    const font = await ctx.doc.embedFont(PDFLib.StandardFonts.Helvetica);
    const info = toWinAnsi(`Atelier Modular · ${pageLabel} · corte ${trimMm.w} × ${trimMm.h} mm · sangrado ${print.bleedMm} mm · ${print.cmyk ? 'CMYK' : 'RGB'}`);
    const size = 5.5;
    const width = font.widthOfTextAtSize(info, size);
    pdfPage.drawText(info, {
        x: (layout.pageW - width) / 2, y: Math.max(2, (layout.margin - size) / 2 - 1), size, font,
        color: print.cmyk ? PDFLib.cmyk(0, 0, 0, 1) : PDFLib.rgb(0, 0, 0)
    });
}

async function buildPdfBytes(options, zineOptions, magOptions) {
    const { PDFDocument } = PDFLib;
    const opts = normalizePdfOptions(options === undefined ? loadPdfOptions() : options);
    if (typeof hydrateDocumentImages === 'function') await hydrateDocumentImages();
    if (zineActive()) return buildZinePdfBytes(opts, zineOptions || loadZineOptions());
    if (typeof magazineActive === 'function' && magazineActive()) return buildMagazinePdfBytes(opts, magOptions || loadMagazinePdfOptions());
    if (typeof socialActive === 'function' && socialActive()) return buildSocialPdfBytes(opts);
    if (typeof infographicActive === 'function' && infographicActive()) return buildInfographicPdfBytes(opts);
    const doc = await PDFDocument.create();
    doc.registerFontkit(fontkit);
    const theme = EDITORIAL_THEMES[state.currentTheme] ? EDITORIAL_THEMES[state.currentTheme].name : 'Atelier Modular';
    doc.setTitle(`Atelier Modular — ${theme}`);
    doc.setCreator('Atelier Modular');
    doc.setProducer('Atelier Modular · pdf-lib');
    doc.setCreationDate(new Date());

    // La hoja se compone en puntos enteros (595×842 en A4); el PDF usa la medida exacta en mm (595,28×841,89 pt).
    const size = getSheetDesignSize();
    const fmt = PAPER_FORMATS[state.paperFormat] || PAPER_FORMATS.a4;
    const trimPt = { w: mmToPt(fmt.wMm), h: mmToPt(fmt.hMm) };
    const sx = trimPt.w / size.w, sy = trimPt.h / size.h;
    const print = { bleedMm: opts.bleedMm, bleedPt: mmToPt(opts.bleedMm) / ((sx + sy) / 2), marks: opts.marks, cmyk: opts.color === 'cmyk' };
    const layout = bleedLayout(trimPt.w, trimPt.h, mmToPt(opts.bleedMm), print.marks);
    const trimMm = { w: fmt.wMm, h: fmt.hMm };
    const ctx = { doc, fonts: new Map(), warnings: new Set(), failedImages: 0 };
    const order = state.viewMode === 'spread' ? ['left', 'right'] : ['right'];

    for (const page of order) {
        const pdfPage = doc.addPage([layout.pageW, layout.pageH]);
        // Cajas de página: el corte es el tamaño final; el sangrado lo rodea.
        pdfPage.setMediaBox(...layout.mediaBox);
        pdfPage.setCropBox(...layout.mediaBox);
        pdfPage.setBleedBox(...layout.bleedBox);
        pdfPage.setTrimBox(...layout.trimBox);

        // El contenido se dibuja en coordenadas de la hoja; se desplaza para que el corte quede centrado.
        pdfPage.pushOperators(PDFLib.pushGraphicsState(), PDFLib.concatTransformationMatrix(sx, 0, 0, sy, layout.offset.x, layout.offset.y));
        await drawSheetToPdf(ctx, pdfPage, pageEl(page, 'sheet'), size, print);
        pdfPage.pushOperators(PDFLib.popGraphicsState());

        if (print.marks) await drawPrintMarks(ctx, pdfPage, layout, state.viewMode === 'spread' ? PAGE_LABELS[page] : 'Hoja', print, trimMm);
    }
    // Sin flujos de objetos: máxima compatibilidad con software de preimpresión.
    return { bytes: await doc.save({ useObjectStreams: false }), ctx, pages: order.length, size, layout, options: opts };
}

// ---- Opciones de exportación (se recuerdan en el navegador) ---------------------------------------------
const PDF_OPTIONS_KEY = 'atelier_modular_pdf_options_v1';
const PDF_OUTPUTS_KEY = 'atelier_modular_pdf_outputs_v1';

// Piezas que se pueden generar. La pieza final usa las opciones por defecto (RGB, sin sangrado ni marcas); la de imprenta
// añade marcas de corte, CMYK y sangrado. Retícula y módulos son hojas técnicas del mismo tamaño que la pieza final.
const PDF_OUTPUT_DEFS = [
    { id: 'final', label: 'Pieza final', file: 'pieza-final' },
    { id: 'print', label: 'Pieza para imprenta', file: 'pieza-imprenta' },
    { id: 'grid', label: 'Retícula', file: 'reticula' },
    { id: 'modules', label: 'Módulos', file: 'modulos' },
    { id: 'report', label: 'Informe tipográfico', file: 'informe-tipografico' },
    { id: 'riso', label: 'Placas Riso / Serigrafía', file: 'placas-riso' }
];
const PDF_DEFAULT_OUTPUTS = { final: true, print: false, grid: false, modules: false, report: false, riso: false };

function loadPdfOptions() {
    try {
        return normalizePdfOptions(JSON.parse(localStorage.getItem(PDF_OPTIONS_KEY) || 'null'));
    } catch (err) {
        return normalizePdfOptions(null);
    }
}

function savePdfOptions(options) {
    try { localStorage.setItem(PDF_OPTIONS_KEY, JSON.stringify(normalizePdfOptions(options))); } catch (err) { /* sin almacenamiento: no se recuerdan */ }
}

function normalizePdfOutputs(raw) {
    const src = raw && typeof raw === 'object' ? raw : null;
    if (!src) return Object.assign({}, PDF_DEFAULT_OUTPUTS);
    const out = {};
    PDF_OUTPUT_DEFS.forEach(d => { out[d.id] = src[d.id] === true; });
    return out;
}

function loadPdfOutputs() {
    try { return normalizePdfOutputs(JSON.parse(localStorage.getItem(PDF_OUTPUTS_KEY) || 'null')); } catch (err) { return normalizePdfOutputs(null); }
}

function savePdfOutputs(outputs) {
    try { localStorage.setItem(PDF_OUTPUTS_KEY, JSON.stringify(normalizePdfOutputs(outputs))); } catch (err) { /* sin almacenamiento */ }
}

function readPdfOutputs() {
    const out = {};
    PDF_OUTPUT_DEFS.forEach(d => { const el = document.getElementById('pdf-out-' + d.id); out[d.id] = !!(el && el.checked); });
    return out;
}

/** Opciones de la pieza para imprenta: marcas de corte y CMYK siempre; el sangrado se elige. */
function readPdfDialog() {
    return normalizePdfOptions({ bleedMm: parseFloat(document.getElementById('pdf-bleed').value), marks: true, color: 'cmyk' });
}

function updatePdfSummary() {
    const box = document.getElementById('pdf-summary');
    if (!box) return;
    const outputs = readPdfOutputs();
    const print = readPdfDialog();
    const isMag = typeof magazineActive === 'function' && magazineActive();
    const isSocial = typeof socialActive === 'function' && socialActive();
    const isInfog = typeof infographicActive === 'function' && infographicActive();
    const mo = isMag ? readMagazineDialog() : null;
    const fmt = zineActive() ? { wMm: ZINE_SHEET_MM.w, hMm: ZINE_SHEET_MM.h, label: 'A4 apaisado' } : (PAPER_FORMATS[state.paperFormat] || PAPER_FORMATS.a4);
    const pieceFmt = (isMag && mo.order === 'booklet') ? { wMm: fmt.wMm * 2, hMm: fmt.hMm } : fmt;
    const mm = (pt) => Math.round(ptToMm(pt) * 10) / 10;
    const pages = zineActive()
        ? (readZineDialog().poster ? 2 : 1)
        : (isMag ? (mo.order === 'booklet' ? saddleStitchSheets(state.magazine.count).length : state.magazine.count) : (isSocial ? state.social.count : (isInfog ? ((typeof infographicIsSpread === 'function' && infographicIsSpread()) ? 2 : state.infographic.count) : (state.viewMode === 'spread' ? 2 : 1))));
    const techPages = isMag ? state.magazine.count : (isSocial ? state.social.count : (isInfog ? ((typeof infographicIsSpread === 'function' && infographicIsSpread()) ? 2 : state.infographic.count) : pages));
    const plural = pages > 1 ? 's' : '';
    const techPlural = techPages > 1 ? 's' : '';
    const lines = [];
    if (outputs.final) lines.push(`<strong>Pieza final</strong>: ${pieceFmt.wMm} × ${pieceFmt.hMm} mm · ${pages} página${plural} · RGB, sin marcas ni sangrado`);
    if (outputs.print) {
        const lay = bleedLayout(mmToPt(pieceFmt.wMm), mmToPt(pieceFmt.hMm), mmToPt(print.bleedMm), true);
        lines.push(`<strong>Pieza para imprenta</strong>: ${mm(lay.pageW)} × ${mm(lay.pageH)} mm · ${pages} página${plural} · CMYK, marcas de corte${print.bleedMm ? `, sangrado ${print.bleedMm} mm` : ''}`);
    }
    if (outputs.grid) lines.push(`<strong>Retícula</strong>: ${fmt.wMm} × ${fmt.hMm} mm · ${techPages} página${techPlural} · cian, sin fondo`);
    if (outputs.modules) lines.push(`<strong>Módulos</strong>: ${fmt.wMm} × ${fmt.hMm} mm · ${techPages} página${techPlural} · rojo, con el nombre de cada módulo`);
    if (outputs.report) lines.push('<strong>Informe tipográfico</strong>: A4 vertical · formato, retícula, ritmo, tipografías, módulos, fotos y calidad');
    if (outputs.riso) lines.push('<strong>Placas Riso / Serigrafía</strong>: 1 placa en escala de grises por tinta lista para tambor o fotolito');
    const count = PDF_OUTPUT_DEFS.filter(d => outputs[d.id]).length;
    if (!count) lines.push('Elige al menos una pieza.');
    else if (count > 1) lines.push(`Se descargan juntas en un solo archivo ZIP (${count} PDF)`);
    if (zineActive() && (outputs.final || outputs.print)) lines.push('Fanzine: hoja con las 8 páginas ya colocadas; la fila superior sale girada 180°' + (print.bleedMm && outputs.print ? `; sangrado de ${print.bleedMm} mm solo por los bordes exteriores` : ''));
    if (isMag && (outputs.final || outputs.print)) lines.push(mo.order === 'booklet' ? `Revista (${state.magazine.count} pág.): pliegos impuestos a caballete a doble cara (${pages} caras)` : `Revista (${state.magazine.count} pág.): orden de lectura secuencial (1 → ${state.magazine.count})`);
    box.innerHTML = lines.map(p => `<div>${p}</div>`).join('');

    const foldOpt = document.getElementById('pdf-mag-folds-row');
    if (foldOpt && isMag) foldOpt.classList.toggle('hidden', mo.order !== 'booklet');

    const note = document.getElementById('pdf-cmyk-note');
    if (note) note.classList.toggle('hidden', !outputs.print);
    const bleed = document.getElementById('pdf-bleed');
    if (bleed) bleed.disabled = !outputs.print;
    const btn = document.getElementById('pdf-export-btn');
    if (btn) btn.disabled = !count;
    const modal = document.getElementById('pdf-modal');
    if (modal && !modal.classList.contains('hidden') && typeof runExportChecks === 'function' && window.__lastPdfPrintChecked !== !!outputs.print) {
        window.__lastPdfPrintChecked = !!outputs.print;
        runExportChecks();
    } else {
        window.__lastPdfPrintChecked = !!outputs.print;
    }
}

function openPdfDialog() {
    if (!pdfLibsAvailable()) {
        showToast('Librerías de PDF no disponibles (¿sin conexión?)');
        return;
    }
    const opts = loadPdfOptions();
    document.getElementById('pdf-bleed').value = String(opts.bleedMm || 3);
    const outputs = loadPdfOutputs();
    PDF_OUTPUT_DEFS.forEach(d => { const el = document.getElementById('pdf-out-' + d.id); if (el) el.checked = !!outputs[d.id]; });
    const zineBlock = document.getElementById('pdf-zine-block');
    if (zineBlock) zineBlock.classList.toggle('hidden', !zineActive());
    if (zineActive()) {
        const zo = loadZineOptions();
        document.getElementById('pdf-zine-guides').checked = zo.guides;
        document.getElementById('pdf-zine-poster').checked = zo.poster;
        document.getElementById('pdf-zine-rotate').checked = zo.rotateBack;
    }
    const isMag = typeof magazineActive === 'function' && magazineActive();
    const magBlock = document.getElementById('pdf-magazine-block');
    if (magBlock) magBlock.classList.toggle('hidden', !isMag);
    if (isMag) {
        const mo = loadMagazinePdfOptions();
        const orderEl = document.getElementById('pdf-mag-order');
        const foldEl = document.getElementById('pdf-mag-folds');
        if (orderEl) orderEl.value = mo.order;
        if (foldEl) foldEl.checked = mo.foldMarks;
    }
    updatePdfSummary();
    renderCustomPdfFontsBar();
    const modal = document.getElementById('pdf-modal');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    document.getElementById('pdf-export-btn').focus();
    runExportChecks(); // revisión previa: textos cortados, fotos de baja resolución, módulos fuera de la caja
}

function closePdfDialog() {
    const modal = document.getElementById('pdf-modal');
    if (!modal) return;
    modal.classList.add('hidden');
    modal.classList.remove('flex');
}

function confirmPdfExport() {
    const outputs = readPdfOutputs();
    if (!PDF_OUTPUT_DEFS.some(d => outputs[d.id])) { showToast('Elige al menos una pieza'); return; }
    const printOpts = readPdfDialog();
    savePdfOutputs(outputs);
    savePdfOptions(printOpts);
    const zineOpts = zineActive() ? readZineDialog() : null;
    if (zineOpts) saveZineOptions(zineOpts);
    const magOpts = (typeof magazineActive === 'function' && magazineActive()) ? readMagazineDialog() : null;
    if (magOpts) saveMagazinePdfOptions(magOpts);
    closePdfDialog();
    exportPdfJobs(outputs, printOpts, zineOpts, null, magOpts);
}

/**
 * Genera las piezas pedidas. Una sola → un PDF; varias → un ZIP con todos los PDF.
 * outputs: { final, print, grid, modules, report }. `custom` permite exportar con opciones sueltas (uso programático).
 */
async function exportPdfJobs(outputs, printOpts, zineOpts, custom = null, magOpts = null) {
    if (exporting) return;
    if (!pdfLibsAvailable()) {
        showToast('Librerías de PDF no disponibles (¿sin conexión?)');
        return;
    }
    exporting = true;
    try {
        if (document.fonts && document.fonts.ready) await document.fonts.ready;
        fitAllTextModules();
        // Si hay una animación de módulos en curso, las cajas están transformadas: se espera a que termine.
        if (document.querySelector('.module-cell[style*="transform"]')) await new Promise(r => setTimeout(r, 700));

        const base = `atelier-${zineActive() ? 'fanzine' : ((typeof magazineActive === 'function' && magazineActive()) ? 'revista' : ((typeof socialActive === 'function' && socialActive()) ? 'redes' : ((typeof infographicActive === 'function' && infographicActive()) ? 'infografia' : 'modular')))}-${state.currentTheme}`;
        const files = [];
        const notes = [];
        let failedImages = 0;
        const warnings = new Set();
        const take = (def, result) => {
            files.push({ name: `${base}-${def.file}.pdf`, bytes: result.bytes });
            if (result.ctx) { failedImages += result.ctx.failedImages; result.ctx.warnings.forEach(w => warnings.add(w)); }
        };

        if (custom) {
            take({ file: 'custom' }, await buildPdfBytes(custom, zineOpts || undefined, magOpts || undefined));
        } else {
            const defs = PDF_OUTPUT_DEFS.filter(d => outputs[d.id]);
            for (const def of defs) {
                showToast(`Generando ${def.label.toLowerCase()}…`);
                if (def.id === 'final') take(def, await buildPdfBytes({ bleedMm: 0, marks: false, color: 'rgb' }, zineOpts || undefined, magOpts || undefined));
                else if (def.id === 'print') take(def, await buildPdfBytes(printOpts, zineOpts || undefined, magOpts || undefined));
                else if (def.id === 'grid') take(def, await buildLayerPdfBytes('grid', zineOpts || undefined));
                else if (def.id === 'modules') take(def, await buildLayerPdfBytes('modules', zineOpts || undefined));
                else if (def.id === 'report') take(def, await buildReportPdfBytes(outputs.print ? printOpts : null, zineOpts || undefined));
                else if (def.id === 'riso' && typeof buildRisoPlatesPdfBytes === 'function') take(def, await buildRisoPlatesPdfBytes(printOpts));
            }
        }
        if (!files.length) return;

        if (files.length === 1) {
            downloadBlob(new Blob([files[0].bytes], { type: 'application/pdf' }), files[0].name.replace(/-custom\.pdf$/, `-${Date.now()}.pdf`));
        } else {
            downloadBlob(new Blob([buildZip(files)], { type: 'application/zip' }), `${base}-${Date.now()}.zip`);
        }
        const size = files.reduce((n, f) => n + f.bytes.length, 0);
        if (failedImages) notes.push(`${failedImages} imagen(es) omitida(s)`);
        if (warnings.size) notes.push('tipografía sustituida: ' + [...warnings].join(', '));
        showToast(files.length === 1 ? `PDF vectorial (${Math.round(size / 1024)} KB)${notes.length ? ' · ' + notes.join(' · ') : ''}` : `ZIP con ${files.length} PDF (${Math.round(size / 1024)} KB)${notes.length ? ' · ' + notes.join(' · ') : ''}`);
    } catch (err) {
        console.error('Error al exportar PDF:', err);
        showToast('Error al exportar PDF');
    } finally {
        exporting = false;
    }
}

/** Exportación con opciones sueltas (una sola pieza, un PDF). Se conserva para uso programático y pruebas. */
function exportPDF(options) {
    return exportPdfJobs(null, null, zineActive() ? loadZineOptions() : null, options === undefined ? loadPdfOptions() : normalizePdfOptions(options), (typeof magazineActive === 'function' && magazineActive()) ? loadMagazinePdfOptions() : null);
}
