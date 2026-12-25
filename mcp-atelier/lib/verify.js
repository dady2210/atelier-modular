'use strict';

// Registro de verificación: cada cifra y cada cita que sale en una pieza se liga a su fuente y a la frase textual que la respalda.
// No juzga si la fuente dice la verdad: comprueba que lo publicado tenga respaldo declarado y que ese respaldo contenga de verdad el dato.

const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9%]+/g, ' ').trim();

const WORD_NUM = '(?:\\d+|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)';
const CLAIM_PATTERNS = [
    /\d{1,3}(?:[.,]\d+)?\s?%/g,
    /\d+(?:[.,]\d+)?\s?(?:veces|millones|mil millones|billones|miles|mil)\b/gi,
    /(?:US\$|USD|\$|€)\s?\d[\d.,]*/g,
    /\b\d{1,3}(?:\.\d{3})+\b/g,
    new RegExp(`\\b${WORD_NUM} de cada ${WORD_NUM}\\b`, 'gi'),
    /\b(?:la mitad|dos tercios|un tercio|una cuarta parte|tres cuartos)\b/gi
];

function sentenceAround(text, index) {
    const start = Math.max(text.lastIndexOf('\n', index), text.lastIndexOf('. ', index) + 1, 0);
    const endCandidates = [text.indexOf('\n', index), text.indexOf('. ', index)].filter(i => i >= 0);
    const end = endCandidates.length ? Math.min(...endCandidates) + 1 : text.length;
    return text.slice(start, end).replace(/^[\s.]+/, '').trim();
}

/** Clave numérica comparable: «40,9 %» y «40.9%» dan «40.9». Devuelve null si el dato no es una cifra. */
function numberKey(value) {
    const m = String(value || '').replace(/\s/g, '').match(/\d+(?:[.,]\d+)?/);
    return m ? m[0].replace(',', '.').replace(/^0+(?=\d)/, '') : null;
}

/** Cifras y citas del texto de una pieza (sin las líneas «Fuente: …»). */
function extractClaims(texto) {
    const body = String(texto || '').split('\n').filter(l => !/^\s*fuentes?\s*:/i.test(l)).join('\n');
    const claims = [];
    const seen = new Set();
    const add = (c) => { const k = c.tipo + '|' + fold(c.valor) + '|' + fold(c.frase).slice(0, 40); if (!seen.has(k)) { seen.add(k); claims.push(c); } };
    for (const re of CLAIM_PATTERNS) {
        re.lastIndex = 0;
        let m;
        while ((m = re.exec(body))) add({ tipo: 'cifra', valor: m[0].trim(), frase: sentenceAround(body, m.index) });
    }
    const q = /[«“"]([^»”"\n]{18,300})[»”"]/g;
    let m;
    while ((m = q.exec(body))) add({ tipo: 'cita', valor: m[1].trim(), frase: sentenceAround(body, m.index) });
    return claims;
}

function evidenceHas(evidencia, valor) {
    const key = numberKey(valor);
    if (key) {
        const text = String(evidencia).replace(/(\d),(\d)/g, '$1.$2');
        return new RegExp(`(^|[^\\d.])${key.replace('.', '\\.')}(?![\\d])`).test(text);
    }
    return fold(evidencia).includes(fold(valor).slice(0, 40));
}

/** Cruza lo publicado con el respaldo declarado. `respaldo`: [{ dato, fuente, url, evidencia, traduccion }]. */
function buildVerification(texto, respaldo) {
    const entries = (Array.isArray(respaldo) ? respaldo : []).filter(r => r && typeof r === 'object' && r.dato).map(r => ({
        dato: String(r.dato), fuente: String(r.fuente || ''), url: /^https?:\/\//i.test(String(r.url || '')) ? String(r.url) : '',
        evidencia: String(r.evidencia || '').slice(0, 600), traduccion: !!r.traduccion
    }));
    const rows = extractClaims(texto).map(c => {
        const idx = entries.findIndex((e) => (c.tipo === 'cita'
            ? fold(e.dato).slice(0, 24) === fold(c.valor).slice(0, 24) || fold(c.valor).includes(fold(e.dato).slice(0, 24))
            : numberKey(e.dato) !== null && numberKey(e.dato) === numberKey(c.valor)));
        if (idx < 0) return Object.assign({}, c, { estado: 'sin_respaldo', fuente: '', url: '', evidencia: '', nota: 'No hay fuente ni frase textual que respalde este dato.' });
        const e = entries[idx];
        if (e.evidencia.length < 15) return Object.assign({}, c, { estado: 'sin_respaldo', fuente: e.fuente, url: e.url, evidencia: '', nota: 'Falta la frase textual de la fuente.' });
        if (c.tipo === 'cita' && e.traduccion) return Object.assign({}, c, { estado: 'traducida', fuente: e.fuente, url: e.url, evidencia: e.evidencia, nota: 'Cita traducida: compárala con el original antes de publicar.' });
        if (!evidenceHas(e.evidencia, c.valor)) return Object.assign({}, c, { estado: 'no_coincide', fuente: e.fuente, url: e.url, evidencia: e.evidencia, nota: 'La frase de la fuente no contiene este dato.' });
        return Object.assign({}, c, { estado: 'respaldada', fuente: e.fuente, url: e.url, evidencia: e.evidencia, nota: '' });
    });
    const count = (s) => rows.filter(r => r.estado === s).length;
    const resumen = { total: rows.length, respaldadas: count('respaldada'), traducidas: count('traducida'), sinRespaldo: count('sin_respaldo'), noCoincide: count('no_coincide') };
    return { filas: rows, resumen, completa: resumen.sinRespaldo === 0 && resumen.noCoincide === 0 };
}

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

const ESTADO = {
    respaldada: ['Respaldada', 'ok'], traducida: ['Traducida: revisar', 'warn'], sin_respaldo: ['Sin respaldo', 'bad'], no_coincide: ['No coincide', 'bad']
};

/** Hoja de revisión autocontenida (HTML + imágenes relativas): placas, leyenda, datos con su prueba y avisos, con aprobación por pieza. */
function renderReviewHtml({ titulo, fecha, piezas, appUrl }) {
    const app = appUrl || 'http://127.0.0.1:4173/Grilla.html';
    const totals = piezas.reduce((t, p) => {
        const r = p.verificacion ? p.verificacion.resumen : { total: 0, respaldadas: 0, traducidas: 0, sinRespaldo: 0, noCoincide: 0 };
        t.total += r.total; t.ok += r.respaldadas; t.warn += r.traducidas; t.bad += r.sinRespaldo + r.noCoincide;
        return t;
    }, { total: 0, ok: 0, warn: 0, bad: 0 });
    const cards = piezas.map((p, n) => {
        const v = p.verificacion || { filas: [], resumen: {}, completa: false };
        const imgs = (p.imagenes || []).map(f => `<a href="${esc(p.id)}/${esc(f)}" target="_blank"><img loading="lazy" src="${esc(p.id)}/${esc(f)}" alt="Placa ${esc(f)}"></a>`).join('');
        const rows = v.filas.map(f => {
            const [label, cls] = ESTADO[f.estado] || [f.estado, 'warn'];
            const src = f.fuente ? (f.url ? `<a href="${esc(f.url)}" target="_blank" rel="noopener noreferrer">${esc(f.fuente)}</a>` : esc(f.fuente)) : '<span class="muted">—</span>';
            return `<tr><td><span class="badge ${cls}">${esc(label)}</span></td><td class="val">${esc(f.valor)}</td><td>${esc(f.frase)}${f.evidencia ? `<div class="evi">«${esc(f.evidencia)}»</div>` : ''}${f.nota ? `<div class="note">${esc(f.nota)}</div>` : ''}</td><td>${src}</td></tr>`;
        }).join('');
        const avisos = [].concat(p.avisos || [], p.blanco || []).map(a => `<li>${esc(a)}</li>`).join('');
        const verdict = p.listo ? '<span class="badge ok">Lista para revisar y publicar</span>' : '<span class="badge bad">Requiere atención</span>';
        return `<section class="card" id="p${n}">
<header><div><h2>${esc(p.titulo)}</h2><div class="meta">${esc(p.id)} · ${esc(p.placas)} placa${p.placas === 1 ? '' : 's'} · ${esc(p.propuesta || '')} · calidad ${esc(p.calidad == null ? '—' : p.calidad)}/100</div></div>
<div class="right">${verdict}${p.proyecto ? `<button type="button" class="open" data-open="${n}" title="Abre esta pieza en Atelier con su configuración, lista para editar a mano">Abrir en Atelier ↗</button><a class="dl" href="${esc(p.id)}/proyecto.json" download="${esc(p.id)}.json" title="Si no tienes Atelier en marcha: impórtalo después con «Importar proyecto»">proyecto.json</a>` : ''}<label class="approve"><input type="checkbox" data-id="${esc(p.id)}"> Aprobada</label></div></header>
<div class="strip">${imgs}</div>
${avisos ? `<ul class="warn">${avisos}</ul>` : ''}
${p.leyenda ? `<details><summary>Leyenda</summary><pre>${esc(p.leyenda)}</pre></details>` : ''}
<h3>Datos y citas con su prueba</h3>
${v.filas.length ? `<table><thead><tr><th>Estado</th><th>Dato</th><th>Frase de la pieza y evidencia</th><th>Fuente</th></tr></thead><tbody>${rows}</tbody></table>` : '<p class="muted">Esta pieza no publica cifras ni citas.</p>'}
${p.proyecto ? `<script type="application/json" id="proy-${n}">${jsonForScript({ nombre: p.titulo, proyecto: p.proyecto })}</script>` : ''}
</section>`;
    }).join('\n');
    return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Revisión · ${esc(titulo)}</title>
<style>
:root{--bg:#fafaf9;--fg:#18181b;--mut:#71717a;--card:#fff;--line:#e4e4e7;--ok:#166534;--okbg:#dcfce7;--warn:#854d0e;--warnbg:#fef9c3;--bad:#991b1b;--badbg:#fee2e2;--acc:#2563eb}
@media (prefers-color-scheme:dark){:root{--bg:#0f0f12;--fg:#f4f4f5;--mut:#a1a1aa;--card:#18181b;--line:#2e2e33;--ok:#86efac;--okbg:#14532d;--warn:#fde68a;--warnbg:#422006;--bad:#fca5a5;--badbg:#450a0a;--acc:#60a5fa}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.5 system-ui,-apple-system,Segoe UI,sans-serif}
.wrap{max-width:1100px;margin:0 auto;padding:24px 16px 80px}h1{font-size:26px;margin:0 0 4px}.sub{color:var(--mut);margin:0 0 20px}
.sum{display:flex;gap:10px;flex-wrap:wrap;margin:0 0 24px}.sum div{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:10px 14px}.sum b{display:block;font-size:22px}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:18px;margin:0 0 20px}
.card header{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:flex-start}h2{font-size:19px;margin:0}h3{font-size:14px;margin:18px 0 8px;color:var(--mut);text-transform:uppercase;letter-spacing:.04em}
.meta,.muted{color:var(--mut);font-size:13px}.right{display:flex;gap:12px;align-items:center;flex-wrap:wrap}.approve{font-size:14px;cursor:pointer}
.strip{display:flex;gap:10px;overflow-x:auto;padding:14px 0 6px}.strip img{height:300px;width:auto;border:1px solid var(--line);border-radius:6px;display:block}
.badge{display:inline-block;padding:2px 9px;border-radius:99px;font-size:12px;font-weight:600;white-space:nowrap}.ok{background:var(--okbg);color:var(--ok)}.warn{background:var(--warnbg);color:var(--warn)}.bad{background:var(--badbg);color:var(--bad)}
ul.warn{background:var(--warnbg);color:var(--warn);border-radius:8px;padding:10px 10px 10px 28px;margin:10px 0;font-size:14px}
table{width:100%;border-collapse:collapse;font-size:14px}th,td{text-align:left;padding:8px;border-bottom:1px solid var(--line);vertical-align:top}th{color:var(--mut);font-weight:600;font-size:12px}
.val{font-weight:700;white-space:nowrap}.evi{color:var(--mut);font-size:13px;margin-top:4px}.note{color:var(--warn);font-size:13px;margin-top:4px}a{color:var(--acc)}
pre{white-space:pre-wrap;background:var(--bg);border:1px solid var(--line);padding:12px;border-radius:8px;font:13px/1.5 inherit}summary{cursor:pointer;margin-top:10px}
.open{font:inherit;font-weight:600;font-size:13px;padding:6px 12px;border-radius:8px;border:1px solid var(--acc);background:var(--acc);color:#fff;cursor:pointer}.dl{font-size:13px}.hint{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:10px 14px;margin:0 0 20px;font-size:14px;color:var(--mut)}code{background:var(--bg);padding:1px 5px;border-radius:4px}.foot{color:var(--mut);font-size:13px;margin-top:28px}
@media (max-width:640px){.strip img{height:220px}th:nth-child(4),td:nth-child(4){display:none}}
@media print{.approve{display:none}.strip{flex-wrap:wrap}.card{break-inside:avoid}}
</style></head><body><div class="wrap">
<h1>${esc(titulo)}</h1><p class="sub">Hoja de revisión · generada el ${esc(fecha)} · ${piezas.length} pieza${piezas.length === 1 ? '' : 's'}</p>
<div class="sum"><div><b>${totals.total}</b>datos y citas</div><div><b style="color:var(--ok)">${totals.ok}</b>respaldados</div><div><b style="color:var(--warn)">${totals.warn}</b>por revisar</div><div><b style="color:var(--bad)">${totals.bad}</b>sin respaldo</div></div>
<p class="hint">«Abrir en Atelier» carga la pieza en tu editor con toda su configuración. Atelier debe estar en marcha (<code>npm start</code> en la carpeta del proyecto, dirección <code>${esc(app)}</code>). Reemplaza lo que tengas abierto y se puede deshacer con Ctrl+Z.</p>
${cards}
<p class="foot">«Respaldada» significa que la frase de la fuente declarada contiene el dato; no garantiza que la fuente sea correcta. Abre cada enlace y compara antes de publicar. Tus aprobaciones se guardan solo en este navegador.</p>
</div>
<script>
(function(){var APP=${jsonForScript(app)};var ORIGIN;try{ORIGIN=new URL(APP).origin}catch(e){ORIGIN='null'}
document.querySelectorAll('button[data-open]').forEach(function(b){b.addEventListener('click',function(){
var node=document.getElementById('proy-'+b.dataset.open);if(!node)return;var data;try{data=JSON.parse(node.textContent)}catch(e){alert('No se pudo leer el proyecto embebido.');return}
var w=window.open(APP+(APP.indexOf('?')<0?'?':'&')+'abrir=revision','atelier');
if(!w){alert('El navegador bloqueó la ventana. Permite ventanas emergentes para esta hoja.');return}
function onMsg(ev){if(ev.source!==w||!ev.data||ev.data.type!=='atelier-listo')return;if(ORIGIN!=='null'&&ev.origin!==ORIGIN)return;window.removeEventListener('message',onMsg);w.postMessage({type:'atelier-proyecto',nombre:data.nombre,proyecto:data.proyecto},ORIGIN==='null'?'*':ORIGIN)}
window.addEventListener('message',onMsg)})})})();
try{document.querySelectorAll('input[data-id]').forEach(function(i){var k='aprobada:'+i.dataset.id;i.checked=localStorage.getItem(k)==='1';i.addEventListener('change',function(){try{localStorage.setItem(k,i.checked?'1':'0')}catch(e){}})})}catch(e){}
</script></body></html>`;
}

/** JSON seguro para incrustar dentro de <script>: sin «<» ni separadores de línea que cierren o rompan el bloque. */
function jsonForScript(obj) {
    return JSON.stringify(obj).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

module.exports = { extractClaims, buildVerification, renderReviewHtml, numberKey, esc, jsonForScript };
