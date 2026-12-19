// Capa libre Overprint: sellos técnicos, códigos de barras Code-39, QR dinámico, cintas, rasgados y pegatinas.

const overprintUi = { selectedId: null, selectedPage: 'right', magnet: true };
const QR_DATAURL_CACHE = new Map();

function qrDataUrlFor(text, fgHex = '#111111') {
    const key = `${text}|${fgHex}`;
    if (QR_DATAURL_CACHE.has(key)) return QR_DATAURL_CACHE.get(key);
    const { size, modules } = generateQrMatrix(text);
    const quiet = 2;
    const cell = 6;
    const px = (size + quiet * 2) * cell;
    const canvas = document.createElement('canvas');
    canvas.width = px;
    canvas.height = px;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, px, px);
    ctx.fillStyle = fgHex;
    for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
            if (modules[r][c]) ctx.fillRect((c + quiet) * cell, (r + quiet) * cell, cell, cell);
        }
    }
    const url = canvas.toDataURL('image/png');
    if (QR_DATAURL_CACHE.size > 40) QR_DATAURL_CACHE.delete(QR_DATAURL_CACHE.keys().next().value);
    QR_DATAURL_CACHE.set(key, url);
    return url;
}

function getPageOverprints(page = 'right') {
    const data = pageData(page);
    if (!data) return [];
    if (!Array.isArray(data.overprints)) data.overprints = [];
    return data.overprints;
}

function activeOverprintItem() {
    if (!overprintUi.selectedId) return null;
    const list = getPageOverprints(overprintUi.selectedPage || 'right');
    return list.find(it => it.id === overprintUi.selectedId) || null;
}

function clearOverprintSelection() {
    if (!overprintUi.selectedId) return;
    overprintUi.selectedId = null;
    renderOverprintLayer('right');
    renderOverprintLayer('left');
    syncOverprintUI();
}

function selectOverprint(id, page = 'right') {
    overprintUi.selectedId = id;
    overprintUi.selectedPage = page;
    renderOverprintLayer('right');
    renderOverprintLayer('left');
    syncOverprintUI();
}

function addOverprint(kind = 'serial', opts = {}, page = 'right') {
    const list = getPageOverprints(page);
    if (list.length >= MAX_OVERPRINTS) {
        showToast(`Máximo ${MAX_OVERPRINTS} pegatinas o sellos por página`);
        return null;
    }
    const count = list.length;
    const item = createOverprintItem(kind, Object.assign({
        x: 24 + ((count * 17) % 52),
        y: 22 + ((count * 19) % 56),
        color: (kind === 'sticker' || kind === 'arrow' || kind === 'marker') ? (state.accentColor || '#e11d48') : null
    }, opts));
    list.push(item);
    overprintUi.selectedId = item.id;
    overprintUi.selectedPage = page;
    renderOverprintLayer(page);
    syncOverprintUI();
    saveStateToLocalStorage();
    showToast(`Añadido: ${OVERPRINT_KINDS[item.kind].label}`);
    return item;
}

function updateSelectedOverprint(patch) {
    const item = activeOverprintItem();
    if (!item) return;
    Object.assign(item, patch);
    renderOverprintLayer(overprintUi.selectedPage);
    syncOverprintInspector();
    saveStateToLocalStorage();
}

function duplicateSelectedOverprint() {
    const item = activeOverprintItem();
    if (!item) return null;
    return addOverprint(item.kind, {
        x: Math.min(92, item.x + 6),
        y: Math.min(92, item.y + 6),
        scale: item.scale,
        rot: item.rot,
        text: item.text,
        url: item.url,
        color: item.color,
        opacity: item.opacity,
        iconId: item.iconId,
        customSvg: item.customSvg ? Object.assign({}, item.customSvg) : undefined
    }, overprintUi.selectedPage);
}

function deleteSelectedOverprint() {
    const item = activeOverprintItem();
    if (!item) return;
    const list = getPageOverprints(overprintUi.selectedPage);
    const idx = list.findIndex(it => it.id === item.id);
    if (idx >= 0) list.splice(idx, 1);
    overprintUi.selectedId = null;
    renderOverprintLayer(overprintUi.selectedPage);
    syncOverprintUI();
    saveStateToLocalStorage();
    showToast('Elemento Overprint eliminado');
}

function clearOverprints(page = 'right') {
    const list = getPageOverprints(page);
    if (!list.length) return;
    list.length = 0;
    if (overprintUi.selectedPage === page) overprintUi.selectedId = null;
    renderOverprintLayer(page);
    syncOverprintUI();
    saveStateToLocalStorage();
    showToast('Capa Overprint vaciada');
}

function toggleOverprintMagnet(on) {
    overprintUi.magnet = typeof on === 'boolean' ? on : !overprintUi.magnet;
    const chk = document.getElementById('chk-overprint-magnet');
    if (chk) chk.checked = overprintUi.magnet;
}

function collectSheetModuleCorners(page = 'right') {
    const sheet = pageEl(page, 'sheet');
    if (!sheet) return [];
    const sr = sheet.getBoundingClientRect();
    const k = view.scale ? (1 / view.scale) : 1;
    return Array.from(sheet.querySelectorAll('.module-cell')).map(el => {
        const r = el.getBoundingClientRect();
        return {
            key: el.dataset.module || 'mod',
            left: (r.left - sr.left) * k,
            top: (r.top - sr.top) * k,
            width: r.width * k,
            height: r.height * k
        };
    });
}

function moveOverprintTo(id, page, xPct, yPct, { snap = overprintUi.magnet } = {}) {
    const list = getPageOverprints(page);
    const item = list.find(it => it.id === id);
    if (!item) return { snapped: false };
    const { w, h } = getSheetDesignSize();
    let xPt = (Math.max(4, Math.min(96, xPct)) / 100) * w;
    let yPt = (Math.max(4, Math.min(96, yPct)) / 100) * h;
    let snapped = false;
    if (snap) {
        const res = snapOverprintToCorners(xPt, yPt, collectSheetModuleCorners(page), 16);
        if (res.snapped) { xPt = res.x; yPt = res.y; snapped = true; }
    }
    item.x = Math.round(Math.max(3, Math.min(97, (xPt / w) * 100)) * 10) / 10;
    item.y = Math.round(Math.max(3, Math.min(97, (yPt / h) * 100)) * 10) / 10;
    renderOverprintLayer(page);
    saveStateToLocalStorage();
    return { snapped, x: item.x, y: item.y };
}

function overprintVisualHtml(item) {
    const sc = item.scale || 1;
    const tone = typeof paperTone === 'function' ? paperTone() : { bg: '#ffffff', fg: '#111111' };
    const ink = item.color || tone.fg || '#111111';
    const accent = item.color || state.accentColor || '#f59e0b';
    const f = (px) => (px * sc).toFixed(1) + 'px';
    const txt = escapeHtml(item.text || '');

    if (item.kind === 'qr') {
        const qrSrc = qrDataUrlFor(item.url || item.text || 'https://atelier.studio', '#111111');
        const boxPx = Math.round(52 * sc);
        return `<div class="bg-white border border-black flex flex-col items-center" style="padding:${f(3)};gap:${f(2)};">` +
            `<img src="${qrSrc}" alt="QR" class="overprint-qr-img block" style="width:${boxPx}px;height:${boxPx}px;image-rendering:pixelated;" />` +
            `<span class="font-mono font-bold uppercase text-black leading-none text-center" style="font-size:${f(5.5)};max-width:${boxPx}px;overflow:hidden;white-space:nowrap;">${txt || 'ESCANEA'}</span>` +
        `</div>`;
    }

    if (item.kind === 'barcode') {
        const bars = encodeCode39Bars(item.text || 'ATELIER-2026');
        const unit = Math.max(0.8, 0.95 * sc);
        const hBar = Math.round(20 * sc);
        const barsHtml = bars.map(b => `<span style="display:inline-block;width:${(b.width * unit).toFixed(2)}px;height:${hBar}px;background-color:${b.dark ? '#111111' : 'transparent'};"></span>`).join('');
        return `<div class="bg-white border border-black flex flex-col items-center" style="padding:${f(3)} ${f(5)};">` +
            `<div class="flex items-stretch">${barsHtml}</div>` +
            `<span class="font-mono text-black leading-none tracking-widest" style="font-size:${f(6)};margin-top:${f(2)};">${txt || 'ATELIER-2026'}</span>` +
        `</div>`;
    }

    if (item.kind === 'serial') {
        return `<div class="font-mono font-bold uppercase tracking-wider leading-none" style="border:1.5px solid ${ink};color:${ink};background-color:${tone.bg};padding:${f(3.5)} ${f(6)};font-size:${f(7.5)};">${txt || 'N.º 0042 / ARCHIVO'}</div>`;
    }

    if (item.kind === 'target') {
        const sz = Math.round(28 * sc);
        return `<div class="relative flex items-center justify-center" style="width:${sz}px;height:${sz}px;">` +
            `<div style="position:absolute;inset:0;border-radius:9999px;border:1.2px solid ${ink};"></div>` +
            `<div style="position:absolute;inset:${f(6)};border-radius:9999px;border:1.2px solid ${accent};"></div>` +
            `<div style="position:absolute;left:0;right:0;top:50%;height:1px;background-color:${ink};"></div>` +
            `<div style="position:absolute;top:0;bottom:0;left:50%;width:1px;background-color:${ink};"></div>` +
        `</div>`;
    }

    if (item.kind === 'arrow') {
        return `<div class="font-sans font-black uppercase tracking-tight leading-none" style="color:${accent};font-size:${f(14)};border-bottom:2.5px solid ${accent};padding:${f(1)} ${f(3)};">${txt || 'SIGUE →'}</div>`;
    }

    if (item.kind === 'tape') {
        return `<div style="width:${f(56)};height:${f(14)};background-color:${accent};opacity:0.55;border-left:1px dashed ${ink};border-right:1px dashed ${ink};"></div>`;
    }

    if (item.kind === 'scrap') {
        return `<div class="font-mono font-bold uppercase leading-tight" style="background-color:#f4efe4;color:#141416;border:1px solid rgba(20,20,22,0.4);padding:${f(4)} ${f(8)};font-size:${f(8)};box-shadow:1px 2px 0 rgba(0,0,0,0.22);">${txt || 'MANIFIESTO PUNKS'}</div>`;
    }

    if (item.kind === 'marker') {
        return `<div class="font-sans font-extrabold italic uppercase leading-none" style="color:${accent};border-bottom:3px solid ${accent};padding:${f(2)} ${f(5)};font-size:${f(11.5)};">${txt || 'REVISIÓN 01!'}</div>`;
    }

    if (item.kind === 'svg') {
        const sz = Math.round(44 * sc);
        const src = item.customSvg || item.iconId || 'ed-star';
        const snippet = typeof renderSvgIconSnippet === 'function'
            ? renderSvgIconSnippet(src, { x: 0, y: 0, size: sz, color: ink })
            : '';
        return `<div class="flex flex-col items-center justify-center" style="width:${sz}px;height:${sz}px;">${snippet}` +
            (txt ? `<span class="font-mono font-bold uppercase leading-none text-center" style="color:${ink};font-size:${f(6)};margin-top:${f(2)};">${txt}</span>` : '') +
        `</div>`;
    }

    // sticker
    const dia = Math.round(52 * sc);
    return `<div class="rounded-full flex items-center justify-center text-center font-mono font-black uppercase leading-tight" style="width:${dia}px;height:${dia}px;background-color:${accent};color:#111111;border:1.5px solid #111111;font-size:${f(7.2)};padding:${f(4)};">${txt || 'RIOT / PRINT'}</div>`;
}

function renderOverprintLayer(page = 'right') {
    const hostId = page === 'left' ? 'overprint-layer-left' : 'overprint-layer-right';
    const host = document.getElementById(hostId);
    if (!host) return;
    const list = getPageOverprints(page);
    if (!list.length) {
        host.innerHTML = '';
        return;
    }

    host.innerHTML = list.map(item => {
        const sel = overprintUi.selectedId === item.id && overprintUi.selectedPage === page;
        const controls = `<div class="overprint-controls">` +
            `<button type="button" onclick="event.stopPropagation(); duplicateSelectedOverprint()" title="Duplicar" class="px-1 py-0.5 rounded bg-zinc-900 border border-zinc-700 text-[8px] font-mono text-zinc-200 hover:border-amber-400">Dup</button>` +
            `<button type="button" onclick="event.stopPropagation(); deleteSelectedOverprint()" title="Eliminar" class="px-1 py-0.5 rounded bg-zinc-900 border border-zinc-700 text-[8px] font-mono text-rose-400 hover:border-rose-400">✕</button>` +
            `</div>`;
        return `<div class="overprint-item${sel ? ' is-selected' : ''}" data-overprint-id="${escapeHtml(item.id)}" data-overprint-page="${page}" style="left:${item.x}%;top:${item.y}%;rotate:${item.rot}deg;opacity:${item.opacity};">` +
            controls +
            overprintVisualHtml(item) +
        `</div>`;
    }).join('');

    host.querySelectorAll('.overprint-item').forEach(el => {
        el.addEventListener('pointerdown', (e) => {
            if (e.target.closest('button')) return;
            e.preventDefault();
            e.stopPropagation();
            const id = el.dataset.overprintId;
            const pg = el.dataset.overprintPage || 'right';
            selectOverprint(id, pg);
            const sheet = pageEl(pg, 'sheet');
            if (!sheet) return;
            const sr = sheet.getBoundingClientRect();
            const item = getPageOverprints(pg).find(it => it.id === id);
            if (!item) return;
            const corners = collectSheetModuleCorners(pg);
            const { w, h } = getSheetDesignSize();
            const startClientX = e.clientX;
            const startClientY = e.clientY;
            const startX = item.x;
            const startY = item.y;

            const onMove = (ev) => {
                const dxPct = ((ev.clientX - startClientX) / Math.max(1, sr.width)) * 100;
                const dyPct = ((ev.clientY - startClientY) / Math.max(1, sr.height)) * 100;
                let nxPt = (Math.max(4, Math.min(96, startX + dxPct)) / 100) * w;
                let nyPt = (Math.max(4, Math.min(96, startY + dyPct)) / 100) * h;
                if (overprintUi.magnet) {
                    const snap = snapOverprintToCorners(nxPt, nyPt, corners, 16);
                    if (snap.snapped) { nxPt = snap.x; nyPt = snap.y; }
                }
                item.x = Math.round(Math.max(3, Math.min(97, (nxPt / w) * 100)) * 10) / 10;
                item.y = Math.round(Math.max(3, Math.min(97, (nyPt / h) * 100)) * 10) / 10;
                el.style.left = `${item.x}%`;
                el.style.top = `${item.y}%`;
            };
            const onUp = () => {
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onUp);
                syncOverprintInspector();
                saveStateToLocalStorage();
            };
            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', onUp);
        });
    });
}

function syncOverprintInspector() {
    const box = document.getElementById('overprint-inspector');
    if (!box) return;
    const item = activeOverprintItem();
    if (!item) {
        box.classList.add('hidden');
        box.innerHTML = '';
        return;
    }
    box.classList.remove('hidden');
    const urlRow = item.kind === 'qr'
        ? `<label class="block space-y-0.5"><span class="text-zinc-400">Enlace real del QR</span><input type="url" value="${escapeHtml(item.url || '')}" oninput="updateSelectedOverprint({ url: this.value })" class="w-full bg-zinc-950 border border-bordercol rounded px-2 py-1 text-zinc-100 text-[10.5px] outline-none"></label>`
        : (item.kind === 'svg'
            ? `<button type="button" onclick="openSvgLibrary({ kind: 'overprint', itemId: '${escapeHtml(item.id)}' })" class="w-full py-1 px-2 rounded border border-cyan-500/40 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-200 text-[10px] font-mono"><i class="fa-solid fa-icons mr-1"></i>Cambiar pictograma / SVG</button>`
            : '');
    box.innerHTML =
        `<div class="flex items-center justify-between"><span class="font-bold text-cyan-300 uppercase">${escapeHtml(OVERPRINT_KINDS[item.kind].label)}</span>` +
        `<div class="flex items-center gap-1"><button type="button" onclick="duplicateSelectedOverprint()" class="px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[9.5px]">Duplicar</button><button type="button" onclick="deleteSelectedOverprint()" class="px-1.5 py-0.5 rounded bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 text-[9.5px]">Eliminar</button></div></div>` +
        `<label class="block space-y-0.5"><span class="text-zinc-400">Texto / Código</span><input type="text" value="${escapeHtml(item.text || '')}" oninput="updateSelectedOverprint({ text: this.value })" class="w-full bg-zinc-950 border border-bordercol rounded px-2 py-1 text-zinc-100 text-[10.5px] outline-none"></label>` +
        urlRow +
        `<div class="grid grid-cols-2 gap-2">` +
            `<label class="space-y-0.5"><div class="flex justify-between text-zinc-400"><span>Escala</span><span class="font-mono text-amber-400">${item.scale.toFixed(1)}×</span></div><input type="range" min="0.5" max="2.2" step="0.1" value="${item.scale}" oninput="updateSelectedOverprint({ scale: parseFloat(this.value) })" class="w-full accent-cyan-400 h-1 bg-zinc-800 rounded cursor-pointer"></label>` +
            `<label class="space-y-0.5"><div class="flex justify-between text-zinc-400"><span>Rotación</span><span class="font-mono text-amber-400">${Math.round(item.rot)}°</span></div><input type="range" min="-45" max="45" step="1" value="${item.rot}" oninput="updateSelectedOverprint({ rot: parseFloat(this.value) })" class="w-full accent-cyan-400 h-1 bg-zinc-800 rounded cursor-pointer"></label>` +
        `</div>` +
        `<div class="flex items-center justify-between gap-2">` +
            `<label class="flex items-center gap-1.5"><span class="text-zinc-400">Color</span><input type="color" value="${escapeHtml(item.color || state.accentColor || '#f59e0b')}" oninput="updateSelectedOverprint({ color: this.value })" class="w-6 h-5 rounded border-0 bg-transparent cursor-pointer"></label>` +
            `<label class="flex-1 flex items-center gap-1.5"><span class="text-zinc-400">Opacidad</span><input type="range" min="0.2" max="1" step="0.05" value="${item.opacity}" oninput="updateSelectedOverprint({ opacity: parseFloat(this.value) })" class="flex-1 accent-cyan-400 h-1 bg-zinc-800 rounded cursor-pointer"></label>` +
        `</div>`;
}

function syncOverprintUI() {
    const pal = document.getElementById('overprint-palette');
    const countEl = document.getElementById('overprint-count');
    const list = getPageOverprints('right');
    if (countEl) countEl.textContent = String(list.length);
    if (pal && !pal.children.length) {
        pal.innerHTML = OVERPRINT_KIND_IDS.map(id =>
            `<button type="button" onclick="addOverprint('${id}')" data-overprint-add="${id}" class="py-1.5 px-1.5 rounded bg-zinc-950 hover:border-cyan-400 border border-bordercol text-zinc-200 text-[9.5px] font-medium truncate">${escapeHtml(OVERPRINT_KINDS[id].label)}</button>`
        ).join('');
    }
    const chk = document.getElementById('chk-overprint-magnet');
    if (chk) chk.checked = overprintUi.magnet;
    syncOverprintInspector();
}
