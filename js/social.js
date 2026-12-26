// Modo Redes Sociales: Carruseles IG 4:5 (1080×1350 px), Historias 9:16 (1080×1920 px),
// Serie de Historias encadenadas ("revista de historias") y Reels 9:16, con zonas seguras oficiales,
// auditoría WCAG/Social Media y previsualizador móvil (recorte perfil 3:4 1012×1350 px, historias y reels).

function socialActive() {
    return !!state.social;
}

function isSocialPageKey(page) {
    return typeof page === 'string' && /^soc-\d+$/.test(page) && !!state.social;
}

function socialIndexOfKey(page) {
    return parseInt(page.slice(4), 10);
}

function socialPageKeys() {
    if (!socialActive()) return [];
    return Array.from({ length: state.social.count }, (_, i) => 'soc-' + i);
}

function socialPageData(index) {
    const s = state.social;
    if (!s) return state;
    if (index === s.cur) return state;
    return s.slides[index] || state;
}

function socialIsContinuous() {
    if (!socialActive()) return false;
    const s = state.social;
    return !!s.continuous && socialSupportsContinuity(s.kind, s.count);
}

function socialTemplatesList(familyId = state.gridFamily) {
    const kind = socialActive() ? state.social.kind : 'carousel';
    return socialTemplatesFor(kind, familyId, socialIsContinuous());
}

function socialDefaultTemplateIndex(index, total, kind, count = (socialActive() ? state.social.count : 5), continuous = socialIsContinuous()) {
    if (continuous && kind === 'carousel' && count > 1) {
        const role = socialContinuousRole(index, count, kind);
        const map = { hook: 0, hook_plain: 0, spread_right: 1, panorama_left: 2, rhythm_break: 3, cta: 4 };
        return (map[role] !== undefined ? map[role] : 1) % total;
    }
    const role = socialSlideRole(index, count, kind);
    if (role === 'hero' || role === 'hook') return 0;
    if (role === 'cta') return Math.min(4, total - 1);
    if (role === 'quote') return Math.min(3, total - 1);
    if (role === 'visual') return Math.min(2, total - 1);
    return total > 1 ? 1 : 0;
}

function socialPick(source) {
    return {
        modules: source.modules,
        currentSlots: source.currentSlots,
        currentTemplateIndex: source.currentTemplateIndex,
        mirrorHorizontal: source.mirrorHorizontal,
        overprints: Array.isArray(source.overprints) ? source.overprints : []
    };
}

function socialLoad(target, record) {
    target.modules = record.modules;
    target.currentSlots = record.currentSlots;
    target.currentTemplateIndex = record.currentTemplateIndex;
    target.mirrorHorizontal = record.mirrorHorizontal;
    target.overprints = Array.isArray(record.overprints) ? record.overprints : [];
}

function socialBuildRecord(index, patch, savedSlide, kind = 'carousel', totalCount = 5, continuous = defaultContinuousFor(kind)) {
    const modules = JSON.parse(JSON.stringify(MODULES_SKELETON));
    Object.assign(modules.heroImg, defaultPhoto((index * 2) % 4));
    Object.assign(modules.secondaryImg, defaultPhoto((index * 2 + 1) % 4));
    if (patch) Object.keys(patch).forEach(k => { if (modules[k]) Object.assign(modules[k], patch[k]); });
    if (savedSlide && savedSlide.modules) {
        Object.keys(savedSlide.modules).forEach(k => {
            if (!modules[k]) return;
            modules[k] = mergeModule(modules[k], savedSlide.modules[k]);
        });
    }
    const useCont = !!(continuous && socialSupportsContinuity(kind, totalCount));
    const templates = socialTemplatesFor(kind, state.gridFamily, useCont);
    const defTpl = socialDefaultTemplateIndex(index, templates.length, kind, totalCount, useCont);

    const templateIndex = savedSlide && savedSlide.currentTemplateIndex !== undefined
        ? savedSlide.currentTemplateIndex % templates.length
        : defTpl;
    const mirrorHorizontal = savedSlide && savedSlide.mirrorHorizontal !== undefined ? !!savedSlide.mirrorHorizontal : false;
    const tpl = templates[templateIndex % templates.length];
    const currentSlots = savedSlide && savedSlide.currentSlots
        ? savedSlide.currentSlots
        : computeTemplateSlots(tpl.slots, { cols: state.cols, rows: state.rows, mirror: mirrorHorizontal });
    const overprints = savedSlide && Array.isArray(savedSlide.overprints) ? savedSlide.overprints : [];
    return { modules, currentSlots, currentTemplateIndex: templateIndex, mirrorHorizontal, overprints };
}

function socialPagePayload(record) {
    const out = {
        currentTemplateIndex: record.currentTemplateIndex,
        mirrorHorizontal: record.mirrorHorizontal,
        modules: {},
        currentSlots: {}
    };
    if (Array.isArray(record.overprints) && record.overprints.length) out.overprints = record.overprints.map(o => Object.assign({}, o));
    Object.keys(record.modules).forEach(k => {
        const mod = copyModuleForPayload(record.modules[k]);
        if (mod.bankId && mod.url) delete mod.url;
        out.modules[k] = mod;
    });
    Object.keys(record.currentSlots).forEach(k => { out.currentSlots[k] = Object.assign({}, record.currentSlots[k]); });
    return out;
}

function socialPayload() {
    const s = state.social;
    if (!s) return null;
    return {
        kind: s.kind,
        count: s.count,
        cur: s.cur,
        continuous: !!s.continuous,
        continuityStyle: normalizeContinuityStyle(s.continuityStyle),
        showSafeZones: s.showSafeZones,
        respectSafeZones: s.respectSafeZones,
        bridgeOverrides: s.bridgeOverrides && Object.keys(s.bridgeOverrides).length ? JSON.parse(JSON.stringify(s.bridgeOverrides)) : {},
        saved: {
            paperFormat: s.saved.paperFormat,
            baselineStep: s.saved.baselineStep,
            margin: s.saved.margin,
            gap: s.saved.gap,
            cols: s.saved.cols,
            rows: s.saved.rows,
            viewMode: s.saved.viewMode,
            pageRight: socialPagePayload(s.saved.pageRight),
            pageLeft: socialPagePayload(s.saved.pageLeft)
        },
        slides: s.slides.map((p, i) => (i === s.cur || !p ? null : socialPagePayload(p)))
    };
}

function socialBuildSavedPage(src, cols, rows, fallbackIdx) {
    const modules = JSON.parse(JSON.stringify(MODULES_SKELETON));
    if (src && src.modules) {
        Object.keys(src.modules).forEach(k => {
            if (!modules[k]) return;
            modules[k] = mergeModule(modules[k], src.modules[k]);
        });
    }
    const templates = (GRID_FAMILIES[state.gridFamily] || GRID_FAMILIES.modular).templates;
    const templateIndex = src && src.currentTemplateIndex !== undefined ? src.currentTemplateIndex % templates.length : fallbackIdx % templates.length;
    const mirrorHorizontal = !!(src && src.mirrorHorizontal);
    const tpl = templates[templateIndex % templates.length];
    const currentSlots = (src && src.currentSlots)
        ? src.currentSlots
        : computeTemplateSlots(tpl.slots, { cols, rows, mirror: mirrorHorizontal, native: !!tpl.native });
    return { modules, currentSlots, currentTemplateIndex: templateIndex, mirrorHorizontal };
}

function socialRebuild(clean) {
    const kind = normalizeSocialKind(clean.kind);
    const count = normalizeSocialCount(kind, clean.count);
    const cur = Math.max(0, Math.min(count - 1, clean.cur || 0));
    const continuous = typeof clean.continuous === 'boolean' ? clean.continuous : defaultContinuousFor(kind);
    const continuityStyle = normalizeContinuityStyle(clean.continuityStyle);
    const sv = clean.saved || {};
    const cols = sv.cols || 4, rows = sv.rows || 6;
    const saved = {
        paperFormat: sv.paperFormat || 'a4',
        baselineStep: sv.baselineStep || 18,
        margin: sv.margin || 22,
        gap: sv.gap !== undefined ? sv.gap : 10,
        cols,
        rows,
        viewMode: sv.viewMode === 'spread' ? 'spread' : 'single',
        pageRight: socialBuildSavedPage(sv.pageRight, cols, rows, 0),
        pageLeft: socialBuildSavedPage(sv.pageLeft, cols, rows, 1)
    };
    const texts = planSocialTexts(EDITORIAL_THEMES[state.currentTheme] || EDITORIAL_THEMES.architecture, kind, count, () => 0, { continuous });
    const slides = Array.from({ length: count }, (_, i) => (
        i === cur ? null : socialBuildRecord(i, clean.slides && clean.slides[i] ? null : texts[i], clean.slides && clean.slides[i], kind, count, continuous)
    ));
    return {
        kind,
        count,
        cur,
        continuous,
        continuityStyle,
        showSafeZones: clean.showSafeZones !== false,
        respectSafeZones: clean.respectSafeZones !== false,
        bridgeOverrides: clean.bridgeOverrides && typeof clean.bridgeOverrides === 'object' ? JSON.parse(JSON.stringify(clean.bridgeOverrides)) : {},
        saved,
        slides
    };
}

// ---- Ciclo de vida y navegación entre placas --------------------------------------------------------------
function applySocialFormatMetrics(kind) {
    const m = SOCIAL_METRICS[normalizeSocialKind(kind)];
    state.paperFormat = m.paperFormat;
    state.baselineStep = m.baselineStep;
    state.gap = m.gap;
    state.margin = m.safeInsets.left;
}

function enterSocial(kind = 'carousel') {
    if (socialActive()) return;
    if (typeof zineActive === 'function' && zineActive()) zineExit();
    if (typeof magazineActive === 'function' && magazineActive()) exitMagazine();
    if (typeof infographicActive === 'function' && infographicActive()) exitInfographic();
    flushSave();

    const k = normalizeSocialKind(kind);
    const spec = SOCIAL_KINDS[k];
    const theme = EDITORIAL_THEMES[state.currentTheme] || EDITORIAL_THEMES.architecture;
    const saved = {
        paperFormat: state.paperFormat,
        baselineStep: state.baselineStep,
        margin: state.margin,
        gap: state.gap,
        cols: state.cols,
        rows: state.rows,
        viewMode: state.viewMode,
        pageRight: socialPick(state),
        pageLeft: socialPick(state.left)
    };

    state.cols = 4;
    state.rows = 6;
    state.viewMode = 'single';
    applySocialFormatMetrics(k);

    const continuous = defaultContinuousFor(k);
    const continuityStyle = 'swiss_flow';
    const texts = planSocialTexts(theme, k, spec.defaultCount, () => 0, { continuous });
    const slides = texts.map((patch, i) => socialBuildRecord(i, patch, null, k, spec.defaultCount, continuous));
    state.social = {
        kind: k,
        count: spec.defaultCount,
        cur: 0,
        continuous,
        continuityStyle,
        showSafeZones: true,
        respectSafeZones: true,
        bridgeOverrides: {},
        saved,
        slides
    };
    socialLoad(state, slides[0]);
    slides[0] = null;

    applyAllFromState();
    saveStateToLocalStorage();
    applyBankImages({ theme: state.currentTheme });
    showToast(`Modo Redes: ${spec.label} (${spec.wPx}×${spec.hPx} px)`);
}

function exitSocial() {
    if (!socialActive()) return;
    socialCloseStripView();
    socialClosePreview();
    const s = state.social;
    Object.assign(state, {
        paperFormat: s.saved.paperFormat,
        baselineStep: s.saved.baselineStep,
        margin: s.saved.margin,
        gap: s.saved.gap,
        cols: s.saved.cols,
        rows: s.saved.rows,
        viewMode: s.saved.viewMode
    });
    socialLoad(state, s.saved.pageRight);
    socialLoad(state.left, s.saved.pageLeft);
    state.social = null;
    applyAllFromState();
    saveStateToLocalStorage();
    showToast('Documento editorial recuperado');
}

function toggleSocialMode() {
    if (socialActive()) exitSocial(); else enterSocial('carousel');
}

function socialGoto(index) {
    const s = state.social;
    if (!s || index < 0 || index >= s.count || index === s.cur) return;
    s.slides[s.cur] = socialPick(state);
    s.cur = index;
    socialLoad(state, s.slides[index]);
    s.slides[index] = null;
    applyAllFromState();
}

function socialSelect(index) {
    if (!socialActive() || index === state.social.cur) return;
    socialGoto(index);
    saveStateToLocalStorage();
}

function socialStepSlide(direction) {
    const s = state.social;
    if (!s || s.count <= 1) return;
    const next = (s.cur + (direction >= 0 ? 1 : -1) + s.count) % s.count;
    socialSelect(next);
}

function setSocialKind(kind) {
    if (!socialActive()) { enterSocial(kind); return; }
    const s = state.social;
    const nextKind = normalizeSocialKind(kind);
    if (s.kind === nextKind) return;

    const spec = SOCIAL_KINDS[nextKind];
    const nextCount = nextKind === 'story_single' ? 1 : (spec.counts.includes(s.count) ? s.count : spec.defaultCount);
    s.kind = nextKind;
    s.continuous = defaultContinuousFor(nextKind);
    s.bridgeOverrides = {};
    if (!socialSupportsContinuity(nextKind, nextCount)) socialCloseStripView();
    applySocialFormatMetrics(nextKind);
    setSocialSlideCount(nextCount, true);
    socialResetTemplates();
    relayoutAllPages();
    applyAllFromState();
    saveStateToLocalStorage();
    if (socialStripView.open) socialRefreshStripView();
    showToast(`Formato social: ${spec.label} (${spec.wPx}×${spec.hPx} px)`);
}

function setSocialSlideCount(targetCount, silent = false) {
    if (!socialActive()) return;
    const s = state.social;
    if (s.kind === 'story_single' && targetCount > 1) s.kind = 'story_series';
    const nextCount = normalizeSocialCount(s.kind, targetCount);
    const theme = EDITORIAL_THEMES[state.currentTheme] || EDITORIAL_THEMES.architecture;
    const allTexts = planSocialTexts(theme, s.kind, nextCount, () => 0, { continuous: !!s.continuous });

    s.slides[s.cur] = socialPick(state);
    const nextSlides = [];
    for (let i = 0; i < nextCount; i++) {
        nextSlides.push(s.slides[i] || socialBuildRecord(i, allTexts[i], null, s.kind, nextCount, !!s.continuous));
    }
    const nextCur = Math.min(s.cur, nextCount - 1);
    s.count = nextCount;
    s.cur = nextCur;
    s.slides = nextSlides;
    socialLoad(state, s.slides[nextCur]);
    s.slides[nextCur] = null;

    if (socialIsContinuous() && s.kind === 'carousel') {
        const templates = socialTemplatesList();
        socialPageKeys().forEach((key, i) => {
            const rec = pageData(key);
            const defIdx = socialDefaultTemplateIndex(i, templates.length, s.kind, nextCount, true);
            rec.currentTemplateIndex = defIdx;
            rec.mirrorHorizontal = false;
            applyTemplateSlots(templates[defIdx].slots, state.cols, state.rows, key);
        });
    }

    if (!silent) {
        applyAllFromState();
        saveStateToLocalStorage();
        applyBankImages({ theme: state.currentTheme });
        if (socialStripView.open) socialRefreshStripView();
        showToast(`${nextCount} ${nextCount === 1 ? 'placa' : 'placas'} en secuencia`);
    }
}

function socialAddSlide() {
    if (!socialActive()) return;
    const s = state.social;
    if (s.count >= MAX_SOCIAL_SLIDES) { showToast(`Máximo ${MAX_SOCIAL_SLIDES} placas por secuencia`); return; }
    if (s.kind === 'story_single') s.kind = 'story_series';
    setSocialSlideCount(s.count + 1);
}

function socialDuplicateSlide() {
    if (!socialActive()) return;
    const s = state.social;
    if (s.count >= MAX_SOCIAL_SLIDES) { showToast(`Máximo ${MAX_SOCIAL_SLIDES} placas por secuencia`); return; }
    if (s.kind === 'story_single') s.kind = 'story_series';
    const copy = JSON.parse(JSON.stringify(socialPick(state)));
    s.slides[s.cur] = socialPick(state);
    s.slides.splice(s.cur + 1, 0, copy);
    s.count = s.slides.length;
    s.cur = s.cur + 1;
    s.slides[s.cur] = null;
    socialLoad(state, copy);
    applyAllFromState();
    saveStateToLocalStorage();
    if (socialStripView.open) socialRefreshStripView();
    showToast(`Placa ${s.cur + 1} duplicada`);
}

function socialRemoveSlide() {
    if (!socialActive()) return;
    const s = state.social;
    if (s.count <= 1) { showToast('Debe quedar al menos una placa'); return; }
    s.slides[s.cur] = null;
    s.slides.splice(s.cur, 1);
    s.count = s.slides.length;
    const nextCur = Math.min(s.cur, s.count - 1);
    s.cur = nextCur;
    const rec = s.slides[nextCur];
    s.slides[nextCur] = null;
    socialLoad(state, rec);
    if (!socialSupportsContinuity(s.kind, s.count)) socialCloseStripView();
    applyAllFromState();
    saveStateToLocalStorage();
    if (socialStripView.open) socialRefreshStripView();
    showToast(`Placa eliminada (${s.count} restantes)`);
}

function socialResetTemplates() {
    if (!socialActive()) return;
    const s = state.social;
    const total = socialTemplatesList().length;
    const cont = socialIsContinuous();
    socialPageKeys().forEach((key, i) => {
        const rec = pageData(key);
        rec.currentTemplateIndex = socialDefaultTemplateIndex(i, total, s.kind, s.count, cont);
        rec.mirrorHorizontal = false;
    });
}

function socialLockedBridgeSlides() {
    if (!socialActive()) return [];
    const locked = [];
    for (let i = 0; i < state.social.count; i++) {
        const rec = socialPageData(i);
        if (rec && rec.modules && rec.modules.heroImg && rec.modules.heroImg.locked) locked.push(i);
    }
    return locked;
}

function socialBridgeSummaryLabel(overrides) {
    const specs = typeof resolveSocialBridgeSpecs === 'function'
        ? resolveSocialBridgeSpecs(state.social.count, state.social.kind, overrides).filter(b => !b.hidden)
        : [];
    if (!specs.length) return 'sin puentes';
    return specs.map(b => `P${b.fromSlide + 1}–P${b.toSlide + 1} (f${b.r}–${b.r + b.rs - 1})`).join(' · ');
}

function applySocialBridgeChoreography(presetId) {
    if (!socialActive() || !socialIsContinuous() || state.social.kind !== 'carousel') return false;
    const s = state.social;
    const lockedSlides = socialLockedBridgeSlides();
    const curSpecs = typeof resolveSocialBridgeSpecs === 'function'
        ? resolveSocialBridgeSpecs(s.count, s.kind, s.bridgeOverrides)
        : [];
    const lockedBridges = curSpecs.filter(b => !b.hidden && lockedSlides.includes(b.photoSlide));
    const next = buildBridgeChoreography(presetId, s.count, s.kind);
    if (lockedBridges.length) {
        const lockedSeams = lockedBridges.map(b => b.fromSlide);
        Object.keys(next).forEach(k => {
            const seam = parseInt(k.slice(7), 10);
            if (lockedSeams.some(j => Math.abs(seam - j) <= 1)) delete next[k];
        });
        lockedBridges.forEach(b => {
            next[b.id] = { r: b.r, rs: b.rs, leftCols: b.leftCols, rightCols: b.rightCols, hidden: false };
        });
    }
    s.bridgeOverrides = next;
    relayoutAllPages();
    renderA4Page();
    if (typeof renderInspectorList === 'function') renderInspectorList();
    syncSocialUI();
    saveStateToLocalStorage();
    scheduleSocialStripRefresh();
    const label = SOCIAL_BRIDGE_CHOREOGRAPHIES[presetId] ? SOCIAL_BRIDGE_CHOREOGRAPHIES[presetId].label : presetId;
    showToast(`Puentes «${label}»: ${socialBridgeSummaryLabel(s.bridgeOverrides)}`);
    return true;
}

function cycleSocialBridgeChoreography() {
    if (!socialActive() || !socialIsContinuous() || state.social.kind !== 'carousel') return false;
    const s = state.social;
    const lockedSlides = socialLockedBridgeSlides();
    s.bridgeOverrides = planRandomSocialBridges(s.count, s.kind, s.bridgeOverrides, { lockedSlides });
    relayoutAllPages();
    renderA4Page();
    if (typeof renderInspectorList === 'function') renderInspectorList();
    syncSocialUI();
    saveStateToLocalStorage();
    scheduleSocialStripRefresh();
    showToast(`Puentes reubicados: ${socialBridgeSummaryLabel(s.bridgeOverrides)}`);
    return true;
}

function socialRandomizeLayouts() {
    if (!socialActive()) return;
    const s = state.social;
    if (socialIsContinuous()) {
        const idx = SOCIAL_CONTINUITY_STYLE_IDS.indexOf(normalizeContinuityStyle(s.continuityStyle));
        s.continuityStyle = SOCIAL_CONTINUITY_STYLE_IDS[(idx + 1) % SOCIAL_CONTINUITY_STYLE_IDS.length];
        if (s.kind === 'carousel' && typeof planRandomSocialBridges === 'function') {
            const lockedSlides = socialLockedBridgeSlides();
            s.bridgeOverrides = planRandomSocialBridges(s.count, s.kind, s.bridgeOverrides, { lockedSlides });
        }
        const total = socialTemplatesList().length;
        socialPageKeys().forEach((key) => {
            const rec = pageData(key);
            rec.currentTemplateIndex = total > 1 ? (rec.currentTemplateIndex + 1 + Math.floor(Math.random() * (total - 1))) % total : 0;
            rec.mirrorHorizontal = false;
        });
        return;
    }
    const total = socialTemplatesList().length;
    socialPageKeys().forEach((key) => {
        const rec = pageData(key);
        rec.currentTemplateIndex = total > 1 ? (rec.currentTemplateIndex + 1 + Math.floor(Math.random() * (total - 1))) % total : 0;
        rec.mirrorHorizontal = false;
    });
}

function socialApplyThemeTexts(theme, opts = {}) {
    if (!socialActive()) return;
    const s = state.social;
    const patches = planSocialTexts(theme, s.kind, s.count, opts.shuffleBody ? Math.random : () => 0, { continuous: !!s.continuous });
    socialPageKeys().forEach((key, i) => {
        const modules = pageData(key).modules;
        Object.keys(patches[i]).forEach(k => {
            if (modules[k] && !modules[k].locked) Object.assign(modules[k], patches[i][k]);
        });
    });
}

function toggleSocialContinuous() {
    if (!socialActive()) return;
    const s = state.social;
    if (!socialSupportsContinuity(s.kind, s.count)) {
        showToast('La continuidad aplica a Carrusel y Serie de Historias con 2 o más placas');
        return;
    }
    s.continuous = !s.continuous;
    socialResetTemplates();
    relayoutAllPages();
    const theme = EDITORIAL_THEMES[state.currentTheme] || EDITORIAL_THEMES.architecture;
    socialApplyThemeTexts(theme);
    applyAllFromState();
    saveStateToLocalStorage();
    if (socialStripView.open) socialRefreshStripView();
    showToast(s.continuous ? 'Continuidad editorial ACTIVADA (pliego sin costuras)' : 'Placas independientes activadas');
}

function setSocialContinuityStyle(style) {
    if (!socialActive()) return;
    state.social.continuityStyle = normalizeContinuityStyle(style);
    if (!state.social.continuous) {
        state.social.continuous = true;
        socialResetTemplates();
        relayoutAllPages();
    }
    applyAllFromState();
    saveStateToLocalStorage();
    if (socialStripView.open) socialRefreshStripView();
    showToast(`Continuidad: ${SOCIAL_CONTINUITY_STYLES[state.social.continuityStyle].label}`);
}

// ---- Zonas seguras, márgenes automáticos, continuidad panorámica y overlay técnico -------------------------
function socialContentInsets() {
    const s = state.social;
    if (!s || !s.respectSafeZones) return { top: state.margin, right: state.margin, bottom: state.margin, left: state.margin };
    const m = SOCIAL_METRICS[normalizeSocialKind(s.kind)];
    const ins = Object.assign({}, m.safeInsets);
    if (s.kind === 'story_series' && socialIsContinuous()) {
        ins.top += 18;
        ins.bottom += 18;
    }
    return ins;
}

function toggleSocialSafeZones() {
    if (!socialActive()) return;
    state.social.showSafeZones = !state.social.showSafeZones;
    renderSocialSafeOverlay();
    syncSocialUI();
    saveStateToLocalStorage();
    showToast(state.social.showSafeZones ? 'Zonas seguras de Instagram visibles' : 'Zonas seguras ocultas');
}

function toggleSocialRespectSafeZones() {
    if (!socialActive()) return;
    state.social.respectSafeZones = !state.social.respectSafeZones;
    applyGridMetricsToDom();
    renderA4Page();
    syncSocialUI();
    saveStateToLocalStorage();
    showToast(state.social.respectSafeZones ? 'Auto-márgenes seguros ACTIVADOS' : 'Márgenes manuales activos');
}

// ---- Helpers de fotos puente editables ---------------------------------------------------------------------
function socialCurrentBridgeOverrides() {
    return (socialActive() && state.social.bridgeOverrides && typeof state.social.bridgeOverrides === 'object')
        ? state.social.bridgeOverrides
        : null;
}

function socialCurrentBridgeZones(slideIdx) {
    if (!socialActive() || !socialIsContinuous()) return [];
    const idx = slideIdx !== undefined ? slideIdx : state.social.cur;
    return socialBridgeGridSlots(idx, state.social.count, state.social.kind, true, socialCurrentBridgeOverrides());
}

function socialActivePlan({ includeHidden = false } = {}) {
    const s = state.social;
    const size = getSheetDesignSize();
    const ins = socialContentInsets();
    return socialContinuityPlan({
        kind: s.kind,
        count: s.count,
        style: s.continuityStyle,
        designW: size.w,
        designH: size.h,
        safeInsets: ins,
        gap: state.gap,
        bridgeOverrides: socialCurrentBridgeOverrides(),
        includeHidden
    });
}

function socialBridgesOnSlide(slideIdx = (socialActive() ? state.social.cur : 0), { includeHidden = false } = {}) {
    if (!socialActive() || !socialIsContinuous()) return [];
    const idx = Math.max(0, Math.min(state.social.count - 1, parseInt(slideIdx, 10) || 0));
    return socialActivePlan({ includeHidden }).bridges.filter(b => b.fromSlide === idx || b.toSlide === idx);
}

function socialBridgeById(bridgeId, { includeHidden = true } = {}) {
    if (!socialActive() || !socialIsContinuous() || !bridgeId) return null;
    return socialActivePlan({ includeHidden }).bridges.find(b => b.id === bridgeId) || null;
}

function socialBridgeForPhoto(page, key, { includeHidden = true } = {}) {
    if (!socialActive() || !socialIsContinuous() || key !== 'heroImg') return null;
    const slideIdx = isSocialPageKey(page) ? socialIndexOfKey(page) : state.social.cur;
    return socialActivePlan({ includeHidden }).bridges.find(b => b.photoSlide === slideIdx && b.photoSlot === key) || null;
}

function isBridgePhotoTarget(page, key) {
    return !!socialBridgeForPhoto(page, key, { includeHidden: false });
}

function socialSetBridgeOverride(bridgeId, patch) {
    if (!socialActive() || !socialIsContinuous()) return false;
    const bridge = socialBridgeById(bridgeId, { includeHidden: true });
    if (!bridge) return false;
    if (!state.social.bridgeOverrides || typeof state.social.bridgeOverrides !== 'object') {
        state.social.bridgeOverrides = {};
    }
    const prev = state.social.bridgeOverrides[bridgeId] || {};
    const merged = Object.assign({}, bridge.defaultSpec, { hidden: bridge.hidden }, prev, patch || {});
    const norm = normalizeBridgeOverride(merged, Object.assign({}, bridge.defaultSpec, { hidden: false }));
    state.social.bridgeOverrides[bridgeId] = norm;

    if (!norm.hidden) {
        [bridge.fromSlide, bridge.toSlide].forEach(idx => {
            const rec = socialPageData(idx);
            if (!rec || !rec.currentSlots) return;
            const zones = socialCurrentBridgeZones(idx);
            if (!zones.length) return;
            const isLocked = (k) => !!(rec.modules && rec.modules[k] && rec.modules[k].locked);
            const res = adaptSlotsToAvoidZones(rec.currentSlots, zones, state.cols, state.rows, isLocked);
            if (res.adapted) rec.currentSlots = res.slots;
        });
    }

    saveStateToLocalStorage();
    renderA4Page();
    if (typeof renderInspectorList === 'function') renderInspectorList();
    if (typeof syncTypoControls === 'function') syncTypoControls();
    updateSocialAudit();
    scheduleSocialStripRefresh();
    return true;
}

function socialResetBridgeOverride(bridgeId) {
    if (!socialActive() || !socialIsContinuous()) return false;
    const bridge = socialBridgeById(bridgeId, { includeHidden: true });
    if (!bridge) return false;
    if (state.social.bridgeOverrides) delete state.social.bridgeOverrides[bridgeId];
    [bridge.fromSlide, bridge.toSlide].forEach(idx => {
        const rec = socialPageData(idx);
        if (!rec || !rec.currentSlots) return;
        const zones = socialCurrentBridgeZones(idx);
        if (!zones.length) return;
        const isLocked = (k) => !!(rec.modules && rec.modules[k] && rec.modules[k].locked);
        const res = adaptSlotsToAvoidZones(rec.currentSlots, zones, state.cols, state.rows, isLocked);
        if (res.adapted) rec.currentSlots = res.slots;
    });
    saveStateToLocalStorage();
    renderA4Page();
    if (typeof renderInspectorList === 'function') renderInspectorList();
    if (typeof syncTypoControls === 'function') syncTypoControls();
    updateSocialAudit();
    scheduleSocialStripRefresh();
    showToast(`Foto puente ${bridge.fromSlide + 1}–${bridge.toSlide + 1}: geometría restablecida`);
    return true;
}

function socialToggleBridgeHidden(bridgeId) {
    const bridge = socialBridgeById(bridgeId, { includeHidden: true });
    if (!bridge) return false;
    const nextHidden = !bridge.hidden;
    socialSetBridgeOverride(bridgeId, { hidden: nextHidden });
    showToast(nextHidden ? `Foto puente ${bridge.fromSlide + 1}–${bridge.toSlide + 1} oculta` : `Foto puente ${bridge.fromSlide + 1}–${bridge.toSlide + 1} visible`);
    return true;
}

function focusBridgeCropControls(bridgeId, page, key) {
    if (typeof selectModule === 'function') selectModule(page, key, { bridgeId });
    if (typeof switchPanelTab === 'function') switchPanelTab('typo');
    const drawer = document.getElementById('settings-drawer');
    if (drawer && drawer.classList.contains('translate-x-full') && typeof toggleSettingsDrawer === 'function') {
        toggleSettingsDrawer();
    }
    const box = document.getElementById('photo-crop-controls');
    if (box) box.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function setSelectedBridgeProp(prop, value) {
    const target = typeof selectedTarget === 'function' ? selectedTarget() : null;
    if (!target || !target.isBridge || !target.bridge) return;
    const n = parseInt(value, 10);
    if (!Number.isFinite(n)) return;
    socialSetBridgeOverride(target.bridge.id, { [prop]: n });
}

function applySelectedBridgePreset(r, rs) {
    const target = typeof selectedTarget === 'function' ? selectedTarget() : null;
    if (!target || !target.isBridge || !target.bridge) return;
    socialSetBridgeOverride(target.bridge.id, { r, rs, hidden: false });
}

function toggleSelectedBridgeHidden() {
    const target = typeof selectedTarget === 'function' ? selectedTarget() : null;
    if (!target || !target.isBridge || !target.bridge) return;
    socialToggleBridgeHidden(target.bridge.id);
}

function resetSelectedBridge() {
    const target = typeof selectedTarget === 'function' ? selectedTarget() : null;
    if (!target || !target.isBridge || !target.bridge) return;
    socialResetBridgeOverride(target.bridge.id);
}

function socialJumpBridgePartner() {
    const target = typeof selectedTarget === 'function' ? selectedTarget() : null;
    if (!target || !target.isBridge || !target.bridge || !socialActive()) return;
    const partner = state.social.cur === target.bridge.fromSlide ? target.bridge.toSlide : target.bridge.fromSlide;
    socialSelect(partner);
}

function renderSocialContinuity() {
    const bgHost = document.getElementById('social-continuity-layer');
    const fgHost = document.getElementById('social-continuity-fg');
    if (!bgHost || !fgHost) return;

    const show = socialIsContinuous();
    bgHost.classList.toggle('hidden', !show);
    fgHost.classList.toggle('hidden', !show);
    if (!show) {
        bgHost.innerHTML = '';
        fgHost.innerHTML = '';
        return;
    }

    const s = state.social;
    const size = getSheetDesignSize();
    const ins = socialContentInsets();
    const plan = socialActivePlan({ includeHidden: false });
    const slice = socialContinuityForSlide(plan, s.cur);
    const tone = paperTone();
    const accent = state.accentColor || '#f59e0b';
    const f = (n) => Number(n).toFixed(1);
    const num = String(s.cur + 1).padStart(2, '0');
    const totalStr = String(s.count).padStart(2, '0');
    const nextNum = String(Math.min(s.count, s.cur + 2)).padStart(2, '0');

    const rhythmHtml = slice.isRhythmSlide
        ? `<div class="absolute inset-0 pointer-events-none" style="background-color:${accent};opacity:0.065;"></div>`
        : '';

    const bandsHtml = slice.bands.map(b => {
        const col = b.tone === 'accent' ? accent : tone.fg;
        return `<div class="absolute pointer-events-none" style="left:${f(b.x)}px;top:${f(b.y)}px;width:${f(b.w)}px;height:${f(b.h)}px;background-color:${col};opacity:${b.opacity};"></div>`;
    }).join('');

    const curPage = pageData('right');
    const pubName = escapeHtml(normalizeText(
        (curPage.modules.masthead && curPage.modules.masthead.pub)
        || (EDITORIAL_THEMES[state.currentTheme] && EDITORIAL_THEMES[state.currentTheme].name)
        || 'ATELIER MODULAR'
    ));
    let wmHtml = '';
    if (slice.watermark) {
        const repeated = Array.from({ length: Math.max(2, s.count) }, () => pubName).join(' · ');
        wmHtml = `<div class="absolute pointer-events-none select-none font-black uppercase tracking-tighter leading-none whitespace-nowrap" style="left:${f(slice.watermark.offsetX)}px;top:${f(slice.watermark.y)}px;width:${f(slice.watermark.totalW)}px;font-size:${slice.watermark.fontSize}px;color:${tone.fg};opacity:${slice.watermark.opacity};">${repeated}</div>`;
    }

    const selTarget = typeof selectedTarget === 'function' ? selectedTarget() : null;
    const bridgesHtml = slice.bridges.map(b => {
        const srcData = socialPageData(b.photoSlide);
        const mod = srcData && srcData.modules ? srcData.modules[b.photoSlot] : null;
        const photo = (mod && mod.url) ? mod : defaultPhoto(b.photoSlide % 4);
        const crop = (mod && mod.crop) || { x: 50, y: 50, zoom: 1 };
        const fx = crop.x !== undefined ? crop.x : 50;
        const fy = crop.y !== undefined ? crop.y : 50;
        const zoom = crop.zoom !== undefined ? crop.zoom : 1;
        const cropStyle = `object-position:${fx}% ${fy}%;${zoom > 1 ? `transform:scale(${zoom});transform-origin:${fx}% ${fy}%;` : ''}`;
        const bg = state.imageFilter === 'duotone' ? accent : 'transparent';
        const frameCls = (state.gridFamily === 'collage' || state.gridFamily === 'riot') ? ' shadow-sm' : '';
        const visX = Math.max(0, b.x);
        const visR = Math.min(size.w, b.x + b.w);
        const visW = Math.max(0, visR - visX);
        const localX = visX - b.x;
        const isSel = !!(selTarget && selTarget.isBridge && selTarget.bridge && selTarget.bridge.id === b.id);
        const isLocked = !!(mod && mod.locked);
        const edited = !!(mod && mod.crop && (fx !== 50 || fy !== 50 || zoom !== 1)) || !!(s.bridgeOverrides && s.bridgeOverrides[b.id]);
        const partner = s.cur === b.fromSlide ? b.toSlide : b.fromSlide;
        const isLeftHalf = s.cur === b.fromSlide;
        const lockVis = (state.lockModeActive || isLocked) ? 'opacity-100' : '';
        const lockTone = isLocked ? 'bg-amber-500 text-black font-bold' : 'bg-black/75 text-white hover:bg-amber-500 hover:text-black';
        const bridgePage = `soc-${b.photoSlide}`;
        const bridgeHandles = (isLeftHalf ? ['n', 's', 'w', 'nw', 'sw'] : ['n', 's', 'e', 'ne', 'se'])
            .map(h => `<span class="module-handle social-bridge-handle" data-bridge-handle="${h}" aria-hidden="true"></span>`).join('');
        const bridgeGrip = `<button type="button" class="module-grip social-bridge-grip" data-bridge-grip aria-label="Mover foto puente" title="Arrastra arriba/abajo para mover la foto puente · bordes para redimensionar"><i class="fa-solid fa-up-down-left-right"></i></button>`;
        return `<div class="social-bridge-frame img-frame group absolute overflow-hidden ${imageFilterClass()}${frameCls}${isSel ? ' is-selected' : ''}" data-bridge-id="${escapeHtml(b.id)}" data-bridge-page="${bridgePage}" data-bridge-key="${b.photoSlot}" ondblclick="event.stopPropagation(); triggerImageUpload('${b.photoSlot}', '${bridgePage}')" style="left:${f(b.x)}px;top:${f(b.y)}px;width:${f(b.w)}px;height:${f(b.h)}px;background-color:${bg};">` +
            `<img src="${attrUrl(photo.url)}" crossorigin="anonymous" alt="" class="w-full h-full object-cover block" data-focal-x="${fx / 100}" data-focal-y="${fy / 100}" data-zoom="${zoom}" style="${cropStyle}" />` +
            `<div class="social-bridge-ui" style="left:${f(localX)}px;width:${f(visW)}px;">` +
                bridgeGrip +
                bridgeHandles +
                `<span class="social-bridge-tag" aria-hidden="true">Foto puente ${b.fromSlide + 1}–${b.toSlide + 1}${edited ? ' ✎' : ''}</span>` +
                `<button type="button" onclick="event.stopPropagation(); toggleModuleLock('${b.photoSlot}', '${bridgePage}')" aria-label="${isLocked ? 'Desbloquear' : 'Bloquear'} foto puente" class="lock-btn-overlay social-bridge-lock ${lockVis} ${lockTone} font-mono flex items-center"><i class="fa-solid ${isLocked ? 'fa-lock' : 'fa-lock-open'}"></i></button>` +
                `<div class="social-bridge-actions">` +
                    `<button type="button" onclick="event.stopPropagation(); triggerImageUpload('${b.photoSlot}', '${bridgePage}')" title="Cambiar foto puente (o doble clic)" class="social-bridge-btn bg-black/80 hover:bg-amber-500 hover:text-black text-white font-mono flex items-center"><i class="fa-solid fa-camera"></i>Cambiar</button>` +
                    `<button type="button" onclick="event.stopPropagation(); focusBridgeCropControls('${escapeHtml(b.id)}', '${bridgePage}', '${b.photoSlot}')" title="Encuadrar, zoom y ajustar filas/columnas del puente" class="social-bridge-btn bg-black/80 hover:bg-amber-500 hover:text-black text-white font-mono flex items-center"><i class="fa-solid fa-crop"></i>Encuadrar</button>` +
                    `<button type="button" onclick="event.stopPropagation(); socialSelect(${partner})" title="Ir a la otra mitad del puente (Placa ${partner + 1})" class="social-bridge-btn bg-black/80 hover:bg-cyan-400 hover:text-black text-cyan-300 font-mono flex items-center">Placa ${partner + 1} ${isLeftHalf ? '→' : '←'}</button>` +
                `</div>` +
            `</div>` +
            `</div>`;
    }).join('');

    bgHost.innerHTML = rhythmHtml + bandsHtml + wmHtml + bridgesHtml;

    const pct = Math.round(slice.progressFrac * 100);
    if (s.kind === 'carousel') {
        const cue = s.cur === 0 ? 'DESLIZÁ →' : (slice.hasNext ? `SIGUE ${nextNum}/${totalStr} →` : 'FIN DE EDICIÓN · GUARDA ↗');
        fgHost.innerHTML =
            `<div class="absolute flex items-center justify-between gap-2 font-mono text-[7px] uppercase tracking-wider" style="top:8px;left:${f(ins.left)}px;right:${f(ins.right)}px;color:${tone.fg};">` +
                `<span class="opacity-70 truncate max-w-[160px]">${pubName}</span>` +
                `<div class="flex-1 h-[2px] rounded-full overflow-hidden" style="background-color:${tone.fg}22;"><div class="h-full" style="width:${pct}%;background-color:${accent};"></div></div>` +
                `<span class="font-bold opacity-85">${num} / ${totalStr}</span>` +
            `</div>` +
            `<div class="absolute flex items-center justify-between font-mono text-[7px] uppercase tracking-wider" style="bottom:7px;left:${f(ins.left)}px;right:${f(ins.right)}px;color:${tone.fg};">` +
                `<span class="opacity-55">${escapeHtml((s.footerLabel || SOCIAL_CONTINUITY_STYLES[plan.style].label))}</span>` +
                `<span class="font-bold" style="color:${slice.hasNext ? accent : tone.fg};opacity:${slice.hasNext ? 0.95 : 0.75};">${cue}</span>` +
            `</div>`;
    } else {
        const topY = Math.max(127, ins.top - 16);
        const botY = Math.min(size.h - 174 - 12, size.h - ins.bottom + 4);
        const segs = Array.from({ length: s.count }, (_, idx) => {
            const bg = idx <= s.cur ? accent : `${tone.fg}33`;
            return `<div class="h-[2.5px] flex-1 rounded-full" style="background-color:${bg};"></div>`;
        }).join('');
        const cue = slice.hasNext ? `SIGUIENTE HISTORIA → ${nextNum} / ${totalStr}` : 'CIERRE DE SERIE · GUARDA ↗';
        fgHost.innerHTML =
            `<div class="absolute flex flex-col gap-1" style="top:${f(topY)}px;left:${f(ins.left)}px;right:${f(ins.right)}px;">` +
                `<div class="flex items-center gap-1">${segs}</div>` +
                `<div class="flex items-center justify-between font-mono text-[7px] uppercase tracking-wider" style="color:${tone.fg};">` +
                    `<span class="opacity-70 truncate max-w-[200px]">${pubName} · EDICIÓN</span>` +
                    `<span class="font-bold" style="color:${accent};">CAP. ${num} / ${totalStr}</span>` +
                `</div>` +
            `</div>` +
            `<div class="absolute flex items-center justify-between font-mono text-[7px] uppercase tracking-wider" style="top:${f(botY)}px;left:${f(ins.left)}px;right:${f(ins.right)}px;color:${tone.fg};">` +
                `<span class="opacity-60">${escapeHtml((s.footerLabel || SOCIAL_CONTINUITY_STYLES[plan.style].label))}</span>` +
                `<span class="font-bold" style="color:${slice.hasNext ? accent : tone.fg};">${cue}</span>` +
            `</div>`;
    }
}

function renderSocialSafeOverlay() {
    const host = document.getElementById('social-safe-overlay');
    if (!host) return;
    const show = socialActive() && state.social.showSafeZones && !document.body.classList.contains('presenting');
    host.classList.toggle('hidden', !show);
    if (!show) { host.innerHTML = ''; return; }

    const s = state.social;
    const { w, h } = getSheetDesignSize();
    const z = socialSafeZoneRects(s.kind, w, h);
    const f = (n) => Number(n).toFixed(1);

    const dangers = z.dangerZones.map(d => {
        const lx = d.x + 6;
        const ly = Math.min(d.y + 12, d.y + d.h - 4);
        const text = d.w >= 40
            ? `<text x="${f(lx)}" y="${f(ly)}" fill="rgba(251,113,133,0.95)" font-size="6.5" font-family="JetBrains Mono, monospace" font-weight="700">${escapeHtml(d.label.toUpperCase())}</text>`
            : '';
        return `<rect x="${f(d.x)}" y="${f(d.y)}" width="${f(d.w)}" height="${f(d.h)}" fill="rgba(244,63,94,0.14)" stroke="rgba(244,63,94,0.55)" stroke-width="0.8" stroke-dasharray="3 2"/>` + text;
    }).join('');

    const crop = z.profileCropBox
        ? `<rect x="${f(z.profileCropBox.x)}" y="${f(z.profileCropBox.y)}" width="${f(z.profileCropBox.w)}" height="${f(z.profileCropBox.h)}" fill="none" stroke="rgba(6,182,212,0.88)" stroke-width="1.2" stroke-dasharray="5 3"/>` +
          `<text x="${f(z.profileCropBox.x + 6)}" y="${f(z.profileCropBox.y + 12)}" fill="rgba(34,211,238,0.95)" font-size="6.8" font-family="JetBrains Mono, monospace" font-weight="700">${escapeHtml(z.profileCropBox.label.toUpperCase())}</text>`
        : '';

    const safe = `<rect x="${f(z.safeBox.x)}" y="${f(z.safeBox.y)}" width="${f(z.safeBox.w)}" height="${f(z.safeBox.h)}" fill="none" stroke="rgba(16,185,129,0.78)" stroke-width="1" stroke-dasharray="4 3"/>`;

    // Simulación sutil de elementos nativos de IG según formato
    let uiHints = '';
    if (s.kind === 'story_single' || s.kind === 'story_series') {
        const bars = Array.from({ length: s.count }, (_, i) => {
            const bw = (w - 32 - (s.count - 1) * 4) / s.count;
            const bx = 16 + i * (bw + 4);
            const active = i <= s.cur ? '0.75' : '0.25';
            return `<rect x="${f(bx)}" y="12" width="${f(bw)}" height="2.5" rx="1" fill="rgba(255,255,255,${active})" stroke="rgba(0,0,0,0.25)" stroke-width="0.4"/>`;
        }).join('');
        uiHints = bars + `<rect x="24" y="${f(h - 46)}" width="${f(w - 110)}" height="24" rx="12" fill="none" stroke="rgba(255,255,255,0.45)" stroke-width="0.9"/><text x="38" y="${f(h - 31)}" fill="rgba(255,255,255,0.6)" font-size="7" font-family="sans-serif">Enviar mensaje…</text>`;
    } else if (s.kind === 'reel') {
        const icons = ['♥', '💬', '✈', '⋯'];
        uiHints = icons.map((ic, idx) => `<text x="${f(w - 30)}" y="${f(h - 260 + idx * 42)}" fill="rgba(244,63,94,0.85)" font-size="14" text-anchor="middle">${ic}</text>`).join('');
    } else if (s.kind === 'carousel' && s.cur === 0 && s.count > 1) {
        uiHints = `<text x="${f(w - 24)}" y="${f(h - 10)}" text-anchor="end" fill="rgba(34,211,238,0.9)" font-size="6.5" font-family="JetBrains Mono, monospace">PLACA 1: ENCAJAR TEXTOS EN 1012×1350 PX (SIN CORTAR EN GRILLA)</text>`;
    }

    host.innerHTML = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" class="block w-full h-full pointer-events-none">${dangers}${crop}${safe}${uiHints}</svg>`;
}

// ---- Auditoría profesional de calidad Social Media (WCAG + zonas seguras + escala móvil) -----------------
function measureSocialAudit() {
    if (!socialActive()) return null;
    const s = state.social;
    const tone = paperTone();
    const contrast = wcagContrastRatio(tone.bg, tone.fg);
    const { w, h } = getSheetDesignSize();
    const rects = socialSafeZoneRects(s.kind, w, h);

    const sheet = pageEl('right', 'sheet');
    const sheetRect = sheet ? sheet.getBoundingClientRect() : null;
    const k = view.scale ? (1 / view.scale) : 1;

    const intrusions = [];
    let wordCount = 0;
    let minBodyPx1080 = null;
    let minHeadlinePx1080 = null;

    if (sheet && sheetRect && sheet.clientWidth > 0) {
        const textNodes = Array.from(sheet.querySelectorAll('[data-fit-role="headline"], [data-fit-role="deck-copy"], [data-fit-role="body-copy"], [data-fit-role="quote-copy"], [data-fit-role="colophon-copy"]'));
        textNodes.forEach(el => {
            const role = el.getAttribute('data-fit-role');
            const txt = normalizeText(el.textContent || '');
            if (!txt) return;
            wordCount += txt.split(/\s+/).filter(Boolean).length;
            const fs = parseFloat(getComputedStyle(el).fontSize) || 0;
            const px1080 = fs * 2;
            if (role === 'headline') {
                minHeadlinePx1080 = minHeadlinePx1080 === null ? px1080 : Math.min(minHeadlinePx1080, px1080);
            } else if (role === 'body-copy' || role === 'deck-copy' || role === 'quote-copy') {
                minBodyPx1080 = minBodyPx1080 === null ? px1080 : Math.min(minBodyPx1080, px1080);
            }

            const r = el.getBoundingClientRect();
            if (r.width < 1 || r.height < 1) return;
            const box = {
                x1: (r.left - sheetRect.left) * k,
                x2: (r.right - sheetRect.left) * k,
                y1: (r.top - sheetRect.top) * k,
                y2: (r.bottom - sheetRect.top) * k
            };
            rects.dangerZones.forEach(dz => {
                if (box.x1 < dz.x + dz.w - 1 && box.x2 > dz.x + 1 && box.y1 < dz.y + dz.h - 1 && box.y2 > dz.y + 1) {
                    if (!intrusions.includes(dz.label)) intrusions.push(dz.label);
                }
            });
        });
    }

    const bridgeZones = socialCurrentBridgeZones(s.cur);
    const overlapKeys = findTextImageOverlaps(state.currentSlots, bridgeZones);
    const photoOverlaps = overlapKeys
        .filter(k => {
            const m = state.modules[k];
            return m && !(m.style && m.style.bg);
        })
        .map(k => ({ key: k, label: (state.modules[k] && state.modules[k].label) || k }));

    const audit = evaluateSocialAudit({
        kind: s.kind,
        contrast,
        intrusions,
        minBodyPx1080,
        minHeadlinePx1080,
        wordCount,
        isFirstSlide: s.cur === 0,
        photoOverlaps
    });
    return { audit, rects };
}

function fixSocialPhotoOverlaps() {
    if (!socialActive()) return;
    const s = state.social;
    const bridgeZones = socialCurrentBridgeZones(s.cur);
    const photoKeys = ['heroImg', 'secondaryImg'];
    const forbidden = bridgeZones.slice();
    photoKeys.forEach(k => { if (state.currentSlots[k]) forbidden.push(state.currentSlots[k]); });
    if (!forbidden.length) return;

    // Es una orden explícita del usuario: aparta también los módulos con candado (lo que se coloca a mano queda fijado).
    const isLocked = () => false;
    const textSlots = {};
    Object.keys(state.currentSlots).forEach(k => {
        if (!photoKeys.includes(k)) textSlots[k] = state.currentSlots[k];
    });
    const res = adaptSlotsToAvoidZones(textSlots, forbidden, state.cols, state.rows, isLocked);
    const nextSlots = {};
    photoKeys.forEach(k => { if (state.currentSlots[k]) nextSlots[k] = state.currentSlots[k]; });
    Object.assign(nextSlots, res.slots);
    state.currentSlots = nextSlots;
    saveStateToLocalStorage();
    renderA4Page();
    renderInspectorList();
    updateSocialAudit();
    showToast('Textos separados de la imagen');
}

function updateSocialAudit() {
    const panel = document.getElementById('social-audit-panel');
    const badge = document.getElementById('social-qa-badge');
    if (!socialActive()) {
        if (panel) panel.classList.add('hidden');
        return;
    }
    const res = measureSocialAudit();
    if (!res) return;
    const { audit, rects } = res;
    if (badge) {
        badge.textContent = `QA ${audit.score}/100`;
        badge.className = audit.score >= 80
            ? 'px-2 py-0.5 rounded border border-emerald-500/40 bg-emerald-500/15 text-emerald-300 font-mono text-[10px] font-bold hover:border-emerald-400'
            : 'px-2 py-0.5 rounded border border-amber-500/40 bg-amber-500/15 text-amber-300 font-mono text-[10px] font-bold hover:border-amber-400';
    }
    if (panel) {
        panel.classList.remove('hidden');
        const hasOverlap = audit.checks.some(c => c.id === 'photoOverlap' && !c.ok);
        const fixBtn = hasOverlap
            ? `<button type="button" id="btn-social-fix-overlap" onclick="fixSocialPhotoOverlaps()" class="w-full py-1.5 px-2.5 rounded-lg border border-amber-500/50 bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 font-semibold text-[10.5px] transition-colors"><i class="fa-solid fa-layer-group mr-1"></i>Separar texto de foto</button>`
            : '';
        const rows = audit.checks.map(c => {
            const cls = c.ok ? 'text-emerald-400' : 'text-amber-400';
            const icon = c.ok ? 'fa-check' : 'fa-triangle-exclamation';
            return `<li class="flex items-start gap-1.5 text-[10.5px] leading-snug"><i class="fa-solid ${icon} ${cls} mt-0.5 shrink-0"></i><span><b class="text-zinc-200">${escapeHtml(c.label)}:</b> <span class="text-zinc-400">${escapeHtml(c.detail)}</span></span></li>`;
        }).join('');
        panel.innerHTML = `<div class="flex items-center justify-between"><span class="text-[11px] font-semibold uppercase tracking-wider text-amber-400 flex items-center gap-1.5" style="color: var(--ed-accent)"><i class="fa-solid fa-mobile-screen-button"></i> Auditoría Social Media</span><span class="font-mono text-[10px] font-bold ${audit.score >= 80 ? 'text-emerald-400' : 'text-amber-400'}">${audit.score}/100</span></div>` +
            `<p class="text-[10px] text-zinc-500 leading-snug">${escapeHtml(rects.summary)}</p>` +
            `<ul class="space-y-1">${rows}</ul>` +
            fixBtn;
    }
}

function focusSocialAuditPanel() {
    if (typeof switchPanelTab === 'function') switchPanelTab('typography');
    const drawer = document.getElementById('settings-drawer');
    if (drawer && drawer.classList.contains('translate-x-full')) toggleSettingsDrawer();
    const panel = document.getElementById('social-audit-panel');
    if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function renderSocialBridgeChoreographyBox() {
    const box = document.getElementById('social-bridge-choreography-box');
    if (!box) return;
    const show = socialActive() && socialIsContinuous() && state.social.kind === 'carousel' && typeof SOCIAL_BRIDGE_CHOREOGRAPHY_IDS !== 'undefined';
    box.classList.toggle('hidden', !show);
    if (!show) { box.innerHTML = ''; return; }
    const s = state.social;
    const summary = socialBridgeSummaryLabel(s.bridgeOverrides);
    const curSig = JSON.stringify(s.bridgeOverrides || {});
    const buttons = SOCIAL_BRIDGE_CHOREOGRAPHY_IDS.map(id => {
        const meta = SOCIAL_BRIDGE_CHOREOGRAPHIES[id];
        const presetOv = buildBridgeChoreography(id, s.count, s.kind);
        const active = JSON.stringify(presetOv) === curSig;
        const cls = active
            ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200 font-semibold'
            : 'border-bordercol bg-zinc-950 text-zinc-300 hover:border-cyan-500/60 hover:text-cyan-200';
        return `<button type="button" onclick="applySocialBridgeChoreography('${id}')" data-bridge-preset="${id}" title="${escapeHtml(meta.desc)}" class="py-1 px-1.5 rounded border text-[9.5px] font-mono truncate ${cls}">${escapeHtml(meta.label)}</button>`;
    }).join('');
    box.innerHTML =
        `<div class="flex items-center justify-between gap-2">` +
            `<span class="text-[10px] uppercase tracking-wider font-mono text-cyan-400 font-bold">Distribución de fotos puente</span>` +
            `<button type="button" id="btn-grid-shuffle-bridges" onclick="cycleSocialBridgeChoreography()" class="px-1.5 py-0.5 rounded border border-cyan-500/50 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 text-[9px] font-mono"><i class="fa-solid fa-shuffle mr-1"></i>Mover al azar</button>` +
        `</div>` +
        `<div class="grid grid-cols-3 gap-1">${buttons}</div>` +
        `<p class="text-[9.5px] font-mono text-zinc-500 truncate" title="${escapeHtml(summary)}">Activos: ${escapeHtml(summary)}</p>`;
}

// ---- Barra superior #social-strip -------------------------------------------------------------------------
function syncSocialUI() {
    const box = document.getElementById('social-strip');
    const btn = document.getElementById('btn-social');
    const on = socialActive();
    if (btn) {
        btn.classList.toggle('border-emerald-500', on);
        btn.classList.toggle('bg-emerald-500/10', on);
        btn.classList.toggle('text-emerald-400', on);
    }
    if (!box) {
        renderSocialBridgeChoreographyBox();
        if (!on) updateSocialAudit();
        return;
    }
    box.classList.toggle('hidden', !on);
    box.classList.toggle('flex', on);
    if (!on) {
        box.innerHTML = '';
        renderSocialBridgeChoreographyBox();
        if (typeof renderSocialContinuity === 'function') renderSocialContinuity();
        if (typeof socialCloseStripView === 'function') socialCloseStripView();
        updateSocialAudit();
        return;
    }

    const s = state.social;
    const spec = SOCIAL_KINDS[normalizeSocialKind(s.kind)];
    const kindBtns = SOCIAL_KIND_IDS.map(id => {
        const k = SOCIAL_KINDS[id];
        const active = s.kind === id;
        const cls = active ? 'bg-amber-500 text-black border-amber-400 font-bold' : 'bg-zinc-900 text-zinc-300 border-zinc-700 hover:border-amber-500';
        return `<button type="button" onclick="setSocialKind('${id}')" title="${escapeHtml(k.desc)}" aria-pressed="${active}" class="px-1.5 py-0.5 rounded border text-[10px] font-mono whitespace-nowrap ${cls}">${escapeHtml(k.label)}</button>`;
    }).join('');

    const slideBtns = Array.from({ length: s.count }, (_, i) => {
        const active = i === s.cur;
        const cls = active ? 'bg-amber-500 text-black border-amber-400 font-bold' : 'bg-zinc-900 text-zinc-300 border-zinc-700 hover:border-amber-500';
        return `<button type="button" onclick="socialSelect(${i})" data-social-slide="${i}" aria-pressed="${active}" class="w-6 h-6 rounded border text-[10.5px] font-mono flex items-center justify-center shrink-0 ${cls}">${i + 1}</button>`;
    }).join('');

    const safeCls = s.showSafeZones
        ? 'border-cyan-500/60 bg-cyan-500/15 text-cyan-300'
        : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:text-white';
    const marginCls = s.respectSafeZones
        ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
        : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:text-white';

    let contControls = '';
    if (socialSupportsContinuity(s.kind, s.count)) {
        const contOn = !!s.continuous;
        const contCls = contOn
            ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300 font-bold'
            : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:text-white';
        const styleOpts = SOCIAL_CONTINUITY_STYLE_IDS.map(id => {
            const st = SOCIAL_CONTINUITY_STYLES[id];
            return `<option value="${id}" ${s.continuityStyle === id ? 'selected' : ''}>${escapeHtml(st.label)}</option>`;
        }).join('');
        const styleSelect = contOn
            ? `<select id="select-social-continuity" onchange="setSocialContinuityStyle(this.value)" title="Estilo de continuidad visual entre placas" class="bg-zinc-900 border border-zinc-700 hover:border-emerald-500 text-zinc-200 rounded px-1.5 py-0.5 text-[10px] font-mono outline-none">${styleOpts}</select>`
            : '';
        const stripOpen = typeof socialStripView !== 'undefined' && socialStripView.open;
        const viewCls = stripOpen
            ? 'border-amber-400 bg-amber-500 text-black font-bold'
            : 'border-zinc-700 bg-zinc-900 text-zinc-200 hover:border-amber-500';
        const viewBtn = `<button type="button" onclick="toggleSocialEditorView()" id="btn-social-view" class="px-2 py-0.5 rounded border text-[10px] font-mono ${viewCls}" title="Alternar entre editar una placa o ver toda la tira panorámica continua">${stripOpen ? 'Placa individual' : 'Tira continua'}</button>`;
        contControls = `<button type="button" onclick="toggleSocialContinuous()" id="btn-social-continuous" aria-pressed="${contOn}" class="px-2 py-0.5 rounded border text-[10px] font-mono ${contCls}" title="Activar o desactivar composición continua sin costuras entre placas">Continuo</button>${styleSelect}${viewBtn}`;
    }

    box.innerHTML =
        `<div class="flex items-center gap-1 pr-2 border-r border-zinc-700/70" role="group" aria-label="Formato social">${kindBtns}</div>` +
        `<div class="flex items-center gap-1 overflow-x-auto max-w-[26vw]" role="group" aria-label="Placas sociales">${slideBtns}</div>` +
        `<div class="flex items-center gap-0.5 pr-1.5 border-r border-zinc-700/70">` +
            `<button type="button" onclick="socialAddSlide()" title="Añadir placa (${s.count}/${MAX_SOCIAL_SLIDES})" class="px-1.5 py-0.5 rounded border border-zinc-700 bg-zinc-900 hover:border-amber-500 text-zinc-200 text-[10.5px] font-mono">+</button>` +
            `<button type="button" onclick="socialDuplicateSlide()" title="Duplicar placa actual" class="px-1.5 py-0.5 rounded border border-zinc-700 bg-zinc-900 hover:border-amber-500 text-zinc-300 text-[10px] font-mono">Dup</button>` +
            (s.count > 1 ? `<button type="button" onclick="socialRemoveSlide()" title="Eliminar placa actual" class="px-1.5 py-0.5 rounded border border-zinc-700 bg-zinc-900 hover:border-red-500 text-zinc-400 hover:text-red-300 text-[10.5px] font-mono">−</button>` : '') +
        `</div>` +
        contControls +
        `<button type="button" onclick="toggleSocialSafeZones()" id="btn-social-safe" class="px-2 py-0.5 rounded border text-[10px] font-mono ${safeCls}" title="Mostrar / ocultar zonas seguras de Instagram y recorte 3:4">Zonas IG</button>` +
        `<button type="button" onclick="toggleSocialRespectSafeZones()" id="btn-social-margins" class="px-2 py-0.5 rounded border text-[10px] font-mono ${marginCls}" title="Aplicar márgenes seguros automáticos (${spec.wPx}×${spec.hPx})">Auto-margen</button>` +
        `<button type="button" onclick="focusSocialAuditPanel()" id="social-qa-badge" title="Ver auditoría WCAG y reglas sociales">QA --/100</button>` +
        `<button type="button" onclick="socialOpenPreview()" id="btn-social-preview" class="px-2 py-0.5 rounded border border-zinc-700 bg-zinc-900 hover:border-amber-500 text-zinc-200 text-[10px] font-mono" title="Simular grilla de perfil 3:4, carrusel o reproductor móvil">Vista IG</button>` +
        `<button type="button" onclick="exportSocialPNG()" id="btn-social-export" class="px-2 py-0.5 rounded border border-amber-500/50 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25 text-[10px] font-mono font-bold" title="${s.count > 1 ? 'Descargar ZIP con las ' + s.count + ' placas en ' + spec.wPx + '×' + spec.hPx + ' px' : 'Descargar PNG ' + spec.wPx + '×' + spec.hPx + ' px'}">${s.count > 1 ? `ZIP (${s.count})` : `PNG ${spec.wPx}×${spec.hPx}`}</button>` +
        `<button type="button" onclick="openInstagramPublishModal()" id="btn-social-instagram" class="px-2 py-0.5 rounded border border-pink-500/50 bg-pink-500/15 text-pink-300 hover:bg-pink-500/25 text-[10px] font-mono font-bold" title="Publicar carrusel o historias directo en Instagram mediante el puente local / MCP"><i class="fa-brands fa-instagram mr-1"></i>Instagram</button>` +
        `<button type="button" onclick="exitSocial()" class="px-2 py-0.5 rounded border border-zinc-700 text-zinc-400 hover:text-white text-[10.5px]">Salir</button>`;

    renderSocialBridgeChoreographyBox();
    renderSocialContinuity();
    renderSocialSafeOverlay();
    updateSocialAudit();
}

// ---- Recorrido secuencial de placas (captura y exportación) ----------------------------------------------
let socialWalkQueue = Promise.resolve();
function socialWithSlides(fn) {
    const run = async () => {
        const origin = state.social.cur;
        try {
            await hydrateDocumentImages();
            if (document.fonts && document.fonts.ready) await document.fonts.ready;
            await fn();
        } finally {
            if (socialActive()) socialGoto(origin);
        }
    };
    const res = socialWalkQueue.then(run, run);
    socialWalkQueue = res.catch(() => {});
    return res;
}

// ---- Vista Tira Panorámica Continua dentro del editor ------------------------------------------------------
const socialStripView = { open: false, capturing: false, timer: null, showSeams: true, urls: [] };

function socialRenderStripDom() {
    const host = document.getElementById('social-panoramic-view');
    if (!host || !socialStripView.open || !socialActive()) return;
    const s = state.social;
    const spec = SOCIAL_KINDS[normalizeSocialKind(s.kind)];
    const seamless = s.kind === 'carousel' && socialIsContinuous();
    const isStory = s.kind !== 'carousel';

    const tiles = socialStripView.urls.map((u, idx) => {
        const active = idx === s.cur;
        const seamCls = (seamless && socialStripView.showSeams && idx < s.count - 1)
            ? 'border-r border-dashed border-cyan-400/75'
            : (seamless ? '' : 'rounded-lg border border-zinc-800');
        const ringCls = active ? 'ring-2 ring-amber-400 z-10' : 'hover:ring-1 hover:ring-white/40';
        const aspectCls = isStory ? 'h-[50vh] aspect-[9/16]' : 'h-[48vh] aspect-[4/5]';
        const cropFrame = (s.kind === 'carousel' && idx === 0 && s.showSafeZones)
            ? `<div class="pointer-events-none absolute inset-y-0 border-x border-dashed border-cyan-400/80" style="left:3.15%;right:3.15%;" title="Zona segura perfil 3:4 (1012×1350 px)"></div>`
            : '';
        const connector = (!seamless && idx < s.count - 1)
            ? `<span class="text-amber-400/80 font-mono text-sm px-1 select-none">→</span>`
            : '';
        return `<div class="flex items-center shrink-0">` +
            `<button type="button" onclick="socialSelectFromStrip(${idx})" ondblclick="socialEditSlideFromStrip(${idx})" data-strip-slide="${idx}" title="Clic: seleccionar · Doble clic: editar placa ${idx + 1}" class="social-strip-tile relative shrink-0 ${aspectCls} overflow-hidden bg-white ${seamCls} ${ringCls}">` +
                `<img src="${u}" alt="Placa ${idx + 1}" class="w-full h-full object-cover block" />` +
                cropFrame +
                `<span class="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/75 text-[9.5px] font-mono ${active ? 'text-amber-300 font-bold' : 'text-zinc-300'}">${String(idx + 1).padStart(2, '0')}</span>` +
            `</button>${connector}</div>`;
    }).join('');

    const title = seamless
        ? `Tira Panorámica Sin Costuras · ${spec.label} (${s.count} × ${spec.wPx}×${spec.hPx} px)`
        : `Secuencia Editorial · ${spec.label} (${s.count} placas)`;

    host.innerHTML =
        `<div class="w-full max-w-6xl bg-zinc-950/95 border border-zinc-800 rounded-2xl p-4 shadow-2xl space-y-3">` +
            `<div class="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-2.5">` +
                `<div><span class="text-xs font-bold uppercase tracking-wider text-amber-400">${escapeHtml(title)}</span>` +
                `<span class="block text-[10px] text-zinc-400 font-mono">Clic en una placa para enfocarte · Doble clic para pasar a edición directa · Esc para cerrar</span></div>` +
                `<div class="flex items-center gap-2">` +
                    (seamless ? `<button type="button" id="btn-strip-shuffle-bridges" onclick="cycleSocialBridgeChoreography()" class="px-2.5 py-1 rounded border border-cyan-500/50 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 text-[10.5px] font-mono"><i class="fa-solid fa-shuffle mr-1"></i>Mover puentes</button>` : '') +
                    (seamless ? `<button type="button" onclick="toggleSocialStripSeams()" class="px-2.5 py-1 rounded border text-[10.5px] font-mono ${socialStripView.showSeams ? 'border-cyan-500/60 bg-cyan-500/15 text-cyan-300' : 'border-zinc-700 bg-zinc-900 text-zinc-400'}">Costuras 1080px</button>` : '') +
                    `<button type="button" onclick="socialCloseStripView()" class="px-2.5 py-1 rounded bg-amber-500 hover:bg-amber-400 text-black font-bold text-xs">Editar placa ${s.cur + 1}</button>` +
                `</div>` +
            `</div>` +
            `<div id="social-strip-scroller" class="w-full overflow-x-auto pb-2"><div class="flex items-center w-max mx-auto ${seamless ? 'gap-0' : 'gap-1.5'}">${tiles}</div></div>` +
        `</div>`;
}

async function socialRefreshStripView() {
    const host = document.getElementById('social-panoramic-view');
    if (!socialStripView.open || !socialActive() || !host || socialStripView.capturing) return;
    socialStripView.capturing = true;
    const s = state.social;
    if (!socialStripView.urls.length) {
        host.innerHTML = `<div class="text-xs font-mono text-zinc-300 bg-zinc-950/90 border border-zinc-800 rounded-xl px-4 py-3">Armando tira panorámica de ${s.count} placas…</div>`;
    }
    const urls = [];
    try {
        await socialWithSlides(async () => {
            for (let i = 0; i < s.count; i++) {
                socialGoto(i);
                const { canvas } = await captureStageCanvas(0.65);
                urls.push(canvas.toDataURL('image/png'));
            }
        });
        if (!socialStripView.open) return;
        socialStripView.urls = urls;
        socialRenderStripDom();
    } catch (err) {
        console.warn('No se pudo actualizar la tira panorámica:', err);
    } finally {
        socialStripView.capturing = false;
    }
}

function scheduleSocialStripRefresh() {
    if (!socialStripView.open || socialStripView.capturing || exporting || socialPreview.open) return;
    clearTimeout(socialStripView.timer);
    socialStripView.timer = setTimeout(() => { socialRefreshStripView(); }, 150);
}

function socialOpenStripView() {
    if (!socialActive() || state.social.count <= 1) {
        showToast('Necesitás 2 o más placas para ver la tira continua');
        return Promise.resolve();
    }
    if (socialPreview.open) socialClosePreview();
    socialStripView.open = true;
    socialStripView.urls = [];
    const host = document.getElementById('social-panoramic-view');
    if (host) host.classList.remove('hidden');
    syncSocialUI();
    return socialRefreshStripView();
}

function socialCloseStripView() {
    clearTimeout(socialStripView.timer);
    const wasOpen = socialStripView.open;
    socialStripView.open = false;
    socialStripView.urls = [];
    const host = document.getElementById('social-panoramic-view');
    if (host) {
        host.classList.add('hidden');
        host.innerHTML = '';
    }
    if (wasOpen && socialActive()) syncSocialUI();
}

function toggleSocialEditorView() {
    if (!socialActive()) return Promise.resolve();
    if (socialStripView.open) {
        socialCloseStripView();
        return Promise.resolve();
    }
    return socialOpenStripView();
}

function toggleSocialStripSeams() {
    socialStripView.showSeams = !socialStripView.showSeams;
    socialRenderStripDom();
}

function socialSelectFromStrip(index) {
    if (!socialActive() || !socialStripView.open) return;
    const prevGuard = socialStripView.capturing;
    socialStripView.capturing = true;
    try {
        socialSelect(index);
    } finally {
        socialStripView.capturing = prevGuard;
    }
    socialRenderStripDom();
}

function socialEditSlideFromStrip(index) {
    if (!socialActive()) return;
    socialSelect(index);
    socialCloseStripView();
}

// ---- Previsualizador Multimedia: Perfil 3:4, Tira de Carrusel e Historias/Reels --------------------------
const socialPreview = { open: false, timer: null, activeSlide: 0, urls: [] };

function socialClosePreview() {
    socialPreview.open = false;
    if (socialPreview.timer) { clearInterval(socialPreview.timer); socialPreview.timer = null; }
    const host = document.getElementById('social-preview-modal');
    if (host) host.remove();
}

function socialSetPreviewSlide(index) {
    if (!socialPreview.open || !socialPreview.urls.length) return;
    socialPreview.activeSlide = ((index % socialPreview.urls.length) + socialPreview.urls.length) % socialPreview.urls.length;
    const img = document.getElementById('social-preview-player-img');
    if (img) img.src = socialPreview.urls[socialPreview.activeSlide];
    document.querySelectorAll('[data-preview-bar]').forEach((bar, i) => {
        bar.style.backgroundColor = i <= socialPreview.activeSlide ? '#ffffff' : 'rgba(255,255,255,0.28)';
    });
    const lbl = document.getElementById('social-preview-step-lbl');
    if (lbl) lbl.textContent = `Placa ${socialPreview.activeSlide + 1} de ${socialPreview.urls.length}`;
}

async function socialOpenPreview() {
    if (!socialActive() || socialPreview.open) return;
    socialPreview.open = true;
    const s = state.social;
    const spec = SOCIAL_KINDS[normalizeSocialKind(s.kind)];

    const host = document.createElement('div');
    host.id = 'social-preview-modal';
    host.className = 'fixed inset-0 z-[58] bg-black/90 backdrop-blur-md flex flex-col items-center justify-center p-4 gap-3';
    host.innerHTML =
        `<div class="w-full max-w-4xl bg-zinc-950 border border-zinc-800 rounded-2xl p-4 shadow-2xl space-y-3">` +
            `<div class="flex items-center justify-between border-b border-zinc-800 pb-2.5">` +
                `<div><span class="text-xs font-bold uppercase tracking-wider text-amber-400">Simulador Instagram · ${escapeHtml(spec.label)}</span>` +
                `<span class="block text-[10.5px] text-zinc-400 font-mono">${escapeHtml(spec.desc)}</span></div>` +
                `<button type="button" onclick="socialClosePreview()" class="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs">Cerrar</button>` +
            `</div>` +
            `<div id="social-preview-body" class="flex flex-col md:flex-row items-center justify-center gap-6 py-4 text-xs text-zinc-400">Capturando placas para vista previa…</div>` +
        `</div>`;
    document.body.appendChild(host);

    const urls = [];
    await socialWithSlides(async () => {
        for (let i = 0; i < s.count; i++) {
            socialGoto(i);
            const { canvas } = await captureStageCanvas(0.75);
            urls.push(canvas.toDataURL('image/png'));
        }
    });
    if (!socialPreview.open) return;
    socialPreview.urls = urls;
    socialPreview.activeSlide = 0;

    const body = document.getElementById('social-preview-body');
    if (!body) return;

    if (s.kind === 'carousel') {
        const cont = socialIsContinuous();
        const cropMock = `<div class="shrink-0 space-y-1.5 text-center">` +
            `<div class="text-[10px] font-mono uppercase text-cyan-400">Recorte en Grilla de Perfil 3:4 (1012×1350 px)</div>` +
            `<div class="grid grid-cols-3 gap-0.5 w-60 bg-black p-1 rounded-lg border border-zinc-800">` +
                `<div class="aspect-[3/4] overflow-hidden relative ring-2 ring-cyan-400"><img src="${urls[0]}" alt="" class="h-full max-w-none object-cover" style="width:106.7%;margin-left:-3.35%;"></div>` +
                `<div class="aspect-[3/4] bg-zinc-900 flex items-center justify-center text-[9px] text-zinc-600 font-mono">Post ant.</div>` +
                `<div class="aspect-[3/4] bg-zinc-900 flex items-center justify-center text-[9px] text-zinc-600 font-mono">Post ant.</div>` +
            `</div>` +
            `<p class="text-[10px] text-zinc-500 max-w-60 leading-snug">El recuadro cian recorta los 34 px laterales tal como lo muestra Instagram en tu feed de perfil.</p>` +
            `</div>`;
        const stripLabel = cont
            ? `Tira continua sin costuras (${urls.length} × 1080×1350 px · calce exacto)`
            : `Secuencia deslizable (${urls.length} placas · 1080×1350 px)`;
        const tileRadius = cont ? '' : 'rounded-lg border border-zinc-800';
        const strip = `<div class="flex-1 min-w-0 w-full space-y-1.5">` +
            `<div class="text-[10px] font-mono uppercase text-amber-400">${stripLabel}</div>` +
            `<div class="flex ${cont ? 'gap-0' : 'gap-2'} overflow-x-auto pb-2">` +
                urls.map((u, idx) => `<div class="shrink-0 w-44 space-y-1"><img src="${u}" alt="" class="w-44 aspect-[4/5] object-cover ${tileRadius} ${cont && idx < urls.length - 1 ? 'border-r border-dashed border-cyan-400/60' : ''}"><div class="text-[9.5px] font-mono text-center text-zinc-500">Placa ${idx + 1}</div></div>`).join('') +
            `</div>` +
            `</div>`;
        body.innerHTML = cropMock + strip;
    } else {
        const bars = urls.map((_, i) => `<div data-preview-bar="${i}" class="h-1 flex-1 rounded-full" style="background-color:${i === 0 ? '#fff' : 'rgba(255,255,255,0.28)'}"></div>`).join('');
        const reelFrame = s.kind === 'reel'
            ? `<div class="shrink-0 space-y-1.5 text-center">` +
                `<div class="text-[10px] font-mono uppercase text-cyan-400">Portada en Grilla de Perfil 3:4</div>` +
                `<div class="w-36 aspect-[3/4] overflow-hidden rounded-lg border-2 border-cyan-400 mx-auto"><img src="${urls[0]}" alt="" class="w-full h-full object-cover"></div>` +
              `</div>`
            : (socialIsContinuous() && urls.length > 1
                ? `<div class="shrink-0 space-y-1.5 max-w-xs">` +
                    `<div class="text-[10px] font-mono uppercase text-amber-400">Revista de Historias · Capítulos</div>` +
                    `<div class="grid grid-cols-3 gap-1.5">${urls.map((u, idx) => `<button type="button" onclick="socialSetPreviewSlide(${idx})" class="w-20 aspect-[9/16] rounded overflow-hidden border border-zinc-700 hover:border-amber-400 relative"><img src="${u}" alt="" class="w-full h-full object-cover"><span class="absolute bottom-0.5 right-0.5 px-1 rounded bg-black/75 text-[8.5px] font-mono text-zinc-200">${idx + 1}</span></button>`).join('')}</div>` +
                  `</div>`
                : '');
        body.innerHTML =
            `<div class="shrink-0 space-y-2 text-center">` +
                `<div class="relative w-56 aspect-[9/16] rounded-2xl overflow-hidden border-2 border-zinc-700 bg-black shadow-2xl mx-auto">` +
                    `<div class="absolute top-2 left-2 right-2 flex gap-1 z-10">${bars}</div>` +
                    `<img id="social-preview-player-img" src="${urls[0]}" alt="" class="w-full h-full object-cover">` +
                    `<div class="absolute bottom-2 left-2 right-2 flex items-center justify-between text-[9px] text-white/80 font-mono bg-black/45 rounded-full px-2.5 py-1"><span>${s.kind === 'reel' ? 'REEL PREVIEW' : 'HISTORIA IG'}</span><span id="social-preview-step-lbl">Placa 1 de ${urls.length}</span></div>` +
                `</div>` +
                (urls.length > 1
                    ? `<div class="flex items-center justify-center gap-2"><button type="button" onclick="socialSetPreviewSlide(socialPreview.activeSlide - 1)" class="px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200">◀ Anterior</button><button type="button" onclick="socialSetPreviewSlide(socialPreview.activeSlide + 1)" class="px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200">Siguiente ▶</button></div>`
                    : '') +
            `</div>` + reelFrame;
        if (urls.length > 1) {
            socialPreview.timer = setInterval(() => {
                if (!socialPreview.open) return;
                socialSetPreviewSlide(socialPreview.activeSlide + 1);
            }, s.kind === 'reel' ? 1800 : 2500);
        }
    }
}

// ---- Exportación PNG exacta (1080×1350 / 1080×1920 px), ZIP múltiple y PDF de revisión ----------
async function captureSocialSlidePngBytes() {
    const size = getSheetDesignSize();
    const fmt = PAPER_FORMATS[state.paperFormat] || PAPER_FORMATS.ig_portrait;
    const scale = (fmt.pxW || 1080) / size.w;
    const { canvas, failedImages } = await captureStageCanvas(scale);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('No se pudo generar el PNG social');
    return {
        bytes: new Uint8Array(await blob.arrayBuffer()),
        width: canvas.width,
        height: canvas.height,
        failedImages
    };
}

async function captureSocialSlideJpegDataUrl(quality = 0.94) {
    const size = getSheetDesignSize();
    const fmt = PAPER_FORMATS[state.paperFormat] || PAPER_FORMATS.ig_portrait;
    const scale = (fmt.pxW || 1080) / size.w;
    const { canvas, failedImages } = await captureStageCanvas(scale);
    let blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (!blob) throw new Error('No se pudo generar el JPEG para Instagram');
    if (blob.size > 7.8 * 1024 * 1024) {
        const fallbackBlob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.85));
        if (fallbackBlob) blob = fallbackBlob;
    }
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(reader.error || new Error('No se pudo codificar el JPEG'));
        reader.readAsDataURL(blob);
    });
    return {
        dataUrl,
        bytes,
        width: canvas.width,
        height: canvas.height,
        failedImages
    };
}

async function exportSocialPNG({ singleOnly = false } = {}) {
    if (!socialActive() || exporting) return null;
    exporting = true;
    const s = state.social;
    const spec = SOCIAL_KINDS[normalizeSocialKind(s.kind)];
    showToast(s.count > 1 && !singleOnly ? `Generando pack ZIP (${s.count} placas ${spec.wPx}×${spec.hPx})…` : `Generando PNG ${spec.wPx}×${spec.hPx} px…`);
    try {
        const stamp = Date.now();
        if (s.count === 1 || singleOnly) {
            const shot = await captureSocialSlidePngBytes();
            downloadBlob(new Blob([shot.bytes], { type: 'image/png' }), `atelier-${s.kind}-${state.currentTheme}-p${s.cur + 1}-${stamp}.png`);
            showToast(`PNG ${shot.width}×${shot.height} px exportado` + (shot.failedImages ? ` (${shot.failedImages} sin filtro)` : ''));
            return { kind: 'png', files: 1, width: shot.width, height: shot.height, failedImages: shot.failedImages };
        }
        const entries = [];
        let totalFailed = 0;
        await socialWithSlides(async () => {
            for (let i = 0; i < s.count; i++) {
                socialGoto(i);
                const shot = await captureSocialSlidePngBytes();
                totalFailed += shot.failedImages;
                const role = socialSlideRole(i, s.count, s.kind);
                entries.push({
                    name: `${String(i + 1).padStart(2, '0')}-${role}.png`,
                    bytes: shot.bytes
                });
            }
        });
        const zipBytes = buildZip(entries);
        downloadBlob(new Blob([zipBytes], { type: 'application/zip' }), `atelier-${s.kind}-${state.currentTheme}-${s.count}placas-${stamp}.zip`);
        showToast(`Pack ZIP descargado: ${entries.length} PNGs (${spec.wPx}×${spec.hPx} px)` + (totalFailed ? ` · ${totalFailed} img sin filtro` : ''));
        return { kind: 'zip', files: entries.length, width: spec.wPx, height: spec.hPx, failedImages: totalFailed, bytes: zipBytes };
    } catch (err) {
        console.error('Error exportando Redes Sociales:', err);
        showToast('Error al exportar piezas sociales');
        return null;
    } finally {
        exporting = false;
    }
}

async function buildSocialPdfBytes(opts) {
    const { PDFDocument } = PDFLib;
    const doc = await PDFDocument.create();
    doc.registerFontkit(fontkit);
    const s = state.social;
    const spec = SOCIAL_KINDS[normalizeSocialKind(s.kind)];
    const theme = EDITORIAL_THEMES[state.currentTheme] ? EDITORIAL_THEMES[state.currentTheme].name : 'Atelier Modular';
    doc.setTitle(`Atelier Modular — ${spec.label} · ${theme}`);
    doc.setCreator('Atelier Modular');
    doc.setProducer('Atelier Modular · pdf-lib');
    doc.setCreationDate(new Date());

    const size = getSheetDesignSize();
    const fmt = PAPER_FORMATS[state.paperFormat] || PAPER_FORMATS.ig_portrait;
    const trimPt = { w: mmToPt(fmt.wMm), h: mmToPt(fmt.hMm) };
    const sx = trimPt.w / size.w, sy = trimPt.h / size.h;
    const cmyk = opts.color === 'cmyk';
    const print = { bleedMm: opts.bleedMm, bleedPt: mmToPt(opts.bleedMm) / ((sx + sy) / 2), marks: opts.marks, cmyk };
    const layout = bleedLayout(trimPt.w, trimPt.h, mmToPt(opts.bleedMm), print.marks);
    const trimMm = { w: fmt.wMm, h: fmt.hMm };
    const ctx = { doc, fonts: new Map(), warnings: new Set(), failedImages: 0 };

    await socialWithSlides(async () => {
        for (let i = 0; i < s.count; i++) {
            socialGoto(i);
            const pdfPage = doc.addPage([layout.pageW, layout.pageH]);
            pdfPage.setMediaBox(...layout.mediaBox);
            pdfPage.setCropBox(...layout.mediaBox);
            pdfPage.setBleedBox(...layout.bleedBox);
            pdfPage.setTrimBox(...layout.trimBox);

            pdfPage.pushOperators(PDFLib.pushGraphicsState(), PDFLib.concatTransformationMatrix(sx, 0, 0, sy, layout.offset.x, layout.offset.y));
            await drawSheetToPdf(ctx, pdfPage, pageEl('right', 'sheet'), size, print);
            pdfPage.pushOperators(PDFLib.popGraphicsState());

            if (opts.marks) await drawPrintMarks(ctx, pdfPage, layout, `${spec.short} · Placa ${i + 1} de ${s.count}`, print, trimMm);
        }
    });

    return { bytes: await doc.save({ useObjectStreams: false }), ctx, pages: doc.getPageCount(), size, layout, options: opts };
}
