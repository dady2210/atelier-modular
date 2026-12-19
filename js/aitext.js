// Contenido con IA (sin API): genera un prompt para pegar en cualquier IA y lee su respuesta con etiquetas
// ([TITULAR], [CUERPO]…) para rellenar las páginas. La lógica pura está en js/lib/aitext.js.
//
// El contenido NO depende de la plantilla que haya en ese momento: cada página pide los campos de todas las plantillas que
// puede llegar a usar, con el máximo de caracteres de la caja más pequeña de ellas. Así el texto cabe aunque luego cambies de
// plantilla (Aleatorio, otra retícula…) y no quedan módulos con el texto de antes.

const aiState = { parsed: null, targets: [] };
const AI_TAG_ORDER = ['CABECERA', 'TITULAR', 'BAJADA', 'KPI', 'GRAFICO1', 'GRAFICO2', 'PASOS', 'CUERPO', 'CITA', 'AUTOR', 'FUENTE', 'COLOFON', 'FOTO'];
// Parámetros de tipo por campo para estimar cuánto cabe: [módulo, tamaño de letra (pt), interlineado, mínimo, máximo]
const AI_FIT = {
    TITULAR: ['headline', 20, 22, 20, 90],
    BAJADA: ['deck', 9, 11, 40, 200],
    CITA: ['quote', 11, 14, 40, 160],
    COLOFON: ['colophon', 7, 9, 60, 260]
};

/** Páginas que se pueden rellenar ahora: [{ key, number, label, poster, fields:[{ tag, max }] }] en orden de lectura. */
function aiTargets() {
    let list;
    if (zineActive()) {
        list = zinePageKeys().map((key, i) => ({
            key, index: i, number: i + 1, poster: i === ZINE_POSTER_INDEX,
            label: { cover: 'portada', inner: 'interior', back: 'contraportada', poster: 'reverso: cartel grande' }[zineRole(i)]
        }));
    } else if (typeof magazineActive === 'function' && magazineActive()) {
        list = magazinePageKeys().map((key, i) => ({
            key, number: i + 1,
            label: { cover: 'portada', inner: 'interior', back: 'contraportada' }[magazinePageRole(i, state.magazine.count)]
        }));
    } else if (typeof socialActive === 'function' && socialActive()) {
        list = socialPageKeys().map((key, i) => ({
            key, number: i + 1,
            label: 'placa ' + socialSlideRole(i, state.social.count, state.social.kind)
        }));
    } else if (typeof infographicActive === 'function' && infographicActive()) {
        if (typeof ensureInfographicSpreadSync === 'function') ensureInfographicSpreadSync();
        const isInfogSpread = typeof infographicIsSpread === 'function' && infographicIsSpread();
        list = infographicPageKeys().map((key, i) => ({
            key, number: i + 1,
            label: isInfogSpread
                ? (key === 'left' ? 'infografía pág. izquierda' : 'infografía pág. derecha')
                : (state.infographic.format === 'ig_carousel' ? `lámina infográfica ${i + 1}` : 'infografía principal')
        }));
    } else if (state.viewMode === 'spread') {
        list = [{ key: 'left', number: 1, label: 'página izquierda' }, { key: 'right', number: 2, label: 'página derecha' }];
    } else {
        list = [{ key: 'right', number: 1, label: '' }];
    }
    list.forEach(t => { t.fields = aiFieldsFor(t); });
    return list;
}

/** Plantillas que puede llegar a usar una página (en el fanzine, solo las de su papel: portada, interior…). */
function aiTemplatesOf(target) {
    if (target.index === undefined) return currentFamilyTemplates(target.key);
    const all = zineTemplatesFor(target.index);
    return zineAllowedTemplates(target.index, all.length).map(i => all[i]);
}

/** Tamaño aproximado (pt de diseño) de una ranura de la retícula en una página, sin necesidad de que esté dibujada. */
function aiSlotSize(target, slot) {
    const metrics = target.index !== undefined ? ZINE_METRICS[target.poster ? 'poster' : 'panel'] : null;
    const { w, h } = getSheetDesignSize(metrics ? metrics.paperFormat : state.paperFormat);
    const margin = metrics ? metrics.margin : state.margin;
    const gap = metrics ? metrics.gap : getGridGap();
    let insetW = 2 * margin, insetH = 2 * margin;
    if (typeof socialActive === 'function' && socialActive() && target.index === undefined) {
        const si = socialContentInsets();
        insetW = si.left + si.right;
        insetH = si.top + si.bottom;
    } else if (state.gridFamily === 'vandegraaf') { insetW = w / 3; insetH = h / 3; }
    else if (state.gridFamily === 'brutalist') { insetW = 0; insetH = 0; }
    else if (isBrockmann() && target.index === undefined) { const g = brockmannGrid(); insetW = g.left + g.right; insetH = g.top + g.bottom; }
    const cellW = (w - insetW - gap * (state.cols - 1)) / state.cols;
    const cellH = (h - insetH - gap * (state.rows - 1)) / state.rows;
    return { w: cellW * slot.cs + gap * (slot.cs - 1), h: cellH * slot.rs + gap * (slot.rs - 1) };
}

function aiFieldsFor(target) {
    const templates = aiTemplatesOf(target);
    const metrics = target.index !== undefined ? ZINE_METRICS[target.poster ? 'poster' : 'panel'] : null;
    const step = metrics ? metrics.baselineStep : state.baselineStep;
    const bodySize = metrics ? (target.poster ? 10 : 7.5) : 10.5;
    const specs = Object.assign({}, AI_FIT, { CUERPO: ['body1', bodySize, step, 80, 1500] });

    // Máximo = el de la caja más pequeña de todas las plantillas posibles que muestran ese módulo.
    const capacity = (key, fontSize, lineStep, min, max) => {
        const sizes = templates.filter(t => t.slots[key]).map(t => aiSlotSize(target, t.slots[key]));
        if (!sizes.length) return undefined; // ninguna plantilla de esta página lo muestra
        const smallest = Math.min(...sizes.map(b => estimateChars({ w: b.w, h: b.h, fontSize, lineStep })));
        return Math.max(min, Math.min(max, smallest));
    };
    const shows = (key) => templates.some(t => t.slots[key]);
    const isInfog = typeof infographicActive === 'function' && infographicActive();
    const out = [];
    if (shows('masthead')) out.push({ tag: 'CABECERA', max: 30 });
    Object.keys(specs).forEach(tag => {
        if (isInfog && tag === 'COLOFON') return;
        const [key, size, lineStep, min, max] = specs[tag];
        const cap = capacity(key, size, lineStep, min, max);
        if (cap !== undefined) out.push({ tag, max: cap });
    });
    if (shows('quote')) out.push({ tag: 'AUTOR', max: 30 });
    if (isInfog) {
        if (shows('kpiStrip')) out.push({ tag: 'KPI', max: null });
        if (shows('chartPrimary')) out.push({ tag: 'GRAFICO1', max: null });
        if (shows('chartSecondary')) out.push({ tag: 'GRAFICO2', max: null });
        if (shows('dataTimeline')) out.push({ tag: 'PASOS', max: null });
        if (shows('colophon')) out.push({ tag: 'FUENTE', max: capacity('colophon', 7, Math.max(8, step * 0.5), 60, 220) || 220 });
    }
    if (shows('heroImg') || shows('secondaryImg')) out.push({ tag: 'FOTO', max: null });
    return out.sort((a, b) => AI_TAG_ORDER.indexOf(a.tag) - AI_TAG_ORDER.indexOf(b.tag));
}

function aiThemeList() {
    return Object.keys(EDITORIAL_THEMES).map(id => ({ id, name: EDITORIAL_THEMES[id].name.split(/[\s&]+/)[0], badge: EDITORIAL_THEMES[id].badge }));
}

function aiScopeLabel(targets) {
    const n = targets.length;
    if (zineActive()) {
        const regular = targets.filter(t => !t.poster).length;
        const hasPoster = targets.some(t => t.poster);
        return `${regular} páginas${hasPoster ? ' + reverso' : ''} · Fanzine`;
    }
    if (typeof magazineActive === 'function' && magazineActive()) return `${n} página${n === 1 ? '' : 's'} · Revista`;
    if (typeof socialActive === 'function' && socialActive()) return `${n} placa${n === 1 ? '' : 's'} · Redes sociales`;
    if (typeof infographicActive === 'function' && infographicActive()) {
        if (typeof infographicIsSpread === 'function' && infographicIsSpread()) return `${n} páginas · Infografía (doble pliego)`;
        if (state.infographic.format === 'ig_carousel') return `${n} placas · Infografía (carrusel IG)`;
        return `${n} lámina · Infografía`;
    }
    if (state.viewMode === 'spread') return `${n} páginas · Doble pliego`;
    return '1 página · Página simple';
}

function aiGeneratePrompt(targets = aiTargets()) {
    const topic = document.getElementById('ai-topic').value;
    const mode = (typeof infographicActive === 'function' && infographicActive()) ? 'infographic' : 'editorial';
    const spread = typeof infographicIsSpread === 'function' && infographicIsSpread();
    return buildAiPrompt({ topic, pages: targets, themes: aiThemeList(), mode, spread });
}

function aiRefreshPrompt() {
    const targets = aiTargets();
    const badge = document.getElementById('ai-scope-badge');
    if (badge) badge.textContent = aiScopeLabel(targets);
    const box = document.getElementById('ai-prompt');
    if (box) box.value = aiGeneratePrompt(targets);
}

async function aiCopyPrompt() {
    aiRefreshPrompt();
    const box = document.getElementById('ai-prompt');
    try {
        await navigator.clipboard.writeText(box.value);
        showToast('Prompt copiado: pégalo en tu IA');
    } catch (err) {
        box.focus(); box.select();
        let ok = false;
        try { ok = document.execCommand('copy'); } catch (e) { /* sin portapapeles */ }
        showToast(ok ? 'Prompt copiado: pégalo en tu IA' : 'Selecciona el texto del prompt y cópialo (Ctrl+C)');
    }
}

function openAiDialog() {
    const modal = document.getElementById('ai-modal');
    if (!modal) return;
    aiState.parsed = null;
    document.getElementById('ai-preview').innerHTML = '';
    document.getElementById('ai-apply-btn').disabled = true;
    aiRefreshPrompt();
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    document.getElementById('ai-topic').focus();
}

function closeAiDialog() {
    const modal = document.getElementById('ai-modal');
    if (!modal) return;
    modal.classList.add('hidden');
    modal.classList.remove('flex');
}

/** Página de destino de cada bloque de la respuesta. */
function aiMapPages(parsed, targets) {
    const regular = targets.filter(t => !t.poster);
    return parsed.pages.map(p => ({ target: p.poster ? targets.find(t => t.poster) : regular[p.index], reply: p })).filter(x => x.target);
}

/** Valor final de un campo: recortado por frases completas si se pasa del máximo (si el recorte está activado). */
function aiFieldValue(tag, value, target) {
    const info = target.fields.find(f => f.tag === tag);
    const trim = document.getElementById('ai-trim');
    if (!info || !info.max || !(trim ? trim.checked : true)) return { text: value, cut: false, max: info && info.max };
    const fitted = fitText(value, info.max, tag);
    return { text: fitted.text, cut: fitted.cut, max: info.max, from: value.length };
}

function aiUnderstandReply() {
    const targets = aiTargets();
    const text = document.getElementById('ai-reply').value;
    const parsed = parseAiReply(text, { pageCount: targets.filter(t => !t.poster).length });
    aiState.parsed = parsed;
    aiState.targets = targets;
    const mapped = aiMapPages(parsed, targets);
    const themeId = parsed.theme ? matchTheme(parsed.theme, aiThemeList()) : null;

    const html = [];
    if (parsed.theme) {
        html.push(`<div class="text-[11px] ${themeId ? 'text-emerald-400' : 'text-amber-400'}">Temática: ${escapeHtml(parsed.theme)} ${themeId ? '→ ' + escapeHtml(EDITORIAL_THEMES[themeId].badge) : '(no reconocida: se mantiene la actual)'}</div>`);
    }
    const isInfog = typeof infographicActive === 'function' && infographicActive();
    mapped.forEach(({ target, reply }) => {
        const data = pageData(target.key);
        const hasFuente = Object.prototype.hasOwnProperty.call(reply.fields, 'FUENTE');
        const rows = Object.keys(reply.fields).map(tag => {
            const spec = AI_FIELDS[tag];
            const mod = spec && spec.key ? data.modules[spec.key] : null;
            const v = aiFieldValue(tag, reply.fields[tag], target);
            let note = '', tone = 'text-zinc-500';
            if (isInfog && tag === 'COLOFON' && hasFuente) { note = 'omitido: en modo infografía [FUENTE] ya ocupa el colofón'; tone = 'text-amber-400'; }
            else if (spec && spec.key && !target.fields.some(f => f.tag === tag)) { note = 'esta página no usa este campo en ninguna de sus plantillas: se guarda pero no se verá'; tone = 'text-amber-400'; }
            else if (mod && mod.locked) { note = 'módulo bloqueado: no se cambia'; tone = 'text-amber-400'; }
            else if (v.cut) { note = `recortado por frases completas (de ${v.from} a ${v.text.length} caracteres; máximo ~${v.max})`; tone = 'text-sky-400'; }
            else if (v.max && v.text.length > v.max * 1.15) { note = `largo (${v.text.length} de ~${v.max} caracteres): se encogerá o se cortará`; tone = 'text-amber-400'; }
            else if (spec && spec.key && !data.currentSlots[spec.key]) { note = 'no se ve en la plantilla actual (se verá si cambia la plantilla)'; }
            const shown = v.text.length > 110 ? v.text.slice(0, 110) + '…' : v.text;
            return `<li class="flex gap-2 text-[11px] leading-snug"><span class="w-16 shrink-0 font-mono text-amber-400">${escapeHtml(tag)}</span><span class="min-w-0 flex-1 text-zinc-300 break-words">${escapeHtml(shown)}${note ? `<span class="block ${tone}">${escapeHtml(note)}</span>` : ''}</span></li>`;
        }).join('');
        const title = target.poster ? 'Reverso' : `Página ${target.number}${target.label ? ' · ' + target.label : ''}`;
        html.push(`<div class="rounded-lg border border-zinc-800 bg-zinc-950/60 p-2 space-y-1"><div class="text-[11px] font-semibold text-zinc-200">${escapeHtml(title)}</div><ul class="space-y-0.5">${rows}</ul></div>`);
    });
    const missing = targets.filter(t => !mapped.some(m => m.target === t));
    if (mapped.length && missing.length) {
        html.push(`<div class="text-[11px] text-zinc-500">Sin cambios en: ${missing.map(t => escapeHtml(t.poster ? 'reverso' : 'página ' + t.number)).join(', ')}</div>`);
    }
    parsed.warnings.forEach(w => html.push(`<div class="text-[11px] text-amber-400">${escapeHtml(w)}</div>`));
    if (!mapped.length && !parsed.warnings.length) html.push('<div class="text-[11px] text-amber-400">No se entendió nada de la respuesta.</div>');
    document.getElementById('ai-preview').innerHTML = html.join('');
    document.getElementById('ai-apply-btn').disabled = !mapped.length;
}

/** Escribe la respuesta en las páginas (respeta módulos bloqueados) y vuelve a elegir las fotos según el texto. */
async function aiApplyReply() {
    const parsed = aiState.parsed;
    if (!parsed) return;
    const targets = aiTargets();
    const mapped = aiMapPages(parsed, targets);
    if (!mapped.length) return;
    const themeId = parsed.theme ? matchTheme(parsed.theme, aiThemeList()) : null;
    if (themeId && themeId !== state.currentTheme) switchEditorialTheme(themeId, false);

    let applied = 0, cut = 0;
    const hints = {};
    const isInfog = typeof infographicActive === 'function' && infographicActive();
    mapped.forEach(({ target, reply }) => {
        const data = pageData(target.key);
        const hasFuente = Object.prototype.hasOwnProperty.call(reply.fields, 'FUENTE');
        Object.keys(reply.fields).forEach(tag => {
            if (isInfog && tag === 'COLOFON' && hasFuente) return;
            const spec = AI_FIELDS[tag];
            if (!spec) return;
            if (tag === 'FOTO') { hints[target.key] = reply.fields[tag]; return; }
            const mod = data.modules[spec.key];
            if (!mod || mod.locked) return;
            if (tag === 'KPI' && typeof parseAiKpiField === 'function') {
                const parsedKpi = parseAiKpiField(reply.fields[tag]);
                if (parsedKpi) {
                    mod.title = parsedKpi.title || 'INDICADORES CLAVE';
                    mod.items = parsedKpi.items;
                    applied++;
                }
                return;
            }
            if ((tag === 'GRAFICO1' || tag === 'GRAFICO2') && typeof parseAiChartField === 'function') {
                const parsedChart = parseAiChartField(reply.fields[tag], mod.chartType || 'bars');
                if (parsedChart) {
                    mod.chartType = parsedChart.chartType;
                    mod.title = parsedChart.title;
                    mod.subtitle = parsedChart.subtitle || '';
                    mod.unit = parsedChart.unit;
                    mod.note = parsedChart.note;
                    mod.series = parsedChart.series;
                    applied++;
                }
                return;
            }
            if (tag === 'PASOS' && typeof parseAiTimelineField === 'function') {
                const parsedTl = parseAiTimelineField(reply.fields[tag]);
                if (parsedTl) {
                    mod.title = parsedTl.title || 'CLAVES Y RECORRIDO';
                    mod.steps = parsedTl.steps;
                    applied++;
                }
                return;
            }
            const v = aiFieldValue(tag, reply.fields[tag], target);
            mod[spec.field] = normalizeText(v.text).slice(0, 20000);
            if (v.cut) cut++;
            applied++;
        });
    });
    ui.photoHints = hints;
    saveStateToLocalStorage();
    renderA4Page();
    renderInspectorList();
    if (typeof syncInfographicUI === 'function' && typeof infographicActive === 'function' && infographicActive()) syncInfographicUI();
    closeAiDialog();
    showToast(`Contenido aplicado: ${applied} campo${applied === 1 ? '' : 's'} en ${mapped.length} página${mapped.length === 1 ? '' : 's'}${cut ? ` (${cut} recortado${cut === 1 ? '' : 's'} por frases)` : ''}`);
    const webChk = document.getElementById('ai-fetch-web-photos');
    if (webChk && webChk.checked && typeof searchWebPhotos === 'function' && typeof applyPhotoListToDocument === 'function') {
        const topicEl = document.getElementById('ai-topic');
        const q = (topicEl && topicEl.value.trim()) || Object.values(hints)[0] || state.modules.headline.text;
        try {
            const found = await searchWebPhotos(q);
            if (found && found.length) {
                const placed = applyPhotoListToDocument(found);
                showToast(`Fotos de «${q}» aplicadas (${placed})`);
                return;
            }
        } catch (err) {
            console.warn('No se pudieron buscar fotos web para el tema IA:', err);
        }
    }
    await applyBankImages({ theme: state.currentTheme });
}
