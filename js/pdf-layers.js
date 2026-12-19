// Hojas técnicas en PDF: la retícula y los módulos, cada una en su archivo y con el mismo tamaño y posición que la pieza final,
// de modo que se pueden superponer. Sin fondo de papel (transparentes) y sin sangrado ni marcas, para que coincidan al milímetro.
//
//   Retícula: columnas y filas (celdas), caja de contenido, línea base y subrejilla, y los trazos propios de la familia
//             (novenas y diagonales del canon, ejes constructivistas). Todo en CIAN.
//   Módulos:  la caja de cada módulo en ROJO, con su nombre numerado (TITULAR 1, CUERPO 2…), su posición en la retícula
//             y su tamaño en mm. Los módulos inclinados se dibujan inclinados.
// Los dos colores son distintos entre sí y de la paleta de las guías de pantalla (que usa ámbar, rojo y cian), para que al
// superponer una hoja con otra no se confundan.

const LAYER_GRID_RGB = [0.0, 0.62, 0.78];
const LAYER_MODULE_RGB = [0.86, 0.05, 0.12];

/** Nombre de módulo para rotular (mayúsculas y numerado según la página). */
function layerModuleLabel(key, pageKey) {
    return moduleTag(key, pageKey).toUpperCase();
}

function layerGeometry(ctx, pdfPage, sheet, size) {
    return { ctx, page: pdfPage, W: size.w, H: size.h, k: 1 / view.scale, sheetRect: sheet.getBoundingClientRect() };
}

async function layerBoldFont(ctx) {
    if (!ctx.layerFont) ctx.layerFont = ctx.doc.embedFont(PDFLib.StandardFonts.HelveticaBold);
    return ctx.layerFont;
}

// ---- Retícula -----------------------------------------------------------------------------------------------
function drawGridLayer(g, sheet, pageKey) {
    const cyan = PDFLib.rgb(...LAYER_GRID_RGB);
    const metrics = readGridMetrics(pageKey);
    const insets = getContentInsets(pageKey);
    const gridRect = metrics.rect;
    const x0 = (gridRect.left - g.sheetRect.left) * g.k + metrics.padL;
    const y0 = (gridRect.top - g.sheetRect.top) * g.k + metrics.padT;
    const flipY = (y, h = 0) => g.H - y - h;

    // Línea base y subrejilla (detrás de las celdas para que no tapen su borde)
    const step = state.baselineStep;
    const left = insets.left, right = g.W - insets.right;
    const bottom = g.H - insets.bottom;
    for (let y = insets.top, n = 0; y <= bottom + 0.01; y += step / 2, n++) {
        const main = n % 2 === 0;
        if (!main && !state.showBaselineSubgrid) continue;
        g.page.drawLine({
            start: { x: left, y: flipY(y) }, end: { x: right, y: flipY(y) },
            thickness: main ? 0.3 : 0.2, color: cyan, opacity: main ? 0.38 : 0.22, dashArray: main ? undefined : [1, 1.5]
        });
    }

    // Celdas de la retícula (columnas × filas con su canal)
    let y = y0;
    metrics.rows.forEach(rowH => {
        let x = x0;
        metrics.cols.forEach(colW => {
            g.page.drawRectangle({ x, y: flipY(y, rowH), width: colW, height: rowH, color: cyan, opacity: 0.07, borderColor: cyan, borderWidth: 0.45, borderOpacity: 0.85 });
            x += colW + metrics.gapX;
        });
        y += rowH + metrics.gapY;
    });

    // Caja de contenido (márgenes)
    g.page.drawRectangle({
        x: insets.left, y: flipY(insets.top, g.H - insets.top - insets.bottom), width: g.W - insets.left - insets.right, height: g.H - insets.top - insets.bottom,
        borderColor: cyan, borderWidth: 0.9, borderOpacity: 0.9, borderDashArray: [4, 3]
    });

    // Trazos propios de la familia: se leen de las guías (SVG) que ya dibuja el editor, todos en cian
    const svg = pageEl(pageKey, 'guides') && pageEl(pageKey, 'guides').querySelector('svg');
    if (svg) {
        const num = (el, name) => parseFloat(el.getAttribute(name)) || 0;
        const dash = (el) => (el.getAttribute('stroke-dasharray') || '').split(/[\s,]+/).map(parseFloat).filter(n => n > 0);
        svg.querySelectorAll('line').forEach(el => {
            const d = dash(el);
            g.page.drawLine({
                start: { x: num(el, 'x1'), y: flipY(num(el, 'y1')) }, end: { x: num(el, 'x2'), y: flipY(num(el, 'y2')) },
                thickness: Math.max(0.3, Math.min(1.1, parseFloat(el.getAttribute('stroke-width')) || 0.6)), color: cyan, opacity: 0.8, dashArray: d.length ? d : undefined
            });
        });
        svg.querySelectorAll('rect').forEach(el => {
            g.page.drawRectangle({ x: num(el, 'x'), y: flipY(num(el, 'y'), num(el, 'height')), width: num(el, 'width'), height: num(el, 'height'), borderColor: cyan, borderWidth: 1, borderOpacity: 0.9 });
        });
        svg.querySelectorAll('circle').forEach(el => {
            const r = num(el, 'r');
            if (r < 6) return; // el punto central no es parte de la retícula
            g.page.drawEllipse({ x: num(el, 'cx'), y: flipY(num(el, 'cy')), xScale: r, yScale: r, borderColor: cyan, borderWidth: 0.7, borderOpacity: 0.7, borderDashArray: [3, 3] });
        });
    }
}

// ---- Módulos --------------------------------------------------------------------------------------------------
async function drawModulesLayer(g, sheet, pageKey, tilts) {
    const red = PDFLib.rgb(...LAYER_MODULE_RGB);
    const font = await layerBoldFont(g.ctx);
    const data = pageData(pageKey);
    const cells = Array.from(sheet.querySelectorAll('.module-cell'));

    for (const cell of cells) {
        const key = cell.getAttribute('data-mod-key');
        const box = elementBox(cell, g);
        if (box.w < 2 || box.h < 2) continue;
        const slot = data.currentSlots[key];
        const tilt = tilts.get(cell) || 0;

        let pushed = false;
        if (tilt) {
            const cx = box.x + box.w / 2, cy = g.H - (box.y + box.h / 2);
            g.page.pushOperators(PDFLib.pushGraphicsState(), PDFLib.concatTransformationMatrix(...rotationAbout(cx, cy, tilt)));
            pushed = true;
        }
        g.page.drawRectangle({ x: box.x, y: g.H - box.y - box.h, width: box.w, height: box.h, color: red, opacity: 0.1, borderColor: red, borderWidth: 1, borderOpacity: 0.95 });

        const label = toWinAnsi(layerModuleLabel(key, pageKey));
        const info = toWinAnsi(
            (slot ? `col ${slot.c}-${slot.c + slot.cs - 1} · fila ${slot.r}-${slot.r + slot.rs - 1} · ` : '') +
            `${(box.w / PT_PER_MM).toFixed(1)} x ${(box.h / PT_PER_MM).toFixed(1)} mm`
        );
        // El rótulo se ajusta a la caja: tamaño máximo 9 pt, mínimo 4,5 pt
        const fit = (text, maxW, max) => Math.max(4.5, Math.min(max, maxW / Math.max(1, font.widthOfTextAtSize(text, 1))));
        const labelSize = fit(label, box.w - 8, 9);
        g.page.drawText(label, { x: box.x + 4, y: g.H - box.y - 3 - labelSize * 0.9, size: labelSize, font, color: red });
        const infoSize = Math.min(labelSize * 0.8, fit(info, box.w - 8, 7));
        if (box.h > labelSize + infoSize + 8) {
            g.page.drawText(info, { x: box.x + 4, y: g.H - box.y - 6 - labelSize * 0.9 - infoSize, size: infoSize, font, color: red, opacity: 0.85 });
        }
        if (pushed) g.page.pushOperators(PDFLib.popGraphicsState());
    }
}

/** Dibuja una hoja en una capa técnica. kind: 'grid' | 'modules'. Los giros se retiran un momento para medir las cajas reales. */
async function drawLayerSheet(ctx, pdfPage, sheet, size, kind, pageKey) {
    const cells = Array.from(sheet.querySelectorAll('.module-cell'));
    const saved = cells.map(c => [c, c.style.rotate]);
    const tilts = new Map(saved.filter(([, r]) => r).map(([c, r]) => [c, parseFloat(r) || 0]));
    cells.forEach(c => { c.style.rotate = ''; });
    try {
        const g = layerGeometry(ctx, pdfPage, sheet, size);
        if (kind === 'grid') drawGridLayer(g, sheet, pageKey);
        else await drawModulesLayer(g, sheet, pageKey, tilts);
    } finally {
        saved.forEach(([c, r]) => { c.style.rotate = r; });
    }
}

/**
 * PDF de una capa técnica con la misma estructura que la pieza final: una página por hoja (pliego: izquierda y derecha) o,
 * en el fanzine, la hoja A4 con las 8 páginas ya impuestas y, si se pide, el reverso.
 */
async function buildLayerPdfBytes(kind, zineOptions) {
    const { PDFDocument } = PDFLib;
    const doc = await PDFDocument.create();
    doc.registerFontkit(fontkit);
    doc.setTitle(`Atelier Modular — ${kind === 'grid' ? 'Retícula' : 'Módulos'}`);
    doc.setCreator('Atelier Modular');
    doc.setProducer('Atelier Modular · pdf-lib');
    const ctx = { doc, fonts: new Map(), warnings: new Set(), failedImages: 0 };
    if (document.fonts && document.fonts.ready) await document.fonts.ready;

    if (zineActive()) {
        const zo = zineOptions || loadZineOptions();
        const trimPt = { w: mmToPt(ZINE_SHEET_MM.w), h: mmToPt(ZINE_SHEET_MM.h) };
        const sheetBox = { x: 0, y: 0, w: trimPt.w, h: trimPt.h };
        await zineWithPanels(async () => {
            const front = doc.addPage([trimPt.w, trimPt.h]);
            for (const cell of ZINE_IMPOSITION) {
                zineGoto(cell.page - 1);
                const size = getSheetDesignSize();
                const placed = zinePlacement(cell, sheetBox, size);
                front.pushOperators(PDFLib.pushGraphicsState(), PDFLib.concatTransformationMatrix(...placed.matrix));
                await drawLayerSheet(ctx, front, pageEl('right', 'sheet'), size, kind, 'right');
                front.pushOperators(PDFLib.popGraphicsState());
            }
            if (zo.guides) drawZineGuidesPdf(front, sheetBox, false);
            if (zo.poster) {
                zineGoto(ZINE_POSTER_INDEX);
                const size = getSheetDesignSize();
                const sx = trimPt.w / size.w, sy = trimPt.h / size.h;
                const matrix = zo.rotateBack ? [-sx, 0, 0, -sy, trimPt.w, trimPt.h] : [sx, 0, 0, sy, 0, 0];
                const back = doc.addPage([trimPt.w, trimPt.h]);
                back.pushOperators(PDFLib.pushGraphicsState(), PDFLib.concatTransformationMatrix(...matrix));
                await drawLayerSheet(ctx, back, pageEl('right', 'sheet'), size, kind, 'right');
                back.pushOperators(PDFLib.popGraphicsState());
            }
        });
    } else if (typeof magazineActive === 'function' && magazineActive()) {
        const fmt = PAPER_FORMATS[state.paperFormat] || PAPER_FORMATS.a4;
        const trimPt = { w: mmToPt(fmt.wMm), h: mmToPt(fmt.hMm) };
        const count = state.magazine.count;
        await magazineWithSpreads(async () => {
            for (let i = 0; i < count; i++) {
                const side = magazineGotoPage(i);
                const size = getSheetDesignSize();
                const sx = trimPt.w / size.w, sy = trimPt.h / size.h;
                const page = doc.addPage([trimPt.w, trimPt.h]);
                page.pushOperators(PDFLib.pushGraphicsState(), PDFLib.concatTransformationMatrix(sx, 0, 0, sy, 0, 0));
                await drawLayerSheet(ctx, page, pageEl(side, 'sheet'), size, kind, side);
                page.pushOperators(PDFLib.popGraphicsState());
            }
        });
    } else if (typeof socialActive === 'function' && socialActive()) {
        const fmt = PAPER_FORMATS[state.paperFormat] || PAPER_FORMATS.ig_portrait;
        const trimPt = { w: mmToPt(fmt.wMm), h: mmToPt(fmt.hMm) };
        const count = state.social.count;
        await socialWithSlides(async () => {
            for (let i = 0; i < count; i++) {
                socialGoto(i);
                const size = getSheetDesignSize();
                const sx = trimPt.w / size.w, sy = trimPt.h / size.h;
                const page = doc.addPage([trimPt.w, trimPt.h]);
                page.pushOperators(PDFLib.pushGraphicsState(), PDFLib.concatTransformationMatrix(sx, 0, 0, sy, 0, 0));
                await drawLayerSheet(ctx, page, pageEl('right', 'sheet'), size, kind, 'right');
                page.pushOperators(PDFLib.popGraphicsState());
            }
        });
    } else {
        const size = getSheetDesignSize();
        const fmt = PAPER_FORMATS[state.paperFormat] || PAPER_FORMATS.a4;
        const trimPt = { w: mmToPt(fmt.wMm), h: mmToPt(fmt.hMm) };
        const sx = trimPt.w / size.w, sy = trimPt.h / size.h;
        for (const pageKey of (state.viewMode === 'spread' ? ['left', 'right'] : ['right'])) {
            const page = doc.addPage([trimPt.w, trimPt.h]);
            page.pushOperators(PDFLib.pushGraphicsState(), PDFLib.concatTransformationMatrix(sx, 0, 0, sy, 0, 0));
            await drawLayerSheet(ctx, page, pageEl(pageKey, 'sheet'), size, kind, pageKey);
            page.pushOperators(PDFLib.popGraphicsState());
        }
    }
    return { bytes: await doc.save({ useObjectStreams: false }), pages: doc.getPageCount() };
}
