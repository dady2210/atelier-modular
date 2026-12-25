'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');

const { extractClaims, buildVerification, renderReviewHtml, numberKey } = require('../mcp-atelier/lib/verify.js');
const { measurePlate, plateWarnings } = require('../mcp-atelier/lib/png-measure.js');
const brand = require('../mcp-atelier/lib/brand.js');
const { normalizePiece } = require('../mcp-atelier/lib/render-pieces.js');
const TextFit = require('../js/lib/text-fit.js');
const adm = require('../js/lib/art-director.js');
const comp = require('../js/lib/composition-engine.js');

// PNG RGB mínimo: `ink(x, y)` decide si el píxel es negro o blanco.
function makePng(w, h, ink) {
    const rows = [];
    for (let y = 0; y < h; y++) {
        const row = Buffer.alloc(1 + w * 3, 255);
        row[0] = 0;
        for (let x = 0; x < w; x++) if (ink(x, y)) { row[1 + x * 3] = 0; row[2 + x * 3] = 0; row[3 + x * 3] = 0; }
        rows.push(row);
    }
    const crc = (buf) => { let c = ~0; for (const b of buf) { c ^= b; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xEDB88320 & -(c & 1)); } return ~c >>> 0; };
    const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
    const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
    return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]);
}

test('extractClaims: cifras, fracciones y citas; ignora años y líneas «Fuente:»', () => {
    const claims = extractClaims('Titular 2026\nEl 88% usa IA. Dos de cada tres lo notan.\nCuesta US$ 1.200 al año.\n«Los modelos no deberían entrenarse sin consentimiento»\nFuente: Clutch 99%');
    const vals = claims.map(c => c.valor);
    assert.ok(vals.includes('88%'));
    assert.ok(vals.some(v => /dos de cada tres/i.test(v)));
    assert.ok(vals.some(v => /1\.200/.test(v)));
    assert.ok(claims.some(c => c.tipo === 'cita'));
    assert.ok(!vals.includes('99%'), 'la línea Fuente no cuenta');
    assert.ok(!vals.includes('2026'));
});

test('numberKey iguala coma y punto decimal', () => {
    assert.equal(numberKey('40,9 %'), '40.9');
    assert.equal(numberKey('40.9%'), '40.9');
    assert.equal(numberKey('texto'), null);
});

test('buildVerification: respaldada, sin respaldo, no coincide y traducida', () => {
    const texto = 'El 88% usa IA y el 18% necesita menos gente. El 47% subió el presupuesto. «Los modelos no deberían entrenarse sin consentimiento»';
    const v = buildVerification(texto, [
        { dato: '88%', fuente: 'Clutch', url: 'https://clutch.co/x', evidencia: 'Nearly nine in ten (88%) of businesses use AI design tools.' },
        { dato: '18%', fuente: 'Clutch', evidencia: 'Another 12% report that AI has reduced their need for designers.' },
        { dato: 'Los modelos no deberían entrenarse', fuente: 'Adobe', evidencia: 'AI models should not be trained on artists work without consent.', traduccion: true }
    ]);
    const estado = (val) => v.filas.find(f => f.valor === val).estado;
    assert.equal(estado('88%'), 'respaldada');
    assert.equal(estado('18%'), 'no_coincide');
    assert.equal(estado('47%'), 'sin_respaldo');
    assert.equal(v.filas.find(f => f.tipo === 'cita').estado, 'traducida');
    assert.equal(v.completa, false);
    assert.equal(v.resumen.total, 4);
});

test('buildVerification: un mismo respaldo cubre todas las apariciones del dato y 88% no respalda 8,8%', () => {
    const v = buildVerification('88% aparece aquí.\n\nResumen: 88% otra vez.', [{ dato: '88%', fuente: 'F', evidencia: 'Casi nueve de cada diez (88%) usan IA.' }]);
    assert.equal(v.filas.length, 2);
    assert.ok(v.filas.every(f => f.estado === 'respaldada'));
    assert.equal(v.completa, true);
    const w = buildVerification('Subió 8,8% este año.', [{ dato: '8,8%', fuente: 'F', evidencia: 'La cifra fue del 88% en total este año.' }]);
    assert.equal(w.filas[0].estado, 'no_coincide');
});

test('buildVerification: un enlace que no es http(s) se descarta', () => {
    const v = buildVerification('Subió 10%.', [{ dato: '10%', fuente: 'F', url: 'javascript:alert(1)', evidencia: 'Subió un 10% en el año.' }]);
    assert.equal(v.filas[0].url, '');
});

test('renderReviewHtml escapa el contenido y lista cada dato con su estado', () => {
    const verificacion = buildVerification('Dato 5%.', [{ dato: '5%', fuente: '<img src=x onerror=alert(1)>', url: 'https://a.com/?x=1&y="2"', evidencia: 'Es del 5% según la tabla de datos.' }]);
    const html = renderReviewHtml({ titulo: 'Semana <b>', fecha: '2026-01-01', piezas: [{ id: 'p1', titulo: 'T <script>', placas: 1, propuesta: 'X', calidad: 90, avisos: ['a <i>'], blanco: [], leyenda: 'Hola <b>', verificacion, listo: true, imagenes: ['01.png'] }] });
    assert.ok(!/<script>alert|<img src=x|<b>\s*<\/h1>/.test(html));
    assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'));
    assert.ok(html.includes('Respaldada'));
    assert.ok(html.includes('p1/01.png'));
    assert.ok(html.includes('rel="noopener noreferrer"'));
});

test('measurePlate: detecta el vacío inferior de una placa y no avisa en una llena', () => {
    const half = makePng(100, 125, (x, y) => y > 8 && y < 60 && x > 5 && x < 95);
    const m = measurePlate(half);
    assert.ok(m.vacioInferior >= 40, 'vacío inferior ' + m.vacioInferior);
    assert.ok(plateWarnings(m, 1).some(w => /inferior/.test(w)));
    const full = makePng(100, 125, (x, y) => y > 8 && y < 115 && x > 5 && x < 95);
    const f = measurePlate(full);
    assert.ok(f.vacioInferior < 10);
    assert.deepEqual(plateWarnings(f, 1), []);
    const blank = makePng(60, 75, () => false);
    assert.ok(plateWarnings(measurePlate(blank), 2).some(w => /casi no hay contenido/.test(w)));
    assert.throws(() => measurePlate(Buffer.from('no es png')), /PNG/);
});

test('marca: valida, aplica a la dirección y completa la leyenda sin duplicar', () => {
    const b = brand.sanitizeBrand({ nombre: 'Estudio Norte', handle: 'norte.studio', acento: '#AA00FF', escuela: 'modular', hashtags: ['diseño', '#IA'], firma_leyenda: 'Síguenos', extra: 'x' });
    assert.equal(b.handle, '@norte.studio');
    assert.equal(b.acento, '#aa00ff');
    assert.deepEqual(b.hashtags, ['#diseño', '#IA']);
    assert.ok(!('extra' in b));
    assert.deepEqual(brand.brandToDireccion(b), { escuela: 'modular', acento: '#aa00ff' });
    const once = brand.applyCaption('Texto #IA', b);
    assert.ok(once.includes('Síguenos') && once.includes('#diseño'));
    assert.equal(once.match(/#IA/g).length, 1);
    assert.equal(brand.applyCaption(once, b), once);
    assert.throws(() => brand.sanitizeBrand({ acento: 'azul' }), /#rrggbb/);
    assert.throws(() => brand.sanitizeBrand({ escuela: 'inventada' }), /escuela/);
});

test('marca: guardar y leer desde un archivo', () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'marca-')), 'marca.json');
    assert.equal(brand.loadBrand(file), null);
    brand.saveBrand({ nombre: 'Taller', papel: 'cream' }, file);
    assert.deepEqual(brand.loadBrand(file), { nombre: 'Taller', papel: 'cream' });
});

test('imágenes propias: solo png/jpg/webp existentes y pequeñas; el crédito va a fuentes', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'img-'));
    const ok = path.join(dir, 'foto.png'); fs.writeFileSync(ok, makePng(4, 4, () => true));
    const txt = path.join(dir, 'x.txt'); fs.writeFileSync(txt, 'hola');
    const base = { texto: 'Titular de prueba\nCuerpo con texto suficiente para pasar la validación mínima.' };
    const p = normalizePiece(Object.assign({}, base, { imagenes: [{ ruta: ok, credito: 'Ana', licencia: 'CC BY 4.0' }] }), 0);
    assert.equal(p.imagenes.length, 1);
    assert.ok(p.imagenes[0].startsWith('data:image/png;base64,'));
    assert.deepEqual(p.creditosImagenes, ['Imagen: Ana — CC BY 4.0']);
    assert.throws(() => normalizePiece(Object.assign({}, base, { imagenes: [txt] }), 0), /png, jpg o webp/);
    assert.throws(() => normalizePiece(Object.assign({}, base, { imagenes: [path.join(dir, 'no.png')] }), 0), /no existe/);
    assert.throws(() => normalizePiece(Object.assign({}, base, { imagenes: new Array(7).fill(ok) }), 0), /hasta 6/);
});

test('normalizePiece: la marca pone el nombre en la cabecera y firma la leyenda', () => {
    const marca = brand.sanitizeBrand({ nombre: 'Taller Sur', hashtags: ['sur'] });
    const p = normalizePiece({ texto: 'Titular de prueba\nCuerpo con texto suficiente para pasar la validación mínima.', leyenda: 'Hola' }, 0, { marca });
    assert.equal(p.tema, 'Taller Sur');
    assert.ok(p.leyenda.includes('#sur'));
});

test('divisor de frases: «EE. UU.», meses abreviados e iniciales no cierran frase', () => {
    const f = TextFit.splitSentences('El 70% de EE. UU. opina igual. Datos de jun. 2026. Dr. Pérez lo dijo. Fue J. R. Smith. Fin.');
    assert.deepEqual(f, ['El 70% de EE. UU. opina igual.', 'Datos de jun. 2026.', 'Dr. Pérez lo dijo.', 'Fue J. R. Smith.', 'Fin.']);
});

test('análisis: la bajada no se corta en «EE. UU.» y una cita sin autoría no inventa una', () => {
    const a = adm.analyzeEditorialContent({ rawText: 'Titular claro\nEl 70% de EE. UU. opina que debería existir consentimiento previo siempre.\n\n«Los modelos no deberían entrenarse sin consentimiento previo»', mode: 'social', pageCount: 1 });
    assert.ok(a.subtitle.includes('EE. UU.') && a.subtitle.endsWith('siempre.'));
    assert.equal(a.quotes[0].author, '');
});

test('placa única: rol «single», márgenes de carrusel y sin cita inventada', () => {
    const a = adm.analyzeEditorialContent({ rawText: 'Titular de prueba claro\nUna bajada razonable con algo de sustancia para la placa.\n\nCuerpo con un dato del 40% y otro del 12% para que haya cifras reales.', mode: 'social', pageCount: 1, paperFormat: 'ig_portrait' });
    const props = adm.proposeArtDirections(a);
    const plan = adm.buildPageBehaviorPlan ? adm.buildPageBehaviorPlan(1, a, { id: 'swiss_editorial' }) : [{ page: 1, role: 'single' }];
    assert.equal(plan[0].role, 'single');
    const out = comp.composePublication({ analysis: a, proposal: props[0], plan, mode: 'social', paperFormat: 'ig_portrait' });
    assert.equal(out.pages.length, 1);
    assert.equal(out.pages[0].role, 'single');
    assert.ok(/^single_/.test(out.pages[0].variantId));
    assert.ok(!out.pages[0].elements.some(e => e.type === 'quote' && e.content && /DIRECCIÓN EDITORIAL|FUENTE EDITORIAL/.test(e.content.author || '')));
});

test('la hoja de revisión lleva «Abrir en Atelier» y el proyecto embebido sin poder cerrar el <script>', () => {
    const verificacion = buildVerification('Texto sin cifras.', []);
    assert.equal(verificacion.completa, true, 'una pieza sin cifras ni citas no tiene nada que verificar');
    const html = renderReviewHtml({ titulo: 'T', fecha: '2026-01-01', appUrl: 'http://127.0.0.1:4173/Grilla.html', piezas: [{ id: 'p1', titulo: 'T', placas: 1, verificacion, listo: true, imagenes: [], proyecto: { state: { x: '</script><b>' } } }] });
    assert.match(html, /data-open="0"/);
    assert.match(html, /abrir=revision/);
    const block = html.match(/<script type="application\/json" id="proy-0">([\s\S]*?)<\/script>/)[1];
    assert.equal(JSON.parse(block).proyecto.state.x, '</script><b>');
    assert.ok(!/<\/script><b>/.test(block));
});

// ---- Motor de Redes: «una idea por placa» y limpieza de rótulos internos ---------------------------------------------------
const ad = require('../js/lib/art-director.js');

function composeSocial(texto, pageCount, extra = {}) {
    const a = ad.analyzeEditorialContent({ title: '', topic: 'KRON', rawText: texto, mode: 'social', pageCount, paperFormat: 'ig_portrait' });
    Object.assign(a, extra);
    const prop = ad.proposeArtDirections(a)[0];
    const res = ad.buildDesignSpecFromDirection(a, prop, { mode: 'social', pageCount, paperFormat: 'ig_portrait', ctx: {} });
    return { a, res };
}
const TEXTO_PLACAS = 'Cinco reglas de retícula para que tu diseño se vea profesional\nLa retícula no es una jaula: es el acuerdo invisible que hace que todo parezca pensado.\n\nPrimera regla: define las columnas antes de colocar nada. Tres o cuatro alcanzan.\n\nSegunda regla: respeta los márgenes. Si algo toca el borde, que sea a propósito.\n\nTercera regla: alinea el texto a una misma línea de base.';

test('Redes: el titular escrito en la primera línea no se repite dentro del cuerpo ni se pega a la bajada', () => {
    const a = ad.analyzeEditorialContent({ title: '', topic: 'KRON', rawText: TEXTO_PLACAS, mode: 'social', pageCount: 4, paperFormat: 'ig_portrait' });
    assert.ok(a.sections.every(s => !s.startsWith('Cinco reglas')), JSON.stringify(a.sections));
});

test('Redes «una idea por placa»: cada párrafo es una placa, con su primera frase de titular y sin duplicar texto', () => {
    const { res } = composeSocial(TEXTO_PLACAS, 4, { perSlide: true });
    assert.ok(res.ok);
    const used = res.composition.variantsUsed;
    assert.ok(!('slide_cta_short' in used) || res.composition.textFlow.leftoverChars === 0);
    assert.equal(res.composition.textFlow.leftoverChars, 0, 'no sobra texto');
    const textos = res.spec.pages.map(pg => JSON.stringify(pg.modules || pg));
    assert.ok(textos.some(t => /PRIMERA REGLA: DEFINE LAS COLUMNAS ANTES DE COLOCAR NADA/.test(t)), 'el titular de la placa 2 es la primera frase del párrafo');
});

test('Redes: sin numeración propia del módulo ni filete bajo la cabecera (la placa ya numera y encuadra)', () => {
    const { res } = composeSocial(TEXTO_PLACAS, 4, { perSlide: true });
    const json = JSON.stringify(res.spec);
    assert.ok(!/PÁG\. 0\d \/ 0\d/.test(json), 'sin «PÁG. 02 / 04»');
});

test('Redes: ninguna regla de recorte se come letras (regresión de «/s+/» sin barra)', () => {
    const { res } = composeSocial(TEXTO_PLACAS, 4, { perSlide: true });
    const json = JSON.stringify(res.spec);
    assert.ok(/MÁRGENES|márgenes/.test(json) && /RESPETA|respeta/.test(json), 'las «s» siguen en el texto');
});

test('Redes: el plan no fuerza placas de «descanso» y la penúltima no es otro cierre', () => {
    const a = ad.analyzeEditorialContent({ title: '', topic: 'KRON', rawText: TEXTO_PLACAS + '\n\nCuarta regla: usa pocos tamaños de letra para armar una jerarquía clara.\n\nQuinta regla: deja respirar el diseño y el espacio vacío.', mode: 'social', pageCount: 7, paperFormat: 'ig_portrait' });
    const plan = ad.proposeArtDirections(a)[0].pageBehavior;
    const roles = plan.map(p => p.role);
    assert.ok(!roles.includes('rest'), roles.join());
    assert.equal(roles.filter(r => r === 'closing').length, 1, roles.join());
});
