// Cinemática pura del visor "Mesa de Corte 3D": plegado físico exacto A4→A7 en 8 pasos y sombreado de lomo.
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else Object.assign(root, api);
})(typeof self !== 'undefined' ? self : globalThis, function () {

    const STUDIO3D_SURFACES = {
        cutting_mat: { id: 'cutting_mat', label: 'Mesa de Corte Verde' },
        concrete:    { id: 'concrete',    label: 'Hormigón Estudio' },
        dark_studio: { id: 'dark_studio', label: 'Fondo Oscuro' }
    };
    const STUDIO3D_MODES = ['zine', 'magazine', 'sheet'];

    /** Secuencia física exacta de 8 pasos para fanzine de 8 páginas (imposición 5 4 3 2 boca abajo / 6 7 8 1 al derecho). */
    const ZINE_FOLD_STAGES = [
        {
            index: 0, id: 'flat', shortLabel: '1. Plano', peakProgress: 0, start: 0, end: 12,
            stageName: '1. Hoja plana A4 (imposición 5 4 3 2 / 6 7 8 1)',
            hint: 'Fila superior boca abajo (180°), fila inferior al derecho (0°).'
        },
        {
            index: 1, id: 'vfold', shortLabel: '2. Pliegue V', peakProgress: 19, start: 12, end: 25,
            stageName: '2. Pliegue vertical central (cols 2 | 3)',
            hint: 'Doblar a la mitad verticalmente, marcar el pliegue y abrir.'
        },
        {
            index: 2, id: 'hfold', shortLabel: '3. Pliegue H', peakProgress: 32, start: 25, end: 38,
            stageName: '3. Pliegue horizontal (tinta hacia afuera)',
            hint: 'Doblar horizontalmente separando fila superior e inferior con la tinta afuera y abrir.'
        },
        {
            index: 3, id: 'accordion', shortLabel: '4. Acordeón 4×', peakProgress: 45, start: 38, end: 52,
            stageName: '4. Extremos al centro (8 celdas A7)',
            hint: 'Doblar columnas 1 y 4 hacia la línea vertical central para marcar las 8 celdas y abrir.'
        },
        {
            index: 4, id: 'slit_cut', shortLabel: '5. Corte central', peakProgress: 60, start: 52, end: 66,
            stageName: '5. Doblez vertical + corte central (cols 2 y 3)',
            hint: 'Doblar verticalmente y cortar la línea horizontal central únicamente en las dos columnas del medio.'
        },
        {
            index: 5, id: 'window', shortLabel: '6. Ventana A4', peakProgress: 72, start: 66, end: 75,
            stageName: '6. Hoja abierta con ventana central',
            hint: 'Al abrir la hoja A4 queda una abertura horizontal en el centro entre las columnas 2 y 3.'
        },
        {
            index: 6, id: 'cross', shortLabel: '7. Cruz / Rombo', peakProgress: 89, start: 75, end: 90,
            stageName: '7. Pliegue horizontal + rombo / cruz 3D',
            hint: 'Doblar horizontalmente (tinta hacia afuera) y empujar ambos extremos al centro para abrir el rombo/cruz de 4 aletas.'
        },
        {
            index: 7, id: 'booklet', shortLabel: '8. Libreto A7', peakProgress: 100, start: 90, end: 100,
            stageName: '8. Libreto A7 armado (8 páginas)',
            hint: 'Juntar las 4 aletas en orden continuo: Portada (Pág. 1) al frente y Contraportada (Pág. 8) atrás.'
        }
    ];

    /** Las 5 vistas físicas de lectura del libreto A7 armado. */
    const ZINE_BOOKLET_SPREADS = [
        { index: 0, label: 'Portada (Pág. 1)',       left: null, right: 0 },
        { index: 1, label: 'Págs. 2–3',              left: 1,    right: 2 },
        { index: 2, label: 'Págs. 4–5',              left: 3,    right: 4 },
        { index: 3, label: 'Págs. 6–7',              left: 5,    right: 6 },
        { index: 4, label: 'Contraportada (Pág. 8)', left: 7,    right: null }
    ];

    function clamp01(t) {
        return Math.max(0, Math.min(1, Number(t) || 0));
    }

    function smooth(t) {
        const x = clamp01(t);
        return x * x * (3 - 2 * x);
    }

    /**
     * Calcula los ángulos y fracciones de cuerpo rígido (0..100%) de los 8 pasos físicos
     * de plegado y corte central del fanzine A4 apaisado -> libreto A7 de 8 páginas.
     */
    function zineFoldStageTransforms(progress) {
        const p = Math.max(0, Math.min(100, Number(progress) || 0));
        let stage = ZINE_FOLD_STAGES[0];
        for (let i = 0; i < ZINE_FOLD_STAGES.length; i++) {
            const st = ZINE_FOLD_STAGES[i];
            if (p >= st.start && (p < st.end || i === ZINE_FOLD_STAGES.length - 1)) {
                stage = st;
                break;
            }
        }
        const span = Math.max(0.0001, stage.end - stage.start);
        const t = clamp01((p - stage.start) / span);

        let vFoldDeg = 0;
        let hFoldDeg = 0;
        let wingFoldDeg = 0;
        let slitCutFrac = 0;
        let slitOpenFrac = 0;
        let crossAngleDeg = 0;
        let bookletCloseFrac = 0;

        if (stage.index === 1) {
            vFoldDeg = Math.round(Math.sin(t * Math.PI) * 172);
        } else if (stage.index === 2) {
            hFoldDeg = Math.round(Math.sin(t * Math.PI) * 172);
        } else if (stage.index === 3) {
            wingFoldDeg = Math.round(Math.sin(t * Math.PI) * 168);
        } else if (stage.index === 4) {
            vFoldDeg = Math.round(-smooth(t / 0.42) * 176);
            slitCutFrac = t <= 0.42 ? 0 : Number(smooth((t - 0.42) / 0.58).toFixed(4));
        } else if (stage.index === 5) {
            slitCutFrac = 1;
            vFoldDeg = Math.round(-(1 - smooth(t / 0.55)) * 176);
            slitOpenFrac = t <= 0.3 ? 0 : Number(smooth((t - 0.3) / 0.7).toFixed(4));
        } else if (stage.index === 6) {
            slitCutFrac = 1;
            slitOpenFrac = 1;
            if (t <= 0.42) {
                hFoldDeg = Math.round(smooth(t / 0.42) * 180);
                crossAngleDeg = 0;
            } else {
                hFoldDeg = 180;
                crossAngleDeg = Number((smooth((t - 0.42) / 0.58) * 90).toFixed(2));
            }
        } else if (stage.index === 7) {
            slitCutFrac = 1;
            slitOpenFrac = 1;
            hFoldDeg = 180;
            crossAngleDeg = 90;
            bookletCloseFrac = Number(smooth(t).toFixed(4));
        }

        return {
            progress: p,
            stageIndex: stage.index,
            totalStages: ZINE_FOLD_STAGES.length,
            stageId: stage.id,
            stageName: stage.stageName,
            hint: stage.hint,
            phaseFrac: Number(t.toFixed(4)),
            vFoldDeg,
            hFoldDeg,
            wingFoldDeg,
            slitCutFrac,
            slitOpenFrac,
            crossAngleDeg,
            bookletCloseFrac,
            bookletReady: p >= 98
        };
    }

    /**
     * Calcula los ángulos rotateY y desplazamientos Z de las 4 aletas dobles del libreto alrededor del lomo:
     *   Wing 0: [Pág. 1 / Pág. 2], Wing 1: [Pág. 3 / Pág. 4], Wing 2: [Pág. 5 / Pág. 6], Wing 3: [Pág. 7 / Pág. 8].
     */
    function zineBookletWingAngles(closeFrac, spreadIdx = 0) {
        const c = clamp01(closeFrac);
        if (c < 1) {
            return {
                angles: [
                    0,
                    Number((90 * (1 - c)).toFixed(2)),
                    Number((180 * (1 - c)).toFixed(2)),
                    Number((270 * (1 - c)).toFixed(2))
                ],
                zOffsets: [
                    Number((3 * c).toFixed(2)),
                    Number((1 * c).toFixed(2)),
                    Number((-1 * c).toFixed(2)),
                    Number((-3 * c).toFixed(2))
                ]
            };
        }
        const sp = Math.max(0, Math.min(ZINE_BOOKLET_SPREADS.length - 1, Math.round(Number(spreadIdx) || 0)));
        let angles;
        if (sp === 0) {
            angles = [0, 0, 0, 0];
        } else if (sp === 4) {
            angles = [-177, -178, -179, -180];
        } else {
            angles = [0, 1, 2, 3].map(k => (k < sp ? -168 - (sp - 1 - k) * 3 : -12 + (k - sp) * 3));
        }
        return {
            angles,
            zOffsets: [3, 1, -1, -3]
        };
    }

    /**
     * Mapeo dúplex exacto entre una casilla frontal (row ∈ {0,1}, col ∈ {0..3}) y el cuadrante
     * del cartel del reverso (panel 8, A4 apaisado). Al voltear la hoja horizontalmente, las columnas
     * se invierten (3 - col). Si la fila superior ya se dobló horizontalmente hacia atrás (Cruz 3D),
     * su cuadrante de cartel queda girado 180°.
     */
    function zinePosterTileForCell(row, col, foldedHorizontal = false) {
        const r = row ? 1 : 0;
        const c = Math.max(0, Math.min(3, Math.round(Number(col) || 0)));
        return {
            posterRow: r,
            posterCol: 3 - c,
            rotDeg: foldedHorizontal && r === 0 ? 180 : 0
        };
    }

    /** Calcula dimensiones responsivas del fanzine 3D (hoja 4×2 y libreto A7 armado) según el visor. */
    function computeZine3DMetrics(stageW = 960, stageH = 540) {
        const ratio = 297 / 210;
        const sw = Math.max(320, Number(stageW) || 960);
        const sh = Math.max(240, Number(stageH) || 540);
        const cellW = Math.max(108, Math.min(210, Math.floor(Math.min((sw * 0.78) / 4, (sh * 0.74) / (2 * ratio)))));
        const cellH = Math.round(cellW * ratio);
        const bookW = Math.max(210, Math.min(360, Math.floor(Math.min((sw * 0.76) / 2, (sh * 0.78) / ratio))));
        const bookH = Math.round(bookW * ratio);
        return { cellW, cellH, bookW, bookH };
    }

    /** Centra horizontalmente el libreto A7 según si se muestra Portada, pliego abierto o Contraportada. */
    function zineBookletCenterOffsetX(pageW, closeFrac, spreadIdx = 0) {
        const w = Math.max(0, Number(pageW) || 0);
        const c = clamp01(closeFrac);
        if (c < 1) return Math.round((-w / 2) * c);
        const sp = Math.max(0, Math.min(ZINE_BOOKLET_SPREADS.length - 1, Math.round(Number(spreadIdx) || 0)));
        if (sp === 0) return Math.round(-w / 2);
        if (sp === 4) return Math.round(w / 2);
        return 0;
    }

    /** Sombra dinámica del lomo durante el paso de página de una revista o pliego 3D. */
    function magazineSpineShading(flipFrac) {
        const f = clamp01(flipFrac);
        const sinMid = Math.sin(f * Math.PI);
        return {
            creaseOpacity: Number((0.18 + sinMid * 0.42).toFixed(3)),
            highlightX: Number((50 + (0.5 - f) * 40).toFixed(1)),
            shadowSpread: Math.round(12 + sinMid * 34)
        };
    }

    return {
        STUDIO3D_SURFACES,
        STUDIO3D_MODES,
        ZINE_FOLD_STAGES,
        ZINE_BOOKLET_SPREADS,
        zineFoldStageTransforms,
        zineBookletWingAngles,
        zinePosterTileForCell,
        computeZine3DMetrics,
        zineBookletCenterOffsetX,
        magazineSpineShading
    };
});
