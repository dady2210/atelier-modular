// Páginas del pliego y geometría de la retícula.
//
// El documento tiene dos páginas modulares: 'right' (la hoja principal, campos en la raíz de `state`) y
// 'left' (solo visible en doble pliego, campos en `state.left`). Ambas comparten formato, familia de retícula,
// tipografía y ritmo vertical; cada una tiene sus propios módulos, ranuras, plantilla y espejo.

const PAGES = ['right', 'left'];

const PAGE_DOM = {
    right: { sheet: 'a4-sheet', grid: 'editorial-grid', guides: 'sheet-guides', baseline: 'sheet-baseline-grid' },
    left: { sheet: 'spread-left-page', grid: 'editorial-grid-left', guides: 'left-guides', baseline: 'spread-left-baseline-grid' }
};

/** Datos de una página: { modules, currentSlots, currentTemplateIndex, mirrorHorizontal }. */
function pageData(page) {
    if (isZinePageKey(page)) return zinePageData(zineIndexOfKey(page));
    if (typeof isMagPageKey === 'function' && isMagPageKey(page)) return magPageData(magIndexOfKey(page));
    if (typeof isSocialPageKey === 'function' && isSocialPageKey(page)) return socialPageData(socialIndexOfKey(page));
    if (typeof isInfographicPageKey === 'function' && isInfographicPageKey(page)) return infographicPageData(infographicIndexOfKey(page));
    return page === 'left' ? state.left : state;
}

function pageEl(page, part) {
    if (typeof isMagPageKey === 'function' && isMagPageKey(page)) {
        const idx = magIndexOfKey(page);
        const s = magCurrentSpread();
        const side = s && s.left === idx ? 'left' : 'right';
        return document.getElementById(PAGE_DOM[side][part]);
    }
    const single = isZinePageKey(page) || (typeof isSocialPageKey === 'function' && isSocialPageKey(page)) || (typeof isInfographicPageKey === 'function' && isInfographicPageKey(page));
    return document.getElementById(PAGE_DOM[single ? 'right' : page][part]);
}

function activePages() {
    return state.viewMode === 'spread' ? PAGES : ['right'];
}

function pageOfElement(el) {
    const host = el && el.closest ? el.closest('[data-page]') : null;
    return host && host.dataset.page === 'left' ? 'left' : 'right';
}

// ---- Familia de retícula y plantillas -----------------------------------------------------------------
function currentFamily() {
    return GRID_FAMILIES[state.gridFamily] || GRID_FAMILIES.modular;
}

/** Plantillas de la familia activa. En modo fanzine o redes dependen de la vista activa. */
function currentFamilyTemplates(page = 'right') {
    if (zineActive()) return zineTemplatesFor(isZinePageKey(page) ? zineIndexOfKey(page) : state.zine.cur);
    if (typeof socialActive === 'function' && socialActive()) return socialTemplatesList();
    if (typeof infographicActive === 'function' && infographicActive()) return infographicTemplatesList(page);
    const family = currentFamily();
    // Müller-Brockmann: cada matriz (20, 24, 32 campos) tiene sus propias plantillas, escritas para ella.
    if (family.byMatrix) return BROCKMANN_TEMPLATES[state.cols + 'x' + state.rows] || family.templates;
    return (family.templates && family.templates.length > 0) ? family.templates : FULL_PAGE_TEMPLATES_4X6;
}

function pageTemplate(page) {
    const templates = currentFamilyTemplates(page);
    return templates[pageData(page).currentTemplateIndex % templates.length];
}

// ---- Geometría ----------------------------------------------------------------------------------------
/** Canal entre módulos: el brutalismo usa separadores fijos de 2 px. */
function getGridGap() {
    if (state.gridFamily === 'brutalist') return 2;
    if (isBrockmann()) return brockmannGrid().gap; // canal = una línea
    return state.gap;
}

function isBrockmann() {
    return state.gridFamily === 'brockmann';
}

/** Retícula derivada de la tipografía para la hoja y los ajustes actuales (ver js/lib/brockmann.js). */
function brockmannGrid() {
    const { w, h } = getSheetDesignSize();
    return deriveBrockmannGrid({ sheetW: w, sheetH: h, step: state.baselineStep, cols: state.cols, rows: state.rows, margin: state.margin });
}

/**
 * Márgenes (px de diseño) entre la hoja y la caja de contenido de una página.
 *  - Canon de Van de Graaf/Villard: interior 1/9 del ancho, exterior 2/9, superior 1/9 y inferior 2/9 del alto.
 *    En la página izquierda el margen interior queda a la derecha (lado del lomo).
 *  - Brutalismo: sangre modular total (sin márgenes).
 *  - Resto: margen exterior uniforme del usuario.
 */
function getContentInsets(page = 'right') {
    if (typeof socialActive === 'function' && socialActive()) return socialContentInsets();
    if (typeof infographicActive === 'function' && infographicActive()) return infographicContentInsets();
    if (state.gridFamily === 'vandegraaf') {
        const { w, h } = getSheetDesignSize();
        const inner = w / 9, outer = (2 * w) / 9;
        const isLeft = page === 'left';
        return { top: h / 9, right: isLeft ? inner : outer, bottom: (2 * h) / 9, left: isLeft ? outer : inner };
    }
    if (state.gridFamily === 'brutalist') return { top: 0, right: 0, bottom: 0, left: 0 };
    if (isBrockmann()) { const g = brockmannGrid(); return { top: g.top, right: g.right, bottom: g.bottom, left: g.left }; }
    const m = state.margin;
    return { top: m, right: m, bottom: m, left: m };
}

/** Plantilla de columnas CSS de la página. Marginalia y Streetwear definen su columna especial. */
function getColumnTemplate(page = 'right') {
    if (state.cols === 4) {
        const tpl = pageTemplate(page);
        if (state.gridFamily === 'asymmetric_column') {
            let marginal = (tpl && tpl.marginalCol) || 4;
            if (pageData(page).mirrorHorizontal) marginal = 5 - marginal;
            return marginal === 1 ? '0.85fr repeat(3, minmax(0, 1fr))' : 'repeat(3, minmax(0, 1fr)) 0.85fr';
        }
        if (state.gridFamily === 'streetwear' && tpl && tpl.railCol) {
            let rail = tpl.railCol;
            if (pageData(page).mirrorHorizontal) rail = 5 - rail;
            return rail === 1 ? '0.52fr repeat(3, minmax(0, 1fr))' : 'repeat(3, minmax(0, 1fr)) 0.52fr';
        }
    }
    return `repeat(${state.cols}, minmax(0, 1fr))`;
}

/** Eje compositivo de la plantilla activa (grados) o null. Al espejar la composición se invierte el eje. */
function getGridAxis(page = 'right') {
    const tpl = pageTemplate(page);
    if (!tpl || typeof tpl.axis !== 'number') return null;
    return pageData(page).mirrorHorizontal ? -tpl.axis : tpl.axis;
}

/** Ángulo con el que se inclina un módulo: soporta lista constructivista (`tpl.tilt` array) o mapa por módulo (`{ key: deg }`). */
function getModuleTilt(key, page = 'right') {
    const tpl = pageTemplate(page);
    if (!tpl || !tpl.tilt) return 0;
    if (Array.isArray(tpl.tilt)) {
        return tpl.tilt.includes(key) ? (getGridAxis(page) || 0) : 0;
    }
    if (typeof tpl.tilt === 'object' && typeof tpl.tilt[key] === 'number') {
        return pageData(page).mirrorHorizontal ? -tpl.tilt[key] : tpl.tilt[key];
    }
    return 0;
}
