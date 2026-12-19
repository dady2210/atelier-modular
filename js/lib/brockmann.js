// Retícula de Josef Müller-Brockmann (Grid Systems in Graphic Design, 1981): la retícula no se dibuja sobre la hoja, nace de la
// tipografía. Puro: sin DOM; se prueba con Node.
//
//   · La altura de un campo es un número ENTERO de líneas de texto y entre campos hay exactamente UNA línea en blanco:
//     así todo texto y toda imagen terminan sobre la línea base.
//   · Pocos cuerpos tipográficos, tomados de una serie fija (no tamaños arbitrarios).
//   · Medida de línea cómoda: unos 45–75 caracteres (8–12 palabras).
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    } else {
        Object.assign(root, api);
    }
})(typeof self !== 'undefined' ? self : globalThis, function () {

    // Serie de cuerpos (puntos). Es la serie clásica de la composición tipográfica; los tamaños de la retícula se eligen de aquí.
    const BROCKMANN_SCALE = [6, 7, 8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 36, 48, 60, 72];

    // Matrices de campos con las que trabaja la familia (columnas × filas): 20, 24 y 32 campos.
    const BROCKMANN_MATRICES = [[4, 5], [4, 6], [4, 8]];

    /** Valores de la serie entre min y max (ambos incluidos), de mayor a menor. */
    function scaleSizes(min, max) {
        return BROCKMANN_SCALE.filter(v => v >= min - 1e-9 && v <= max + 1e-9).reverse();
    }

    /** Valor de la serie más cercano por debajo (o por encima si se pide 'up'). Fuera de la serie devuelve el extremo. */
    function snapToScale(size, mode = 'down') {
        if (mode === 'up') return BROCKMANN_SCALE.find(v => v >= size) || BROCKMANN_SCALE[BROCKMANN_SCALE.length - 1];
        const below = BROCKMANN_SCALE.filter(v => v <= size + 1e-9);
        return below.length ? below[below.length - 1] : BROCKMANN_SCALE[0];
    }

    /** Paso de línea base recomendado para un cuerpo de texto: ~1,35 veces el cuerpo, redondeado a los pasos habituales. */
    function recommendedBaselineStep(bodySize) {
        const steps = [10, 12, 14, 16, 18, 20];
        const target = bodySize * 1.35;
        return steps.reduce((best, s) => (Math.abs(s - target) < Math.abs(best - target) ? s : best), steps[0]);
    }

    /**
     * Retícula derivada de la tipografía.
     *   sheetW, sheetH: tamaño de la hoja (pt) · step: línea base (pt) · cols, rows: matriz · margin: margen mínimo (pt)
     * Devuelve:
     *   gap          canal entre campos = una línea
     *   linesPerField líneas de cada campo (entero)
     *   fieldH        alto de un campo = linesPerField × step
     *   top, bottom   márgenes verticales: el superior es múltiplo de la línea base y el inferior absorbe el resto
     *   left, right   márgenes laterales
     *   contentH, colW  alto del área de campos y ancho de una columna
     * Garantía: top + contentH + bottom = sheetH y contentH = rows × fieldH + (rows − 1) × gap.
     */
    function deriveBrockmannGrid({ sheetW, sheetH, step, cols, rows, margin }) {
        const gap = step;
        const top = Math.ceil(margin / step) * step;
        const availH = sheetH - top - margin;
        const lines = Math.max(1, Math.floor((availH / step - (rows - 1)) / rows));
        const fieldH = lines * step;
        const contentH = rows * fieldH + (rows - 1) * gap;
        const bottom = sheetH - top - contentH;
        const side = margin;
        const colW = (sheetW - 2 * side - (cols - 1) * gap) / cols;
        return { gap, linesPerField: lines, fieldH, top, bottom, left: side, right: side, contentH, colW };
    }

    /** Caracteres por línea aproximados de un texto de proporción media (≈ 0,5 em de ancho medio de carácter). */
    function lineMeasureChars(widthPt, fontSize) {
        return fontSize > 0 ? Math.round(widthPt / (fontSize * 0.5)) : 0;
    }

    return { BROCKMANN_SCALE, BROCKMANN_MATRICES, scaleSizes, snapToScale, recommendedBaselineStep, deriveBrockmannGrid, lineMeasureChars };
});
