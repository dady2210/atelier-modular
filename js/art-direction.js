// Controlador UI de ART DIRECTION ENGINE (Fase 2):
// Flujo guiado de 3 pasos (Analizar → 3 Direcciones Artísticas → Plan y Aplicar) + Modo Automático 1 clic.
// Toda la lógica creativa y de validación vive en js/lib/art-director.js y js/lib/design-spec.js.

const adState = {
    textFlow: null,
    sizeHint: null,
    formatTouched: false,
    autoFix: true,
    pendingSigs: new Set(),
    review: null,
    fixLog: null,
    integrity: null,
    adapter: 'offline',
    variantSeed: 0,
    analysis: null,
    proposals: [],
    selectedIndex: 0,
    lastSpec: null
};

const AD_SESSION_API_KEY = 'atelier_ad_api_key_session';
const AD_ROLE_LABELS = {
    cover: 'Portada',
    opener: 'Apertura',
    feature: 'Artículo',
    photo_essay: 'Ensayo foto',
    data_spread: 'Datos / KPIs',
    quote_feature: 'Cita gráfica',
    manifesto: 'Manifiesto',
    editorial_mix: 'Mix editorial',
    rest: 'Descanso visual',
    closing: 'Cierre',
    back: 'Contraportada'
};
const AD_DENSITY_LABELS = {
    airy: 'Aireada',
    balanced: 'Equilibrada',
    dense: 'Densa / Datos',
    monumental: 'Monumental'
};

function openArtDirectionModal() {
    const modal = document.getElementById('art-direction-modal');
    if (!modal) return;
    if (typeof closeHeaderMenus === 'function') closeHeaderMenus();
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    const modeSel = document.getElementById('ad-mode');
    if (modeSel && !adState.analysis) {
        if (typeof magazineActive === 'function' && magazineActive()) modeSel.value = 'magazine';
        else if (typeof socialActive === 'function' && socialActive()) modeSel.value = 'social';
        else if (typeof zineActive === 'function' && zineActive()) modeSel.value = 'zine';
        else if (typeof infographicActive === 'function' && infographicActive()) modeSel.value = 'infographic';
        syncAdFormatToMode(modeSel.value);
    }
    const rawEl = document.getElementById('ad-raw-text');
    if (rawEl && !rawEl.value.trim()) loadEditorContentIntoArtDirection({ silent: true });
    onAdAdapterChange(document.getElementById('ad-adapter')?.value || adState.adapter);
    if (typeof initAdResearch === 'function') initAdResearch();
    if (!adState.analysis) runContentAnalysis({ silent: true });
    else renderArtDirectionState();
}

function closeArtDirectionModal() {
    const modal = document.getElementById('art-direction-modal');
    if (!modal) return;
    modal.classList.add('hidden');
    modal.classList.remove('flex');
}

function onAdAdapterChange(val) {
    adState.adapter = ['offline', 'prompt_json', 'api'].includes(val) ? val : 'offline';
    const sel = document.getElementById('ad-adapter');
    if (sel) sel.value = adState.adapter;
    const pBox = document.getElementById('ad-adapter-prompt-box');
    const aBox = document.getElementById('ad-adapter-api-box');
    if (pBox) pBox.classList.toggle('hidden', adState.adapter !== 'prompt_json');
    if (aBox) aBox.classList.toggle('hidden', adState.adapter !== 'api');
    if (adState.adapter === 'api') {
        const keyEl = document.getElementById('ad-api-key');
        try { if (keyEl && !keyEl.value) keyEl.value = sessionStorage.getItem(AD_SESSION_API_KEY) || ''; } catch (e) { /* sin storage */ }
    }
}

function loadEditorContentIntoArtDirection(opts = {}) {
    const mods = (typeof state !== 'undefined' && state.modules) ? state.modules : {};
    const titleEl = document.getElementById('ad-title');
    const topicEl = document.getElementById('ad-topic');
    const rawEl = document.getElementById('ad-raw-text');
    const themeName = (typeof EDITORIAL_THEMES !== 'undefined' && EDITORIAL_THEMES[state.currentTheme])
        ? EDITORIAL_THEMES[state.currentTheme].name
        : state.currentTheme;
    if (topicEl) topicEl.value = themeName || '';
    if (titleEl && mods.headline && mods.headline.text) titleEl.value = mods.headline.text;
    const chunks = [];
    if (mods.deck && mods.deck.text) chunks.push(mods.deck.text);
    if (mods.body1 && mods.body1.text) chunks.push(mods.body1.text);
    if (mods.quote && mods.quote.text) {
        chunks.push(`${mods.quote.text}${mods.quote.author ? ' — ' + mods.quote.author : ''}`);
    }
    if (mods.kpiStrip && Array.isArray(mods.kpiStrip.items) && mods.kpiStrip.items.length) {
        chunks.push(mods.kpiStrip.items.map(it => `${it.label}: ${it.value}`).join('\n'));
    }
    if (mods.chartPrimary && Array.isArray(mods.chartPrimary.series) && mods.chartPrimary.series.length) {
        chunks.push(mods.chartPrimary.series.map(s => `${s.label}: ${s.value}`).join('\n'));
    }
    if (mods.dataTimeline && Array.isArray(mods.dataTimeline.steps) && mods.dataTimeline.steps.length) {
        chunks.push(mods.dataTimeline.steps.map(st => `${st.marker} — ${st.title}. ${st.detail}`).join('\n'));
    }
    if (rawEl) rawEl.value = chunks.filter(Boolean).join('\n\n');
    if (!opts.silent && typeof showToast === 'function') showToast('Contenido actual cargado en Dirección de Arte');
}

/** Formato de papel típico de cada modo, y los formatos que admite sin que el usuario tenga que cambiarlos. */
const AD_MODE_FORMAT = { magazine: 'a4', editorial: 'a4', zine: 'a7', social: 'ig_portrait', infographic: 'a4' };
const AD_MODE_FORMATS_OK = {
    zine: ['a7', 'a5', 'a4'],
    social: ['ig_portrait', 'ig_story', 'square'],
    magazine: ['a4', 'a3', 'a5', 'letter', 'square', 'a4l', 'a3l'],
    editorial: ['a4', 'a3', 'a5', 'letter', 'square', 'a4l', 'a3l'],
    infographic: null // admite cualquiera
};

/**
 * Al cambiar de modo, el formato de papel pasa solo al típico del modo (fanzine → A7, redes → Instagram 4:5…).
 * Si el usuario ya eligió un formato a mano y sigue siendo válido para el nuevo modo, se respeta.
 */
function syncAdFormatToMode(mode) {
    const sel = document.getElementById('ad-format');
    if (!sel) return;
    const def = AD_MODE_FORMAT[mode] || 'a4';
    const ok = AD_MODE_FORMATS_OK[mode];
    const keep = adState.formatTouched && (!ok || ok.includes(sel.value));
    if (!keep) { sel.value = def; adState.formatTouched = false; }
}

/** Hay propuestas importadas de una IA externa: no se regeneran al cambiar de modo o de formato. */
function adHasExternalProposals() {
    return adState.proposals.some(p => typeof p.id === 'string' && p.id.startsWith('ext_'));
}

function onAdModeChange(mode) {
    syncAdFormatToMode(mode);
    if (!adState.analysis) return;
    if (adHasExternalProposals()) {
        // Se conservan las propuestas importadas; el análisis y el plan se rehacen con el nuevo modo.
        adState.analysis = analyzeEditorialContent(readAdInputForm());
        rebuildPreviewSpec();
        renderArtDirectionState();
    } else {
        runContentAnalysis({ silent: true });
    }
}

function onAdFormatChange() {
    adState.formatTouched = true;
    if (!adState.analysis) return;
    rebuildPreviewSpec();
    renderArtDirectionState();
}

function readAdInputForm() {
    const mode = document.getElementById('ad-mode')?.value || 'magazine';
    const rawPages = parseInt(document.getElementById('ad-pages')?.value || '9', 10) || 9;
    const pageCount = mode === 'zine' ? 9 : Math.max(1, Math.min(16, rawPages));
    const paperFormat = document.getElementById('ad-format')?.value || (mode === 'social' ? 'ig_portrait' : (mode === 'zine' ? 'a7' : 'a4'));
    return {
        topic: document.getElementById('ad-topic')?.value || '',
        title: document.getElementById('ad-title')?.value || '',
        rawText: document.getElementById('ad-raw-text')?.value || '',
        objective: document.getElementById('ad-objective')?.value || '',
        audience: document.getElementById('ad-audience')?.value || '',
        mode,
        paperFormat,
        pageCount,
        theme: typeof state !== 'undefined' ? state.currentTheme : 'architecture',
        images: [state.modules && state.modules.heroImg, state.modules && state.modules.secondaryImg].filter(Boolean),
        // Fase 4: patrones abstractos elegidos en «Investigación visual» (solo rasgos, nunca las obras)
        referencePatterns: typeof adSelectedPatterns === 'function' ? adSelectedPatterns() : [],
        // Antología armada desde un feed (js/feed-source.js): rotula cada página con su nota
        anthology: adState.anthology || null
    };
}

function runContentAnalysis(opts = {}) {
    const input = readAdInputForm();
    adState.analysis = analyzeEditorialContent(input);
    adState.proposals = proposeArtDirections(adState.analysis, { variantSeed: adState.variantSeed });
    adState.selectedIndex = 0;
    rebuildPreviewSpec();
    renderArtDirectionState();
    if (!opts.silent && typeof showToast === 'function') {
        showToast(`Análisis listo: ${adState.analysis.opportunities.length} oportunidades gráficas detectadas`);
    }
}

function regenerateArtDirections() {
    if (!adState.analysis) runContentAnalysis({ silent: true });
    adState.variantSeed = (adState.variantSeed + 1) % 6;
    adState.proposals = proposeArtDirections(adState.analysis, { variantSeed: adState.variantSeed });
    adState.selectedIndex = 0;
    rebuildPreviewSpec();
    renderArtDirectionState();
    if (typeof showToast === 'function') showToast('Nuevas 3 direcciones artísticas generadas');
}

function selectArtDirectionProposal(idx) {
    if (!adState.proposals[idx]) return;
    adState.selectedIndex = idx;
    adState.pendingSigs.clear();
    rebuildPreviewSpec();
    renderArtDirectionState();
}

function updateCustomArtDirection(field, value) {
    const cur = adState.proposals[adState.selectedIndex];
    if (!cur) return;
    adState.proposals[adState.selectedIndex] = customizeArtDirection(cur, { [field]: value });
    rebuildPreviewSpec();
    renderArtDirectionState();
}

/** Opciones calculadas con el motor real para que el artículo quepa: un clic las aplica. */
function sizeHintHtml() {
    const h = adState.sizeHint;
    if (!h || !h.options.length) return ' Pega menos texto, añade páginas o usa un formato mayor.';
    const btn = (o) => {
        const what = [o.apply.paperFormat && o.apply.paperFormat !== readAdInputForm().paperFormat ? 'formato ' + String(o.apply.paperFormat).toUpperCase() : '', o.apply.pageCount && o.apply.pageCount !== readAdInputForm().pageCount ? o.apply.pageCount + ' ' + (o.apply.mode === 'social' ? 'placas' : 'páginas') : ''].filter(Boolean).join(' · ');
        return '<button type="button" onclick="applyAdSizeSuggestion(' + (o.apply.paperFormat ? "'" + o.apply.paperFormat + "'" : 'null') + ',' + (o.apply.pageCount || 'null') + ')" class="ml-1 mt-0.5 px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-200 text-[9.5px] hover:bg-amber-500/30" title="Se recalcula la propuesta con este tamaño">' + escapeHtml(o.label) + (what ? ' (' + escapeHtml(what) + ')' : '') + ' · ' + (o.fits ? 'cabe entero' : 'sobrarían ' + o.leftoverChars) + '</button>';
    };
    return ' Con el motor real, esto lo resuelve:' + h.options.map(btn).join('');
}

function applyAdSizeSuggestion(paperFormat, pageCount) {
    const fmt = document.getElementById('ad-format');
    const pages = document.getElementById('ad-pages');
    if (paperFormat && fmt) { fmt.value = paperFormat; adState.formatTouched = true; }
    if (pageCount && pages) pages.value = String(pageCount);
    if (adHasExternalProposals()) {
        adState.analysis = analyzeEditorialContent(readAdInputForm());
        rebuildPreviewSpec();
        renderArtDirectionState();
    } else {
        runContentAnalysis({ silent: true });
    }
    if (typeof showToast === 'function') showToast('Tamaño de la publicación ajustado al texto');
}

function rebuildPreviewSpec() {
    const cur = adState.proposals[adState.selectedIndex];
    if (!adState.analysis || !cur) { adState.lastSpec = null; return null; }
    const input = readAdInputForm();
    const res = buildDesignSpecFromDirection(adState.analysis, cur, {
        mode: input.mode,
        pageCount: input.pageCount,
        paperFormat: input.paperFormat,
        seed: adState.compSeed === undefined ? null : adState.compSeed, // semilla de composición (la fija quien automatiza; null = la derivada del texto)
        ctx: typeof projectCtx === 'function' ? projectCtx() : {}
    });
    adState.lastSpec = res.ok ? res.spec : null;
    adState.continuity = res.ok ? (res.continuity || null) : null;
    adState.textFlow = res.ok && res.composition ? (res.composition.textFlow || null) : null;
    adState.sizeHint = null;
    if (res.ok && adState.textFlow && adState.textFlow.leftoverChars > 0 && typeof suggestPublicationSize === 'function') {
        try { adState.sizeHint = suggestPublicationSize(adState.analysis, cur, input); } catch (err) { console.warn('Sugerencia de tamaño omitida:', err); }
    }
    if (res.ok && typeof reviewSpec === 'function') applyQualityToPreview(res);
    return res;
}

function renderMiniProposalPreview(p) {
    const bg = p.palette.paperBg || '#ffffff';
    const fg = (p.palette.paperTheme === 'black' || p.palette.paperTheme === 'navy') ? '#f4f4f5' : '#18181b';
    const acc = p.palette.accentColor || '#f59e0b';
    const isDark = p.palette.paperTheme === 'black' || p.palette.paperTheme === 'navy';
    const muted = isDark ? 'rgba(244,244,245,0.35)' : 'rgba(24,24,27,0.28)';
    const cols = p.grid.gridFamily === 'streetwear' ? '12px 1fr 1fr' : '1fr 1fr';
    const blockH = p.density === 'airy' ? '14px' : (p.density === 'dense' ? '26px' : '20px');
    const tilt = p.grid.gridFamily === 'constructivist' ? 'transform:rotate(-2deg);' : '';
    return `<div class="rounded-lg border border-zinc-700/80 overflow-hidden p-2 mb-2" style="background:${escapeHtml(bg)};color:${escapeHtml(fg)};min-height:74px;">` +
        `<div class="flex items-center justify-between text-[7px] font-mono uppercase pb-1 mb-1" style="border-bottom:1.5px solid ${escapeHtml(fg)};">` +
            `<span>${escapeHtml(p.grid.gridFamily)}</span>` +
            `<span style="color:${escapeHtml(acc)};font-weight:700;">${escapeHtml(p.typography.fontPair)}</span>` +
        `</div>` +
        `<div style="display:grid;grid-template-columns:${cols};gap:4px;${tilt}">` +
            `<div style="height:${blockH};background:${escapeHtml(acc)};border-radius:1px;"></div>` +
            `<div style="display:flex;flex-direction:column;gap:3px;justify-content:center;">` +
                `<div style="height:4px;width:90%;background:${escapeHtml(fg)};border-radius:1px;"></div>` +
                `<div style="height:3px;width:72%;background:${escapeHtml(muted)};border-radius:1px;"></div>` +
                `<div style="height:3px;width:54%;background:${escapeHtml(muted)};border-radius:1px;"></div>` +
            `</div>` +
            (p.grid.gridFamily === 'streetwear' ? `<div style="height:${blockH};background:${escapeHtml(muted)};border-radius:1px;"></div>` : '') +
        `</div>` +
    `</div>`;
}

function renderArtDirectionState() {
    const a = adState.analysis;
    const sumEl = document.getElementById('ad-analysis-summary');
    if (sumEl && a) {
        const oppChips = a.opportunities.map(o =>
            `<span class="px-2 py-0.5 rounded-full bg-zinc-800 border border-zinc-700 text-[10px] text-zinc-200" title="${escapeHtml(o.reason)}">${escapeHtml(o.label)} · ${Math.round(o.confidence * 100)}%</span>`
        ).join('');
        const statBadges = [
            `${a.wordCount} palabras`,
            `${a.metrics.length} KPIs`,
            `${a.comparisons.length} comparativas`,
            `${a.timeline.length} hitos`,
            `${a.quotes.length} citas`,
            `Dominio: ${a.domain}`,
            `Narrativa: ${a.narrative}`
        ].map(t => `<span class="text-[9.5px] font-mono text-zinc-400 bg-zinc-950/70 px-1.5 py-0.5 rounded border border-zinc-800">${escapeHtml(t)}</span>`).join('');
        const cl = a.cleanup;
        const cleanNote = cl && cl.removedCount
            ? `<details class="mb-1.5 text-[10px] text-zinc-400"><summary class="cursor-pointer text-emerald-400">Texto limpiado: se quitaron ${cl.removedCount} líneas de ruido de la web${cl.author ? ' · firma: ' + escapeHtml(cl.author) : ''}${cl.sources && cl.sources.length ? ' · fuentes: ' + escapeHtml(cl.sources.join(', ')) : ''}</summary>` +
              `<ul class="mt-1 space-y-0.5 font-mono">${cl.removed.map(r => `<li><span class="text-zinc-500">${escapeHtml(r.why)}:</span> ${escapeHtml(r.line)}</li>`).join('')}</ul></details>`
            : '';
        sumEl.innerHTML =
            cleanNote +
            `<div class="flex flex-wrap gap-1 mb-1.5">${statBadges}</div>` +
            `<div class="flex flex-wrap gap-1.5">${oppChips}</div>`;
    }

    const gridEl = document.getElementById('ad-proposals-grid');
    if (gridEl) {
        gridEl.innerHTML = adState.proposals.map((p, idx) => {
            const active = idx === adState.selectedIndex;
            const ring = active ? 'border-amber-500 bg-amber-500/10' : 'border-zinc-800 bg-zinc-900/70 hover:border-zinc-600';
            return `<button type="button" data-ad-proposal="${idx}" onclick="selectArtDirectionProposal(${idx})" class="text-left rounded-xl border ${ring} p-2.5 transition-all flex flex-col gap-1">` +
                renderMiniProposalPreview(p) +
                `<div class="flex items-center justify-between gap-2">` +
                    `<span class="text-[11.5px] font-bold text-zinc-100 truncate">${escapeHtml(p.name)}</span>` +
                    `<span class="text-[9.5px] font-mono text-amber-400 shrink-0">${p.score}/100</span>` +
                `</div>` +
                `<p class="text-[10px] text-zinc-400 leading-snug line-clamp-2">${escapeHtml(p.description)}</p>` +
                `<div class="flex flex-wrap gap-1 pt-1 text-[9px] font-mono text-zinc-300">` +
                    `<span class="px-1.5 py-0.5 rounded bg-zinc-950 border border-zinc-800">${escapeHtml(p.grid.gridFamily)}</span>` +
                    `<span class="px-1.5 py-0.5 rounded bg-zinc-950 border border-zinc-800">${escapeHtml(p.typography.fontPair)}</span>` +
                    `<span class="px-1.5 py-0.5 rounded bg-zinc-950 border border-zinc-800">${escapeHtml(AD_DENSITY_LABELS[p.density] || p.density)}</span>` +
                    `<span class="px-1.5 py-0.5 rounded bg-zinc-950 border border-zinc-800">WCAG ${p.palette.wcagRatio}:1</span>` +
                `</div>` +
                `<div class="text-[9px] text-zinc-500 truncate mt-0.5">Fuentes sugeridas: ${escapeHtml((p.typography.trendFonts || []).join(', ') || p.typography.fontPair)}</div>` +
                ((p.references && p.references.length) ? `<div class="text-[9px] text-cyan-400/90 truncate" title="Principios abstractos, no obras">Inspirado en: ${escapeHtml(p.references.map(r => r.name).join(' · '))}</div>` : '') +
            `</button>`;
        }).join('');
    }

    // Sincronizar barra de personalización con la propuesta activa
    const cur = adState.proposals[adState.selectedIndex];
    if (cur) {
        const setVal = (id, v) => { const el = document.getElementById(id); if (el && v !== undefined) el.value = v; };
        setVal('ad-cust-grid', cur.grid.gridFamily);
        setVal('ad-cust-font', cur.typography.fontPair);
        setVal('ad-cust-paper', cur.palette.paperTheme);
        setVal('ad-cust-accent', cur.palette.accentColor);
        setVal('ad-cust-filter', cur.photoTreatment);
        setVal('ad-cust-density', cur.density);
        setVal('ad-cust-dropcap', cur.typography.dropCapStyle);
    }

    renderAdContinuity();
    renderAdQuality();
    renderAdIntegrity();

    // Plan editorial de páginas
    const planEl = document.getElementById('ad-pages-plan');
    if (planEl && adState.lastSpec) {
        planEl.innerHTML = adState.lastSpec.pages.map(pg => {
            const mods = pg.elements.filter(e => e.type !== 'overprint').map(e => e.type).join(', ');
            return `<div class="rounded-lg bg-zinc-900/90 border border-zinc-800 px-2 py-1.5 text-[10px]">` +
                `<div class="flex items-center justify-between font-mono text-zinc-200"><span>Pág. ${pg.number}</span><span class="text-amber-400">${escapeHtml(AD_ROLE_LABELS[pg.role] || pg.role)}</span></div>` +
                `<div class="text-[9px] text-zinc-500 truncate mt-0.5">${escapeHtml(mods || 'Espacio libre')}</div>` +
                `<div class="text-[8.5px] text-cyan-400/80 truncate font-mono">${escapeHtml(((pg.continuityNote || '').split('· ')[1]) || '')}</div>` +
            `</div>`;
        }).join('');
    }
}

function applySelectedArtDirectionToEditor() {
    if (!adState.analysis) runContentAnalysis({ silent: true });
    const built = rebuildPreviewSpec();
    if (!built || !built.ok || !built.compiled || !built.compiled.ok) {
        const msg = (built && built.errors && built.errors[0]) || 'No se pudo compilar la dirección artística';
        if (typeof showToast === 'function') showToast(msg);
        return false;
    }
    if (typeof saveNow === 'function') saveNow();
    mergeIntoState(built.compiled.payload);
    if (typeof applyAllFromState === 'function') applyAllFromState();
    if (typeof hydrateDocumentImages === 'function') hydrateDocumentImages();
    if (typeof applyBankImages === 'function') applyBankImages({ theme: state.currentTheme });
    if (typeof saveStateToLocalStorage === 'function') saveStateToLocalStorage();
    closeArtDirectionModal();
    if (typeof showToast === 'function') {
        const fixed = adState.fixLog && adState.fixLog.applied ? ` · ${adState.fixLog.applied} corrección${adState.fixLog.applied === 1 ? '' : 'es'} de calidad` : '';
        showToast(`Dirección aplicada: ${built.spec.document.conceptName} (${built.spec.document.pageCount} pág.)${fixed}`);
    }
    return true;
}

function runAutoArtDirection() {
    const rawEl = document.getElementById('ad-raw-text');
    if (rawEl && !rawEl.value.trim()) loadEditorContentIntoArtDirection({ silent: true });
    runContentAnalysis({ silent: true });
    const pick = selectAutoArtDirection(adState.proposals, adState.analysis);
    const idx = adState.proposals.findIndex(p => p.id === pick.proposal.id);
    adState.selectedIndex = idx >= 0 ? idx : 0;
    const ok = applySelectedArtDirectionToEditor();
    if (ok && typeof showToast === 'function') showToast(`Modo Automático: ${pick.proposal.name} (${pick.proposal.score}/100)`);
    return ok;
}

function copyArtDirectionPrompt() {
    if (!adState.analysis) runContentAnalysis({ silent: true });
    const input = readAdInputForm();
    const prompt = buildArtDirectionPrompt(adState.analysis, input);
    const out = document.getElementById('ad-prompt-output');
    if (out) out.value = prompt;
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(prompt).catch(() => {});
    }
    if (typeof showToast === 'function') showToast('Prompt JSON de Dirección de Arte copiado');
}

/** Avisos de la importación: qué se reparó de la respuesta y qué valores se corrigieron o descartaron. Nada se cambia sin decirlo. */
function renderAdImportNotes(parsed) {
    let box = document.getElementById('ad-import-notes');
    if (!box) {
        const input = document.getElementById('ad-json-input');
        if (!input || !input.parentElement) return;
        box = document.createElement('div');
        box.id = 'ad-import-notes';
        box.className = 'text-[10px] leading-snug space-y-0.5';
        input.insertAdjacentElement('afterend', box);
    }
    const w = (parsed && parsed.warnings) || [];
    const e = (parsed && !parsed.ok && parsed.errors) || [];
    box.innerHTML = e.map(m => '<p class="text-rose-400">' + escapeHtml(m) + '</p>').join('') +
        (w.length ? '<p class="text-amber-300">La respuesta no era perfecta; esto se corrigió o se descartó (' + w.length + '):</p><ul class="list-disc pl-4 text-amber-200/80">' + w.slice(0, 12).map(m => '<li>' + escapeHtml(m) + '</li>').join('') + (w.length > 12 ? '<li>…y ' + (w.length - 12) + ' más</li>' : '') + '</ul>' : '') +
        (parsed && parsed.ok && !w.length ? '<p class="text-emerald-300">✓ La respuesta se leyó tal cual, sin correcciones.</p>' : '');
}

function importArtDirectionJsonReply() {
    const txt = document.getElementById('ad-json-input')?.value || '';
    if (!adState.analysis) runContentAnalysis({ silent: true });
    const parsed = parseExternalArtDirectionReply(txt, adState.analysis, typeof projectCtx === 'function' ? projectCtx() : {});
    renderAdImportNotes(parsed);
    if (!parsed.ok) {
        if (typeof showToast === 'function') showToast(parsed.errors[0] || 'JSON inválido');
        return false;
    }
    if (parsed.kind === 'spec') {
        adState.lastSpec = parsed.spec;
        const compiled = compileDesignSpecToProjectPatch(parsed.spec, typeof projectCtx === 'function' ? projectCtx() : {});
        if (!compiled.ok) {
            if (typeof showToast === 'function') showToast(compiled.errors[0] || 'DesignSpec no compatible');
            return false;
        }
        if (typeof saveNow === 'function') saveNow();
        mergeIntoState(compiled.payload);
        if (typeof applyAllFromState === 'function') applyAllFromState();
        if (typeof saveNow === 'function') saveNow();
        closeArtDirectionModal();
        if (typeof showToast === 'function') showToast('DesignSpec externo aplicado al editor');
        return true;
    }
    adState.proposals = parsed.proposals;
    adState.selectedIndex = 0;
    rebuildPreviewSpec();
    renderArtDirectionState();
    if (typeof showToast === 'function') showToast(`${parsed.proposals.length} propuestas externas importadas` + (parsed.warnings.length ? ` (${parsed.warnings.length} aviso${parsed.warnings.length === 1 ? '' : 's'})` : ''));
    return true;
}

async function runApiArtDirection() {
    const endpoint = (document.getElementById('ad-api-endpoint')?.value || '').trim();
    const model = (document.getElementById('ad-api-model')?.value || 'gpt-4o-mini').trim();
    const key = (document.getElementById('ad-api-key')?.value || '').trim();
    try { if (key) sessionStorage.setItem(AD_SESSION_API_KEY, key); } catch (e) { /* sin storage */ }
    if (!endpoint || !/^https:\/\//i.test(endpoint)) {
        if (typeof showToast === 'function') showToast('Introduce una URL https:// válida o usa Local Offline');
        return false;
    }
    if (!adState.analysis) runContentAnalysis({ silent: true });
    try {
        if (typeof showToast === 'function') showToast('Consultando Director de Arte remoto…');
        const payload = buildApiRequestPayload(adState.analysis, { model, pageCount: readAdInputForm().pageCount, mode: readAdInputForm().mode });
        const headers = { 'Content-Type': 'application/json' };
        if (key) headers.Authorization = `Bearer ${key}`;
        const res = await fetch(endpoint, { method: 'POST', headers, body: JSON.stringify(payload) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        const content = (data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || JSON.stringify(data);
        const inp = document.getElementById('ad-json-input');
        if (inp) inp.value = content;
        return importArtDirectionJsonReply();
    } catch (err) {
        console.warn('API Dirección de Arte no disponible, degradando a Local Offline:', err);
        runContentAnalysis({ silent: true });
        if (typeof showToast === 'function') showToast('API no disponible; se usó el motor Local Offline');
        return false;
    }
}

function exportCurrentDesignSpecJson() {
    if (!adState.lastSpec) {
        if (typeof extractDesignSpecFromState === 'function') {
            adState.lastSpec = extractDesignSpecFromState(buildPayload(), { ctx: projectCtx() });
        } else {
            return;
        }
    }
    const blob = new Blob([JSON.stringify(adState.lastSpec, null, 2)], { type: 'application/json;charset=utf-8' });
    if (typeof downloadBlob === 'function') {
        downloadBlob(blob, `atelier-design-spec-${Date.now()}.json`);
    } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `atelier-design-spec-${Date.now()}.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    if (typeof showToast === 'function') showToast('DesignSpec .JSON exportado');
}

// ---- Investigación visual (Fase 4) ---------------------------------------------------------------------------------
// Biblioteca = catálogo base de principios + referencias propias (IndexedDB, almacén `references`). Solo el patrón
// abstracto llega al Director de Arte y al Composition Engine; la procedencia y la licencia viajan con cada referencia.
const adResearch = { user: [], selected: new Set(), ready: false };
const AD_REF_ANALYSIS_WIDTH = 160;
const AD_REF_MAX_FILE_BYTES = 25 * 1024 * 1024;

function adLibrary() {
    return typeof buildLibrary === 'function' ? buildLibrary(adResearch.user) : [];
}

function adSelectedRefs() {
    const lib = adLibrary();
    return lib.filter(r => adResearch.selected.has(r.id));
}

function adSelectedPatterns() {
    return typeof toDirectorPatterns === 'function' ? toDirectorPatterns(adSelectedRefs()) : [];
}

async function initAdResearch() {
    if (!adResearch.ready) {
        adResearch.ready = true;
        try {
            const rows = typeof idbListReferences === 'function' ? await idbListReferences() : [];
            adResearch.user = rows.map(r => sanitizeReference(r)).filter(Boolean);
        } catch (err) {
            adResearch.user = [];
        }
    }
    initAdStudyForm();
    renderAdReferences();
}

function onAdReferenceSelectionChanged() {
    renderAdReferences();
    // El Director de Arte recalcula las 3 propuestas con los patrones elegidos.
    runContentAnalysis({ silent: true });
}

function toggleAdReference(id) {
    const ref = adLibrary().find(r => r.id === id);
    if (ref && ref.study && ref.study.status !== 'approved') { showToast('Aprueba el principio antes de usarlo: es de una IA externa y aún no lo has revisado'); return; }
    if (adResearch.selected.has(id)) adResearch.selected.delete(id);
    else if (adResearch.selected.size >= 6) { showToast('Máximo 6 referencias a la vez'); return; }
    else adResearch.selected.add(id);
    onAdReferenceSelectionChanged();
}

function investigateAdReferences() {
    if (!adState.analysis) runContentAnalysis({ silent: true });
    const matches = matchReferences(adState.analysis, adLibrary(), { limit: 3 });
    adResearch.selected = new Set(matches.map(m => m.ref.id));
    adResearch.lastWhy = {};
    matches.forEach(m => { adResearch.lastWhy[m.ref.id] = { score: m.score, why: m.why }; });
    onAdReferenceSelectionChanged();
    showToast(matches.length ? `Investigación: ${matches.map(m => m.ref.title).join(' · ')}` : 'No hay referencias en la biblioteca');
}

function renderAdReferences() {
    const srcEl = document.getElementById('ad-ref-sources');
    if (srcEl && !srcEl.children.length && typeof REFERENCE_SOURCES !== 'undefined') {
        srcEl.innerHTML = '<span class="text-[9.5px] text-zinc-500 self-center">Investiga a mano en:</span>' + REFERENCE_SOURCES.map(s =>
            `<a href="${escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(s.note)}" class="px-1.5 py-0.5 rounded-full border border-zinc-700 bg-zinc-900 hover:border-cyan-500 text-[9.5px] text-zinc-300">${escapeHtml(s.name)} ↗</a>`
        ).join('');
    }
    const listEl = document.getElementById('ad-ref-list');
    if (!listEl) return;
    const lib = adLibrary();
    listEl.innerHTML = lib.map(ref => {
        const on = adResearch.selected.has(ref.id);
        const prov = ref.provenance || {};
        const tags = (ref.pattern && ref.pattern.composeTags ? ref.pattern.composeTags.prefer : []).slice(0, 4);
        const why = adResearch.lastWhy && adResearch.lastWhy[ref.id];
        const study = ref.study || null;
        const pending = !!(study && study.status !== 'approved');
        const badge = study
            ? (pending
                ? `<span class="px-1 rounded bg-amber-500/15 text-[8.5px] text-amber-300" title="Generado por una IA externa y sin revisar">estudio · pendiente</span>`
                : `<span class="px-1 rounded bg-emerald-500/15 text-[8.5px] text-emerald-300" title="Principio de una IA externa, revisado y aprobado por ti">estudio · aprobado</span>`)
            : ref.origin === 'catalog'
            ? '<span class="px-1 rounded bg-zinc-800 text-[8.5px] text-zinc-400">principio</span>'
            : `<span class="px-1 rounded text-[8.5px] ${prov.complete ? 'bg-emerald-500/15 text-emerald-300' : 'bg-amber-500/15 text-amber-300'}" title="${escapeHtml((prov.notes || []).join('. ') || 'Procedencia completa')}">${escapeHtml(prov.licenseLabel || 'Sin especificar')}</span>`;
        const thumb = ref.thumb ? `<img src="${attrUrl(ref.thumb)}" alt="" class="w-9 h-12 object-cover rounded border border-zinc-700 shrink-0">` : '';
        const del = ref.origin === 'user' ? `<button type="button" onclick="event.stopPropagation(); deleteAdReference('${escapeHtml(ref.id)}')" title="Quitar de la biblioteca" class="text-[10px] text-zinc-500 hover:text-rose-400 shrink-0">✕</button>` : '';
        const studyExtra = study
            ? `<p class="text-[9px] ${study.confidence === 'low' ? 'text-rose-300/90' : 'text-zinc-500'} mt-0.5">Confianza de la IA: ${escapeHtml({ high: 'alta', medium: 'media', low: 'baja' }[study.confidence] || 'media')}${study.caveats ? ' · ' + escapeHtml(study.caveats) : ''}</p>` +
              (study.corrections && study.corrections.length ? `<p class="text-[9px] text-amber-300/80 mt-0.5" title="${escapeHtml(study.corrections.join(' | '))}">${study.corrections.length} valor(es) corregido(s) por no estar permitidos</p>` : '') +
              (pending ? `<div class="flex gap-1 mt-1"><button type="button" onclick="event.stopPropagation(); approveStudyRef('${escapeHtml(ref.id)}')" class="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[9px] font-bold">Aprobar</button><button type="button" onclick="event.stopPropagation(); deleteAdReference('${escapeHtml(ref.id)}')" class="px-1.5 py-0.5 rounded bg-zinc-800 border border-zinc-700 text-zinc-300 text-[9px]">Descartar</button></div>` : '')
            : '';
        return `<div role="button" tabindex="0" data-ad-ref="${escapeHtml(ref.id)}" onclick="toggleAdReference('${escapeHtml(ref.id)}')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();toggleAdReference('${escapeHtml(ref.id)}')}" class="flex gap-2 rounded-lg border ${on ? 'border-cyan-500 bg-cyan-500/10' : 'border-zinc-800 bg-zinc-900/70 hover:border-zinc-600'} p-1.5 cursor-pointer">` +
            thumb +
            `<div class="min-w-0 flex-1">` +
                `<div class="flex items-center justify-between gap-1"><span class="text-[10.5px] font-bold text-zinc-100 truncate">${on ? '✓ ' : ''}${escapeHtml(ref.title)}</span>${del}</div>` +
                `<div class="flex flex-wrap items-center gap-1 mt-0.5">${badge}<span class="text-[9px] font-mono text-zinc-500">${escapeHtml(ref.pattern.gridFamily)} · ${ref.pattern.columns} col · ${escapeHtml(ref.pattern.density)}</span></div>` +
                (ref.summary ? `<p class="text-[9.5px] text-zinc-400 leading-snug line-clamp-2 mt-0.5">${escapeHtml(ref.summary)}</p>` : `<p class="text-[9.5px] text-zinc-500 truncate mt-0.5">${escapeHtml([ref.author, ref.source].filter(Boolean).join(' · ') || 'Sin autoría indicada')}</p>`) +
                `<div class="flex flex-wrap gap-1 mt-0.5">${tags.map(t => `<span class="px-1 rounded bg-zinc-950 border border-zinc-800 text-[8.5px] font-mono text-cyan-300/90">${escapeHtml(t)}</span>`).join('')}</div>` +
                (why ? `<p class="text-[9px] text-cyan-400/80 mt-0.5">${why.score}/100 · ${escapeHtml(why.why.slice(0, 2).join('; '))}</p>` : '') +
                studyExtra +
            `</div></div>`;
    }).join('');
    const selEl = document.getElementById('ad-ref-selected');
    if (selEl) {
        const sel = adSelectedRefs();
        const bias = typeof patternsToBias === 'function' ? patternsToBias(sel.map(r => r.pattern)) : null;
        selEl.innerHTML = sel.length
            ? `<b class="text-cyan-300">${sel.length} patrón${sel.length === 1 ? '' : 'es'} activo${sel.length === 1 ? '' : 's'}:</b> ${escapeHtml(sel.map(r => r.title).join(' · '))}` +
              (bias && bias.preferTags.length ? ` <span class="text-zinc-500">— favorece: ${escapeHtml(bias.preferTags.slice(0, 5).join(', '))}${bias.avoidTags.length ? '; evita: ' + escapeHtml(bias.avoidTags.slice(0, 3).join(', ')) : ''}</span>` : '')
            : '<span class="text-zinc-500">Ninguna referencia activa: el Director de Arte decide solo por el contenido.</span>';
    }
}

// ---- Análisis de una imagen propia ---------------------------------------------------------------------------------
async function adLoadImage(file) {
    const url = URL.createObjectURL(file);
    try {
        return await loadImageElement(url);
    } finally {
        setTimeout(() => URL.revokeObjectURL(url), 5000);
    }
}

function adMakeThumb(img, maxSide = 96) {
    const k = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * k));
    c.height = Math.max(1, Math.round(img.naturalHeight * k));
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.6);
}

// ---- PDF como referencia: pdf.js se carga solo cuando se elige un PDF --------------------------------------------------
const AD_PDFJS_VERSION = '3.11.174';
const AD_PDFJS_URL = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/' + AD_PDFJS_VERSION + '/pdf.min.js';
const AD_PDFJS_WORKER = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/' + AD_PDFJS_VERSION + '/pdf.worker.min.js';
const AD_PDF_MAX_PAGES = 6;
let adPdfjsPromise = null;

function adIsPdf(file) {
    return !!file && (file.type === 'application/pdf' || /\.pdf$/i.test(file.name || ''));
}

function adLoadPdfjs() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (!adPdfjsPromise) {
        adPdfjsPromise = new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = AD_PDFJS_URL;
            script.onload = () => {
                if (!window.pdfjsLib) { adPdfjsPromise = null; reject(new Error('pdf.js no se inicializó')); return; }
                window.pdfjsLib.GlobalWorkerOptions.workerSrc = AD_PDFJS_WORKER;
                resolve(window.pdfjsLib);
            };
            script.onerror = () => { adPdfjsPromise = null; reject(new Error('No se pudo cargar pdf.js (¿sin conexión?)')); };
            document.head.appendChild(script);
        });
    }
    return adPdfjsPromise;
}

/** Primeras páginas de un PDF dibujadas en canvas (tamaño de análisis, no de lectura): [{ page, canvas, total }]. */
async function adRenderPdfPages(file, maxPages = AD_PDF_MAX_PAGES) {
    const lib = await adLoadPdfjs();
    const data = new Uint8Array(await file.arrayBuffer());
    const doc = await lib.getDocument({ data }).promise;
    const out = [];
    try {
        for (let n = 1; n <= Math.min(doc.numPages, maxPages); n++) {
            const page = await doc.getPage(n);
            const base = page.getViewport({ scale: 1 });
            const viewport = page.getViewport({ scale: Math.min(2, 640 / base.width) });
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(8, Math.round(viewport.width));
            canvas.height = Math.max(8, Math.round(viewport.height));
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            await page.render({ canvasContext: ctx, viewport }).promise;
            canvas.naturalWidth = canvas.width; // el análisis lee el tamaño igual que en una imagen
            canvas.naturalHeight = canvas.height;
            out.push({ page: n, canvas, total: doc.numPages });
        }
    } finally {
        try { doc.destroy(); } catch (e) { /* ignorar */ }
    }
    return out;
}

async function analyzeAdReferenceFile(file, meta) {
    return analyzeAdReferenceImage(await adLoadImage(file), meta);
}

async function analyzeAdReferenceImage(img, meta) {
    const k = Math.min(1, AD_REF_ANALYSIS_WIDTH / img.naturalWidth);
    const w = Math.max(8, Math.round(img.naturalWidth * k));
    const h = Math.max(8, Math.round(img.naturalHeight * k));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const px = ctx.getImageData(0, 0, w, h);
    const analysis = analyzeReferenceImage({ rgba: px.data, width: w, height: h });
    if (!analysis) throw new Error('analysis');
    const id = 'ref_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const pattern = derivePattern(analysis, { referenceId: id, name: meta.title, origin: 'user', publicationType: meta.publicationType });
    return sanitizeReference({
        id,
        title: meta.title,
        author: meta.author,
        source: meta.source,
        url: meta.url,
        license: meta.license,
        publicationType: meta.publicationType,
        notes: meta.notes,
        thumb: adMakeThumb(img),
        analysis,
        pattern
    });
}

async function addAdReferenceFromForm() {
    const fileInput = document.getElementById('ad-ref-file');
    const files = Array.from((fileInput && fileInput.files) || []).filter(f => /^image\//i.test(f.type) || adIsPdf(f));
    if (!files.length) { showToast('Elige una o varias imágenes o PDF de referencia'); return; }
    const val = (id) => (document.getElementById(id) ? document.getElementById(id).value : '');
    showToast(`Analizando ${files.length} referencia${files.length === 1 ? '' : 's'}…`);
    let added = 0;
    for (const file of files.slice(0, 12)) {
        if (file.size > AD_REF_MAX_FILE_BYTES) { showToast('Un archivo supera 25 MB y se omitió'); continue; }
        if (adIsPdf(file)) {
            try {
                const stemPdf = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'PDF';
                const pages = await adRenderPdfPages(file);
                for (const pg of pages) {
                    const rec = await analyzeAdReferenceImage(pg.canvas, {
                        title: (files.length === 1 && val('ad-ref-title').trim() ? val('ad-ref-title').trim() : stemPdf) + (pg.total > 1 ? ' · pág. ' + pg.page : ''),
                        author: val('ad-ref-author'),
                        source: val('ad-ref-source') || file.name,
                        url: val('ad-ref-url'),
                        license: val('ad-ref-license'),
                        publicationType: val('ad-ref-type'),
                        notes: val('ad-ref-notes')
                    });
                    if (!rec) continue;
                    adResearch.user.push(rec);
                    adResearch.selected.add(rec.id);
                    if (typeof idbPutReference === 'function') await idbPutReference(rec);
                    added++;
                }
                if (pages.length && pages[0].total > pages.length) showToast('PDF de ' + pages[0].total + ' páginas: se analizaron las ' + pages.length + ' primeras');
            } catch (err) {
                console.warn('PDF omitido:', file.name, err);
                showToast('No se pudo leer el PDF: ' + (err && err.message ? err.message : 'error'));
            }
            continue;
        }
        try {
            const stem = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
            const rec = await analyzeAdReferenceFile(file, {
                title: (files.length === 1 && val('ad-ref-title').trim()) || stem || 'Referencia',
                author: val('ad-ref-author'),
                source: val('ad-ref-source'),
                url: val('ad-ref-url'),
                license: val('ad-ref-license'),
                publicationType: val('ad-ref-type'),
                notes: val('ad-ref-notes')
            });
            if (!rec) continue;
            adResearch.user.push(rec);
            adResearch.selected.add(rec.id);
            if (typeof idbPutReference === 'function') await idbPutReference(rec);
            added++;
        } catch (err) {
            console.warn('Referencia omitida:', file.name, err);
        }
    }
    if (fileInput) fileInput.value = '';
    if (added) {
        onAdReferenceSelectionChanged();
        showToast(`${added} referencia${added === 1 ? '' : 's'} analizada${added === 1 ? '' : 's'}: se guardó su patrón, no la imagen`);
    } else {
        showToast('No se pudo analizar ningún archivo');
    }
}

async function deleteAdReference(id) {
    adResearch.user = adResearch.user.filter(r => r.id !== id);
    adResearch.selected.delete(id);
    if (adResearch.lastWhy) delete adResearch.lastWhy[id];
    if (typeof idbDeleteReference === 'function') await idbDeleteReference(id);
    onAdReferenceSelectionChanged();
}

function exportAdReferences() {
    const payload = { kind: 'atelier-references', version: 1, exportedAt: Date.now(), references: adResearch.user };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'atelier-referencias.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    showToast(`Biblioteca exportada (${adResearch.user.length} referencia${adResearch.user.length === 1 ? '' : 's'} propias)`);
}

async function importAdReferences(fileList) {
    const file = fileList && fileList[0];
    if (!file) return;
    try {
        const data = JSON.parse(await file.text());
        const raw = Array.isArray(data) ? data : (data && Array.isArray(data.references) ? data.references : []);
        let added = 0;
        for (const item of raw.slice(0, 200)) {
            const rec = sanitizeReference(item);
            if (!rec || adResearch.user.some(r => r.id === rec.id)) continue;
            adResearch.user.push(rec);
            if (typeof idbPutReference === 'function') await idbPutReference(rec);
            added++;
        }
        renderAdReferences();
        showToast(added ? `${added} referencia${added === 1 ? '' : 's'} importada${added === 1 ? '' : 's'}` : 'No había referencias nuevas válidas');
    } catch (err) {
        showToast('El archivo no es una biblioteca válida');
    }
}

// ---- Sesión de estudio con una IA externa ---------------------------------------------------------------------------
function initAdStudyForm() {
    const dl = document.getElementById('ad-study-topics');
    if (dl && !dl.children.length && typeof STUDY_TOPICS !== 'undefined') dl.innerHTML = STUDY_TOPICS.map(t => `<option value="${escapeHtml(t)}"></option>`).join('');
    const sel = document.getElementById('ad-study-type');
    if (sel && !sel.children.length && typeof PUBLICATION_TYPES !== 'undefined') {
        sel.innerHTML = PUBLICATION_TYPES.map(t => `<option value="${escapeHtml(t)}">${escapeHtml(PUBLICATION_TYPE_LABELS[t] || t)}</option>`).join('');
    }
}

function copyStudyPrompt() {
    initAdStudyForm();
    const topic = (document.getElementById('ad-study-topic')?.value || '').trim();
    if (!topic) { showToast('Escribe o elige primero la tradición o el diseñador que quieres estudiar'); return null; }
    const prompt = buildStudyPrompt({ topic, publicationType: document.getElementById('ad-study-type')?.value });
    const out = document.getElementById('ad-study-prompt');
    if (out) out.value = prompt;
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(prompt).catch(() => {});
    showToast('Prompt de estudio copiado: pégalo en tu IA y trae su respuesta');
    return prompt;
}

async function importStudyReply() {
    const txt = document.getElementById('ad-study-reply')?.value || '';
    const topic = (document.getElementById('ad-study-topic')?.value || '').trim();
    const res = parseStudyReply(txt, { topic, publicationType: document.getElementById('ad-study-type')?.value });
    const status = document.getElementById('ad-study-status');
    if (!res.ok) {
        if (status) status.innerHTML = `<p class="text-rose-400">${escapeHtml(res.errors[0])}</p>`;
        showToast(res.errors[0]);
        return false;
    }
    let replaced = 0;
    for (const rec of res.references) {
        const idx = adResearch.user.findIndex(r => r.id === rec.id);
        if (idx >= 0) { adResearch.user[idx] = rec; replaced++; } else adResearch.user.push(rec);
        if (typeof idbPutReference === 'function') { try { await idbPutReference(rec); } catch (err) { console.warn('No se pudo guardar el principio:', err); } }
    }
    renderAdReferences();
    if (status) {
        status.innerHTML = `<p class="text-emerald-300">✓ ${res.references.length} principio${res.references.length === 1 ? '' : 's'} importado${res.references.length === 1 ? '' : 's'} como pendiente${res.references.length === 1 ? '' : 's'}${replaced ? ` (${replaced} reemplaza${replaced === 1 ? '' : 'n'} a uno anterior)` : ''}. Revísalos en la lista de arriba y aprueba los que quieras usar.</p>` +
            ((res.repairs && res.repairs.length) ? `<p class="text-amber-300">La respuesta se reparó: ${escapeHtml(res.repairs.join('; '))}</p>` : '') +
            (res.corrections.length ? `<p class="text-amber-300">Se corrigieron ${res.corrections.length} valor(es) que no estaban permitidos:</p><ul class="list-disc pl-4 text-amber-200/80">${res.corrections.slice(0, 8).map(c => `<li>${escapeHtml(c)}</li>`).join('')}</ul>` : '');
    }
    const approveAll = document.getElementById('ad-study-approve-all');
    if (approveAll) approveAll.classList.remove('hidden');
    showToast(`${res.references.length} principio${res.references.length === 1 ? '' : 's'} de estudio pendiente${res.references.length === 1 ? '' : 's'} de tu aprobación`);
    return true;
}

async function approveStudyRef(id, { silent = false } = {}) {
    const idx = adResearch.user.findIndex(r => r.id === id);
    if (idx < 0) return false;
    adResearch.user[idx] = setStudyStatus(adResearch.user[idx], 'approved');
    if (typeof idbPutReference === 'function') { try { await idbPutReference(adResearch.user[idx]); } catch (err) { console.warn('No se pudo guardar la aprobación:', err); } }
    if (adResearch.selected.size < 6) adResearch.selected.add(id);
    if (!silent) { onAdReferenceSelectionChanged(); showToast('Principio aprobado y activo'); }
    return true;
}

async function approveAllStudyRefs() {
    const pending = adResearch.user.filter(r => r.study && r.study.status !== 'approved');
    for (const r of pending) await approveStudyRef(r.id, { silent: true });
    onAdReferenceSelectionChanged();
    const btn = document.getElementById('ad-study-approve-all');
    if (btn) btn.classList.add('hidden');
    showToast(pending.length ? `${pending.length} principio${pending.length === 1 ? '' : 's'} aprobado${pending.length === 1 ? '' : 's'}` : 'No hay principios pendientes');
}

// ---- Continuidad narrativa (Fase 5) ---------------------------------------------------------------------------------
const AD_BEAT_LABELS = { hook: 'Gancho', rise: 'Ascenso', climax: 'Clímax', rest: 'Descanso', resolution: 'Resolución', close: 'Cierre' };

/** Curva de tensión de la publicación como SVG: un punto por página, el clímax destacado y los descansos marcados. */
function adTensionSvg(arc) {
    const n = arc.length;
    if (!n) return '';
    const W = 320, H = 54, padX = 14, padY = 8;
    const x = (i) => (n === 1 ? W / 2 : padX + (i * (W - 2 * padX)) / (n - 1));
    const y = (t) => H - padY - t * (H - 2 * padY);
    const path = arc.map((a, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(a.tension).toFixed(1)}`).join(' ');
    const dots = arc.map((a, i) => {
        const fill = a.climax ? '#f59e0b' : (a.rest ? '#22d3ee' : '#a1a1aa');
        return `<circle cx="${x(i).toFixed(1)}" cy="${y(a.tension).toFixed(1)}" r="${a.climax ? 4 : 2.8}" fill="${fill}"><title>Pág. ${a.page} · ${AD_BEAT_LABELS[a.beat] || a.beat} · tensión ${Math.round(a.tension * 100)} %</title></circle>`;
    }).join('');
    return `<svg viewBox="0 0 ${W} ${H}" class="w-full h-14" role="img" aria-label="Curva de tensión narrativa"><path d="${path}" fill="none" stroke="#52525b" stroke-width="1.4"/>${dots}</svg>`;
}

function renderAdContinuity() {
    const box = document.getElementById('ad-continuity');
    if (!box) return;
    const c = adState.continuity;
    if (!c || !c.arc || c.arc.length < 2) { box.classList.add('hidden'); box.innerHTML = ''; return; }
    box.classList.remove('hidden');
    const audit = c.audit || { score: 0, checks: [], issues: [] };
    const scoreCls = audit.score >= 85 ? 'text-emerald-400' : audit.score >= 65 ? 'text-amber-400' : 'text-rose-400';
    const beats = c.arc.map(a => `<span class="px-1 rounded bg-zinc-900 border border-zinc-800 text-[8.5px] font-mono ${a.climax ? 'text-amber-300' : (a.rest ? 'text-cyan-300' : 'text-zinc-400')}" title="Pág. ${a.page}">${a.page}·${escapeHtml(AD_BEAT_LABELS[a.beat] || a.beat)}</span>`).join('');
    const bridges = [];
    if (c.spreadBridges && c.spreadBridges.length) bridges.push(`${c.spreadBridges.length} puente${c.spreadBridges.length === 1 ? '' : 's'} que cruza${c.spreadBridges.length === 1 ? '' : 'n'} el lomo (pág. ${c.spreadBridges.map(b => `${b.left + 1}–${b.right + 1}`).join(', ')})`);
    if (c.bridgeSeams && c.bridgeSeams.length) bridges.push(`fotos puente entre placas ${c.bridgeSeams.map(s => `${s + 1}→${s + 2}`).join(', ')}`);
    const checks = (audit.checks || []).map(k => `<li class="flex items-start gap-1 text-[9.5px] ${k.ok ? 'text-zinc-400' : 'text-amber-300'}"><span class="shrink-0">${k.ok ? '✓' : '✕'}</span><span><b class="font-semibold">${escapeHtml(k.label)}</b> · ${escapeHtml(k.detail)}</span></li>`).join('');
    box.innerHTML =
        `<div class="flex items-center justify-between gap-2"><span class="text-[10.5px] font-bold uppercase tracking-wider text-cyan-400 font-mono">Continuidad narrativa</span><span class="text-[11px] font-mono ${scoreCls}" title="Auditoría de continuidad">${audit.score}/100</span></div>` +
        adTensionSvg(c.arc) +
        `<div class="flex flex-wrap gap-1">${beats}</div>` +
        (bridges.length ? `<p class="text-[10px] text-zinc-300">${escapeHtml(bridges.join(' · '))}</p>` : '') +
        `<ul class="grid grid-cols-1 md:grid-cols-2 gap-x-3 gap-y-0.5">${checks}</ul>`;
}

// ---- Revisión de calidad (Fase 6) -----------------------------------------------------------------------------------
const AD_SEVERITY = { error: ['Error', 'text-rose-400', 'bg-rose-500'], warn: ['Aviso', 'text-amber-400', 'bg-amber-500'], info: ['Nota', 'text-zinc-400', 'bg-zinc-500'] };

/** Identidad estable de una corrección entre revisiones (los ids f1, f2… cambian). */
function adFixSig(f) {
    return [f.type, f.page, f.element || f.id || '', f.type === 'style' ? JSON.stringify(f.patch) : ''].join('|');
}

function setAdAutoFix(on) {
    adState.autoFix = !!on;
    rebuildPreviewSpec();
    renderArtDirectionState();
}

/** Revisa la propuesta y, si procede, aplica las correcciones automáticas (y las elegidas a mano) antes de compilar. */
function applyQualityToPreview(res) {
    const before = reviewSpec(res.spec);
    const chosen = before.fixes.filter(f => f.type !== 'delegate' && ((adState.autoFix && f.auto) || adState.pendingSigs.has(adFixSig(f))));
    let review = before;
    adState.fixLog = null;
    if (chosen.length) {
        const patched = applyFixesToSpec(res.spec, chosen, { all: true });
        if (patched.applied.length) {
            const compiled = compileDesignSpecToProjectPatch(patched.spec, typeof projectCtx === 'function' ? projectCtx() : {});
            if (compiled && compiled.ok) {
                res.spec = compiled.spec || patched.spec;
                res.compiled = compiled;
                adState.lastSpec = res.spec;
                review = reviewSpec(res.spec);
                adState.fixLog = { applied: patched.applied.length, before: before.score, after: review.score, labels: patched.applied.map(f => f.label) };
            }
        }
    }
    adState.review = Object.assign({ source: 'spec' }, review);
}

/** Aplica a mano una corrección sugerida de la propuesta (se vuelve a compilar con ella). */
function applyQualityFixToPreview(sig) {
    adState.pendingSigs.add(sig);
    rebuildPreviewSpec();
    renderArtDirectionState();
}

/** Revisión del documento que hay ahora en el editor, con las mediciones reales de la pantalla. */
async function reviewCurrentDocument() {
    if (typeof reviewDocument !== 'function') return;
    const btn = document.getElementById('ad-btn-review-doc');
    if (btn) { btn.disabled = true; btn.textContent = 'Midiendo…'; }
    try {
        if (typeof saveNow === 'function') saveNow();
        let measured = [];
        if (typeof collectExportChecks === 'function') {
            try { measured = await collectExportChecks(); } catch (err) { console.warn('Medición previa no disponible:', err); }
        }
        const doc = buildPayload();
        adState.review = Object.assign({ source: 'doc', measuredCount: measured.length }, reviewDocument(doc, { measured }));
        adState.fixLog = null;
        renderAdQuality();
    } finally {
        if (btn) { btn.disabled = false; btn.textContent = 'Revisar el documento del editor'; }
    }
}

/** Corrige el documento del editor: las correcciones elegidas (o todas las automáticas) en un único cambio que Ctrl+Z deshace. */
async function applyDocumentQualityFixes(sig = null) {
    const rev = adState.review;
    if (!rev || rev.source !== 'doc') return 0;
    const pool = sig ? rev.fixes.filter(f => adFixSig(f) === sig) : rev.autoFixes;
    if (!pool.length) return 0;
    if (typeof saveNow === 'function') saveNow(); // punto de partida del historial
    let applied = 0;
    const pure = pool.filter(f => f.type !== 'delegate');
    if (pure.length) {
        const res = applyFixesToDocument(buildPayload(), pure, { all: true });
        if (res.applied.length) {
            const clean = sanitizeProject(res.doc, projectCtx());
            if (clean.ok) {
                mergeIntoState(clean.state);
                applyAllFromState();
                if (typeof hydrateDocumentImages === 'function') hydrateDocumentImages();
                saveStateToLocalStorage();
                applied += res.applied.length;
            }
        }
    }
    if (pool.some(f => f.type === 'delegate' && f.name === 'autoFixOverflowEverywhere') && typeof autoFixOverflowEverywhere === 'function') {
        applied += await autoFixOverflowEverywhere();
    }
    const before = rev.score;
    await reviewCurrentDocument();
    // Una corrección puede dejar a la vista otra (p. ej. un módulo movido cae sobre un fondo distinto): se repite, como mucho dos veces más.
    for (let pass = 0; pass < 2 && !sig && applied > 0; pass++) {
        const next = adState.review.autoFixes.filter(f => f.type !== 'delegate');
        if (!next.length) break;
        const res = applyFixesToDocument(buildPayload(), next, { all: true });
        if (!res.applied.length) break;
        const clean = sanitizeProject(res.doc, projectCtx());
        if (!clean.ok) break;
        mergeIntoState(clean.state);
        applyAllFromState();
        if (typeof hydrateDocumentImages === 'function') hydrateDocumentImages();
        saveStateToLocalStorage();
        applied += res.applied.length;
        await reviewCurrentDocument();
    }
    adState.fixLog = { applied, before, after: adState.review.score, labels: pool.map(f => f.label) };
    renderAdQuality();
    if (typeof showToast === 'function') showToast(applied ? `${applied} corrección${applied === 1 ? '' : 'es'} aplicada${applied === 1 ? '' : 's'} (${before} → ${adState.review.score}). Ctrl+Z las deshace` : 'No había nada que corregir automáticamente');
    return applied;
}

/** Copia al portapapeles el texto que la corrección automática quitó para que cupiera. */
function copyAutofixLeftover() {
    const text = typeof autofixLeftoverText === 'function' ? autofixLeftoverText() : '';
    if (!text) { showToast('No hay texto quitado'); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).catch(() => {});
    showToast('Texto quitado copiado al portapapeles');
}

function renderAdQuality() {
    const box = document.getElementById('ad-quality');
    if (!box) return;
    const rev = adState.review;
    if (!rev) { box.innerHTML = '<p class="text-[10px] text-zinc-500">Genera una propuesta o revisa el documento para ver la auditoría.</p>'; return; }
    const scoreCls = rev.score >= 90 ? 'text-emerald-400' : rev.score >= 75 ? 'text-lime-400' : rev.score >= 55 ? 'text-amber-400' : 'text-rose-400';
    const cats = rev.categories.map(c => {
        const bar = c.score >= 90 ? 'bg-emerald-500' : c.score >= 70 ? 'bg-amber-500' : 'bg-rose-500';
        return `<div title="${c.errors} error(es), ${c.warnings} aviso(s), ${c.infos} nota(s)"><div class="flex justify-between text-[9px] font-mono text-zinc-400"><span class="truncate">${escapeHtml(c.label)}</span><span>${c.score}</span></div><div class="h-1 rounded bg-zinc-800 overflow-hidden"><div class="h-full ${bar}" style="width:${c.score}%"></div></div></div>`;
    }).join('');
    const isDoc = rev.source === 'doc';
    const flow = !isDoc ? adState.textFlow : null;
    const flowNote = flow && flow.total > 0 && flow.leftoverChars > 0
        ? `<p class="text-[10px] text-amber-300">El artículo (${flow.total} caracteres) no cabe entero: en las cajas de cuerpo de estas páginas caben unos ${flow.placed}. Sobran ${flow.leftoverChars} caracteres que no se colocarán. ${sizeHintHtml()}</p>`
        : (flow && flow.total > 0 ? `<p class="text-[10px] text-emerald-300/90">El artículo cabe entero (${flow.placed} de ${flow.total} caracteres repartidos en orden por las páginas)${flow.trimmed ? ' · ' + flow.trimmed + ' titular(es), bajada(s) o cita(s) se ajustaron a su caja' : ''}.</p>` : '');
    const issues = rev.issues.slice(0, 14).map(i => {
        const sev = AD_SEVERITY[i.severity] || AD_SEVERITY.info;
        const fix = i.fixId ? rev.fixes.find(f => f.id === i.fixId) : null;
        let action = '';
        if (fix && fix.type !== 'delegate') {
            const sig = escapeHtml(adFixSig(fix)).replace(/'/g, '&#39;');
            if (isDoc) action = `<button type="button" onclick="applyDocumentQualityFixes('${sig}')" class="shrink-0 px-1.5 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[9px]" title="${escapeHtml(fix.label)}">Corregir</button>`;
            else if (!fix.auto || !adState.autoFix) action = `<button type="button" onclick="applyQualityFixToPreview('${sig}')" class="shrink-0 px-1.5 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[9px]" title="${escapeHtml(fix.label)}">Corregir</button>`;
        }
        return `<li class="flex items-start gap-1.5 text-[9.5px]"><span class="mt-1 w-1.5 h-1.5 rounded-full shrink-0 ${sev[2]}" title="${sev[0]}"></span><span class="flex-1 min-w-0"><b class="${sev[1]}">${i.page ? 'Pág. ' + i.page + ' · ' : ''}</b>${escapeHtml(i.message)}${i.suggestion ? `<span class="text-zinc-500"> — ${escapeHtml(i.suggestion)}</span>` : ''}</span>${action}</li>`;
    }).join('');
    const more = rev.issues.length > 14 ? `<li class="text-[9px] text-zinc-500">…y ${rev.issues.length - 14} hallazgo(s) más</li>` : '';
    const log = adState.fixLog
        ? `<p class="text-[10px] text-emerald-300">✓ ${adState.fixLog.applied} corrección${adState.fixLog.applied === 1 ? '' : 'es'} aplicada${adState.fixLog.applied === 1 ? '' : 's'}: puntuación ${adState.fixLog.before} → ${adState.fixLog.after}</p>` : '';
    const removed = typeof getAutofixLeftover === 'function' ? getAutofixLeftover() : [];
    const removedChars = removed.reduce((n, l) => n + l.text.length, 0);
    const removedNote = isDoc && removedChars > 0
        ? `<p class="text-[10px] text-amber-300">Para que cupiera, se quitaron ${removedChars} caracteres de ${removed.length} bloque(s). No se han perdido: <button type="button" onclick="copyAutofixLeftover()" class="underline hover:text-amber-200">copiar el texto quitado</button>.</p>` : '';
    const autoBtn = isDoc && rev.autoFixes.length
        ? `<button type="button" onclick="applyDocumentQualityFixes()" class="px-2.5 py-1 rounded bg-emerald-500 text-black font-bold text-[10px]">Corregir automáticamente (${rev.autoFixes.length})</button>` : '';
    box.innerHTML = flowNote +
        `<div class="flex items-center justify-between gap-2"><div class="text-[10px] text-zinc-400">${isDoc ? 'Documento en el editor' + (rev.measuredCount !== undefined ? ` · ${rev.measuredCount} medición(es) real(es)` : '') : 'Propuesta (vista previa)'} · ${rev.summary.pages} pág.</div><div class="text-right"><span class="text-lg font-mono font-bold ${scoreCls}">${rev.score}</span><span class="text-[10px] text-zinc-500">/100 · ${escapeHtml(rev.grade)}</span></div></div>` +
        `<div class="grid grid-cols-2 md:grid-cols-4 gap-x-3 gap-y-1.5">${cats}</div>` +
        `<div class="flex flex-wrap items-center justify-between gap-2"><span class="text-[10px] text-zinc-400">${rev.summary.errors} error(es) · ${rev.summary.warnings} aviso(s) · ${rev.summary.infos} nota(s)</span>${autoBtn}</div>` +
        log + removedNote +
        (issues ? `<ul class="space-y-1 max-h-44 overflow-y-auto pr-1">${issues}${more}</ul>` : '<p class="text-[10px] text-emerald-400">Sin hallazgos: la publicación supera la revisión.</p>');
}

// ---- Integración y exportación (Fase 7) ------------------------------------------------------------------------------
const AD_LEVEL = { ok: ['✓', 'text-emerald-400'], warn: ['!', 'text-amber-400'], error: ['✕', 'text-rose-400'] };
const AD_EXPORT_FNS = { exportProjectJSON: 1, exportPublicationPNGPack: 1, exportPageAsPNG: 1, openPdfDialog: 1, exportSocialPNG: 1, exportInfographicPNG: 1, exportPageAsSVG: 1 };

/** Comprueba, con el documento del editor, que guardar y reabrir no pierde nada, y calcula las salidas disponibles. */
async function verifyPublicationIntegrity() {
    if (typeof verifyRoundTrip !== 'function') return null;
    const btn = document.getElementById('ad-btn-verify');
    if (btn) { btn.disabled = true; btn.textContent = 'Verificando…'; }
    try {
        if (typeof flushSave === 'function') flushSave();
        const doc = buildPayload();
        const round = verifyRoundTrip(doc, sanitizeProject, projectCtx());
        const plan = planExports(doc);
        adState.integrity = { round, plan, verdict: summarizeIntegrity(round, plan, adState.review), at: Date.now() };
        renderAdIntegrity();
        return adState.integrity;
    } finally {
        if (btn) { btn.disabled = false; btn.textContent = 'Verificar guardado y exportación'; }
    }
}

/** Guarda la publicación en la biblioteca de proyectos del navegador (IndexedDB). */
async function saveDocumentAsProject() {
    if (typeof saveCurrentProject !== 'function') return null;
    const name = ((adState.analysis && adState.analysis.title) || ('Publicación ' + state.currentTheme)).slice(0, 80);
    const rec = await saveCurrentProject({ asNew: true, name, quiet: false });
    adState.integrity = Object.assign(adState.integrity || {}, { savedAs: rec ? (rec.name || name || 'Proyecto') : null });
    renderAdIntegrity();
    return rec;
}

function runPublicationExport(fnName) {
    if (!AD_EXPORT_FNS[fnName] || typeof window[fnName] !== 'function') return;
    if (fnName === 'openPdfDialog') closeArtDirectionModal();
    return window[fnName]();
}

function renderAdIntegrity() {
    const box = document.getElementById('ad-integrity');
    if (!box) return;
    let st = adState.integrity;
    if (!st || !st.plan) {
        let plan = null;
        try { plan = typeof planExports === 'function' ? planExports(buildPayload()) : null; } catch (e) { plan = null; }
        st = Object.assign({}, st || {}, { plan });
    }
    if (!st.plan) { box.innerHTML = ''; return; }
    const verdict = st.verdict;
    const items = verdict ? verdict.items.map(i => { const lv = AD_LEVEL[i.level] || AD_LEVEL.warn; return `<li class="flex gap-1.5 text-[9.5px]"><span class="${lv[1]} font-bold w-3 shrink-0 text-center">${lv[0]}</span><span class="flex-1 min-w-0 text-zinc-300">${escapeHtml(i.text)}</span></li>`; }).join('') : '';
    const head = verdict
        ? `<p class="text-[10.5px] font-bold ${verdict.ready ? 'text-emerald-400' : 'text-amber-400'}">${verdict.ready ? 'Lista para exportar' : (verdict.errors ? 'Hay errores antes de exportar' : 'Revisa estos avisos antes de exportar')} · ${st.plan.pages} pág. · ${st.round && st.round.bytes ? Math.round(st.round.bytes / 1024) + ' KB' : ''}</p>`
        : '<p class="text-[10px] text-zinc-500">Pulsa «Verificar» para comprobar que el proyecto se guarda y se reabre sin pérdida.</p>';
    const outs = st.plan.outputs.map(o => `<button type="button" data-export="${escapeHtml(o.id)}" onclick="runPublicationExport('${escapeHtml(o.fn)}')" class="text-left px-2 py-1.5 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-700" title="${escapeHtml(o.detail)}"><span class="block text-[10px] font-bold text-zinc-100">${escapeHtml(o.label)}${o.files > 1 ? ` <span class="font-mono text-cyan-400">×${o.files}</span>` : ''}</span><span class="block text-[9px] text-zinc-500">${escapeHtml(o.detail)}</span></button>`).join('');
    const saved = st.savedAs ? `<p class="text-[10px] text-emerald-300">✓ Guardado en Proyectos como «${escapeHtml(String(st.savedAs))}»</p>` : '';
    box.innerHTML = head + (items ? `<ul class="space-y-0.5">${items}</ul>` : '') + saved + `<div class="grid grid-cols-2 md:grid-cols-3 gap-1.5">${outs}</div>`;
}
