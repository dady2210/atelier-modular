// Revisión previa a exportar: al abrir el diálogo de PDF avisa de lo que conviene mirar antes de mandar la pieza.
//   · textos cortados (no caben en su caja)
//   · fotos con menos de 150 ppp efectivos sobre su caja
//   · módulos que se salen de la caja de contenido (los inclinados, sobre todo) o de la propia hoja
// Cada aviso tiene un enlace que lleva al módulo (cambia a esa página y lo resalta).

const EXPORT_MIN_PPI = 150;
const EXPORT_PRINT_PPI = 300;
const EXPORT_EDGE_TOLERANCE = 0.75; // pt de diseño
let exportChecks = { issues: [], running: false, token: 0 };

function effectiveBackgroundColor(el, sheet) {
    let cur = el;
    const layers = [];
    while (cur && cur.nodeType === 1) {
        const bg = parseCssColor(getComputedStyle(cur).backgroundColor);
        if (bg.a > 0) layers.push(bg);
        if (cur === sheet || bg.a >= 0.99) break;
        cur = cur.parentElement;
    }
    const base = parseCssColor((typeof paperTone === 'function' ? paperTone().bg : '#ffffff') || '#ffffff');
    let out = { r: base.r, g: base.g, b: base.b, a: 1 };
    for (let i = layers.length - 1; i >= 0; i--) {
        out = compositeRgbaOver(layers[i], out);
    }
    return out;
}

/** Avisos de la hoja que está dibujada ahora (pageKey: 'left' | 'right'). panel: índice del panel del fanzine o null. */
function checkSheetForExport(pageKey, pageLabel, panel, qualityReportOpt = null, opts = {}) {
    const issues = [];
    const sheet = pageEl(pageKey, 'sheet');
    if (!sheet) return issues;
    const k = 1 / view.scale;
    const sheetRect = sheet.getBoundingClientRect();
    const size = getSheetDesignSize();
    const insets = getContentInsets(pageKey);
    const data = pageData(pageKey);
    const printMode = !!opts.printMode;
    const seenFontsWarned = new Set();
    const add = (kind, key, text, extra = {}) => issues.push(Object.assign({ kind, key, pageKey, panel, pageLabel, text }, extra));

    // Texto cortado (el informe de calidad ya lo mide línea a línea)
    (qualityReportOpt || measureQuality([pageKey])).blocks.filter(b => b.page === pageKey && b.overflow).forEach(b => {
        add('corte', b.key, `${b.tag}: el texto no cabe y queda cortado`);
    });

    // Desbordes residuales en infografías
    if (typeof infographicActive === 'function' && infographicActive() && typeof measureInfographicOverflow === 'function') {
        const infogOver = measureInfographicOverflow();
        infogOver.forEach(name => {
            if (!issues.some(i => i.kind === 'corte' && i.text.includes(name))) {
                add('corte', 'chartPrimary', `${name}: contenido infográfico ajustado al límite`);
            }
        });
    }

    const offline = typeof isFontOfflineMode === 'function'
        ? isFontOfflineMode()
        : (typeof navigator !== 'undefined' && navigator.onLine === false);

    Array.from(sheet.querySelectorAll('.module-cell')).forEach(cell => {
        const key = cell.getAttribute('data-mod-key');
        const tag = moduleTag(key, pageKey);
        const mod = data.modules[key];

        // Fotos con poca resolución (150 ppp crítico siempre; 300 ppp cuando "Pieza para imprenta" está activa)
        const img = cell.querySelector('img');
        if (img && img.naturalWidth) {
            const wrap = img.parentElement.getBoundingClientRect();
            const boxW = wrap.width * k, boxH = wrap.height * k;
            const zoom = (mod && mod.crop && mod.crop.zoom) || 1;
            const cover = Math.max(boxW / img.naturalWidth, boxH / img.naturalHeight) * zoom; // pt de hoja por píxel de foto
            const ppi = cover ? 72 / cover : 0;
            if (ppi && ppi < EXPORT_MIN_PPI) {
                add('ppp', key, `${tag}: foto de ${Math.round(ppi)} ppp (se recomiendan ${EXPORT_MIN_PPI} o más)`, { ppi: Math.round(ppi) });
            } else if (printMode && ppi && ppi < EXPORT_PRINT_PPI) {
                add('ppp-imprenta', key, `${tag}: foto de ${Math.round(ppi)} ppp (para imprenta offset se recomiendan ${EXPORT_PRINT_PPI} ppp)`, { ppi: Math.round(ppi) });
            }
        }

        // Contraste WCAG 2.2 en textos reales visibles
        if (typeof contrastRatioRgb === 'function' && typeof wcagMinRatio === 'function') {
            const textNodes = cell.querySelectorAll('[data-fit-role="headline"], [data-fit-role="body-copy"], [data-fit-role="deck-copy"], [data-fit-role="quote-copy"], [data-fit-role="colophon-copy"], .ed-masthead-pub, .street-vertical-pub, .ed-editable-field[data-field-fg], .ed-editable-field[data-field-bg]');
            const warnedModContrast = new Set();
            textNodes.forEach(el => {
                if (el.getAttribute('data-fit-role') === 'deck-kicker' && !el.hasAttribute('data-field-fg') && !(mod && mod.style && (mod.style.fg || mod.style.bg))) return;
                if (!el.textContent || !el.textContent.trim()) return;
                const cs = getComputedStyle(el);
                if (cs.display === 'none' || cs.visibility === 'hidden') return;
                const fg = parseCssColor(cs.color);
                const bg = effectiveBackgroundColor(el, sheet);
                const effFg = fg.a < 0.99 ? compositeRgbaOver(fg, bg) : fg;
                const ratio = contrastRatioRgb(effFg, bg);
                const fsPt = (parseFloat(cs.fontSize) || 10) * k;
                const fw = parseInt(cs.fontWeight, 10) || (cs.fontWeight === 'bold' ? 700 : 400);
                const minRatio = wcagMinRatio(fsPt, fw);
                if (ratio + 0.05 < minRatio && !warnedModContrast.has(key)) {
                    warnedModContrast.add(key);
                    const fld = el.getAttribute('data-field');
                    const rTxt = ratio.toFixed(1).replace('.', ',');
                    const mTxt = minRatio.toFixed(1).replace('.', ',');
                    const hex = (c) => '#' + [c.r, c.g, c.b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
                    add('contraste', key, `${tag}${fld && fld !== 'text' ? ' (' + fld + ')' : ''}: contraste bajo ${rTxt}:1 (mín. ${mTxt}:1 WCAG AA)`, { ratio: Number(ratio.toFixed(2)), minRatio: minRatio, field: fld || null, fgHex: hex(effFg), bgHex: hex(bg) });
                }
            });
        }

        // Auditoría de tipografías para incrustación PDF
        if (typeof pickFontFace === 'function') {
            const fNodes = cell.querySelectorAll('[data-fit-role="headline"], [data-fit-role="body-copy"], [data-fit-role="deck-copy"], [data-fit-role="quote-copy"], [data-fit-role="colophon-copy"], .ed-masthead-pub, .street-vertical-pub, .ed-editable-field');
            fNodes.forEach(el => {
                if (!el.textContent || !el.textContent.trim()) return;
                const cs = getComputedStyle(el);
                const firstFam = String(cs.fontFamily || '').split(',')[0].replace(/["']/g, '').trim();
                const fk = firstFam.toLowerCase();
                if (!firstFam || seenFontsWarned.has(fk)) return;
                const hasCustom = typeof customPdfFonts !== 'undefined' && customPdfFonts.has(fk);
                const hasLocal = typeof fontsNetState !== 'undefined' && fontsNetState.localFontHandles && fontsNetState.localFontHandles.has(fk);
                const face = pickFontFace(cs.fontFamily, cs.fontWeight, cs.fontStyle);
                const cat = typeof findCatalogFont === 'function' ? findCatalogFont(firstFam) : null;
                if (hasCustom || hasLocal) return;
                if (face && !offline) return;
                if (cat && cat.source === 'google' && !offline) return;
                if (face && offline) {
                    const url = fontFileUrl(face);
                    if (typeof fontBytesCache !== 'undefined' && fontBytesCache.has(url)) return;
                    seenFontsWarned.add(fk);
                    add('fuentes', key, `${tag}: «${firstFam}» sin conexión usará respaldo estándar en PDF (o sube .TTF/.OTF)`);
                    return;
                }
                if (cat && cat.source === 'system') {
                    seenFontsWarned.add(fk);
                    add('fuentes', key, `${tag}: fuente de sistema «${firstFam}» no se incrustará salvo que subas su .TTF/.OTF o uses «Detectar fuentes»`);
                    return;
                }
                if (offline && cat && cat.source === 'google') {
                    seenFontsWarned.add(fk);
                    add('fuentes', key, `${tag}: Google Font «${firstFam}» en modo offline usará respaldo estándar en PDF`);
                }
            });
        }

        // Fuera de la caja de contenido / de la hoja (con el giro aplicado: caja envolvente real)
        const r = cell.getBoundingClientRect();
        const box = { l: (r.left - sheetRect.left) * k, t: (r.top - sheetRect.top) * k, r: (r.right - sheetRect.left) * k, b: (r.bottom - sheetRect.top) * k };
        const content = { l: insets.left, t: insets.top, r: size.w - insets.right, b: size.h - insets.bottom };
        // Lo que el usuario (o una composición a sangre) hizo sobresalir a propósito hacia el borde de la hoja no es un error.
        const ov = (mod && mod.overhang) || {};
        const over = {
            izquierda: content.l - box.l - (ov.l || 0), arriba: content.t - box.t - (ov.t || 0), derecha: box.r - content.r - (ov.r || 0), abajo: box.b - content.b - (ov.b || 0)
        };
        const worst = Object.entries(over).filter(([, v]) => v > EXPORT_EDGE_TOLERANCE).sort((a, b) => b[1] - a[1]);
        if (worst.length) {
            const outsideSheet = box.l < -EXPORT_EDGE_TOLERANCE || box.t < -EXPORT_EDGE_TOLERANCE || box.r > size.w + EXPORT_EDGE_TOLERANCE || box.b > size.h + EXPORT_EDGE_TOLERANCE;
            const [side, amount] = worst[0];
            const mm = (amount / PT_PER_MM).toFixed(1).replace('.', ',');
            add(outsideSheet ? 'fuera-hoja' : 'fuera-caja', key,
                outsideSheet ? `${tag}: se sale ${mm} mm de la hoja por ${side} (se recortará al cortar)` : `${tag}: se sale ${mm} mm de la caja de contenido por ${side}`,
                { amount });
        }
    });
    return issues;
}

/** Revisa toda la pieza: la hoja o el pliego visibles o, en el fanzine/revista/redes/infografía, todas sus páginas. */
async function collectExportChecks() {
    const printMode = !!document.getElementById('pdf-out-print')?.checked;
    const opts = { printMode };
    if (typeof magazineActive === 'function' && magazineActive()) {
        const all = [];
        const count = state.magazine.count;
        await magazineWithSpreads(async () => {
            for (let i = 0; i < count; i++) {
                const side = magazineGotoPage(i);
                const role = magazinePageRole(i, count);
                const lbl = `Pág. ${i + 1}${role === 'cover' ? ' (Portada)' : (role === 'back' ? ' (Contraportada)' : '')}`;
                all.push(...checkSheetForExport(side, lbl, null, null, opts).map(it => Object.assign(it, { magPage: i })));
            }
        });
        return all;
    }
    if (typeof socialActive === 'function' && socialActive()) {
        const all = [];
        const s = state.social;
        await socialWithSlides(async () => {
            for (let i = 0; i < s.count; i++) {
                socialGoto(i);
                all.push(...checkSheetForExport('right', `Placa ${i + 1}`, null, null, opts).map(it => Object.assign(it, { socSlide: i })));
            }
        });
        return all;
    }
    if (typeof infographicActive === 'function' && infographicActive() && state.infographic && state.infographic.count > 1) {
        const all = [];
        const prev = state.infographic.cur;
        try {
            for (let i = 0; i < state.infographic.count; i++) {
                infographicGoto(i);
                all.push(...checkSheetForExport('right', `Placa ${i + 1}`, null, null, opts).map(it => Object.assign(it, { infogSlide: i })));
            }
        } finally {
            infographicGoto(prev);
        }
        return all;
    }
    if (!zineActive()) {
        const q = measureQuality();
        return activePages().flatMap(page => checkSheetForExport(page, activePages().length > 1 ? (page === 'left' ? 'Hoja izquierda' : 'Hoja derecha') : 'Hoja', null, q, opts));
    }
    const all = [];
    await zineWithPanels(async () => {
        for (let i = 0; i <= ZINE_PAGE_COUNT; i++) {
            zineGoto(i);
            all.push(...checkSheetForExport('right', zinePanelLabel(i), i, null, opts));
        }
    });
    return all;
}

const EXPORT_CHECK_LABELS = {
    corte: ['Texto cortado', 'text-red-400'],
    ppp: ['Fotos de baja resolución', 'text-amber-400'],
    'ppp-imprenta': ['Fotos bajo estándar imprenta (300 ppp)', 'text-yellow-300'],
    contraste: ['Contraste bajo (WCAG AA)', 'text-rose-400'],
    fuentes: ['Tipografías para PDF', 'text-cyan-400'],
    'fuera-hoja': ['Módulos fuera de la hoja', 'text-red-400'],
    'fuera-caja': ['Módulos fuera de la caja de contenido', 'text-amber-400']
};

function renderExportChecks() {
    const box = document.getElementById('pdf-precheck');
    if (!box) return;
    if (exportChecks.running) {
        box.innerHTML = '<div class="text-[11px] text-zinc-500 flex items-center gap-1.5"><i class="fa-solid fa-spinner fa-spin"></i> Revisando la pieza…</div>';
        return;
    }
    const issues = exportChecks.issues;
    if (!issues.length) {
        box.innerHTML = '<div class="text-[11px] text-emerald-400 flex items-center gap-1.5"><i class="fa-solid fa-check-double"></i> Revisión previa: sin textos cortados, fotos de baja resolución ni módulos fuera de la caja.</div>';
        return;
    }
    const groups = Object.keys(EXPORT_CHECK_LABELS).map(kind => {
        const items = issues.map((issue, index) => ({ issue, index })).filter(x => x.issue.kind === kind);
        if (!items.length) return '';
        const [label, tone] = EXPORT_CHECK_LABELS[kind];
        const rows = items.map(({ issue, index }) => `<li><button type="button" onclick="goToExportIssue(${index})" class="flex w-full gap-2 text-left text-[11px] text-zinc-300 hover:text-white" title="Ir al módulo"><span class="flex-1">${escapeHtml((issue.pageLabel !== 'Hoja' ? issue.pageLabel + ' · ' : '') + issue.text)}</span><span class="shrink-0 text-amber-400 underline decoration-dotted underline-offset-2">ir</span></button></li>`).join('');
        return `<div><div class="text-[10px] uppercase tracking-wider font-mono ${tone}">${label} (${items.length})</div><ul class="space-y-0.5 mt-0.5">${rows}</ul></div>`;
    }).join('');
    const canFix = issues.some(i => i.kind === 'corte');
    box.innerHTML = `<div class="rounded-xl border border-amber-500/30 bg-amber-500/5 p-2.5 space-y-2"><div class="flex items-center justify-between gap-2"><span class="text-[11px] font-semibold text-amber-300"><i class="fa-solid fa-triangle-exclamation"></i> Antes de exportar: ${issues.length} aviso${issues.length === 1 ? '' : 's'}</span>${canFix ? '<button type="button" onclick="fixCutTextBeforeExport()" class="px-2 py-1 rounded-md bg-amber-500 text-black text-[10.5px] font-bold" style="background-color: var(--ed-accent)">Acortar textos cortados</button>' : ''}</div>${groups}<p class="text-[10px] text-zinc-500">Puedes exportar igualmente: son avisos, no errores.</p></div>`;
}

async function runExportChecks() {
    const token = ++exportChecks.token;
    exportChecks.running = true;
    renderExportChecks();
    let issues = [];
    try {
        issues = await collectExportChecks();
    } catch (err) {
        console.warn('Revisión previa a exportar:', err);
    }
    if (token !== exportChecks.token) return; // llegó una revisión más reciente
    exportChecks = { issues, running: false, token };
    renderExportChecks();
}

/** Lleva al módulo del aviso: cierra el diálogo, cambia de página si hace falta y lo resalta. */
function goToExportIssue(index) {
    const issue = exportChecks.issues[index];
    if (!issue) return;
    closePdfDialog();
    if (issue.panel !== null && zineActive() && state.zine.cur !== issue.panel) zineSelect(issue.panel);
    else if (issue.socSlide !== undefined && typeof socialActive === 'function' && socialActive()) socialSelect(issue.socSlide);
    else if (issue.infogSlide !== undefined && typeof infographicActive === 'function' && infographicActive()) infographicSelect(issue.infogSlide);
    else if (issue.magPage !== undefined && typeof magazineActive === 'function' && magazineActive()) {
        const side = magazineGotoPage(issue.magPage);
        saveStateToLocalStorage();
        setTimeout(() => locateModule(issue.key, side), 120);
        return;
    }
    setTimeout(() => locateModule(issue.key, issue.pageKey), 120);
}

async function fixCutTextBeforeExport() {
    const box = document.getElementById('pdf-precheck');
    if (box) box.innerHTML = '<div class="text-[11px] text-zinc-500 flex items-center gap-1.5"><i class="fa-solid fa-spinner fa-spin"></i> Acortando textos…</div>';
    const count = await autoFixOverflowEverywhere();
    showToast(count ? `${count} texto${count === 1 ? '' : 's'} acortado${count === 1 ? '' : 's'} para que quepa${count === 1 ? '' : 'n'}` : 'No se pudo acortar más: revisa los textos a mano');
    runExportChecks();
}
