// Capa libre Overprint: sellos técnicos, códigos de barras Code-39, QR dinámico, cintas, rasgados y pegatinas.

const overprintUi = { selectedId: null, selectedPage: 'right', magnet: true };
const QR_DATAURL_CACHE = new Map();
// Tipos con caja (w, h en % de la hoja), tipos colocables en todo el lienzo y tamaños mínimos de cada caja.
const OVERPRINT_MIN_BOX = { image: [6, 6], rule: [2, 0.1], shape: [2, 0.5], band: [10, 2] };
const isBoxOverprint = (item) => !!item && !!OVERPRINT_MIN_BOX[item.kind];
const isFreeOverprint = (item) => !!item && (isBoxOverprint(item) || item.kind === 'folio');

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
    // Los deslizadores de una foto libre no reconstruyen el panel (perderían el arrastre).
    const liveOnly = (item.kind === 'image' && Object.keys(patch).every(k => FREE_PHOTO_LIVE_KEYS.includes(k)))
        || (isBoxOverprint(item) && item.kind !== 'image' && Object.keys(patch).every(k => ['w', 'h', 'x', 'y'].includes(k)));
    if (!liveOnly) syncOverprintInspector();
    saveStateToLocalStorage();
}

function duplicateSelectedOverprint() {
    const item = activeOverprintItem();
    if (!item) return null;
    const copy = {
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
    };
    if (isBoxOverprint(item)) {
        ['imgUrl', 'w', 'h', 'fit', 'cropX', 'cropY', 'cropZoom', 'radius', 'filter', 'layer', 'blend', 'shadow', 'border', 'shape', 'outline']
            .forEach(k => { copy[k] = item[k]; });
    }
    return addOverprint(item.kind, copy, overprintUi.selectedPage);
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
    const lo = isFreeOverprint(item) ? 0 : 3;
    const hi = isFreeOverprint(item) ? 100 : 97;
    let xPt = (Math.max(lo, Math.min(hi, xPct)) / 100) * w;
    let yPt = (Math.max(lo, Math.min(hi, yPct)) / 100) * h;
    let snapped = false;
    if (snap && !isFreeOverprint(item)) {
        const res = snapOverprintToCorners(xPt, yPt, collectSheetModuleCorners(page), 16);
        if (res.snapped) { xPt = res.x; yPt = res.y; snapped = true; }
    }
    item.x = Math.round(Math.max(lo, Math.min(hi, (xPt / w) * 100)) * 10) / 10;
    item.y = Math.round(Math.max(lo, Math.min(hi, (yPt / h) * 100)) * 10) / 10;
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

    if (item.kind === 'rule') {
        return `<div style="width:100%;height:100%;background-color:${item.color || ink};"></div>`;
    }

    if (item.kind === 'shape') {
        const c = item.color || accent;
        return `<div style="width:100%;height:100%;box-sizing:border-box;border-radius:${item.shape === 'circle' ? '50%' : '0'};${item.outline ? `border:2px solid ${c};background-color:transparent;` : `background-color:${c};`}"></div>`;
    }

    if (item.kind === 'band') {
        const c = item.color || accent;
        const rgb = typeof hexToRgbArray === 'function' ? hexToRgbArray(c) : [0, 0, 0];
        const fg = (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255 > 0.55 ? '#09090b' : '#fafafa';
        return `<div class="font-mono font-bold uppercase tracking-widest leading-none" style="width:100%;height:100%;box-sizing:border-box;background-color:${c};color:${fg};display:flex;align-items:center;padding:0 ${f(10)};font-size:${f(7.5)};overflow:hidden;white-space:nowrap;">${txt}</div>`;
    }

    if (item.kind === 'folio') {
        return `<div class="font-sans font-black leading-none tracking-tighter" style="color:${item.color || ink};font-size:${f(34)};">${txt || '01'}</div>`;
    }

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

/** Foto libre: capa con recorte, ajuste, filtro, mezcla, sombra y borde. Los data-* los lee el horneado de exportación. */
function overprintImageHtml(item, page = 'right') {
    const filt = item.filter && item.filter !== 'inherit' ? item.filter : (state.imageFilter || 'normal');
    const { w: sw, h: sh } = getSheetDesignSize();
    const boxW = (item.w / 100) * sw;
    const boxH = (item.h / 100) * sh;
    const rPx = Math.round(Math.min(boxW, boxH) * (item.radius || 0) / 100 * 10) / 10;
    const tone = typeof paperTone === 'function' ? paperTone() : { bg: '#ffffff', fg: '#111111' };
    const cropX = item.cropX !== undefined ? item.cropX : 50;
    const cropY = item.cropY !== undefined ? item.cropY : 50;
    const zoom = item.cropZoom || 1;
    const contain = item.fit === 'contain';
    const origin = contain ? '50% 50%' : `${cropX}% ${cropY}%`;
    const imgStyle = (contain ? 'object-fit:contain;' : `object-fit:cover;object-position:${cropX}% ${cropY}%;`)
        + (zoom > 1 ? `transform:scale(${zoom});transform-origin:${origin};` : '')
        + (filt === 'bw' ? 'filter:grayscale(1) contrast(1.08);' : '')
        + (filt === 'duotone' ? 'filter:grayscale(1) contrast(1.1);mix-blend-mode:multiply;' : '');
    const wrapStyle = [
        'width:100%;height:100%;overflow:hidden;position:relative;box-sizing:border-box;isolation:isolate;',
        `border-radius:${rPx}px;`,
        filt === 'duotone' ? `background-color:${state.accentColor || '#f59e0b'};` : '',
        item.shadow ? 'box-shadow:0 6px 18px rgba(0,0,0,0.28);' : '',
        item.border ? `border:1.5px solid ${tone.fg || '#111111'};` : ''
    ].join('');
    return `<div class="overprint-photo" style="${wrapStyle}">` +
        `<img src="${attrUrl(item.imgUrl)}" crossorigin="anonymous" alt="" draggable="false" class="block w-full h-full" ` +
        `data-focal-x="${cropX / 100}" data-focal-y="${cropY / 100}" data-zoom="${zoom}" data-fit="${contain ? 'contain' : 'cover'}" ` +
        `data-filter="${item.filter || 'inherit'}" data-radius="${item.radius || 0}" style="${imgStyle}" />` +
    `</div>`;
}

const OVERPRINT_RESIZE_HANDLES = ['nw', 'ne', 'sw', 'se'];

function overprintItemHtml(item, page) {
    const sel = overprintUi.selectedId === item.id && overprintUi.selectedPage === page;
    const isImg = item.kind === 'image';
    const isBox = isBoxOverprint(item);
    const controls = `<div class="overprint-controls">` +
        `<button type="button" onclick="event.stopPropagation(); duplicateSelectedOverprint()" title="Duplicar" class="px-1 py-0.5 rounded bg-zinc-900 border border-zinc-700 text-[8px] font-mono text-zinc-200 hover:border-amber-400">Dup</button>` +
        `<button type="button" onclick="event.stopPropagation(); deleteSelectedOverprint()" title="Eliminar" class="px-1 py-0.5 rounded bg-zinc-900 border border-zinc-700 text-[8px] font-mono text-rose-400 hover:border-rose-400">✕</button>` +
        `</div>`;
    const handles = isBox && sel
        ? OVERPRINT_RESIZE_HANDLES.map(c => `<span class="overprint-handle overprint-handle-${c}" data-resize="${c}"></span>`).join('')
        : '';
    const mix = isImg && item.blend && item.blend !== 'normal' ? `mix-blend-mode:${item.blend};` : '';
    const box = isBox ? `width:${item.w}%;height:${item.h}%;` : '';
    return `<div class="overprint-item${isImg ? ' overprint-image' : ''}${isBox && !isImg ? ' overprint-box' : ''}${sel ? ' is-selected' : ''}" data-overprint-id="${escapeHtml(item.id)}" data-overprint-page="${page}" style="left:${item.x}%;top:${item.y}%;${box}rotate:${item.rot}deg;opacity:${item.opacity};${mix}">` +
        controls +
        handles +
        (isImg ? overprintImageHtml(item, page) : overprintVisualHtml(item)) +
    `</div>`;
}

function attachOverprintInteractions(host) {
    host.querySelectorAll('.overprint-item').forEach(el => {
        el.addEventListener('pointerdown', (e) => {
            if (e.target.closest('button')) return;
            e.preventDefault();
            e.stopPropagation();
            const id = el.dataset.overprintId;
            const pg = el.dataset.overprintPage || 'right';
            const handle = e.target.closest('[data-resize]');
            const wasSelected = overprintUi.selectedId === id && overprintUi.selectedPage === pg;
            if (!wasSelected) selectOverprint(id, pg);
            const sheet = pageEl(pg, 'sheet');
            if (!sheet) return;
            const sr = sheet.getBoundingClientRect();
            const item = getPageOverprints(pg).find(it => it.id === id);
            if (!item) return;
            const isImg = isFreeOverprint(item);
            const startClientX = e.clientX;
            const startClientY = e.clientY;

            if (handle && isBoxOverprint(item)) {
                startOverprintResize(item, pg, handle.dataset.resize, startClientX, startClientY, sr, e.shiftKey);
                return;
            }

            const corners = isImg ? [] : collectSheetModuleCorners(pg);
            const { w, h } = getSheetDesignSize();
            const lo = isImg ? 0 : 4, hi = isImg ? 100 : 96;
            const startX = item.x;
            const startY = item.y;
            // Tras seleccionar se vuelve a pintar la capa: el elemento arrastrado es el nuevo del DOM.
            const live = () => host.ownerDocument.querySelector(`.overprint-item[data-overprint-id="${CSS.escape(id)}"][data-overprint-page="${pg}"]`) || el;

            const onMove = (ev) => {
                const dxPct = ((ev.clientX - startClientX) / Math.max(1, sr.width)) * 100;
                const dyPct = ((ev.clientY - startClientY) / Math.max(1, sr.height)) * 100;
                let nxPt = (Math.max(lo, Math.min(hi, startX + dxPct)) / 100) * w;
                let nyPt = (Math.max(lo, Math.min(hi, startY + dyPct)) / 100) * h;
                if (overprintUi.magnet && !isImg) {
                    const snap = snapOverprintToCorners(nxPt, nyPt, corners, 16);
                    if (snap.snapped) { nxPt = snap.x; nyPt = snap.y; }
                }
                item.x = Math.round(Math.max(isImg ? 0 : 3, Math.min(isImg ? 100 : 97, (nxPt / w) * 100)) * 10) / 10;
                item.y = Math.round(Math.max(isImg ? 0 : 3, Math.min(isImg ? 100 : 97, (nyPt / h) * 100)) * 10) / 10;
                const t = live();
                t.style.left = `${item.x}%`;
                t.style.top = `${item.y}%`;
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

/** Redimensiona una foto libre desde una esquina: la esquina opuesta queda fija (Mayús = proporción). */
function startOverprintResize(item, page, corner, startClientX, startClientY, sheetRect, keepRatio) {
    const startW = item.w, startH = item.h, startX = item.x, startY = item.y;
    const left0 = startX - startW / 2, right0 = startX + startW / 2;
    const top0 = startY - startH / 2, bottom0 = startY + startH / 2;
    const ratio = (startW * sheetRect.width) / Math.max(1, startH * sheetRect.height);
    const onMove = (ev) => {
        const dx = ((ev.clientX - startClientX) / Math.max(1, sheetRect.width)) * 100;
        const dy = ((ev.clientY - startClientY) / Math.max(1, sheetRect.height)) * 100;
        let left = left0, right = right0, top = top0, bottom = bottom0;
        const [minW, minH] = OVERPRINT_MIN_BOX[item.kind] || [6, 6];
        if (corner.includes('w')) left = Math.min(right0 - minW, left0 + dx); else right = Math.max(left0 + minW, right0 + dx);
        if (corner.includes('n')) top = Math.min(bottom0 - minH, top0 + dy); else bottom = Math.max(top0 + minH, bottom0 + dy);
        let nw = right - left, nh = bottom - top;
        if (keepRatio || ev.shiftKey) {
            nh = (nw * sheetRect.width / ratio) / sheetRect.height;
            if (corner.includes('n')) top = bottom - nh; else bottom = top + nh;
        }
        nw = Math.max(minW, Math.min(100, nw));
        nh = Math.max(minH, Math.min(100, nh));
        item.w = Math.round(nw * 10) / 10;
        item.h = Math.round(nh * 10) / 10;
        item.x = Math.round((corner.includes('w') ? right - nw / 2 : left + nw / 2) * 10) / 10;
        item.y = Math.round((corner.includes('n') ? bottom - nh / 2 : top + nh / 2) * 10) / 10;
        renderOverprintLayer(page);
    };
    const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        syncOverprintInspector();
        saveStateToLocalStorage();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
}

function renderOverprintLayer(page = 'right') {
    const suffix = page === 'left' ? 'left' : 'right';
    const host = document.getElementById('overprint-layer-' + suffix);
    const back = document.getElementById('overprint-back-' + suffix);
    if (!host) return;
    const list = getPageOverprints(page);
    const isBack = (it) => isBoxOverprint(it) && it.layer === 'back';
    host.innerHTML = list.filter(it => !isBack(it)).map(it => overprintItemHtml(it, page)).join('');
    if (back) back.innerHTML = list.filter(isBack).map(it => overprintItemHtml(it, page)).join('');
    attachOverprintInteractions(host);
    if (back) attachOverprintInteractions(back);
    if (typeof syncFreePhotoList === 'function') syncFreePhotoList();
    // Las fotos libres detrás del texto también pueden pedir escudo: se recalcula sin re-renderizar la página.
    if (typeof applyGeometricShields === 'function' && applyGeometricShields(page) && typeof fitAllTextModules === 'function') fitAllTextModules();
}

function syncOverprintInspector() {
    const box = document.getElementById('overprint-inspector');
    if (!box) return;
    const item = activeOverprintItem();
    syncFreePhotoInspector(item && item.kind === 'image' ? item : null);
    if (item && item.kind === 'image') {
        box.classList.add('hidden');
        box.innerHTML = '';
        return;
    }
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
        (isBoxOverprint(item) ? overprintBoxRowsHtml(item) : '') +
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
        pal.innerHTML = OVERPRINT_KIND_IDS.filter(id => id !== 'image').map(id =>
            `<button type="button" onclick="addOverprint('${id}')" data-overprint-add="${id}" class="py-1.5 px-1.5 rounded bg-zinc-950 hover:border-cyan-400 border border-bordercol text-zinc-200 text-[9.5px] font-medium truncate">${escapeHtml(OVERPRINT_KINDS[id].label)}</button>`
        ).join('');
    }
    const chk = document.getElementById('chk-overprint-magnet');
    if (chk) chk.checked = overprintUi.magnet;
    syncOverprintInspector();
}

// ---- Fotos libres: capas de imagen arrastrables y editables sobre (o bajo) la maqueta ------------------------
const FREE_PHOTO_MAX_DIM = 1600;
let freePhotoUploadPage = 'right';

function pageForSheetElement(el) {
    return el && el.closest && el.closest('#spread-left-page') ? 'left' : 'right';
}

/** Tamaño por defecto de una foto nueva: 40 % del ancho de la hoja, conservando la proporción (máx. 70 % del alto). */
function defaultFreePhotoSize(naturalW, naturalH) {
    const { w: sw, h: sh } = getSheetDesignSize();
    let wPct = 40;
    let hPct = (wPct * sw / Math.max(1, naturalW / Math.max(1, naturalH))) / sh;
    if (hPct > 70) { hPct = 70; wPct = (hPct * sh * (naturalW / Math.max(1, naturalH))) / sw; }
    return { w: Math.round(Math.max(6, Math.min(100, wPct)) * 10) / 10, h: Math.round(Math.max(6, Math.min(100, hPct)) * 10) / 10 };
}

async function addFreePhoto(url, opts = {}, page = 'right') {
    if (!isSafeImageUrl(url)) { showToast('Imagen no válida'); return null; }
    let nat = { w: 4, h: 3 };
    try {
        const im = await loadImageElement(url);
        nat = { w: im.naturalWidth || 4, h: im.naturalHeight || 3 };
    } catch (err) { /* se usa 4:3 */ }
    const size = defaultFreePhotoSize(nat.w, nat.h);
    const count = getPageOverprints(page).filter(it => it.kind === 'image').length;
    const item = addOverprint('image', Object.assign({
        imgUrl: url,
        w: size.w,
        h: size.h,
        x: 50 + ((count * 7) % 21) - 10,
        y: 50 + ((count * 9) % 25) - 12
    }, opts), page);
    return item;
}

async function addFreePhotoFiles(fileList, { page = 'right', xPct = null, yPct = null } = {}) {
    const files = Array.from(fileList || []).filter(f => f && /^image\//i.test(f.type));
    if (!files.length) { showToast('Elige o arrastra archivos de imagen válidos'); return; }
    showToast(`Optimizando ${files.length} foto${files.length === 1 ? '' : 's'}…`);
    let added = 0;
    for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (file.size > IMAGE_MAX_FILE_BYTES) { showToast('La imagen supera 40 MB'); continue; }
        try {
            const url = await downscaleImageFile(file, FREE_PHOTO_MAX_DIM, 0.85);
            const opts = {};
            if (xPct !== null && yPct !== null) { opts.x = Math.min(100, xPct + i * 3); opts.y = Math.min(100, yPct + i * 3); }
            const item = await addFreePhoto(url, opts, page);
            if (item) added++;
            else break;
        } catch (err) {
            console.warn('Foto libre omitida:', file.name, err);
        }
    }
    if (added) showToast(`${added} foto${added === 1 ? '' : 's'} añadida${added === 1 ? '' : 's'} a la hoja`);
}

function triggerFreePhotoUpload(page = 'right') {
    freePhotoUploadPage = page;
    const input = document.getElementById('free-photo-input');
    if (input) input.click();
}

function triggerFreePhotoReplace() {
    const input = document.getElementById('free-photo-replace-input');
    if (input) input.click();
}

async function replaceSelectedFreePhoto(fileList) {
    const item = activeOverprintItem();
    const file = fileList && fileList[0];
    if (!item || item.kind !== 'image' || !file || !/^image\//i.test(file.type)) return;
    try {
        const url = await downscaleImageFile(file, FREE_PHOTO_MAX_DIM, 0.85);
        if (!isSafeImageUrl(url)) throw new Error('url');
        updateSelectedOverprint({ imgUrl: url });
        showToast('Foto sustituida');
    } catch (err) {
        showToast('No se pudo leer la imagen');
    }
}

/** Coloca una miniatura del álbum como capa libre (en una posición opcional de la hoja). */
function placeAlbumAsFreePhoto(id, page = 'right', xPct = null, yPct = null) {
    const photo = typeof userAlbum !== 'undefined' ? userAlbum.find(x => x.id === Number(id)) : null;
    if (!photo) return;
    const opts = (xPct !== null && yPct !== null) ? { x: xPct, y: yPct } : {};
    addFreePhoto(photo.url, opts, page);
}

function setupFreePhotoDrop() {
    ['a4-sheet', 'spread-left-page'].forEach(id => {
        const sheet = document.getElementById(id);
        if (!sheet) return;
        sheet.addEventListener('dragover', (e) => {
            const dt = e.dataTransfer;
            if (!dt) return;
            const hasFile = Array.from(dt.types || []).includes('Files');
            const hasAlbum = Array.from(dt.types || []).includes('application/x-atelier-album');
            if (!hasFile && !hasAlbum) return;
            e.preventDefault();
            dt.dropEffect = 'copy';
            sheet.classList.add('is-photo-drop');
        });
        sheet.addEventListener('dragleave', (e) => {
            if (e.relatedTarget && sheet.contains(e.relatedTarget)) return;
            sheet.classList.remove('is-photo-drop');
        });
        sheet.addEventListener('drop', (e) => {
            sheet.classList.remove('is-photo-drop');
            const dt = e.dataTransfer;
            if (!dt) return;
            const albumId = dt.getData('application/x-atelier-album');
            const hasFiles = dt.files && dt.files.length;
            if (!albumId && !hasFiles) return;
            e.preventDefault();
            e.stopPropagation();
            const rect = sheet.getBoundingClientRect();
            const xPct = Math.max(0, Math.min(100, ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100));
            const yPct = Math.max(0, Math.min(100, ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100));
            const page = pageForSheetElement(sheet);
            if (albumId) placeAlbumAsFreePhoto(albumId, page, Math.round(xPct * 10) / 10, Math.round(yPct * 10) / 10);
            else addFreePhotoFiles(dt.files, { page, xPct: Math.round(xPct * 10) / 10, yPct: Math.round(yPct * 10) / 10 });
        });
    });
    const zone = document.getElementById('free-photo-dropzone');
    if (zone) {
        zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('border-amber-500', 'bg-amber-500/10'); });
        zone.addEventListener('dragleave', () => zone.classList.remove('border-amber-500', 'bg-amber-500/10'));
        zone.addEventListener('drop', (e) => {
            e.preventDefault();
            zone.classList.remove('border-amber-500', 'bg-amber-500/10');
            if (e.dataTransfer && e.dataTransfer.files) addFreePhotoFiles(e.dataTransfer.files, { page: 'right' });
        });
    }
}

/** Lista de fotos libres de las páginas visibles: miniatura, selección y capa. */
function syncFreePhotoList() {
    const grid = document.getElementById('free-photo-list');
    const countEl = document.getElementById('free-photo-count');
    if (!grid && !countEl) return;
    const rows = [];
    ['right', 'left'].forEach(pg => {
        getPageOverprints(pg).forEach(it => { if (isBoxOverprint(it)) rows.push({ it, pg }); });
    });
    if (countEl) countEl.textContent = String(rows.length);
    if (!grid) return;
    grid.innerHTML = rows.map(({ it, pg }, n) => {
        const sel = overprintUi.selectedId === it.id && overprintUi.selectedPage === pg;
        return `<button type="button" onclick="selectOverprint('${escapeHtml(it.id)}', '${pg}')" title="Foto libre ${n + 1}${it.layer === 'back' ? ' (detrás del texto)' : ''}" ` +
            `class="relative rounded-lg overflow-hidden aspect-[4/3] bg-zinc-950 border ${sel ? 'border-amber-500' : 'border-bordercol'} hover:border-amber-500">` +
            (it.kind === 'image'
                ? `<img src="${attrUrl(it.imgUrl)}" alt="" class="w-full h-full object-cover">`
                : `<span class="flex w-full h-full items-center justify-center text-[9px] font-mono text-zinc-200" style="background:${it.color || state.accentColor || '#f59e0b'}33">${escapeHtml(OVERPRINT_KINDS[it.kind].label)}</span>`) +
            (it.layer === 'back' ? `<span class="absolute bottom-0.5 left-0.5 px-1 rounded bg-black/70 text-[8px] text-zinc-200 font-mono">fondo</span>` : '') +
        `</button>`;
    }).join('');
}

/** Deslizador con etiqueta viva para los paneles de capas (no reconstruye el panel mientras se arrastra). */
function ovSlider(label, valueLabel, min, max, step, value, patch, mult = 1, dec = 0, suffix = '') {
    return `<label class="space-y-0.5 block"><div class="flex justify-between text-zinc-400"><span>${label}</span><span class="fp-val font-mono text-amber-400">${valueLabel}</span></div>` +
        `<input type="range" min="${min}" max="${max}" step="${step}" value="${value}" data-mult="${mult}" data-dec="${dec}" data-suffix="${suffix}" oninput="updateSelectedOverprint(${patch}); freePhotoLabel(this)" class="w-full accent-amber-500 h-1 bg-zinc-800 rounded cursor-pointer"></label>`;
}

function ovSeg(item, prop, options) {
    return `<div class="grid grid-cols-${options.length} gap-1">` + options.map(([v, label]) =>
        `<button type="button" onclick="updateSelectedOverprint({ ${prop}: '${v}' })" class="py-1 rounded border ${item[prop] === v ? 'border-amber-500 text-amber-400' : 'border-bordercol text-zinc-300'} bg-zinc-950 hover:border-amber-500 text-[10px]">${label}</button>`
    ).join('') + '</div>';
}

/** Filas extra del inspector para las primitivas con caja (filete, forma, banda): tamaño, capa y forma. */
function overprintBoxRowsHtml(item) {
    const rows = [
        '<div class="grid grid-cols-2 gap-2">',
        ovSlider('Ancho', Math.round(item.w * 10) / 10 + ' %', OVERPRINT_MIN_BOX[item.kind][0], 100, 0.5, item.w, '{ w: parseFloat(this.value) }', 1, 1, ' %'),
        ovSlider('Alto', Math.round(item.h * 10) / 10 + ' %', OVERPRINT_MIN_BOX[item.kind][1], 100, item.kind === 'rule' ? 0.1 : 0.5, item.h, '{ h: parseFloat(this.value) }', 1, 1, ' %'),
        '</div>',
        '<div><div class="text-zinc-400 mb-1">Capa</div>' + ovSeg(item, 'layer', [['front', 'Delante del texto'], ['back', 'Detrás del texto']]) + '</div>'
    ];
    if (item.kind === 'shape') {
        rows.push('<div><div class="text-zinc-400 mb-1">Forma</div>' + ovSeg(item, 'shape', [['rect', 'Rectángulo'], ['circle', 'Círculo']]) + '</div>');
        rows.push(`<label class="flex items-center justify-between cursor-pointer"><span class="text-zinc-300">Solo contorno</span><input type="checkbox" ${item.outline ? 'checked' : ''} onchange="updateSelectedOverprint({ outline: this.checked })" class="w-3.5 h-3.5 accent-amber-500 rounded cursor-pointer"></label>`);
    }
    return rows.join('');
}

function syncFreePhotoInspector(item) {
    const box = document.getElementById('free-photo-inspector');
    if (!box) return;
    if (!item) {
        box.classList.add('hidden');
        box.innerHTML = '';
        return;
    }
    box.classList.remove('hidden');
    const slider = ovSlider;
    const seg = (prop, options) => ovSeg(item, prop, options);
    const chk = (prop, label) => `<label class="flex items-center justify-between cursor-pointer"><span class="text-zinc-300">${label}</span><input type="checkbox" ${item[prop] ? 'checked' : ''} onchange="updateSelectedOverprint({ ${prop}: this.checked })" class="w-3.5 h-3.5 accent-amber-500 rounded cursor-pointer"></label>`;
    box.innerHTML =
        `<div class="flex items-center justify-between gap-1">` +
            `<span class="font-bold text-amber-400 uppercase text-[10.5px]">Foto libre</span>` +
            `<div class="flex items-center gap-1">` +
                `<button type="button" onclick="triggerFreePhotoReplace()" class="px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[9.5px]">Cambiar foto</button>` +
                `<button type="button" onclick="duplicateSelectedOverprint()" class="px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[9.5px]">Duplicar</button>` +
                `<button type="button" onclick="deleteSelectedOverprint()" class="px-1.5 py-0.5 rounded bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 text-[9.5px]">Eliminar</button>` +
            `</div></div>` +
        `<p class="text-[9.5px] text-zinc-500">Arrastra la foto para moverla y las esquinas para cambiar su tamaño (Mayús conserva la proporción).</p>` +
        `<div><div class="text-zinc-400 mb-1">Capa</div>${seg('layer', [['front', 'Delante del texto'], ['back', 'Detrás del texto']])}</div>` +
        `<div><div class="text-zinc-400 mb-1">Ajuste en el marco</div>${seg('fit', [['cover', 'Rellenar (recorta)'], ['contain', 'Entera']])}</div>` +
        `<div class="grid grid-cols-2 gap-2">` +
            slider('Ancho', Math.round(item.w) + ' %', 6, 100, 1, item.w, '{ w: parseFloat(this.value) }', 1, 0, ' %') +
            slider('Alto', Math.round(item.h) + ' %', 6, 100, 1, item.h, '{ h: parseFloat(this.value) }', 1, 0, ' %') +
            slider('Posición X', Math.round(item.x) + ' %', 0, 100, 0.5, item.x, '{ x: parseFloat(this.value) }', 1, 0, ' %') +
            slider('Posición Y', Math.round(item.y) + ' %', 0, 100, 0.5, item.y, '{ y: parseFloat(this.value) }', 1, 0, ' %') +
        `</div>` +
        `<div class="grid grid-cols-3 gap-2">` +
            slider('Encuadre X', Math.round(item.cropX) + '%', 0, 100, 1, item.cropX, '{ cropX: parseFloat(this.value) }', 1, 0, '%') +
            slider('Encuadre Y', Math.round(item.cropY) + '%', 0, 100, 1, item.cropY, '{ cropY: parseFloat(this.value) }', 1, 0, '%') +
            slider('Zoom', item.cropZoom.toFixed(2) + '×', 1, 3, 0.05, item.cropZoom, '{ cropZoom: parseFloat(this.value) }', 1, 2, '×') +
        `</div>` +
        `<div class="grid grid-cols-2 gap-2">` +
            slider('Rotación', Math.round(item.rot) + '°', -180, 180, 1, item.rot, '{ rot: parseFloat(this.value) }', 1, 0, '°') +
            slider('Opacidad', Math.round(item.opacity * 100) + ' %', 0.15, 1, 0.05, item.opacity, '{ opacity: parseFloat(this.value) }', 100, 0, ' %') +
        `</div>` +
        slider('Esquinas redondeadas', Math.round(item.radius) + ' %', 0, 50, 1, item.radius, '{ radius: parseInt(this.value, 10) }', 1, 0, ' %') +
        `<div><div class="text-zinc-400 mb-1">Tratamiento</div>${seg('filter', [['inherit', 'Del doc.'], ['normal', 'Color'], ['bw', 'B/N'], ['duotone', 'Duotono']])}</div>` +
        `<div><div class="text-zinc-400 mb-1">Mezcla</div>${seg('blend', [['normal', 'Normal'], ['multiply', 'Multiplicar'], ['screen', 'Trama']])}</div>` +
        chk('shadow', 'Sombra') + chk('border', 'Borde fino');
}

const FREE_PHOTO_LIVE_KEYS = ['w', 'h', 'x', 'y', 'cropX', 'cropY', 'cropZoom', 'rot', 'opacity', 'radius'];

function freePhotoLabel(input) {
    const out = input.parentElement && input.parentElement.querySelector('.fp-val');
    if (!out) return;
    const v = parseFloat(input.value) * parseFloat(input.dataset.mult || 1);
    out.textContent = v.toFixed(parseInt(input.dataset.dec || 0, 10)) + (input.dataset.suffix || '');
}
