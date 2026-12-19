// Atajos de teclado y modal de ayuda.

function closeHeaderMenus() {
    ['menu-view', 'menu-export', 'menu-studio'].forEach(id => {
        const m = document.getElementById(id);
        if (m) m.classList.add('hidden');
    });
    ['btn-view-menu', 'btn-export-menu', 'btn-studio-menu'].forEach(id => {
        const b = document.getElementById(id);
        if (b) b.setAttribute('aria-expanded', 'false');
    });
}

function toggleHeaderMenu(menuId, ev) {
    if (ev && ev.stopPropagation) ev.stopPropagation();
    const target = document.getElementById(menuId);
    if (!target) return;
    const willOpen = target.classList.contains('hidden');
    closeHeaderMenus();
    if (willOpen) {
        target.classList.remove('hidden');
        const btnId = menuId === 'menu-view' ? 'btn-view-menu' : (menuId === 'menu-studio' ? 'btn-studio-menu' : 'btn-export-menu');
        const btn = document.getElementById(btnId);
        if (btn) btn.setAttribute('aria-expanded', 'true');
    }
}

function toggleShortcutsModal() {
    const modal = document.getElementById('shortcuts-modal');
    if (!modal) return;
    const isHidden = modal.classList.contains('hidden');
    modal.classList.toggle('hidden', !isHidden);
    modal.classList.toggle('flex', isHidden);
}

const PAPER_FORMAT_ORDER = ['a4', 'a3', 'a5', 'letter', 'tabloid', 'square'];

const KEY_ACTIONS = {
    r: randomizeEditorialLayout,
    t: shuffleLoremText,
    g: toggleGridOverlay,
    b: toggleBaselineGrid,
    p: togglePaperColor,
    l: toggleLockMode,
    s: toggleSpreadView,
    e: exportPageAsPNG,
    m: togglePresentation,
    '+': zoomIn,
    '=': zoomIn,
    '-': zoomOut,
    '0': zoomFit,
    v: () => { if (zineActive()) zineToggleSheetView(); },
    o: () => { if (zineActive() && zineSheetView.open) zineToggleSheetOrder(); },
    f: () => setPaperFormat(PAPER_FORMAT_ORDER[(PAPER_FORMAT_ORDER.indexOf(state.paperFormat) + 1) % PAPER_FORMAT_ORDER.length])
};

function setupKeyboardShortcuts() {
    document.addEventListener('click', (e) => {
        const t = e.target;
        if (!t || !t.closest || !t.closest('#hdr-view-wrap, #hdr-export-wrap, #hdr-studio-wrap')) closeHeaderMenus();
    });
    window.addEventListener('keydown', (e) => {
        const active = document.activeElement;
        // Presentación: Espacio cambia el diseño (y nunca activa un botón enfocado ni escribe en un campo).
        if (present.active && e.code === 'Space') {
            e.preventDefault();
            if (!e.repeat) changePresentDesign();
            return;
        }
        if (present.active && !e.ctrlKey && !e.metaKey && !e.altKey) {
            if (zineActive() && ['v', 'o'].includes(e.key.toLowerCase())) { e.preventDefault(); KEY_ACTIONS[e.key.toLowerCase()](); return; }
            if (e.key.toLowerCase() === 's') { e.preventDefault(); saveFavoriteFromPresentation(); return; }
            if (e.key.toLowerCase() === 't') { e.preventDefault(); cyclePresentTexture(); return; }
            if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); stepPresentSpreadOrFavorite(e.key === 'ArrowRight' ? 1 : -1); return; }
        }
        const isTyping = !!active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.tagName === 'SELECT' || active.isContentEditable);

        if (e.key === 'Escape') {
            closeHeaderMenus();
            const pdfModal = document.getElementById('pdf-modal');
            if (pdfModal && !pdfModal.classList.contains('hidden')) {
                closePdfDialog();
                return;
            }
            const aiModal = document.getElementById('ai-modal');
            if (aiModal && !aiModal.classList.contains('hidden')) {
                closeAiDialog();
                return;
            }
            const modal = document.getElementById('shortcuts-modal');
            if (modal && !modal.classList.contains('hidden')) {
                toggleShortcutsModal();
                return;
            }
            const igModal = document.getElementById('instagram-modal');
            if (igModal && !igModal.classList.contains('hidden') && typeof closeInstagramPublishModal === 'function') {
                closeInstagramPublishModal();
                return;
            }
            if (typeof socialPreview !== 'undefined' && socialPreview.open) {
                socialClosePreview();
                return;
            }
            if (typeof socialStripView !== 'undefined' && socialStripView.open) {
                socialCloseStripView();
                return;
            }
            const studio3dModal = document.getElementById('studio3d-modal');
            if (studio3dModal && !studio3dModal.classList.contains('hidden') && typeof closeStudio3D === 'function') {
                closeStudio3D();
                return;
            }
            const seqModal = document.getElementById('sequencer-modal');
            if (seqModal && !seqModal.classList.contains('hidden') && typeof closeSequencerModal === 'function') {
                closeSequencerModal();
                return;
            }
            if (present.active) exitPresentation();
            else if (zineSheetView.open) zineCloseSheetView();
            else if (typeof overprintUi !== 'undefined' && overprintUi.selectedId && !isTyping && typeof clearOverprintSelection === 'function') clearOverprintSelection();
            else if (ui.selected && !isTyping) clearSelection();
            else if (isTyping) active.blur();
            return;
        }

        if ((e.key === 'Delete' || e.key === 'Backspace') && !isTyping && typeof overprintUi !== 'undefined' && overprintUi.selectedId && typeof deleteSelectedOverprint === 'function') {
            e.preventDefault();
            deleteSelectedOverprint();
            return;
        }

        // Combinaciones con Ctrl/Cmd: solo deshacer/rehacer son nuestras. El resto (recargar, imprimir,
        // guardar…) pertenece al navegador. Al escribir en un campo, Ctrl+Z es el deshacer nativo del campo.
        if (e.ctrlKey || e.metaKey) {
            if (e.altKey || isTyping) return;
            const k = e.key.toLowerCase();
            if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
            else if ((k === 'z' && e.shiftKey) || k === 'y') { e.preventDefault(); redo(); }
            return;
        }
        if (e.altKey && !isTyping && e.key.toLowerCase() === 'c') {
            e.preventDefault();
            if (typeof abToggleOrCapture === 'function') abToggleOrCapture();
            return;
        }
        if (e.altKey || isTyping) return;

        if (e.key === '?' || (e.shiftKey && e.key === '/')) {
            e.preventDefault();
            toggleShortcutsModal();
            return;
        }

        const action = KEY_ACTIONS[e.key.toLowerCase()];
        if (action) {
            e.preventDefault();
            action();
        }
    });
}
