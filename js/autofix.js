// Corrección automática de lo habitual en el informe de calidad.
//
//   1. Microtipografía POR BLOQUE: para cada bloque con problemas prueba pequeñas variaciones de su espaciado entre letras y
//      entre palabras y de su equilibrado de líneas, y deja en ese bloque la que mejor lo mide (puntuación de lib/quality.js).
//      Nada cambia en el resto del documento: los ajustes se guardan en module.style del bloque.
//   2. Texto cortado, por orden de menor a mayor pérdida (cada paso se prueba con medición real):
//        a. ENSANCHAR la caja hacia celdas libres de al lado (hasta 3 pasos);
//        b. PASAR el sobrante del cuerpo al principio de la página siguiente (solo al revisar toda la pieza);
//        c. REDUCIR la letra de ese bloque (hasta un mínimo legible) antes de quitar nada;
//        d. ACORTAR por frases completas (o quitando palabras). Lo quitado queda guardado en una lista para recuperarlo.
//   3. Si el resultado no mejora la puntuación inicial, no se cambia nada.
// Todo se puede deshacer con Ctrl+Z (es un único cambio de documento).

const AUTOFIX_TEXT_KEYS = ['body1', 'deck', 'quote', 'colophon', 'headline'];

/** Texto que no cupo y se sacó de su sitio en la última corrección: [{ tag, key, text }]. Nada se pierde en silencio. */
let autofixLeftover = [];
function getAutofixLeftover() { return autofixLeftover.slice(); }
function autofixLeftoverText() { return autofixLeftover.map(l => `[${l.tag}] ${l.text}`).join('\n\n'); }
const AUTOFIX_MICRO_KEYS = ['headline', 'body1', 'deck', 'quote', 'colophon'];

const nextFrame = () => new Promise(resolve => requestAnimationFrame(() => resolve()));

/** Composición y medición síncronas de las páginas visibles. */
function qualityNowSync() {
    renderA4Page();
    return measureQuality();
}

/** Puntuación de un solo bloque medido. */
function blockScore(b) {
    return qualityScore({
        overflow: b.overflow ? 1 : 0,
        orphansWidows: b.orphans + b.widows + b.looseLast,
        rivers: b.rivers.length,
        ladders: b.ladders.length,
        baselineOff: b.baseline ? b.baseline.off : 0
    });
}

function autofixCandidates() {
    // [variación del espaciado entre letras, entre palabras] y si se alterna el equilibrado de líneas
    const deltas = [[-0.01, 0], [0.01, 0], [0, -0.02], [0, 0.02], [-0.01, -0.02], [0.01, 0.02], [-0.02, 0], [0.02, 0], [-0.02, -0.03]];
    const out = [];
    deltas.forEach(([t, w]) => out.push({ t, w, flip: false }));
    deltas.forEach(([t, w]) => out.push({ t, w, flip: true }));
    return out;
}

const clampRange = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(v * 1000) / 1000));

function sentencesOf(text) {
    const value = String(text).replace(/\s+/g, ' ').trim();
    return value.match(/[^.!?…]+[.!?…]+["»”)]*\s*|[^.!?…]+$/g) || [value];
}

function blockOverflows(page, key) {
    return qualityNowSync().blocks.some(b => b.page === page && b.key === key && b.overflow);
}

/**
 * Deja en un módulo la parte más larga de su texto que cabe: búsqueda binaria sobre el número de frases enteras y,
 * si ni la primera cabe, se le van quitando palabras. Devuelve los caracteres quitados (0 si no se pudo).
 */
function fitModuleText(page, key) {
    const mod = pageData(page).modules[key];
    const original = mod.text;
    const parts = sentencesOf(original);
    let lo = 1, hi = parts.length - 1, best = 0;
    while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        mod.text = parts.slice(0, mid).join('').trim();
        if (!blockOverflows(page, key)) { best = mid; lo = mid + 1; } else { hi = mid - 1; }
    }
    if (best) {
        mod.text = parts.slice(0, best).join('').trim();
    } else {
        mod.text = parts[0].trim();
        for (let n = 0; n < 30 && blockOverflows(page, key); n++) {
            const shorter = shrinkText(mod.text);
            if (shorter === null || shorter === mod.text) break;
            mod.text = shorter;
        }
    }
    if (blockOverflows(page, key)) { mod.text = original; return 0; } // no hay manera: se deja como estaba
    mod.customEdited = true;
    return original.length - mod.text.length;
}

/** Datos de la página siguiente en el orden de lectura (fanzine, revista, redes), o null en la última o en página única. */
function nextPageData(page) {
    if (zineActive()) {
        if (page !== 'right') return null;
        return state.zine.cur + 1 <= ZINE_PAGE_COUNT ? zinePageData(state.zine.cur + 1) : null;
    }
    if (typeof magazineActive === 'function' && magazineActive()) {
        const s = magCurrentSpread();
        const idx = page === 'left' ? s.left : s.right;
        return idx !== null && idx + 1 < state.magazine.count ? magPageData(idx + 1) : null;
    }
    if (typeof socialActive === 'function' && socialActive()) {
        return page === 'right' && state.social.cur + 1 < state.social.count ? socialPageData(state.social.cur + 1) : null;
    }
    return null;
}

/**
 * Amplía la caja de un módulo hacia celdas libres (sin pisar a nadie) hasta que su texto quepa. Hasta 3 pasos; cada candidata se
 * prueba con medición real. Si no basta, deja la caja como estaba y devuelve false.
 */
function widenToFit(page, key) {
    if (typeof TextFit === 'undefined') return false;
    const data = pageData(page);
    const original = data.currentSlots[key] && Object.assign({}, data.currentSlots[key]);
    if (!original) return false;
    for (let step = 0; step < 3; step++) {
        const others = Object.keys(data.currentSlots).filter(k => k !== key).map(k => data.currentSlots[k]);
        const cands = TextFit.widerSlotCandidates(data.currentSlots[key], others, state.cols, state.rows);
        if (!cands.length) break;
        for (const c of cands) {
            data.currentSlots[key] = c.slot;
            if (!blockOverflows(page, key)) return true;
        }
        data.currentSlots[key] = cands[0].slot; // ninguna sola basta: se amplía la más pequeña y se sigue
    }
    data.currentSlots[key] = original;
    return false;
}

/** Tamaño de letra (px) con el que se pinta ahora un bloque. */
function blockFontSize(page, key) {
    const sheet = pageEl(page, 'sheet');
    const role = QUALITY_ROLES.find(r => r.key === key);
    const field = sheet && role && sheet.querySelector(`.module-cell[data-mod-key="${key}"] ${role.selector}`);
    return field ? parseFloat(getComputedStyle(field).fontSize) || 0 : 0;
}

/**
 * Reduce la letra del bloque en pasos hasta que su texto quepa, sin bajar de `minRatio` del tamaño actual ni de 7 px.
 * Si no basta, deja el estilo como estaba y devuelve false.
 */
function shrinkFontToFit(page, key, minRatio) {
    const mod = pageData(page).modules[key];
    const cur = blockFontSize(page, key);
    if (!mod || !cur) return false;
    const original = mod.style ? Object.assign({}, mod.style) : undefined;
    const floor = Math.max(7, cur * minRatio);
    for (let r = 0.93; cur * r >= floor - 0.01; r -= 0.07) {
        mod.style = Object.assign({}, original || {}, { size: Math.round(cur * r * 2) / 2 });
        if (!blockOverflows(page, key)) { mod.customEdited = true; return true; }
    }
    if (original) mod.style = original; else delete mod.style;
    return false;
}

/**
 * Pasa al principio del cuerpo de la página siguiente las frases del cuerpo que no caben. Devuelve los caracteres movidos (0 si no
 * se pudo: no hay página siguiente con cuerpo libre, o ni la primera frase cabe).
 */
function flowBodyToNext(page) {
    const mod = pageData(page).modules.body1;
    const next = nextPageData(page);
    if (!mod || !next || !next.modules.body1 || next.modules.body1.locked || !next.currentSlots.body1) return 0;
    const original = mod.text;
    const parts = sentencesOf(original);
    let lo = 1, hi = parts.length - 1, best = 0;
    while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        mod.text = parts.slice(0, mid).join(' ').trim();
        if (!blockOverflows(page, 'body1')) { best = mid; lo = mid + 1; } else { hi = mid - 1; }
    }
    if (!best) { mod.text = original; return 0; }
    mod.text = parts.slice(0, best).join(' ').trim();
    const tail = parts.slice(best).join(' ').trim();
    mod.customEdited = true;
    next.modules.body1.text = (tail + ' ' + (next.modules.body1.text || '')).trim();
    next.modules.body1.customEdited = true;
    return tail.length;
}

/**
 * Arregla los textos que no caben en las páginas visibles. Devuelve [{ tag, action, removed, moved }] con action
 * 'widen' (caja ampliada), 'flow' (sobrante a la página siguiente) o 'trim' (acortado; lo quitado queda en autofixLeftover).
 */
function fixOverflowingText(opts = {}) {
    const cuts = [];
    const q = measureQuality();
    q.blocks.filter(b => b.overflow && AUTOFIX_TEXT_KEYS.includes(b.key)).forEach(block => {
        const mod = pageData(block.page).modules[block.key];
        if (!mod || mod.locked) return;
        if (widenToFit(block.page, block.key)) { cuts.push({ tag: block.tag, action: 'widen', removed: 0 }); return; }
        if (opts.flow && block.key === 'body1') {
            const moved = flowBodyToNext(block.page);
            if (moved > 0) { cuts.push({ tag: block.tag, action: 'flow', removed: 0, moved }); return; }
        }
        if (shrinkFontToFit(block.page, block.key, block.key === 'body1' ? 0.88 : 0.7)) { cuts.push({ tag: block.tag, action: 'shrink', removed: 0 }); return; }
        const original = mod.text;
        const removed = fitModuleText(block.page, block.key);
        if (removed > 0) {
            const tail = String(original).replace(/\s+/g, ' ').trim().slice(String(mod.text || '').length).trim();
            if (tail) autofixLeftover.push({ tag: block.tag, key: block.key, text: tail });
            cuts.push({ tag: block.tag, action: 'trim', removed });
        }
    });
    qualityNowSync();
    return cuts;
}

let autofixRunning = false;

/** Botón «Corregir automáticamente» del informe de calidad. */
async function autoFixQuality() {
    if (autofixRunning || (typeof present !== 'undefined' && present.active)) return;
    autofixRunning = true;
    saveNow(); // fija el estado de partida en el historial: Ctrl+Z vuelve exactamente aquí

    const pages = activePages();
    const snapshot = [];
    const slotSnapshot = pages.map(page => ({ data: pageData(page), slots: JSON.parse(JSON.stringify(pageData(page).currentSlots)) }));
    autofixLeftover = [];
    pages.forEach(page => Object.keys(pageData(page).modules).forEach(key => {
        const mod = pageData(page).modules[key];
        snapshot.push({ mod, text: mod.text, style: mod.style ? Object.assign({}, mod.style) : undefined });
    }));
    const restore = () => {
        slotSnapshot.forEach(s => { s.data.currentSlots = JSON.parse(JSON.stringify(s.slots)); });
        snapshot.forEach(s => {
            if (s.text !== undefined) s.mod.text = s.text;
            if (s.style) s.mod.style = Object.assign({}, s.style); else delete s.mod.style;
        });
        renderA4Page();
    };

    try {
        showToast('Corrigiendo el texto…');
        await nextFrame();
        const before = qualityNowSync();
        const startScore = qualityScore(before.totals);
        const startCount = before.blocks.flatMap(blockIssueList).length;
        if (startScore === 0) { showToast('No hay nada que corregir'); return; }

        // 1) microtipografía por bloque: todos los bloques con problemas se prueban a la vez, cada uno con su propia puntuación
        const trouble = before.blocks
            .filter(b => blockScore(b) > 0 && AUTOFIX_MICRO_KEYS.includes(b.key) && !(pageData(b.page).modules[b.key] || {}).locked)
            .map(b => {
                const mod = pageData(b.page).modules[b.key];
                const st = mod.style || {};
                return {
                    page: b.page, key: b.key, tag: b.tag, mod, original: mod.style ? Object.assign({}, mod.style) : undefined,
                    base: {
                        tracking: st.tracking !== undefined ? st.tracking : state.tracking,
                        wordSpacing: st.wordSpacing !== undefined ? st.wordSpacing : state.wordSpacing,
                        balance: st.balance !== undefined ? st.balance : state.balance
                    },
                    best: { score: blockScore(b), style: mod.style ? Object.assign({}, mod.style) : undefined }
                };
            });
        let tried = 0;
        for (const c of autofixCandidates()) {
            trouble.forEach(t => {
                const style = Object.assign({}, t.original || {});
                if (c.t || c.w) {
                    style.tracking = clampRange(t.base.tracking + c.t, -0.08, 0.15);
                    style.wordSpacing = clampRange(t.base.wordSpacing + c.w, -0.06, 0.15);
                }
                if (c.flip) style.balance = !t.base.balance;
                t.mod.style = style;
            });
            const q = qualityNowSync();
            trouble.forEach(t => {
                const b = q.blocks.find(x => x.page === t.page && x.key === t.key);
                const score = b ? blockScore(b) : Infinity;
                if (score < t.best.score) t.best = { score, style: Object.assign({}, t.mod.style) };
            });
            if (++tried % 4 === 0) await nextFrame(); // deja respirar a la interfaz
            if (trouble.every(t => t.best.score === 0)) break;
        }
        const notes = [];
        trouble.forEach(t => {
            if (t.best.style) t.mod.style = t.best.style; else delete t.mod.style;
            if (JSON.stringify(t.best.style || null) !== JSON.stringify(t.original || null)) {
                const parts = blockStyleSummary(t.mod).filter(p => !/tipografía/.test(p));
                notes.push(`${t.tag}: ${parts.join(', ')}`);
            }
        });
        qualityNowSync();

        // 2) texto cortado
        const cuts = fixOverflowingText();
        const after = qualityNowSync();
        const endScore = qualityScore(after.totals);
        const endCount = after.blocks.flatMap(blockIssueList).length;

        if (endScore >= startScore) {
            restore();
            runQualityMeasure();
            showToast('No encontré un ajuste que mejore el texto: revísalo a mano (se pueden pulsar los problemas para localizarlos)');
            return;
        }

        cuts.forEach(c => notes.push(c.action === 'widen' ? `${c.tag} ampliado` : `${c.tag} acortado (${c.removed} caracteres)`));
        saveStateToLocalStorage();
        renderA4Page();
        renderInspectorList();
        syncTypoControls();
        runQualityMeasure();
        showToast(`Corregido: ${startCount - endCount > 0 ? startCount - endCount : 'algunos'} de ${startCount} problemas${endCount ? `; quedan ${endCount} por revisar` : ''}${notes.length ? ' · ' + notes.join(' · ') : ''}`);
    } catch (err) {
        console.error('Corrección automática:', err);
        restore();
        showToast('No se pudo corregir automáticamente');
    } finally {
        autofixRunning = false;
    }
}

/**
 * Solo los textos cortados, en toda la pieza (en el fanzine recorre las 9 hojas). Lo usa la revisión previa a exportar.
 * Devuelve cuántos textos se acortaron.
 */
async function autoFixOverflowEverywhere() {
    saveNow();
    autofixLeftover = [];
    let count = 0;
    if (zineActive()) {
        await zineWithPanels(async () => {
            for (let i = 0; i <= ZINE_PAGE_COUNT; i++) {
                zineGoto(i);
                count += fixOverflowingText({ flow: true }).length;
            }
        });
    } else if (typeof magazineActive === 'function' && magazineActive()) {
        const spreads = magazineSpreads(state.magazine.count);
        await magazineWithSpreads(async () => {
            for (const s of spreads) {
                magazineGotoSpread(s.index);
                count += fixOverflowingText({ flow: true }).length;
            }
        });
    } else if (typeof socialActive === 'function' && socialActive()) {
        const countSlides = state.social.count;
        await socialWithSlides(async () => {
            for (let i = 0; i < countSlides; i++) {
                socialGoto(i);
                count += fixOverflowingText({ flow: true }).length;
            }
        });
    } else {
        count = fixOverflowingText({ flow: true }).length;
    }
    saveStateToLocalStorage();
    renderA4Page();
    renderInspectorList();
    runQualityMeasure();
    return count;
}
