// Papeles y paletas: el papel (fondo/texto), la tinta de acento y el tratamiento de imagen forman una paleta.

function paperTone(id) {
    if (id === undefined && state.customPaperBg) {
        const bg = typeof normalizeHex === 'function' ? normalizeHex(state.customPaperBg) : state.customPaperBg;
        if (bg) {
            const [r, g, b] = typeof hexToRgbArray === 'function' ? hexToRgbArray(bg) : [255, 255, 255];
            const light = (0.299 * r + 0.587 * g + 0.114 * b) / 255 >= 0.55;
            return { id: 'custom', name: 'Personalizado', bg, fg: light ? '#18181b' : '#ffffff', light };
        }
    }
    return PAPER_TONES[id || state.paperTheme] || PAPER_TONES.white;
}

function paperIsLight() {
    return paperTone().light;
}

/** Nombre de la paleta cuyo papel, tinta y filtro coinciden con los actuales (o null). */
function currentPaletteName() {
    if (state.customPaperBg) return null;
    const p = PALETTES.find(p => p.paper === state.paperTheme
        && p.accent.toLowerCase() === state.accentColor.toLowerCase()
        && p.filter === state.imageFilter);
    return p ? p.name : null;
}

const CLS_PAPER_ON = 'w-7 h-7 rounded-full border-2 border-amber-500 scale-110';
const CLS_PAPER_OFF = 'w-7 h-7 rounded-full border-2 border-zinc-600 hover:scale-110 transition-transform';

/** Pinta los selectores de papel y de paletas (se llama al cargar y cuando cambia algo). */
function renderPaletteControls() {
    const swatches = document.getElementById('paper-swatches');
    if (swatches) {
        const customHex = state.customPaperBg || paperTone().bg;
        const presetBtns = Object.values(PAPER_TONES).map(t =>
            `<button onclick="setPaperTone('${t.id}')" title="Papel ${escapeHtml(t.name)}" aria-label="Papel ${escapeHtml(t.name)}" class="${!state.customPaperBg && t.id === state.paperTheme ? CLS_PAPER_ON : CLS_PAPER_OFF}" style="background:${t.bg}"></button>`
        ).join('');
        const customSwatch = `<label title="Papel personalizado" class="${state.customPaperBg ? CLS_PAPER_ON : CLS_PAPER_OFF} cursor-pointer overflow-hidden relative flex items-center justify-center" style="background:${escapeHtml(customHex)}"><input type="color" id="custom-paper-picker" aria-label="Color de papel personalizado" value="${escapeHtml(customHex)}" oninput="setCustomPaperColor(this.value)" class="opacity-0 absolute inset-0 w-full h-full cursor-pointer"><i class="fa-solid fa-eye-dropper text-[9px] ${paperIsLight() ? 'text-zinc-800' : 'text-white'} pointer-events-none"></i></label>`;
        swatches.innerHTML = presetBtns + customSwatch;
    }
    const label = document.getElementById('paper-name-label');
    if (label) label.textContent = paperTone().name;

    const list = document.getElementById('palette-list');
    if (list) {
        const active = currentPaletteName();
        list.innerHTML = PALETTES.map((p, i) => {
            const tone = PAPER_TONES[p.paper];
            const on = p.name === active;
            return `<button onclick="applyPaletteByIndex(${i})" class="flex items-center gap-2 px-2 py-1.5 rounded-lg border text-left text-[10.5px] ${on ? 'border-amber-500 bg-amber-500/10 text-amber-300' : 'border-bordercol bg-zinc-900 text-zinc-300 hover:border-zinc-600'}">` +
                `<span class="shrink-0 w-5 h-5 rounded-full border border-zinc-600 flex items-center justify-center" style="background:${tone.bg}"><span class="w-2.5 h-2.5 rounded-full" style="background:${p.accent}"></span></span>` +
                `<span class="truncate">${escapeHtml(p.name)}</span></button>`;
        }).join('');
    }
}

function setPaperTone(id) {
    if (!PAPER_TONES[id]) return;
    state.customPaperBg = null;
    state.paperTheme = id;
    applyPaperTheme();
    renderPaletteControls();
    renderA4Page();
    saveStateToLocalStorage();
    showToast(`Papel: ${paperTone().name}`);
}

function setCustomPaperColor(hex) {
    const safe = typeof normalizeHex === 'function' ? normalizeHex(hex) : hex;
    if (!safe) return;
    state.customPaperBg = safe;
    applyPaperTheme();
    renderPaletteControls();
    renderA4Page();
    saveStateToLocalStorage();
}

/** Aplica papel + tinta + filtro de imagen sin renderizar (lo hace quien llama). */
function applyPaletteToState(palette) {
    state.customPaperBg = null;
    state.paperTheme = palette.paper;
    state.accentColor = palette.accent;
    state.accentName = palette.name;
    state.imageFilter = palette.filter;
    applyAccentColor(state.accentColor, state.accentName, false);
    applyImageFilter(state.imageFilter, false);
    applyPaperTheme();
    renderPaletteControls();
}

function applyPaletteByIndex(index) {
    const palette = PALETTES[index];
    if (!palette) return;
    applyPaletteToState(palette);
    renderA4Page();
    saveStateToLocalStorage();
    showToast(`Paleta: ${palette.name}`);
}
