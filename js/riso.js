// Simulador de Risografía en vivo (2–3 tintas con desfase de tambor X/Y y PDF de placas separadas).

const RISO_PREVIEW_CACHE = new Map();
let risoRenderSeq = 0;

function activeRisoBakeConfig() {
    if (!state.riso || !state.riso.enabled) return null;
    const tone = typeof paperTone === 'function' ? paperTone() : { bg: '#ffffff' };
    return {
        enabled: true,
        inks: Array.isArray(state.riso.inks) ? state.riso.inks.slice() : ['fluo_pink', 'federal_blue'],
        offsetXMm: state.riso.offsetXMm || 0,
        offsetYMm: state.riso.offsetYMm || 0,
        opacity: state.riso.opacity !== undefined ? state.riso.opacity : 0.88,
        grain: state.riso.grain !== false,
        paperRgb: hexToRgbArray(tone.bg)
    };
}

function toggleRisoMode() {
    if (!state.riso) state.riso = defaultRisoState();
    state.riso.enabled = !state.riso.enabled;
    syncRisoUI();
    renderA4Page();
    saveStateToLocalStorage();
    showToast(state.riso.enabled ? `Risografía ACTIVA (${state.riso.inks.length} tintas)` : 'Risografía desactivada');
}

function setRisoPreset(presetId) {
    const preset = RISO_PRESETS.find(p => p.id === presetId);
    if (!preset) return;
    if (!state.riso) state.riso = defaultRisoState();
    state.riso.inks = preset.inks.slice();
    state.riso.enabled = true;
    syncRisoUI();
    renderA4Page();
    saveStateToLocalStorage();
    showToast(`Riso: ${preset.name}`);
}

function setRisoInk(slot, inkId) {
    if (!RISO_INKS[inkId]) return;
    if (!state.riso) state.riso = defaultRisoState();
    const next = state.riso.inks.slice();
    next[slot] = inkId;
    state.riso.inks = next;
    state.riso.enabled = true;
    syncRisoUI();
    renderA4Page();
    saveStateToLocalStorage();
}

function toggleRisoThirdInk() {
    if (!state.riso) state.riso = defaultRisoState();
    if (state.riso.inks.length >= 3) {
        state.riso.inks = state.riso.inks.slice(0, 2);
    } else {
        const extra = RISO_INK_IDS.find(id => !state.riso.inks.includes(id)) || 'sunflower';
        state.riso.inks = state.riso.inks.concat([extra]);
    }
    state.riso.enabled = true;
    syncRisoUI();
    renderA4Page();
    saveStateToLocalStorage();
}

function setRisoOffset(axis, mm) {
    if (!state.riso) state.riso = defaultRisoState();
    const v = Math.round(Math.max(-3, Math.min(3, parseFloat(mm) || 0)) * 10) / 10;
    if (axis === 'x') state.riso.offsetXMm = v;
    else state.riso.offsetYMm = v;
    syncRisoLabels();
    if (state.riso.enabled) renderA4Page();
    saveStateToLocalStorage();
}

function setRisoOpacity(val) {
    if (!state.riso) state.riso = defaultRisoState();
    state.riso.opacity = Math.round(Math.max(0.35, Math.min(1, parseFloat(val) || 0.88)) * 100) / 100;
    syncRisoLabels();
    if (state.riso.enabled) renderA4Page();
    saveStateToLocalStorage();
}

function toggleRisoGrain() {
    if (!state.riso) state.riso = defaultRisoState();
    state.riso.grain = !state.riso.grain;
    syncRisoUI();
    if (state.riso.enabled) renderA4Page();
    saveStateToLocalStorage();
}

function syncRisoLabels() {
    const r = state.riso || defaultRisoState();
    const lx = document.getElementById('lbl-riso-dx');
    const ly = document.getElementById('lbl-riso-dy');
    const lo = document.getElementById('lbl-riso-op');
    if (lx) lx.textContent = `${r.offsetXMm > 0 ? '+' : ''}${r.offsetXMm.toFixed(1)} mm`;
    if (ly) ly.textContent = `${r.offsetYMm > 0 ? '+' : ''}${r.offsetYMm.toFixed(1)} mm`;
    if (lo) lo.textContent = `${Math.round(r.opacity * 100)}%`;
}

function syncRisoUI() {
    const r = state.riso || defaultRisoState();
    document.body.classList.toggle('riso-active', !!r.enabled);
    const btn = document.getElementById('btn-riso-toggle');
    if (btn) {
        btn.textContent = r.enabled ? `ON · ${r.inks.length}T` : 'OFF';
        btn.className = r.enabled
            ? 'px-2 py-0.5 rounded border border-pink-500 bg-pink-500/20 text-pink-300 font-mono text-[10px] font-bold'
            : 'px-2 py-0.5 rounded border border-zinc-700 bg-zinc-900 text-zinc-400 font-mono text-[10px]';
    }
    const host = document.getElementById('riso-controls');
    if (!host) return;

    const inkSelect = (slot, curId) => {
        const opts = RISO_INK_IDS.map(id => `<option value="${id}" ${curId === id ? 'selected' : ''}>${escapeHtml(RISO_INKS[id].name)}</option>`).join('');
        const col = RISO_INKS[curId] ? RISO_INKS[curId].hex : '#FF48B0';
        return `<div class="flex items-center gap-1.5">` +
            `<span class="w-3.5 h-3.5 rounded-full border border-white/25 shrink-0" style="background-color:${col}"></span>` +
            `<select onchange="setRisoInk(${slot}, this.value)" class="flex-1 min-w-0 bg-zinc-950 border border-bordercol rounded px-1.5 py-1 text-[10px] text-zinc-200 outline-none">${opts}</select>` +
        `</div>`;
    };

    const presetChips = RISO_PRESETS.slice(0, 4).map(p =>
        `<button type="button" onclick="setRisoPreset('${p.id}')" class="px-1.5 py-1 rounded bg-zinc-950 hover:border-pink-500 border border-bordercol text-[9.5px] text-zinc-300 flex items-center gap-1 truncate">` +
        p.inks.map(id => `<span class="w-2 h-2 rounded-full shrink-0" style="background-color:${RISO_INKS[id].hex}"></span>`).join('') +
        `<span class="truncate">${escapeHtml(p.name.split(' ')[0] + ' + ' + p.name.split(' ')[2])}</span></button>`
    ).join('');

    host.innerHTML =
        `<div class="grid grid-cols-2 gap-1">${presetChips}</div>` +
        `<div class="space-y-1.5">` +
            inkSelect(0, r.inks[0]) +
            inkSelect(1, r.inks[1]) +
            (r.inks[2] ? inkSelect(2, r.inks[2]) : '') +
        `</div>` +
        `<div class="grid grid-cols-2 gap-2 pt-1">` +
            `<label class="space-y-0.5"><div class="flex justify-between text-[9.5px] text-zinc-400"><span>Descalce X</span><span id="lbl-riso-dx" class="font-mono text-pink-300">${r.offsetXMm > 0 ? '+' : ''}${r.offsetXMm.toFixed(1)} mm</span></div><input type="range" min="-2.5" max="2.5" step="0.1" value="${r.offsetXMm}" oninput="setRisoOffset('x', this.value)" class="w-full accent-pink-500 h-1 bg-zinc-800 rounded cursor-pointer"></label>` +
            `<label class="space-y-0.5"><div class="flex justify-between text-[9.5px] text-zinc-400"><span>Descalce Y</span><span id="lbl-riso-dy" class="font-mono text-pink-300">${r.offsetYMm > 0 ? '+' : ''}${r.offsetYMm.toFixed(1)} mm</span></div><input type="range" min="-2.5" max="2.5" step="0.1" value="${r.offsetYMm}" oninput="setRisoOffset('y', this.value)" class="w-full accent-pink-500 h-1 bg-zinc-800 rounded cursor-pointer"></label>` +
        `</div>` +
        `<label class="block space-y-0.5"><div class="flex justify-between text-[9.5px] text-zinc-400"><span>Sobreimpresión (Multiply)</span><span id="lbl-riso-op" class="font-mono text-pink-300">${Math.round(r.opacity * 100)}%</span></div><input type="range" min="0.4" max="1" step="0.02" value="${r.opacity}" oninput="setRisoOpacity(this.value)" class="w-full accent-pink-500 h-1 bg-zinc-800 rounded cursor-pointer"></label>` +
        `<div class="grid grid-cols-3 gap-1 pt-0.5">` +
            `<button type="button" onclick="toggleRisoThirdInk()" class="py-1 px-1.5 rounded border border-bordercol bg-zinc-950 hover:border-pink-500 text-zinc-300 text-[9.5px]">${r.inks.length >= 3 ? '− 3ª Tinta' : '+ 3ª Tinta'}</button>` +
            `<button type="button" onclick="toggleRisoGrain()" class="py-1 px-1.5 rounded border ${r.grain ? 'border-pink-500/50 bg-pink-500/15 text-pink-300' : 'border-bordercol bg-zinc-950 text-zinc-400'} text-[9.5px]">Grano Riso</button>` +
            `<button type="button" onclick="exportRisoPlatesPDF()" class="py-1 px-1.5 rounded border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 font-bold text-[9.5px]" title="Exportar placas separadas por tinta en PDF">Placas PDF</button>` +
        `</div>`;
}

/** Genera vista previa real Riso sobre cada marco de fotografía de la hoja activa. */
function applyRisoToSheet(page = 'right') {
    const cfg = activeRisoBakeConfig();
    const sheet = pageEl(page, 'sheet');
    if (!sheet) return;
    const frames = Array.from(sheet.querySelectorAll('.img-frame'));

    if (!cfg) {
        frames.forEach(f => {
            const ov = f.querySelector('.riso-sim-overlay');
            if (ov) ov.remove();
        });
        return;
    }

    const token = ++risoRenderSeq;
    const keySuffix = `${cfg.inks.join(',')}|${cfg.offsetXMm}|${cfg.offsetYMm}|${cfg.opacity}|${cfg.grain}|${cfg.paperRgb.join(',')}`;

    frames.forEach(frame => {
        const img = frame.querySelector('img:not(.riso-sim-overlay)');
        if (!img || !img.getAttribute('src')) return;
        const src = img.currentSrc || img.getAttribute('src');
        const cacheKey = `${src.slice(0, 64)}:${src.length}:${frame.clientWidth}x${frame.clientHeight}:${keySuffix}`;

        let overlay = frame.querySelector('.riso-sim-overlay');
        const cached = RISO_PREVIEW_CACHE.get(cacheKey);
        if (cached) {
            if (!overlay) {
                overlay = document.createElement('img');
                overlay.className = 'riso-sim-overlay';
                overlay.alt = '';
                frame.appendChild(overlay);
            }
            overlay.src = cached;
            return;
        }

        const fw = Math.max(40, Math.min(360, frame.clientWidth || 240));
        const fh = Math.max(40, Math.min(360, frame.clientHeight || 180));
        loadImageElement(src).then(source => {
            if (!state.riso || !state.riso.enabled || token < risoRenderSeq - 8) return;
            const canvas = document.createElement('canvas');
            canvas.width = fw;
            canvas.height = fh;
            const ctx = canvas.getContext('2d');
            const fx = img.dataset && img.dataset.focalX !== undefined ? parseFloat(img.dataset.focalX) : 0.5;
            const fy = img.dataset && img.dataset.focalY !== undefined ? parseFloat(img.dataset.focalY) : 0.5;
            const zoom = img.dataset && img.dataset.zoom !== undefined ? parseFloat(img.dataset.zoom) : 1;
            const { sx, sy, sw, sh } = coverRect(source.naturalWidth, source.naturalHeight, fw, fh, fx, fy, zoom);
            ctx.drawImage(source, sx, sy, sw, sh, 0, 0, fw, fh);

            const data = ctx.getImageData(0, 0, fw, fh);
            const scaleRatio = fw / Math.max(1, frame.clientWidth || fw);
            const composed = composeRisoOverprint(data.data, fw, fh, cfg.inks, {
                offsetXPx: Math.round(cfg.offsetXMm * 2.8346 * scaleRatio),
                offsetYPx: Math.round(cfg.offsetYMm * 2.8346 * scaleRatio),
                opacity: cfg.opacity,
                grain: cfg.grain,
                paperRgb: cfg.paperRgb
            });
            data.data.set(composed);
            ctx.putImageData(data, 0, 0);
            const url = canvas.toDataURL('image/png');
            if (RISO_PREVIEW_CACHE.size > 32) {
                const firstKey = RISO_PREVIEW_CACHE.keys().next().value;
                RISO_PREVIEW_CACHE.delete(firstKey);
            }
            RISO_PREVIEW_CACHE.set(cacheKey, url);
            if (!frame.isConnected) return;
            let ov = frame.querySelector('.riso-sim-overlay');
            if (!ov) {
                ov = document.createElement('img');
                ov.className = 'riso-sim-overlay';
                ov.alt = '';
                frame.appendChild(ov);
            }
            ov.src = url;
        }).catch(() => {});
    });
}

/** Genera un PDF multipágina con 1 placa separada en escala de grises pura por cada tinta Riso activa. */
async function buildRisoPlatesPdfBytes(opts = {}) {
    if (!pdfLibsAvailable()) throw new Error('Librerías PDF no disponibles');
    const { PDFDocument, rgb } = PDFLib;
    const doc = await PDFDocument.create();
    doc.registerFontkit(fontkit);

    const cfg = state.riso || defaultRisoState();
    const inks = cfg.inks.length ? cfg.inks : ['fluo_pink', 'federal_blue'];
    const size = getSheetDesignSize();
    const fmt = PAPER_FORMATS[state.paperFormat] || PAPER_FORMATS.a4;
    const isSpreadDoc = state.viewMode === 'spread' && !zineActive() && !(typeof socialActive === 'function' && socialActive());
    const trimPt = { w: mmToPt(isSpreadDoc ? fmt.wMm * 2 : fmt.wMm), h: mmToPt(fmt.hMm) };
    const bleedMm = Number.isFinite(opts.bleedMm) ? opts.bleedMm : 3;
    const layout = bleedLayout(trimPt.w, trimPt.h, mmToPt(bleedMm), true);

    const { canvas: srcCanvas, failedImages } = await captureStageCanvas(1.6, { skipRiso: true });
    const srcCtx = srcCanvas.getContext('2d');
    const pw = srcCanvas.width;
    const ph = srcCanvas.height;
    const srcData = srcCtx.getImageData(0, 0, pw, ph).data;

    const fontBold = await doc.embedFont(PDFLib.StandardFonts.HelveticaBold);
    const fontReg = await doc.embedFont(PDFLib.StandardFonts.Helvetica);

    for (let ch = 0; ch < inks.length; ch++) {
        const ink = RISO_INKS[inks[ch]] || RISO_INKS.fluo_pink;
        const platePixels = buildRisoGrayscalePlate(srcData, pw, ph, inks, ch);
        const plateCanvas = document.createElement('canvas');
        plateCanvas.width = pw;
        plateCanvas.height = ph;
        const pctx = plateCanvas.getContext('2d');
        const imgData = pctx.createImageData(pw, ph);
        imgData.data.set(platePixels);
        pctx.putImageData(imgData, 0, 0);

        const pngBytes = dataUrlToBytes(plateCanvas.toDataURL('image/png'));
        const embedded = await doc.embedPng(pngBytes);

        const page = doc.addPage([layout.pageW, layout.pageH]);
        page.setMediaBox(...layout.mediaBox);
        page.setCropBox(...layout.mediaBox);
        page.setBleedBox(...layout.bleedBox);
        page.setTrimBox(...layout.trimBox);

        page.drawImage(embedded, {
            x: layout.offset.x,
            y: layout.offset.y,
            width: trimPt.w,
            height: trimPt.h
        });

        for (const [x1, y1, x2, y2] of layout.markLines) {
            page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: 0.35, color: rgb(0, 0, 0) });
        }

        const label = toWinAnsi(`PLACA RISO ${ch + 1}/${inks.length} · ${ink.name.toUpperCase()} (${ink.hex}) · TRAMA ${ink.angle}° · DESCALCE X ${cfg.offsetXMm} / Y ${cfg.offsetYMm} mm`);
        page.drawText(label, {
            x: layout.offset.x,
            y: Math.max(4, layout.offset.y - 12),
            size: 6.5,
            font: fontBold,
            color: rgb(0, 0, 0)
        });
        page.drawText(toWinAnsi(`${fmt.wMm} × ${fmt.hMm} mm · SEPARACIÓN EN ESCALA DE GRISES PARA TAMBOR`), {
            x: layout.offset.x,
            y: layout.pageH - Math.max(10, layout.margin * 0.5),
            size: 5.5,
            font: fontReg,
            color: rgb(0.25, 0.25, 0.25)
        });
    }

    doc.setTitle(`Atelier Modular — Placas Risografía (${inks.map(id => RISO_INKS[id].name).join(' + ')})`);
    return { bytes: await doc.save({ useObjectStreams: false }), ctx: { failedImages, warnings: new Set() }, pages: inks.length, size, layout, options: opts };
}

async function exportRisoPlatesPDF() {
    if (!pdfLibsAvailable()) {
        showToast('Librerías PDF no disponibles');
        return null;
    }
    showToast('Separando placas risográficas por tinta…');
    try {
        const res = await buildRisoPlatesPdfBytes({ bleedMm: 3, marks: true, color: 'rgb' });
        downloadBlob(new Blob([res.bytes], { type: 'application/pdf' }), `atelier-riso-placas-${Date.now()}.pdf`);
        showToast(`PDF generado: ${res.pages} placas separadas listas para tambor Riso`);
        return res;
    } catch (err) {
        console.error('Error generando placas Riso:', err);
        showToast('Error al generar placas Riso');
        return null;
    }
}
