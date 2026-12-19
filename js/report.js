// Informe tipográfico en PDF: todos los datos técnicos de la pieza (formato, retícula, ritmo vertical, tipografías, cada módulo,
// imágenes, calidad medida). Los valores se leen del documento YA maquetado (tamaños reales tras el ajuste de texto), no de
// los ajustes de partida. Pensado para entregar a imprenta o para repetir el diseño.

const REPORT_PAGE = { w: 595.28, h: 841.89, margin: 40 };

const mmOf = (pt) => pt / PT_PER_MM;
const fmtMm = (pt) => mmOf(pt).toFixed(1);
const fmtPt = (n, d = 1) => (Math.round(n * Math.pow(10, d)) / Math.pow(10, d)).toString().replace('.', ',');

function cssColorHex(css) {
    const c = parseCssColor(css);
    const h = (n) => Math.round(n).toString(16).padStart(2, '0');
    return ('#' + h(c.r) + h(c.g) + h(c.b)).toUpperCase();
}

/** Estilo tipográfico real de un elemento de texto ya maquetado. */
function readTextStyle(el) {
    const cs = getComputedStyle(el);
    const size = parseFloat(cs.fontSize) || 0;
    const lineHeight = cs.lineHeight === 'normal' ? size * 1.2 : parseFloat(cs.lineHeight) || 0;
    const face = pickFontFace(cs.fontFamily, cs.fontWeight, cs.fontStyle);
    return {
        family: (cs.fontFamily.split(',')[0] || '').replace(/["']/g, '').trim(),
        faceId: face ? face.id : null,
        weight: face ? face.weight : cs.fontWeight,
        style: cs.fontStyle,
        faux: face ? !!face.faux : false,
        size, lineHeight,
        tracking: size ? (parseFloat(cs.letterSpacing) || 0) / size : 0,
        wordSpacing: size ? (parseFloat(cs.wordSpacing) || 0) / size : 0,
        transform: cs.textTransform,
        align: cs.textAlign,
        color: cssColorHex(cs.color),
        columns: cs.columnCount === 'auto' ? 1 : parseInt(cs.columnCount, 10) || 1,
        hyphens: cs.hyphens
    };
}

const REPORT_TEXT_ROLES = {
    H1: 'Titular', H2: 'Cabecera', P: 'Texto', BLOCKQUOTE: 'Cita', CITE: 'Autor de la cita'
};

/** Datos de una hoja visible: geometría, módulos (con su tipografía y tamaño reales), fotos y calidad. */
function collectSheetReport(pageKey, title) {
    const sheet = pageEl(pageKey, 'sheet');
    const size = getSheetDesignSize();
    const k = 1 / view.scale;
    const sheetRect = sheet.getBoundingClientRect();
    const data = pageData(pageKey);
    const insets = getContentInsets(pageKey);
    const metrics = readGridMetrics(pageKey);
    const template = pageTemplate(pageKey);
    const cells = Array.from(sheet.querySelectorAll('.module-cell'));

    const modules = [];
    const photos = [];
    for (const cell of cells) {
        const key = cell.getAttribute('data-mod-key');
        const saved = cell.style.rotate;
        const tilt = saved ? parseFloat(saved) || 0 : 0;
        cell.style.rotate = '';
        const r = cell.getBoundingClientRect();
        const box = { w: r.width * k, h: r.height * k };
        const slot = data.currentSlots[key];
        const entry = { key, tag: moduleTag(key, pageKey), slot, w: box.w, h: box.h, tilt, locked: !!(data.modules[key] && data.modules[key].locked), styles: [], own: data.modules[key] && data.modules[key].style ? blockStyleSummary(data.modules[key]) : [] };

        const texts = Array.from(cell.querySelectorAll('[data-fit-role], h1, h2, p, blockquote, cite')).filter(el => (el.textContent || '').trim());
        const seen = new Set();
        texts.forEach(el => {
            const role = el.getAttribute('data-fit-role') === 'deck-kicker' ? 'Antetítulo' : (REPORT_TEXT_ROLES[el.tagName] || 'Texto');
            if (seen.has(el)) return;
            seen.add(el);
            entry.styles.push(Object.assign({ role }, readTextStyle(el)));
        });

        const img = cell.querySelector('img');
        if (img && img.naturalWidth) {
            const wrap = img.parentElement.getBoundingClientRect();
            const bw = wrap.width * k, bh = wrap.height * k;
            const zoom = (data.modules[key] && data.modules[key].crop && data.modules[key].crop.zoom) || 1;
            const cover = Math.max(bw / img.naturalWidth, bh / img.naturalHeight) * zoom; // pt de hoja por píxel de foto
            const bank = bankImageOf(data.modules[key]) || (data.modules[key] && data.modules[key].credit) || null;
            photos.push({ tag: entry.tag, px: [img.naturalWidth, img.naturalHeight], w: bw, h: bh, ppi: cover ? 72 / cover : 0, bank });
        }
        cell.style.rotate = saved;
        modules.push(entry);
    }

    let quality = { issues: [], totals: null };
    try {
        const q = measureQuality([pageKey]);
        quality = { issues: q.blocks.flatMap(b => describeBlockIssues(b, false)), totals: q.totals };
    } catch (err) { /* sin medición: el informe sigue sin esa sección */ }

    return {
        title, pageKey, size, insets, template: template ? template.name : '—', mirror: !!data.mirrorHorizontal,
        grid: { cols: metrics.cols, rows: metrics.rows, gapX: metrics.gapX, gapY: metrics.gapY },
        axis: getGridAxis(pageKey), modules, photos, quality
    };
}

/** Recoge las hojas del documento según el modo (en el fanzine visita cada panel y vuelve al que estaba abierto). */
async function collectReportSheets() {
    if (typeof magazineActive === 'function' && magazineActive()) {
        const sheets = [];
        const count = state.magazine.count;
        await magazineWithSpreads(async () => {
            for (let i = 0; i < count; i++) {
                const side = magazineGotoPage(i);
                const role = magazinePageRole(i, count);
                const roleName = role === 'cover' ? 'portada' : (role === 'back' ? 'contraportada' : 'interior');
                sheets.push(collectSheetReport(side, `Página ${i + 1} · ${roleName}`));
            }
        });
        return sheets;
    }
    if (typeof socialActive === 'function' && socialActive()) {
        const sheets = [];
        const s = state.social;
        await socialWithSlides(async () => {
            for (let i = 0; i < s.count; i++) {
                socialGoto(i);
                const role = socialSlideRole(i, s.count, s.kind);
                sheets.push(collectSheetReport('right', `Placa ${i + 1} · ${role}`));
            }
        });
        return sheets;
    }
    if (!zineActive()) {
        const keys = state.viewMode === 'spread' ? ['left', 'right'] : ['right'];
        return keys.map(k => collectSheetReport(k, keys.length > 1 ? (k === 'left' ? 'Hoja izquierda' : 'Hoja derecha') : 'Hoja'));
    }
    const sheets = [];
    await zineWithPanels(async () => {
        for (let i = 0; i <= ZINE_PAGE_COUNT; i++) {
            zineGoto(i);
            sheets.push(collectSheetReport('right', i === ZINE_POSTER_INDEX ? 'Reverso (cartel)' : `Página ${i + 1} · ${zineRole(i) === 'cover' ? 'portada' : zineRole(i) === 'back' ? 'contraportada' : 'interior'}`));
        }
    });
    return sheets;
}

// ---- Escritor de PDF con tablas ------------------------------------------------------------------------------
function createReportWriter(doc, fonts) {
    const { rgb } = PDFLib;
    const M = REPORT_PAGE.margin, W = REPORT_PAGE.w, H = REPORT_PAGE.h;
    const ink = rgb(0.1, 0.1, 0.12), muted = rgb(0.42, 0.42, 0.46), accent = rgb(0.85, 0.47, 0.02), band = rgb(0.95, 0.95, 0.96);
    const w = { page: null, y: 0, pages: [] };

    const text = (s) => toWinAnsi(String(s == null ? '' : s));
    const widthOf = (font, size, s) => font.widthOfTextAtSize(text(s), size);

    function wrap(font, size, s, maxW) {
        const lines = [];
        String(s == null ? '' : s).split(/\n/).forEach(par => {
            let cur = '';
            par.split(/\s+/).filter(Boolean).forEach(word => {
                let piece = word;
                while (widthOf(font, size, piece) > maxW && piece.length > 1) { // palabra más ancha que la columna: se parte
                    let n = piece.length;
                    while (n > 1 && widthOf(font, size, piece.slice(0, n)) > maxW) n--;
                    if (cur) { lines.push(cur); cur = ''; }
                    lines.push(piece.slice(0, n));
                    piece = piece.slice(n);
                }
                const test = cur ? cur + ' ' + piece : piece;
                if (widthOf(font, size, test) > maxW && cur) { lines.push(cur); cur = piece; } else cur = test;
            });
            lines.push(cur);
        });
        return lines;
    }

    w.newPage = () => { w.page = doc.addPage([W, H]); w.pages.push(w.page); w.y = H - M; return w.page; };
    w.ensure = (h) => { if (!w.page || w.y - h < M + 14) w.newPage(); };
    w.gap = (h = 6) => { w.y -= h; };

    w.title = (s, sub) => {
        w.ensure(60);
        w.page.drawText(text(s), { x: M, y: w.y - 22, size: 22, font: fonts.bold, color: ink });
        w.y -= 30;
        if (sub) { w.page.drawText(text(sub), { x: M, y: w.y - 10, size: 9.5, font: fonts.regular, color: muted }); w.y -= 18; }
    };
    w.h2 = (s) => {
        w.ensure(40);
        w.gap(10);
        w.page.drawText(text(s).toUpperCase(), { x: M, y: w.y - 10, size: 10.5, font: fonts.bold, color: accent });
        w.page.drawLine({ start: { x: M, y: w.y - 15 }, end: { x: W - M, y: w.y - 15 }, thickness: 0.6, color: accent, opacity: 0.6 });
        w.y -= 24;
    };
    w.h3 = (s) => {
        w.ensure(28);
        w.gap(4);
        w.page.drawText(text(s), { x: M, y: w.y - 9, size: 9.5, font: fonts.bold, color: ink });
        w.y -= 16;
    };
    w.kv = (label, value, labelW = 150) => {
        const lines = wrap(fonts.regular, 8.5, value, W - 2 * M - labelW);
        w.ensure(lines.length * 11 + 2);
        w.page.drawText(text(label), { x: M, y: w.y - 9, size: 8.5, font: fonts.bold, color: muted });
        lines.forEach((l, i) => w.page.drawText(text(l), { x: M + labelW, y: w.y - 9 - i * 11, size: 8.5, font: fonts.regular, color: ink }));
        w.y -= lines.length * 11 + 2;
    };
    w.para = (s, size = 8.5, color = ink) => {
        wrap(fonts.regular, size, s, W - 2 * M).forEach(l => {
            w.ensure(size + 4);
            w.page.drawText(text(l), { x: M, y: w.y - size, size, font: fonts.regular, color });
            w.y -= size + 3;
        });
    };
    /** Tabla con cabecera que se repite al saltar de página. widths en proporción. */
    w.table = (headers, rows, widths, size = 7.5) => {
        const total = widths.reduce((a, b) => a + b, 0);
        const colW = widths.map(x => (x / total) * (W - 2 * M));
        const pad = 3;
        const drawHeader = () => {
            w.ensure(18);
            w.page.drawRectangle({ x: M, y: w.y - 14, width: W - 2 * M, height: 14, color: band });
            let x = M;
            headers.forEach((h, i) => { w.page.drawText(text(h), { x: x + pad, y: w.y - 10, size, font: fonts.bold, color: ink }); x += colW[i]; });
            w.y -= 16;
        };
        drawHeader();
        rows.forEach((row, ri) => {
            const cellLines = row.map((c, i) => wrap(fonts.regular, size, c, colW[i] - 2 * pad));
            const h = Math.max(...cellLines.map(l => l.length)) * (size + 2) + 3;
            if (w.y - h < M + 14) { w.newPage(); drawHeader(); }
            if (ri % 2) w.page.drawRectangle({ x: M, y: w.y - h + 1, width: W - 2 * M, height: h, color: band, opacity: 0.55 });
            let x = M;
            cellLines.forEach((lines, i) => {
                lines.forEach((l, li) => w.page.drawText(text(l), { x: x + pad, y: w.y - size - li * (size + 2) - 1, size, font: fonts.regular, color: ink }));
                x += colW[i];
            });
            w.y -= h;
        });
        w.gap(6);
    };
    w.footers = (label) => {
        w.pages.forEach((p, i) => {
            const s = `${label} · página ${i + 1} de ${w.pages.length}`;
            p.drawText(text(s), { x: M, y: 22, size: 7, font: fonts.regular, color: muted });
        });
    };
    return w;
}

// ---- Informe ---------------------------------------------------------------------------------------------------
const MODE_LABELS = { single: 'Página simple', spread: 'Doble pliego' };

function describeTextStyle(s) {
    const feats = [];
    if (s.transform && s.transform !== 'none') feats.push(s.transform === 'uppercase' ? 'MAYÚSC.' : s.transform);
    if (s.columns > 1) feats.push(s.columns + ' col.');
    if (Math.abs(s.tracking) > 0.001) feats.push('track ' + fmtPt(s.tracking * 1000, 0));
    if (s.faux) feats.push('cursiva sintética');
    return feats.join(', ');
}

async function buildReportPdfBytes(pdfOptions, zineOptions) {
    const { PDFDocument } = PDFLib;
    const doc = await PDFDocument.create();
    doc.registerFontkit(fontkit);
    const theme = EDITORIAL_THEMES[state.currentTheme] || { name: 'Atelier Modular' };
    doc.setTitle(`Atelier Modular — Informe tipográfico · ${theme.name}`);
    doc.setCreator('Atelier Modular');
    doc.setProducer('Atelier Modular · pdf-lib');
    doc.setCreationDate(new Date());
    const fonts = { regular: await doc.embedFont(PDFLib.StandardFonts.Helvetica), bold: await doc.embedFont(PDFLib.StandardFonts.HelveticaBold) };
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    if (typeof fitAllTextModules === 'function') fitAllTextModules();

    const sheets = await collectReportSheets();
    const zine = zineActive();
    const isMag = typeof magazineActive === 'function' && magazineActive();
    const isSoc = typeof socialActive === 'function' && socialActive();
    const fmt = PAPER_FORMATS[zine ? 'a4' : state.paperFormat] || PAPER_FORMATS.a4;
    const family = currentFamily();
    const tone = paperTone();
    const mode = zine
        ? 'Fanzine de una hoja (8 páginas A7 + reverso)'
        : (isMag ? `Revista multipágina (${state.magazine.count} páginas)`
            : (isSoc ? `Redes Sociales · ${SOCIAL_KINDS[state.social.kind].label} (${state.social.count} placas)`
                : (MODE_LABELS[state.viewMode] || state.viewMode)));
    const w = createReportWriter(doc, fonts);

    w.newPage();
    w.title('Informe tipográfico y técnico', `${theme.name} · generado el ${new Date().toLocaleString('es-ES')} · Atelier Modular`);

    // 1. Documento
    w.h2('1. Documento');
    w.kv('Modo', mode);
    if (zine) {
        w.kv('Hoja de impresión', `A4 apaisado, ${ZINE_SHEET_MM.w} × ${ZINE_SHEET_MM.h} mm: 4 columnas × 2 filas de páginas A7 (74,25 × 105 mm)`);
        w.kv('Imposición (fila superior boca abajo)', ZINE_IMPOSITION.slice().sort((a, b) => a.row - b.row || a.col - b.col).map(c => `${c.page}${c.rot ? '↓' : ''}`.replace('↓', '*')).join(' · ') + '   (* = girada 180°)');
        w.kv('Corte', 'Un solo corte por la línea central horizontal, entre las columnas 2 y 3; el reverso es un cartel A4 apaisado');
    } else {
        const first = sheets[0].size;
        w.kv('Formato de papel', `${fmt.label}`);
        w.kv('Tamaño de diseño', `${first.w} × ${first.h} pt (1 pt de diseño = 1 pt tipográfico; ${fmt.wMm} × ${fmt.hMm} mm)`);
        w.kv('Hojas', isMag ? `${state.magazine.count} páginas en pliegos enfrentados` : (isSoc ? `${state.social.count} placas sociales (${fmt.pxW || first.w * 2}×${fmt.pxH || first.h * 2} px)` : (state.viewMode === 'spread' ? '2 (izquierda y derecha)' : '1')));
    }
    w.kv('Papel', `${tone.name} · fondo ${tone.bg.toUpperCase()} · texto ${tone.fg.toUpperCase()}`);
    w.kv('Tinta de acento', `${state.accentName} · ${String(state.accentColor).toUpperCase()}`);
    w.kv('Tratamiento de fotos', { normal: 'Original', bw: 'Blanco y negro', duotone: 'Duotono con la tinta de acento' }[state.imageFilter] || state.imageFilter);
    w.kv('Temática', theme.name);
    if (pdfOptions) {
        w.kv('Exportación', `${pdfOptions.color === 'cmyk' ? 'CMYK (conversión directa, sin perfil ICC)' : 'RGB'} · sangrado ${pdfOptions.bleedMm} mm · marcas de corte ${pdfOptions.marks ? 'sí' : 'no'}`);
    }

    // 2. Retícula
    w.h2('2. Retícula');
    w.kv('Familia', `${family.name}`);
    w.para(family.desc, 8, muted_());
    w.kv('Matriz', `${state.cols} columnas × ${state.rows} filas`);
    w.kv('Canal', `${fmtPt(getGridGap())} pt (${fmtMm(getGridGap())} mm)`);
    const rows2 = sheets.slice(0, 3).map(s => [
        s.title,
        `${fmtPt(s.insets.top)} / ${fmtPt(s.insets.right)} / ${fmtPt(s.insets.bottom)} / ${fmtPt(s.insets.left)} pt`,
        `${fmtMm(s.insets.top)} / ${fmtMm(s.insets.right)} / ${fmtMm(s.insets.bottom)} / ${fmtMm(s.insets.left)} mm`,
        s.template + (s.mirror ? ' (espejada)' : '') + (typeof s.axis === 'number' ? ` · eje ${s.axis}°` : '')
    ]);
    w.h3('Márgenes (arriba / derecha / abajo / izquierda) y plantilla');
    w.table(['Hoja', 'Márgenes (pt)', 'Márgenes (mm)', 'Plantilla'], rows2, [2, 3.2, 3.2, 3.6]);
    const g0 = sheets[0].grid;
    w.kv('Ancho de columnas', g0.cols.map(c => `${fmtPt(c)} pt`).join(' · '));
    w.kv('Alto de filas', g0.rows.map(c => `${fmtPt(c)} pt`).join(' · '));
    if (state.gridFamily === 'vandegraaf') w.kv('Canon', 'Hoja en 9 × 9 novenas; márgenes 1/9 interior y superior, 2/9 exterior e inferior; caja de texto de 6/9 × 6/9');
    if (state.gridFamily === 'asymmetric_column') w.kv('Marginalia', 'Tres columnas de lectura y una columna de servicio de 0,85 fr');
    if (isBrockmann()) {
        const bg = brockmannGrid();
        w.kv('Retícula derivada de la tipografía', `campo de ${bg.linesPerField} líneas (${fmtPt(bg.fieldH)} pt) · canal de 1 línea (${fmtPt(bg.gap)} pt) · ${state.cols * state.rows} campos`);
        if (!zineActive() && !(typeof socialActive === 'function' && socialActive())) {
            sheets.forEach(sh => {
                const ev = evaluateBrockmannPage(sh.pageKey);
                w.kv('Composición' + (sheets.length > 1 ? ' · ' + sh.title : ''), ev.score + '/100 — ' + ev.criteria.map(c => `${c.label} ${Math.round(c.value * 100)}`).join(' · '));
            });
        }
        w.kv('Escala de cuerpos (cerrada)', BROCKMANN_SCALE.join(' · ') + ' pt');
        const bodyNode = document.querySelector('#a4-sheet [data-fit-role="body-copy"]');
        if (bodyNode) { const bcs = getComputedStyle(bodyNode); const n = parseInt(bcs.columnCount, 10) || 1; const cw = (bodyNode.clientWidth - (n - 1) * (parseFloat(bcs.columnGap) || 0)) / n; w.kv('Medida del texto principal', `~${lineMeasureChars(cw, parseFloat(bcs.fontSize))} caracteres por línea con ${fmtPt(parseFloat(bcs.fontSize))} pt (cómodo: 45–75)`); }
    }
    if (state.gridFamily === 'brutalist') w.kv('Sangre modular', 'Sin márgenes exteriores y canal fijo de 2 pt');
    if (state.gridFamily === 'collage') w.kv('Collage Zine', 'Recortes con bordes rasgados, sombras y cinta adhesiva de acento');
    if (state.gridFamily === 'streetwear') w.kv('Streetwear Urbano', 'Carril tipográfico vertical de 0,52 fr y folios numerados en gran formato');
    if (state.gridFamily === 'riot') w.kv('Swiss-Punk Riot', 'Bloques directos de acento, marcos en tinta y registro técnico (+)');

    // 3. Ritmo vertical y tipografía
    w.h2('3. Ritmo vertical y tipografía');
    w.kv('Línea base', `${state.baselineStep} pt${state.showBaselineSubgrid ? ` (submalla de ${state.baselineStep / 2} pt)` : ' (sin submalla)'} · asentamiento a la línea base ${state.snapToBaseline ? 'activo' : 'libre'}`);
    w.kv('Interlineado de cuerpo', `${fmtPt(state.leading, 2)}× sobre el cuerpo base de ${fmtPt(getBodyFontBase())} pt`);
    w.kv('Estilo tipográfico', `${fontPairLabel(state.fontPair)} (${state.fontPair})`);
    const dcRes = typeof activeDropCapResolution === 'function' ? activeDropCapResolution() : { effective: state.dropCap ? '2line' : 'none' };
    const dcDesc = (typeof DROP_CAP_LABELS !== 'undefined' && DROP_CAP_LABELS[dcRes.effective]) ? DROP_CAP_LABELS[dcRes.effective] : (state.dropCap ? 'sí' : 'no');
    w.kv('Ajustes de texto', `track ${fmtPt(state.tracking * 1000, 0)}/1000 em · espacio entre palabras ${fmtPt(state.wordSpacing * 1000, 0)}/1000 em · alineación ${(typeof ALIGN_LABELS !== 'undefined' && ALIGN_LABELS[state.bodyAlign]) || state.bodyAlign} · silabeo ${state.hyphens ? 'sí (RAE, mín. 2 letras)' : 'no'} · equilibrado ${state.balance ? 'sí' : 'no'} · arranque ${dcDesc}${state.dropCapStyle === 'auto' ? ' (auto)' : ''}`);

    // fuentes realmente usadas
    const used = new Map();
    sheets.forEach(s => s.modules.forEach(m => m.styles.forEach(st => {
        const id = `${st.faceId || st.family}|${st.weight}|${st.style}`;
        if (!used.has(id)) used.set(id, { st, roles: new Set(), sizes: new Set() });
        const u = used.get(id);
        u.roles.add(st.role);
        u.sizes.add(fmtPt(st.size));
    })));
    w.h3('Tipografías usadas (tal como salen en el PDF)');
    w.table(['Familia', 'Peso / estilo', 'Fuente incrustada', 'Usos', 'Cuerpos (pt)'],
        [...used.values()].map(({ st, roles, sizes }) => [st.family, `${st.weight} ${st.style === 'italic' ? 'cursiva' : 'redonda'}`, st.faceId ? `@fontsource ${st.faceId}` : 'Helvetica (sustituta)', [...roles].join(', '), [...sizes].sort((a, b) => parseFloat(a) - parseFloat(b)).join(' · ')]),
        [2.4, 2, 2.6, 3, 2.4]);

    // 4. Módulos
    w.h2('4. Módulos y estilos por hoja');
    sheets.forEach(s => {
        w.h3(`${s.title} · plantilla ${s.template}`);
        const rows = [];
        s.modules.forEach(m => {
            const pos = m.slot ? `c ${m.slot.c}-${m.slot.c + m.slot.cs - 1} · f ${m.slot.r}-${m.slot.r + m.slot.rs - 1}` : '—';
            const dims = `${fmtMm(m.w)} × ${fmtMm(m.h)} mm`;
            if (!m.styles.length) { rows.push([m.tag, pos, dims + (m.tilt ? ` · ${m.tilt}°` : ''), m.key.endsWith('Img') ? 'imagen' : '—', '', '']); return; }
            m.styles.forEach((st, i) => rows.push([
                i === 0 ? m.tag + (m.own.length ? ' *' : '') + (m.locked ? ' (bloq.)' : '') : '', i === 0 ? pos : '', i === 0 ? dims + (m.tilt ? ` · ${m.tilt}°` : '') : '',
                `${st.role}: ${st.family} ${st.weight}${st.style === 'italic' ? ' it.' : ''}`,
                `${fmtPt(st.size)} / ${fmtPt(st.lineHeight)} pt`, `${st.color} ${describeTextStyle(st)}`.trim()
            ]));
        });
        w.table(['Módulo', 'Posición', 'Tamaño', 'Estilo', 'Cuerpo / interl.', 'Color y detalles'], rows, [2.1, 1.9, 2, 3.4, 1.7, 2.6], 7);
    });

    // Ajustes propios por bloque (lo que se ha cambiado a mano respecto al documento)
    const ownRows = sheets.flatMap(s => s.modules.filter(m => m.own.length).map(m => [(sheets.length > 1 ? s.title + ' · ' : '') + m.tag, m.own.join(' · ')]));
    w.h3('Ajustes propios de bloque (distintos del documento)');
    if (ownRows.length) w.table(['Bloque', 'Ajustes'], ownRows, [3, 9]);
    else w.para('Ningún bloque tiene ajustes propios: todos siguen los valores del documento.', 8.5, muted_());

    // 5. Imágenes
    w.h2('5. Imágenes');
    const photoRows = sheets.flatMap(s => s.photos.map(p => [
        (sheets.length > 1 ? s.title + ' · ' : '') + p.tag, `${p.px[0]} × ${p.px[1]} px`, `${fmtMm(p.w)} × ${fmtMm(p.h)} mm`,
        `${Math.round(p.ppi)} ppp${p.ppi < 150 ? ' (baja para imprenta)' : ''}`,
        p.bank ? `${p.bank.title} — ${p.bank.author} (${p.bank.license})` : 'Foto propia'
    ]));
    if (photoRows.length) w.table(['Módulo', 'Resolución', 'Caja', 'Resolución efectiva', 'Origen'], photoRows, [2.6, 1.8, 1.8, 2.2, 4.2]);
    else w.para('No hay imágenes en las hojas visibles.', 8.5, muted_());
    w.para('La resolución efectiva es la de la foto sobre la caja ya recortada (ajuste «cubrir»). Para imprenta se recomiendan 250–300 ppp.', 7.5, muted_());

    // 6. Calidad
    w.h2('6. Calidad tipográfica medida');
    const totals = sheets.reduce((acc, s) => {
        const t = s.quality.totals;
        if (t) { ['lines', 'orphansWidows', 'rivers', 'ladders', 'overflow', 'baselineOff', 'baselineTotal'].forEach(k => { acc[k] = (acc[k] || 0) + (t[k] || 0); }); }
        return acc;
    }, {});
    w.kv('Líneas medidas', String(totals.lines || 0));
    w.kv('Huérfanas / viudas / palabras sueltas', String(totals.orphansWidows || 0));
    w.kv('Ríos', String(totals.rivers || 0));
    w.kv('Escaleras de guiones', String(totals.ladders || 0));
    w.kv('Textos cortados', String(totals.overflow || 0));
    w.kv('Líneas fuera de la línea base', `${totals.baselineOff || 0} de ${totals.baselineTotal || 0}`);
    const issues = sheets.flatMap(s => s.quality.issues);
    if (issues.length) { w.h3('Detalle'); issues.forEach(i => w.para('• ' + i, 8)); }
    else w.para('Sin problemas detectados en el texto medido.', 8.5, muted_());

    // 7. Créditos
    const credits = [];
    sheets.forEach(s => s.photos.forEach(p => { if (p.bank && !credits.includes(p.bank)) credits.push(p.bank); }));
    if (credits.length) {
        w.h2('7. Créditos de imágenes');
        credits.forEach(c => w.para(`${c.title} — ${c.author} (${c.license}). ${c.source}`, 7.5));
    }

    w.footers('Atelier Modular · informe tipográfico');
    return { bytes: await doc.save({ useObjectStreams: false }), pages: w.pages.length };
}

function muted_() {
    return PDFLib.rgb(0.42, 0.42, 0.46);
}
