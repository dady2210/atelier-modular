// Edición libre de módulos sobre la retícula: mover con el asa (o Alt+arrastrar), redimensionar con bordes y
// esquinas. Todo se ajusta a las columnas y filas de la familia activa. La geometría pura vive en lib/project.js.
//
//   · Soltar con Mayús sobre otro módulo los intercambia.
//   · Esc cancela. Con el asa enfocada: flechas = mover, Mayús+flechas = redimensionar.
//   · El candado protege al módulo de los cambios automáticos; a mano siempre se puede mover y estirar.
//   · Un módulo que toca el borde de la retícula se puede estirar hasta el borde de la hoja: invade el margen
//     (campo `overhang` del módulo) y se avisa. El margen de la retícula (p. ej. Brockmann) no se pierde para el resto.
//   · Todo lo que se mueve o estira a mano queda con el candado puesto, para que «Aleatorio», los cambios de plantilla y
//     los textos o fotos automáticos no lo deshagan sin avisar. Se suelta desbloqueándolo.

const RESIZE_HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
const edit = { drag: null };

/** HTML del asa de movimiento y de los tiradores de tamaño de un módulo. */
function editHandlesHtml(key, page) {
    const grip = '<button type="button" class="module-grip" data-grip aria-label="Mover módulo (flechas del teclado; con Mayús, redimensionar)" title="Arrastra para mover · Alt+arrastrar en cualquier punto · Mayús al soltar = intercambiar"><i class="fa-solid fa-up-down-left-right"></i></button>';
    const tag = key ? `<span class="module-tag" aria-hidden="true">${escapeHtml(moduleTag(key, page))}</span>` : '';
    return grip + tag + RESIZE_HANDLES.map(h => `<span class="module-handle" data-handle="${h}" aria-hidden="true"></span>`).join('');
}

// ---- Geometría de la retícula leída del navegador -------------------------------------------------
function readGridMetrics(page) {
    const grid = pageEl(page, 'grid');
    const cs = getComputedStyle(grid);
    const sizes = (v) => v.split(/\s+/).map(parseFloat).filter(Number.isFinite);
    return {
        rect: grid.getBoundingClientRect(),
        cols: sizes(cs.gridTemplateColumns),
        rows: sizes(cs.gridTemplateRows),
        gapX: parseFloat(cs.columnGap) || 0,
        gapY: parseFloat(cs.rowGap) || 0,
        padL: parseFloat(cs.paddingLeft) || 0,
        padT: parseFloat(cs.paddingTop) || 0,
        sheetW: grid.offsetWidth,
        sheetH: grid.offsetHeight
    };
}

/** Bordes de la retícula (px de diseño relativos a la hoja) y holgura hasta el borde de la hoja por cada lado. */
function gridEdges(m) {
    const sum = (a, gap) => a.reduce((n, v) => n + v, 0) + gap * Math.max(0, a.length - 1);
    const left = m.padL, top = m.padT;
    const right = left + sum(m.cols, m.gapX), bottom = top + sum(m.rows, m.gapY);
    return { left, top, right, bottom, room: { t: top, l: left, r: Math.max(0, m.sheetW - right), b: Math.max(0, m.sheetH - bottom) } };
}

/** Punto de pantalla → px de diseño relativos a la hoja. */
function sheetPoint(m, clientX, clientY) {
    return { x: (clientX - m.rect.left) / view.scale, y: (clientY - m.rect.top) / view.scale };
}

/** Celda (columna/fila, 1-based) bajo un punto de pantalla. */
function cellAtPoint(m, clientX, clientY) {
    const x = (clientX - m.rect.left) / view.scale - m.padL;
    const y = (clientY - m.rect.top) / view.scale - m.padT;
    return { col: trackAt(m.cols, m.gapX, x), row: trackAt(m.rows, m.gapY, y) };
}

/** Caja (px de diseño, relativa a la hoja) que ocupa un slot. */
function slotBox(m, slot) {
    const x = trackSpan(m.cols, m.gapX, slot.c, slot.cs);
    const y = trackSpan(m.rows, m.gapY, slot.r, slot.rs);
    return { left: m.padL + x.offset, top: m.padT + y.offset, width: x.size, height: y.size };
}

function createGhost(page) {
    const ghost = document.createElement('div');
    ghost.className = 'module-ghost';
    pageEl(page, 'sheet').appendChild(ghost);
    return ghost;
}

function paintGhost(drag, slot, over = null) {
    const box = slotBox(drag.m, slot);
    if (over) {
        box.top -= over.t || 0; box.height += (over.t || 0) + (over.b || 0);
        box.left -= over.l || 0; box.width += (over.l || 0) + (over.r || 0);
    }
    const data = pageData(drag.page);
    const isPhotoKey = drag.key === 'heroImg' || drag.key === 'secondaryImg';
    const bridgeZones = (typeof socialActive === 'function' && socialActive() && typeof socialIsContinuous === 'function' && socialIsContinuous())
        ? (typeof socialCurrentBridgeZones === 'function'
            ? socialCurrentBridgeZones(isSocialPageKey(drag.page) ? socialIndexOfKey(drag.page) : state.social.cur)
            : socialBridgeGridSlots(isSocialPageKey(drag.page) ? socialIndexOfKey(drag.page) : state.social.cur, state.social.count, state.social.kind, true, state.social.bridgeOverrides))
        : [];
    const hitsOther = Object.keys(data.currentSlots).some(k => k !== drag.key && slotsOverlap(slot, data.currentSlots[k]));
    const hitsBridge = !isPhotoKey && bridgeZones.some(z => slotsOverlap(slot, z));
    const hitsPhoto = !isPhotoKey && (['heroImg', 'secondaryImg'].some(k => k !== drag.key && data.currentSlots[k] && slotsOverlap(slot, data.currentSlots[k])) || hitsBridge);
    const overlaps = hitsOther || hitsBridge;
    drag.ghost.style.cssText = `left:${box.left}px;top:${box.top}px;width:${box.width}px;height:${box.height}px;`;
    drag.ghost.classList.toggle('is-overlap', overlaps);
    const note = hitsPhoto ? '  ·  sobre imagen (se aplicará placa)' : (overlaps ? '  ·  se superpone' : '');
    const sides = { t: 'superior', b: 'inferior', l: 'izquierdo', r: 'derecho' };
    const inMargin = over ? Object.keys(sides).filter(k => over[k]).map(k => `${sides[k]} +${over[k]} px`).join(', ') : '';
    const edge = drag.limit ? (drag.limit === 'sheet' ? '  ·  borde de la hoja' : '  ·  límite de la retícula') : '';
    drag.ghost.classList.toggle('is-margin', !!inMargin);
    drag.ghost.setAttribute('data-label', `${slot.cs}×${slot.rs}  ·  col ${slot.c}, fila ${slot.r}${inMargin ? '  ·  invade el margen ' + inMargin : ''}${edge}${note}`);
}

// ---- Arrastre ---------------------------------------------------------------------------------------
function startLayoutDrag(event, mode, handle, cell) {
    const page = pageOfElement(cell);
    const key = cell.getAttribute('data-mod-key');
    const data = pageData(page);
    if (!data.currentSlots[key]) return;
    event.preventDefault();

    const m = readGridMetrics(page);
    const start = Object.assign({}, data.currentSlots[key]);
    const at = cellAtPoint(m, event.clientX, event.clientY);
    const startOver = normalizeOverhang(start, data.modules[key].overhang, state.cols, state.rows);
    edit.drag = { mode, handle, page, key, m, start, slot: start, over: startOver, startOver, edges: gridEdges(m), limit: null, grab: { col: at.col - start.c, row: at.row - start.r }, ghost: createGhost(page), cell };
    paintGhost(edit.drag, start, startOver);
    cell.classList.add('is-editing');
    document.body.classList.add('layout-dragging');
    document.body.dataset.dragCursor = mode === 'move' ? 'grabbing' : handle;

    document.addEventListener('pointermove', onLayoutPointerMove);
    document.addEventListener('pointerup', onLayoutPointerUp);
    document.addEventListener('pointercancel', cancelLayoutDrag);
    document.addEventListener('keydown', onLayoutDragKey, true);
}

function onLayoutPointerMove(event) {
    const drag = edit.drag;
    if (!drag) return;
    const at = cellAtPoint(drag.m, event.clientX, event.clientY);
    const data = pageData(drag.page);
    drag.slot = drag.mode === 'move'
        ? moveSlot(drag.start, at, drag.grab, state.cols, state.rows)
        : resizeSlot(drag.start, drag.handle, at, state.cols, state.rows);
    // Estirar más allá de la última fila o columna: el módulo invade el margen hasta el borde de la hoja.
    const p = sheetPoint(drag.m, event.clientX, event.clientY);
    const E = drag.edges;
    const over = Object.assign({}, drag.startOver || {});
    if (drag.mode === 'resize') {
        const h = drag.handle;
        if (h.includes('s')) over.b = overhangAmount(p.y, E.bottom, E.room.b, 1);
        if (h.includes('n')) over.t = overhangAmount(p.y, E.top, E.room.t, -1);
        if (h.includes('e')) over.r = overhangAmount(p.x, E.right, E.room.r, 1);
        if (h.includes('w')) over.l = overhangAmount(p.x, E.left, E.room.l, -1);
    }
    drag.over = normalizeOverhang(drag.slot, over, state.cols, state.rows);
    // Aviso al llegar a un tope: el puntero ya no puede llevar el módulo más lejos.
    let limit = null;
    const pastGrid = p.y > E.bottom || p.y < E.top || p.x > E.right || p.x < E.left;
    if (pastGrid) {
        const sheetEdge = p.y >= E.bottom + E.room.b || p.y <= 0 || p.x >= E.right + E.room.r || p.x <= 0;
        const absorbed = drag.mode === 'resize' && drag.over && ((p.y > E.bottom && drag.over.b) || (p.y < E.top && drag.over.t) || (p.x > E.right && drag.over.r) || (p.x < E.left && drag.over.l));
        limit = sheetEdge ? 'sheet' : (absorbed ? null : 'grid');
    }
    drag.limit = limit;
    paintGhost(drag, drag.slot, drag.over);
}

function endLayoutDrag() {
    const drag = edit.drag;
    edit.drag = null;
    document.removeEventListener('pointermove', onLayoutPointerMove);
    document.removeEventListener('pointerup', onLayoutPointerUp);
    document.removeEventListener('pointercancel', cancelLayoutDrag);
    document.removeEventListener('keydown', onLayoutDragKey, true);
    document.body.classList.remove('layout-dragging');
    delete document.body.dataset.dragCursor;
    if (drag) {
        drag.ghost.remove();
        drag.cell.classList.remove('is-editing');
    }
    return drag;
}

function cancelLayoutDrag() {
    endLayoutDrag();
}

function onLayoutDragKey(event) {
    if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        cancelLayoutDrag();
    }
}

/** Módulo (de la misma página, distinto del arrastrado) bajo un punto de pantalla. */
function moduleUnderPoint(drag, x, y) {
    const hit = document.elementsFromPoint(x, y).find(el => el.classList && el.classList.contains('module-cell')
        && pageOfElement(el) === drag.page && el.getAttribute('data-mod-key') !== drag.key);
    return hit ? hit.getAttribute('data-mod-key') : null;
}

function onLayoutPointerUp(event) {
    const drag = endLayoutDrag();
    if (!drag) return;
    const data = pageData(drag.page);

    // Mayús al soltar sobre otro módulo: intercambio de posiciones
    if (drag.mode === 'move' && event.shiftKey) {
        const other = moduleUnderPoint(drag, event.clientX, event.clientY);
        if (other) { swapModuleSlots(drag.page, drag.key, other); return; }
    }
    const sameOver = JSON.stringify(drag.over || null) === JSON.stringify(drag.startOver || null);
    if (slotsEqual(drag.slot, drag.start) && sameOver) {
        if (drag.limit) showToast(drag.limit === 'sheet' ? 'Borde de la hoja: no se puede estirar más' : 'Límite de la retícula: no se puede mover más allá de sus filas y columnas');
        return;
    }
    applySlotChange(drag.page, drag.key, drag.slot, drag.mode === 'move' ? 'movido' : 'redimensionado', drag.over);
}

/**
 * Aplica una posición/tamaño hecho a mano y deja el módulo con el candado: así «Aleatorio», las plantillas y los textos o
 * fotos automáticos no lo deshacen sin avisar. `over` es lo que invade del margen de la hoja (o null).
 */
function applySlotChange(page, key, slot, verb, over = undefined) {
    const data = pageData(page);
    const mod = data.modules[key];
    const firstRects = captureModuleRects();
    data.currentSlots[key] = Object.assign({}, slot);
    const oh = normalizeOverhang(slot, over === undefined ? mod.overhang : over, state.cols, state.rows);
    if (oh) mod.overhang = oh; else delete mod.overhang;
    const wasLocked = !!mod.locked;
    mod.locked = true;
    saveStateToLocalStorage();
    renderA4Page(firstRects);
    renderInspectorList();
    const sides = { t: 'superior', b: 'inferior', l: 'izquierdo', r: 'derecho' };
    const margin = oh ? ' · invade el margen ' + Object.keys(sides).filter(k => oh[k]).map(k => sides[k] + ' (' + oh[k] + ' px)').join(' y ') : '';
    showToast(`${mod.label} ${verb}: ${slot.cs}×${slot.rs} en columna ${slot.c}, fila ${slot.r}${margin}${wasLocked ? '' : ' · fijado con candado: Aleatorio no lo moverá (desbloquéalo para soltarlo)'}`);
}

/** Intercambia las posiciones de dos módulos de una misma página; ambos quedan con el candado. */
function swapModuleSlots(page, keyA, keyB) {
    const data = pageData(page);
    if (!data.currentSlots[keyA] || !data.currentSlots[keyB]) return;
    const firstRects = captureModuleRects();
    const tmp = Object.assign({}, data.currentSlots[keyA]);
    data.currentSlots[keyA] = Object.assign({}, data.currentSlots[keyB]);
    data.currentSlots[keyB] = tmp;
    [keyA, keyB].forEach(k => { data.modules[k].locked = true; delete data.modules[k].overhang; });
    saveStateToLocalStorage();
    renderA4Page(firstRects);
    renderInspectorList();
    showToast(`Módulos: ${data.modules[keyA].label} ⇄ ${data.modules[keyB].label}`);
}

// ---- Teclado ------------------------------------------------------------------------------------------
const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

function onGripKeyDown(event, cell) {
    const delta = ARROWS[event.key];
    if (!delta) return;
    event.preventDefault();
    const page = pageOfElement(cell);
    const key = cell.getAttribute('data-mod-key');
    const data = pageData(page);
    const slot = data.currentSlots[key];
    if (!slot) return;

    const next = event.shiftKey
        ? resizeSlot(slot, 'se', { col: slot.c + slot.cs - 1 + delta[0], row: slot.r + slot.rs - 1 + delta[1] }, state.cols, state.rows)
        : moveSlot(slot, { col: slot.c + delta[0], row: slot.r + delta[1] }, { col: 0, row: 0 }, state.cols, state.rows);
    if (slotsEqual(next, slot)) return;
    applySlotChange(page, key, next, event.shiftKey ? 'redimensionado' : 'movido');
    // El render recrea el DOM: se devuelve el foco al asa del mismo módulo para seguir con el teclado.
    const grid = pageEl(page, 'grid');
    const grip = grid && grid.querySelector(`.module-cell[data-mod-key="${key}"] .module-grip`);
    if (grip) grip.focus();
}

// ---- Arrastre de fotos puente (carrusel continuo) -----------------------------------------------------
const clampBridgeInt = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function bridgeVisibleSlot(bridge, isLeftHalf) {
    return {
        c: isLeftHalf ? 5 - bridge.leftCols : 1,
        cs: isLeftHalf ? bridge.leftCols : bridge.rightCols,
        r: bridge.r,
        rs: bridge.rs
    };
}

function paintBridgeGhost(drag, cur) {
    const box = slotBox(drag.m, bridgeVisibleSlot(cur, drag.isLeftHalf));
    drag.ghost.style.cssText = `left:${box.left}px;top:${box.top}px;width:${box.width}px;height:${box.height}px;border-color:#22d3ee;background:rgba(34,211,238,0.16);`;
    drag.ghost.classList.remove('is-overlap');
    drag.ghost.setAttribute('data-label', `Puente ${drag.bridge.fromSlide + 1}–${drag.bridge.toSlide + 1} · filas ${cur.r}–${cur.r + cur.rs - 1} · ${cur.leftCols}+${cur.rightCols} col`);
}

function startBridgeDrag(event, mode, handle, frame) {
    if (typeof socialBridgeById !== 'function' || typeof socialSetBridgeOverride !== 'function') return;
    const bridgeId = frame.getAttribute('data-bridge-id');
    const bridge = socialBridgeById(bridgeId, { includeHidden: true });
    if (!bridge) return;
    const ownerData = pageData(`soc-${bridge.photoSlide}`);
    if (ownerData && ownerData.modules && ownerData.modules.heroImg && ownerData.modules.heroImg.locked) {
        showToast('La foto puente está bloqueada: desbloquéala para moverla');
        return;
    }
    event.preventDefault();
    event.stopPropagation();

    const m = readGridMetrics('right');
    const isLeftHalf = state.social && state.social.cur === bridge.fromSlide;
    const start = { r: bridge.r, rs: bridge.rs, leftCols: bridge.leftCols, rightCols: bridge.rightCols };
    const at = cellAtPoint(m, event.clientX, event.clientY);
    const drag = {
        isBridge: true, mode, handle, bridge, isLeftHalf, m, start, cur: Object.assign({}, start),
        grabRow: at.row - start.r, ghost: createGhost('right'), frame
    };
    edit.drag = drag;
    paintBridgeGhost(drag, drag.cur);
    frame.classList.add('is-editing');
    document.body.classList.add('layout-dragging');
    document.body.dataset.dragCursor = mode === 'move' ? 'grabbing' : handle;

    const onMove = (ev) => {
        if (!edit.drag || !edit.drag.isBridge) return;
        const pos = cellAtPoint(drag.m, ev.clientX, ev.clientY);
        const next = Object.assign({}, drag.start);
        if (drag.mode === 'move') {
            next.r = clampBridgeInt(pos.row - drag.grabRow, 1, 7 - drag.start.rs);
        } else {
            const h = drag.handle || '';
            let top = drag.start.r;
            let bottom = drag.start.r + drag.start.rs - 1;
            if (h.includes('n')) top = clampBridgeInt(pos.row, 1, bottom);
            if (h.includes('s')) bottom = clampBridgeInt(pos.row, top, 6);
            next.r = top;
            next.rs = bottom - top + 1;
            if (h.includes('w') && drag.isLeftHalf) next.leftCols = clampBridgeInt(5 - pos.col, 1, 4);
            if (h.includes('e') && !drag.isLeftHalf) next.rightCols = clampBridgeInt(pos.col, 1, 4);
        }
        drag.cur = next;
        paintBridgeGhost(drag, next);
    };
    const finish = (commit) => {
        document.removeEventListener('pointermove', onMove);
        document.removeEventListener('pointerup', onUp);
        document.removeEventListener('pointercancel', onCancel);
        document.removeEventListener('keydown', onKey, true);
        document.body.classList.remove('layout-dragging');
        delete document.body.dataset.dragCursor;
        edit.drag = null;
        drag.ghost.remove();
        drag.frame.classList.remove('is-editing');
        if (!commit) return;
        const c = drag.cur;
        const s = drag.start;
        if (c.r === s.r && c.rs === s.rs && c.leftCols === s.leftCols && c.rightCols === s.rightCols) return;
        socialSetBridgeOverride(drag.bridge.id, { r: c.r, rs: c.rs, leftCols: c.leftCols, rightCols: c.rightCols });
        showToast(`Puente ${drag.bridge.fromSlide + 1}–${drag.bridge.toSlide + 1}: filas ${c.r}–${c.r + c.rs - 1} · ${c.leftCols}+${c.rightCols} col`);
    };
    const onUp = () => finish(true);
    const onCancel = () => finish(false);
    const onKey = (ev) => {
        if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); finish(false); }
    };
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
    document.addEventListener('pointercancel', onCancel);
    document.addEventListener('keydown', onKey, true);
}

// ---- Conexión con las hojas ---------------------------------------------------------------------------
function setupLayoutEditing() {
    PAGES.forEach(page => {
        const grid = pageEl(page, 'grid');
        if (!grid) return;
        grid.addEventListener('pointerdown', (event) => {
            if (event.button !== 0 || present.active) return;
            const cell = event.target.closest('.module-cell');
            if (!cell) return;
            const handle = event.target.closest('.module-handle');
            if (handle) { startLayoutDrag(event, 'resize', handle.getAttribute('data-handle'), cell); return; }
            if (event.target.closest('.module-grip') || event.altKey) startLayoutDrag(event, 'move', null, cell);
        });
        grid.addEventListener('keydown', (event) => {
            const grip = event.target.closest && event.target.closest('.module-grip');
            if (grip) onGripKeyDown(event, grip.closest('.module-cell'));
        });
    });
    const bridgeHost = document.getElementById('social-continuity-layer');
    if (bridgeHost) {
        bridgeHost.addEventListener('pointerdown', (event) => {
            if (event.button !== 0 || present.active) return;
            const frame = event.target.closest('.social-bridge-frame');
            if (!frame) return;
            const bHandle = event.target.closest('.social-bridge-handle');
            if (bHandle) { startBridgeDrag(event, 'resize', bHandle.getAttribute('data-bridge-handle'), frame); return; }
            if (event.target.closest('.social-bridge-grip') || event.altKey) startBridgeDrag(event, 'move', null, frame);
        });
    }
}
