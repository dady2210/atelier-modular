// Edición libre de módulos sobre la retícula: mover con el asa (o Alt+arrastrar), redimensionar con bordes y
// esquinas. Todo se ajusta a las columnas y filas de la familia activa. La geometría pura vive en lib/project.js.
//
//   · Soltar con Mayús sobre otro módulo los intercambia.
//   · Esc cancela. Con el asa enfocada: flechas = mover, Mayús+flechas = redimensionar.
//   · Los módulos bloqueados no se pueden mover ni redimensionar.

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
        padT: parseFloat(cs.paddingTop) || 0
    };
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

function paintGhost(drag, slot) {
    const box = slotBox(drag.m, slot);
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
    drag.ghost.setAttribute('data-label', `${slot.cs}×${slot.rs}  ·  col ${slot.c}, fila ${slot.r}${note}`);
}

// ---- Arrastre ---------------------------------------------------------------------------------------
function startLayoutDrag(event, mode, handle, cell) {
    const page = pageOfElement(cell);
    const key = cell.getAttribute('data-mod-key');
    const data = pageData(page);
    if (!data.currentSlots[key]) return;
    if (data.modules[key].locked) {
        showToast('Un módulo bloqueado no se puede mover ni redimensionar');
        return;
    }
    event.preventDefault();

    const m = readGridMetrics(page);
    const start = Object.assign({}, data.currentSlots[key]);
    const at = cellAtPoint(m, event.clientX, event.clientY);
    edit.drag = { mode, handle, page, key, m, start, slot: start, grab: { col: at.col - start.c, row: at.row - start.r }, ghost: createGhost(page), cell };
    paintGhost(edit.drag, start);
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
    paintGhost(drag, drag.slot);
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
    if (slotsEqual(drag.slot, drag.start)) return;
    applySlotChange(drag.page, drag.key, drag.slot, drag.mode === 'move' ? 'movido' : 'redimensionado');
}

function applySlotChange(page, key, slot, verb) {
    const data = pageData(page);
    const firstRects = captureModuleRects();
    data.currentSlots[key] = Object.assign({}, slot);
    saveStateToLocalStorage();
    renderA4Page(firstRects);
    renderInspectorList();
    showToast(`${data.modules[key].label} ${verb}: ${slot.cs}×${slot.rs} en columna ${slot.c}, fila ${slot.r}`);
}

/** Intercambia las posiciones de dos módulos de una misma página (no se admiten bloqueados). */
function swapModuleSlots(page, keyA, keyB) {
    const data = pageData(page);
    if (!data.currentSlots[keyA] || !data.currentSlots[keyB]) return;
    if (data.modules[keyA].locked || data.modules[keyB].locked) {
        showToast('Un módulo bloqueado no se puede intercambiar');
        return;
    }
    const firstRects = captureModuleRects();
    const tmp = Object.assign({}, data.currentSlots[keyA]);
    data.currentSlots[keyA] = Object.assign({}, data.currentSlots[keyB]);
    data.currentSlots[keyB] = tmp;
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
    if (data.modules[key].locked) { showToast('Un módulo bloqueado no se puede mover ni redimensionar'); return; }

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
