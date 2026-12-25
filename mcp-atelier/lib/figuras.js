'use strict';

// Figuras con sentido: en vez de repetir tres formas geométricas, cada placa recibe una ilustración vectorial
// ligada a lo que dice (retícula → módulos, tipografía → una letra gigante, proceso → pasos, IA → red de nodos...).
// Aquí solo está la elección del motivo (testeable en Node); el dibujo corre dentro de la página (render-pieces.js).

// Orden = prioridad en caso de empate. Las expresiones se aplican a texto en minúsculas y sin tildes.
const MOTIVOS = [
    { id: 'reticula', etiqueta: 'Retícula', re: 'reticula|grilla|modul|columna|margen|alinea|cuadricula|maqueta|espaci' },
    { id: 'tipografia', etiqueta: 'Tipografía', re: 'tipograf|letra|lettering|fuente|kerning|serif|glifo|rotulo|caligraf|interlinea|tracking' },
    { id: 'ia', etiqueta: 'IA', re: '\\bia\\b|inteligencia artificial|prompt|algoritm|modelo de lenguaje|generativ|automatiz|neuronal|midjourney|chatgpt' },
    { id: 'proceso', etiqueta: 'Proceso', re: 'proceso|paso|fase|etapa|brief|flujo|metodolog|entrega|primero|despues|revision|iterac|cronograma' },
    { id: 'jerarquia', etiqueta: 'Jerarquía', re: 'jerarqui|contraste|escala|peso|enfasis|prioridad|tamano|protagonis' },
    { id: 'color', etiqueta: 'Color', re: 'color|paleta|cromatic|tinta|pantone|acento|saturacion|duotono' },
    { id: 'marca', etiqueta: 'Marca', re: 'marca|logo|identidad|branding|cliente|posicionamiento|sistema visual|manual' },
    { id: 'texto', etiqueta: 'Texto', re: 'lectura|legib|parrafo|texto|redaccion|titular|copy|mensaje|contenido|palabra' }
];

const sinTildes = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Motivo que mejor describe un texto (el que más coincidencias suma) o null si ninguno encaja. */
function elegirMotivo(texto, motivos = MOTIVOS) {
    const t = sinTildes(texto);
    let mejor = null, mejorN = 0;
    for (const m of motivos) {
        const n = (t.match(new RegExp(m.re, 'g')) || []).length;
        if (n > mejorN) { mejor = m.id; mejorN = n; }
    }
    return mejor;
}

const IDS = MOTIVOS.map(m => m.id);

module.exports = { MOTIVOS, IDS, elegirMotivo, sinTildes };
