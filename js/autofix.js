// Corrección automática de lo habitual en el informe de calidad.
//
//   1. Microtipografía POR BLOQUE: para cada bloque con problemas prueba pequeñas variaciones de su espaciado entre letras y
//      entre palabras y de su equilibrado de líneas, y deja en ese bloque la que mejor lo mide (puntuación de lib/quality.js).
//      Nada cambia en el resto del documento: los ajustes se guardan en module.style del bloque.
//   2. Texto cortado: acorta los módulos de texto que no caben, por frases completas (o quitando palabras) hasta que quepan.
//   3. Si el resultado no mejora la puntuación inicial, no se cambia nada.
// Todo se puede deshacer con Ctrl+Z (es un único cambio de documento).

const AUTOFIX_TEXT_KEYS = ['body1', 'deck', 'quote', 'colophon'];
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

/** Acorta los textos que no caben en las páginas visibles. Devuelve [{ tag, removed }]. */
function fixOverflowingText() {
    const cuts = [];
    const q = measureQuality();
    q.blocks.filter(b => b.overflow && AUTOFIX_TEXT_KEYS.includes(b.key)).forEach(block => {
        const mod = pageData(block.page).modules[block.key];
        if (!mod || mod.locked) return;
        const removed = fitModuleText(block.page, block.key);
        if (removed > 0) cuts.push({ tag: block.tag, removed });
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
    pages.forEach(page => Object.keys(pageData(page).modules).forEach(key => {
        const mod = pageData(page).modules[key];
        snapshot.push({ mod, text: mod.text, style: mod.style ? Object.assign({}, mod.style) : undefined });
    }));
    const restore = () => {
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

        cuts.forEach(c => notes.push(`${c.tag} acortado (${c.removed} caracteres)`));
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
    let count = 0;
    if (zineActive()) {
        await zineWithPanels(async () => {
            for (let i = 0; i <= ZINE_PAGE_COUNT; i++) {
                zineGoto(i);
                count += fixOverflowingText().length;
            }
        });
    } else if (typeof magazineActive === 'function' && magazineActive()) {
        const spreads = magazineSpreads(state.magazine.count);
        await magazineWithSpreads(async () => {
            for (const s of spreads) {
                magazineGotoSpread(s.index);
                count += fixOverflowingText().length;
            }
        });
    } else if (typeof socialActive === 'function' && socialActive()) {
        const countSlides = state.social.count;
        await socialWithSlides(async () => {
            for (let i = 0; i < countSlides; i++) {
                socialGoto(i);
                count += fixOverflowingText().length;
            }
        });
    } else {
        count = fixOverflowingText().length;
    }
    saveStateToLocalStorage();
    renderA4Page();
    renderInspectorList();
    runQualityMeasure();
    return count;
}
