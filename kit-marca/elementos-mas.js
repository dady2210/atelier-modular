'use strict';
// Ampliación de la biblioteca de elementos: formas, trazos a mano, piezas de interfaz y herramientas de diseño.
// Se suma a los de elementos.js (mismos colores de la marca, viewBox 400×400). Recibe los ayudantes de elementos.js.
module.exports = function crear({ envolver, COL, rnd }) {
    const f = (v) => Math.round(v * 10) / 10;
    const S = (c, w = 16) => `fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"`;
    const forma = {
        circulo: (c) => envolver(`<circle cx="200" cy="200" r="150" fill="${c}"/>`),
        aro: (c) => envolver(`<circle cx="200" cy="200" r="140" ${S(c, 28)}/>`),
        semicirculo: (c) => envolver(`<path fill="${c}" d="M40 280A160 160 0 0 1 360 280Z"/>`),
        'arco-ventana': (c) => envolver(`<path fill="${c}" d="M100 360V190A100 100 0 0 1 300 190V360Z"/>`),
        cruz: (c) => envolver(`<path fill="${c}" d="M165 40H235V165H360V235H235V360H165V235H40V165H165Z"/>`),
        rombo: (c) => envolver(`<path fill="${c}" d="M200 30L370 200L200 370L30 200Z"/>`),
        triangulo: (c) => envolver(`<path fill="${c}" d="M200 50L360 340H40Z"/>`),
        destello: (c) => envolver(`<path fill="${c}" d="M200 20Q214 186 380 200Q214 214 200 380Q186 214 20 200Q186 186 200 20Z"/>`),
        rayos: (c) => { let d = ''; for (let a = 0; a < 16; a++) { const t = a / 16 * Math.PI * 2, r1 = a % 2 ? 150 : 185; d += `M${f(200 + Math.cos(t) * 70)} ${f(200 + Math.sin(t) * 70)}L${f(200 + Math.cos(t) * r1)} ${f(200 + Math.sin(t) * r1)}`; } return envolver(`<path ${S(c, 14)} d="${d}"/><circle cx="200" cy="200" r="42" fill="${c}"/>`); },
        onda: (c) => { let d = ''; for (let k = 0; k < 3; k++) for (let x = 20; x <= 380; x += 6) d += (x === 20 ? 'M' : 'L') + x + ' ' + f(110 + k * 90 + Math.sin(((x - 20) / 120) * Math.PI * 2) * 26); return envolver(`<path ${S(c, 12)} d="${d}"/>`); },
        zigzag: (c) => envolver(`<path ${S(c, 18)} d="M30 260L90 140L150 260L210 140L270 260L330 140L375 220"/>`),
        espiral: (c) => { let d = ''; for (let a = 0; a <= 6.2 * Math.PI; a += 0.25) { const r = 8 + a * 9; d += (a ? 'L' : 'M') + f(200 + Math.cos(a) * r) + ' ' + f(200 + Math.sin(a) * r); } return envolver(`<path ${S(c, 12)} d="${d}"/>`); },
        'circulo-a-mano': (c) => envolver(`<path ${S(c, 12)} d="M205 48C300 40 372 110 366 206C360 306 276 362 190 354C96 346 34 280 44 190C54 100 126 56 232 66C262 70 286 82 300 94"/>`),
        'subrayado-a-mano': (c) => envolver(`<path ${S(c, 16)} d="M24 230C110 206 190 196 380 188M70 262C160 244 250 238 340 232"/>`),
        'flecha-curva': (c) => envolver(`<path ${S(c, 18)} d="M50 320C60 180 180 90 340 110M270 40L345 110L260 170"/>`),
        tilde: (c) => envolver(`<path ${S(c, 34)} d="M60 210L160 310L345 90"/>`),
        'corchetes-texto': (c) => envolver(`<path ${S(c, 22)} d="M150 40H60V360H150M250 40H340V360H250"/>`),
        burbuja: (c) => envolver(`<path fill="${c}" d="M60 50H340Q370 50 370 80V250Q370 280 340 280H190L110 350V280H60Q30 280 30 250V80Q30 50 60 50Z"/>`),
        etiqueta: (c) => envolver(`<path fill="${c}" d="M30 90H300L370 200L300 310H30Z"/><circle cx="82" cy="200" r="22" fill="#0e0e10" opacity=".35"/>`),
        cinta: (c) => envolver(`<rect x="30" y="140" width="340" height="120" fill="${c}" opacity=".92" transform="rotate(-8 200 200)"/>`),
        diagonales: (c) => envolver(`<g stroke="${c}" stroke-width="9" stroke-linecap="round">${Array.from({ length: 12 }, (_, i) => `<path d="M${i * 40 - 60} 400L${i * 40 + 100} 0"/>`).join('')}</g>`),
        'cuadricula-puntos': (c) => envolver(`<g fill="${c}">${Array.from({ length: 100 }, (_, i) => `<circle cx="${30 + (i % 10) * 38}" cy="${30 + Math.floor(i / 10) * 38}" r="5"/>`).join('')}</g>`),
        salpicadura: (c) => { let d = `<circle cx="200" cy="200" r="70" fill="${c}"/>`; for (let i = 0; i < 18; i++) { const a = rnd() * Math.PI * 2, r = 95 + rnd() * 90, q = 4 + rnd() * 14; d += `<circle cx="${f(200 + Math.cos(a) * r)}" cy="${f(200 + Math.sin(a) * r)}" r="${f(q)}" fill="${c}"/>`; } return envolver(d); },
        gota: (c) => envolver(`<path fill="${c}" d="M200 30Q330 170 330 250A130 130 0 0 1 70 250Q70 170 200 30Z"/>`),
        regla: (c) => envolver(`<rect x="30" y="140" width="340" height="120" ${S(c, 8)}/>${Array.from({ length: 17 }, (_, i) => `<path ${S(c, 5)} d="M${50 + i * 19} 140v${i % 4 === 0 ? 50 : 28}"/>`).join('')}`),
        lapiz: (c) => envolver(`<path ${S(c, 12)} d="M70 330L95 255L290 60L340 110L145 305ZM95 255L145 305M270 80L320 130"/><path fill="${c}" d="M70 330L95 255L145 305Z"/>`),
        'punta-pluma': (c) => envolver(`<path fill="${c}" d="M200 30L290 150Q300 230 250 290L200 370L150 290Q100 230 110 150Z"/><circle cx="200" cy="220" r="20" fill="#0e0e10" opacity=".4"/><path d="M200 240V350" stroke="#0e0e10" stroke-opacity=".4" stroke-width="8"/>`),
        puntero: (c) => envolver(`<path fill="${c}" stroke="#0e0e10" stroke-width="10" stroke-linejoin="round" d="M90 40L90 310L160 245L215 365L270 340L215 225L310 220Z"/>`),
        'ventana-ui': (c) => envolver(`<rect x="30" y="70" width="340" height="260" rx="14" ${S(c, 10)}/><path ${S(c, 8)} d="M30 130H370"/>${[68, 100, 132].map(x => `<circle cx="${x}" cy="100" r="9" fill="${c}"/>`).join('')}`),
        guias: (c) => envolver(`<g ${S(c, 5)}><path d="M130 0V400M290 0V400M0 130H400M0 290H400"/></g><g fill="${c}"><rect x="118" y="118" width="24" height="24"/><rect x="278" y="278" width="24" height="24"/></g>`),
        slider: (c) => envolver(`<path ${S(c, 14)} d="M40 140H360M40 260H360"/><circle cx="250" cy="140" r="30" fill="${c}"/><circle cx="130" cy="260" r="30" fill="${c}"/>`),
        boton: (c) => envolver(`<rect x="40" y="130" width="320" height="140" rx="70" fill="${c}"/><path fill="none" stroke="#0e0e10" stroke-width="14" stroke-linecap="round" stroke-linejoin="round" d="M130 200H270M230 165L270 200L230 235"/>`)
    };
    // Colores por forma (nombre → lista de colores de la marca).
    const colores = {
        circulo: ['naranja', 'dorado', 'cian', 'papel', 'negro'], aro: ['naranja', 'papel', 'dorado', 'cian'], semicirculo: ['naranja', 'dorado', 'cian'], 'arco-ventana': ['naranja', 'papel', 'dorado'],
        cruz: ['naranja', 'papel', 'cian'], rombo: ['naranja', 'dorado', 'papel'], triangulo: ['naranja', 'cian', 'dorado'], destello: ['naranja', 'dorado', 'papel'], rayos: ['naranja', 'dorado', 'papel'],
        onda: ['naranja', 'papel', 'cian'], zigzag: ['naranja', 'dorado', 'papel'], espiral: ['naranja', 'papel', 'cian'], 'circulo-a-mano': ['naranja', 'papel', 'dorado'], 'subrayado-a-mano': ['naranja', 'papel', 'dorado'],
        'flecha-curva': ['naranja', 'papel', 'negro'], tilde: ['cian', 'naranja', 'papel'], 'corchetes-texto': ['naranja', 'papel', 'dorado'], burbuja: ['naranja', 'papel', 'dorado'], etiqueta: ['naranja', 'dorado', 'papel'],
        cinta: ['dorado', 'papel', 'naranja'], diagonales: ['naranja', 'papel', 'negro'], 'cuadricula-puntos': ['papel', 'naranja'], salpicadura: ['naranja', 'negro', 'papel'], gota: ['naranja', 'cian', 'negro'],
        regla: ['papel', 'negro', 'dorado'], lapiz: ['papel', 'naranja'], 'punta-pluma': ['papel', 'dorado'], puntero: ['papel', 'naranja'], 'ventana-ui': ['papel', 'cian', 'negro'], guias: ['cian', 'naranja'],
        slider: ['papel', 'cian'], boton: ['naranja', 'cian', 'dorado']
    };
    const out = {};
    for (const [nombre, cols] of Object.entries(colores)) for (const c of cols) out[`${nombre}-${c}`] = forma[nombre](COL[c]);
    out['paleta-kron'] = envolver([COL.naranja, COL.dorado, COL.cian, COL.papel, COL.negro].map((c, i) => `<rect x="${14 + i * 76}" y="130" width="64" height="140" fill="${c}" stroke="#f1eee6" stroke-width="3"/>`).join(''));
    return out;
};
