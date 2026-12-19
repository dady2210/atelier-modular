// Revisión previa a exportar: al abrir el diálogo de PDF avisa de lo que conviene mirar antes de mandar la pieza.
//   · textos cortados (no caben en su caja)
//   · fotos con menos de 150 ppp efectivos sobre su caja
//   · módulos que se salen de la caja de contenido (los inclinados, sobre todo) o de la propia hoja
// Cada aviso tiene un enlace que lleva al módulo (cambia a esa página y lo resalta).

const EXPORT_MIN_PPI = 150;
const EXPORT_EDGE_TOLERANCE = 0.75; // pt de diseño
let exportChecks = { issues: [], running: false, token: 0 };

/** Avisos de la hoja que está dibujada ahora (pageKey: 'left' | 'right'). panel: índice del panel del fanzine o null. */
function checkSheetForExport(pageKey, pageLabel, panel, qualityReportOpt = null) {
    const issues = [];
    const sheet = pageEl(pageKey, 'sheet');
    if (!sheet) return issues;
    const k = 1 / view.scale;
    const sheetRect = sheet.getBoundingClientRect();
    const size = getSheetDesignSize();
    const insets = getContentInsets(pageKey);
    const data = pageData(pageKey);
    const add = (kind, key, text, extra = {}) => issues.push(Object.assign({ kind, key, pageKey, panel, pageLabel, text }, extra));

    // Texto cortado (el informe de calidad ya lo mide línea a línea)
    (qualityReportOpt || measureQuality([pageKey])).blocks.filter(b => b.page === pageKey && b.overflow).forEach(b => {
        add('corte', b.key, `${b.tag}: el texto no cabe y queda cortado`);
    });

    Array.from(sheet.querySelectorAll('.module-cell')).forEach(cell => {
        const key = cell.getAttribute('data-mod-key');
        const tag = moduleTag(key, pageKey);

        // Fotos con poca resolución
        const img = cell.querySelector('img');
        if (img && img.naturalWidth) {
            const wrap = img.parentElement.getBoundingClientRect();
            const boxW = wrap.width * k, boxH = wrap.height * k;
            const zoom = (data.modules[key] && data.modules[key].crop && data.modules[key].crop.zoom) || 1;
            const cover = Math.max(boxW / img.naturalWidth, boxH / img.naturalHeight) * zoom; // pt de hoja por píxel de foto
            const ppi = cover ? 72 / cover : 0;
            if (ppi && ppi < EXPORT_MIN_PPI) add('ppp', key, `${tag}: foto de ${Math.round(ppi)} ppp (se recomiendan ${EXPORT_MIN_PPI} o más)`, { ppi: Math.round(ppi) });
        }

        // Fuera de la caja de contenido / de la hoja (con el giro aplicado: caja envolvente real)
        const r = cell.getBoundingClientRect();
        const box = { l: (r.left - sheetRect.left) * k, t: (r.top - sheetRect.top) * k, r: (r.right - sheetRect.left) * k, b: (r.bottom - sheetRect.top) * k };
        const content = { l: insets.left, t: insets.top, r: size.w - insets.right, b: size.h - insets.bottom };
        const over = {
            izquierda: content.l - box.l, arriba: content.t - box.t, derecha: box.r - content.r, abajo: box.b - content.b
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

/** Revisa toda la pieza: la hoja o el pliego visibles o, en el fanzine, las 9 hojas. */
async function collectExportChecks() {
    if (typeof magazineActive === 'function' && magazineActive()) {
        const all = [];
        const count = state.magazine.count;
        await magazineWithSpreads(async () => {
            for (let i = 0; i < count; i++) {
                const side = magazineGotoPage(i);
                const role = magazinePageRole(i, count);
                const lbl = `Pág. ${i + 1}${role === 'cover' ? ' (Portada)' : (role === 'back' ? ' (Contraportada)' : '')}`;
                all.push(...checkSheetForExport(side, lbl, null).map(it => Object.assign(it, { magPage: i })));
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
                all.push(...checkSheetForExport('right', `Placa ${i + 1}`, null).map(it => Object.assign(it, { socSlide: i })));
            }
        });
        return all;
    }
    if (!zineActive()) {
        const q = measureQuality();
        return activePages().flatMap(page => checkSheetForExport(page, activePages().length > 1 ? (page === 'left' ? 'Hoja izquierda' : 'Hoja derecha') : 'Hoja', null, q));
    }
    const all = [];
    await zineWithPanels(async () => {
        for (let i = 0; i <= ZINE_PAGE_COUNT; i++) {
            zineGoto(i);
            all.push(...checkSheetForExport('right', zinePanelLabel(i), i));
        }
    });
    return all;
}

const EXPORT_CHECK_LABELS = {
    corte: ['Texto cortado', 'text-red-400'],
    ppp: ['Fotos de baja resolución', 'text-amber-400'],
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
