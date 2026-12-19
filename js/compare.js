// Comparación rápida A/B: fija la versión A en memoria (sin persistir en localStorage aparte),
// deja editar en B y permite alternar instantáneamente con Alt+C o desde el botón A/B.

const abCompare = { slotA: null, slotB: null, active: null };

function abToggleOrCapture() {
    if (!abCompare.slotA) {
        flushSave();
        abCompare.slotA = buildPayload();
        abCompare.slotB = JSON.parse(JSON.stringify(abCompare.slotA));
        abCompare.active = 'B';
        syncAbUI();
        showToast('Versión A fijada — edita el diseño y pulsa A/B [Alt+C] para comparar');
        return;
    }
    flushSave();
    const curKey = abCompare.active === 'A' ? 'slotA' : 'slotB';
    const nextSlot = abCompare.active === 'A' ? 'B' : 'A';
    const nextKey = nextSlot === 'A' ? 'slotA' : 'slotB';
    abCompare[curKey] = buildPayload();
    abCompare.active = nextSlot;
    mergeIntoState(JSON.parse(JSON.stringify(abCompare[nextKey])));
    applyAllFromState();
    if (typeof hydrateDocumentImages === 'function') hydrateDocumentImages();
    saveStateToLocalStorage();
    syncAbUI();
    showToast('Mostrando versión ' + nextSlot + ' (Alt+C para alternar)');
}

function abClear() {
    if (!abCompare.slotA) return;
    abCompare.slotA = null;
    abCompare.slotB = null;
    abCompare.active = null;
    syncAbUI();
    showToast('Comparación A/B reiniciada');
}

function syncAbUI() {
    const btn = document.getElementById('btn-ab-compare');
    const lbl = document.getElementById('lbl-ab-compare');
    const on = !!abCompare.slotA;
    if (btn) {
        btn.classList.toggle('border-amber-500', on);
        btn.classList.toggle('bg-amber-500/10', on);
        btn.classList.toggle('text-amber-300', on);
    }
    if (lbl) lbl.textContent = on ? ('A/B · ' + abCompare.active) : 'A/B';
}
