'use strict';
// Exportación vectorial de las piezas HTML de KRON: la misma página que se fotografía a JPG sale también como SVG editable
// (textos como texto, formas y logos como vectores, capturas como imágenes incrustadas) y como PDF vectorial.
//   const { svgDePagina, pdfDePagina, pdfCombinado } = require('./vectorial.js');
// Funciona con cualquier página 100 % HTML/CSS de las que arman los generadores (cajas, bordes, radios, sombras duras, imágenes,
// degradados lineales, rotaciones y <svg> en línea). No exporta desenfoques (box-shadow con blur) ni filtros.
const fs = require('node:fs');
const path = require('node:path');

/** Corre DENTRO de la página: recorre el DOM y devuelve el SVG como texto. Debe ser autocontenida. */
async function recorrer(W, H) {
    const defs = [], out = [], destransformados = [];
    let uid = 0;
    const num = (v) => Math.round(v * 100) / 100;
    const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const cv = document.createElement('canvas').getContext('2d');
    const IGNORAR = ['script', 'style', 'meta', 'link', 'head', 'title', 'noscript'];
    // «rgb(…)» o «rgba(…)» → color hexadecimal + opacidad (los editores lo leen mejor que rgba()).
    const color = (c) => {
        const m = String(c).match(/rgba?\(([^)]+)\)/); if (!m) return null;
        const v = m[1].split(',').map(s => parseFloat(s)), a = v.length > 3 ? v[3] : 1;
        if (a === 0) return null;
        return { hex: '#' + v.slice(0, 3).map(n => ('0' + Math.round(n).toString(16)).slice(-2)).join(''), a };
    };
    const relleno = (c, attr = 'fill') => { const k = color(c); return k ? `${attr}="${k.hex}"` + (k.a < 1 ? ` ${attr}-opacity="${num(k.a)}"` : '') : `${attr}="none"`; };
    const cargarImg = (src) => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = src; });
    const radios = (cs, w, h) => {
        const g = (p) => { const v = String(cs[p]).split(' ')[0]; return v.endsWith('%') ? parseFloat(v) / 100 * w : (parseFloat(v) || 0); };
        const r = [g('borderTopLeftRadius'), g('borderTopRightRadius'), g('borderBottomRightRadius'), g('borderBottomLeftRadius')];
        const f = Math.min(1, w / ((r[0] + r[1]) || 1), w / ((r[3] + r[2]) || 1), h / ((r[0] + r[3]) || 1), h / ((r[1] + r[2]) || 1));
        return r.map(x => x * f);
    };
    const camino = (x, y, w, h, [a, b, c, d]) => `M${num(x + a)} ${num(y)}H${num(x + w - b)}` + (b ? `A${num(b)} ${num(b)} 0 0 1 ${num(x + w)} ${num(y + b)}` : '') +
        `V${num(y + h - c)}` + (c ? `A${num(c)} ${num(c)} 0 0 1 ${num(x + w - c)} ${num(y + h)}` : '') + `H${num(x + d)}` + (d ? `A${num(d)} ${num(d)} 0 0 1 ${num(x)} ${num(y + h - d)}` : '') +
        `V${num(y + a)}` + (a ? `A${num(a)} ${num(a)} 0 0 1 ${num(x + a)} ${num(y)}` : '') + 'Z';
    const crece = (rad, d) => rad.map(v => Math.max(0, v + d));

    function emitirTexto(nodo, cs) {
        const raw = nodo.textContent; if (!raw.trim()) return;
        const rg = document.createRange(), cs_ = [];
        for (let i = 0; i < raw.length; i++) {
            rg.setStart(nodo, i); rg.setEnd(nodo, i + 1);
            const rs = rg.getClientRects(); if (!rs.length) continue;
            const rc = rs[0]; cs_.push({ ch: raw[i], l: rc.left, t: rc.top, w: rc.width });
        }
        const lineas = []; let actual = null;
        cs_.forEach(c => { if (!actual || Math.abs(c.t - actual.t) > 3) { actual = { t: c.t, chars: [] }; lineas.push(actual); } actual.chars.push(c); });
        const fam = String(cs.fontFamily).split(',')[0].replace(/["']/g, '').trim(), peso = cs.fontWeight, px = parseFloat(cs.fontSize);
        cv.font = `${peso} ${cs.fontSize} ${cs.fontFamily}`;
        const asc = cv.measureText('Hg').fontBoundingBoxAscent || px * 0.95;
        const ls = cs.letterSpacing === 'normal' ? 0 : parseFloat(cs.letterSpacing) || 0, tt = cs.textTransform;
        lineas.forEach(l => {
            let s = l.chars.map(c => c.ch).join('').replace(/\s+/g, ' ');
            const ini = l.chars.findIndex(c => c.ch.trim());
            s = s.trim(); if (!s) return;
            if (tt === 'uppercase') s = s.toUpperCase(); else if (tt === 'lowercase') s = s.toLowerCase();
            const x = l.chars[ini].l, y = l.t + asc;
            out.push(`<text x="${num(x)}" y="${num(y)}" font-family="${esc(fam)}, Helvetica, Arial, sans-serif" font-size="${px}" font-weight="${peso}"` + (ls ? ` letter-spacing="${num(ls)}"` : '') + ` ${relleno(cs.color)} xml:space="preserve">${esc(s)}</text>`);
        });
    }

    async function pintar(el) {
        const cs = getComputedStyle(el), tag = el.tagName.toLowerCase();
        if (IGNORAR.includes(tag) || cs.display === 'none' || cs.visibility === 'hidden') return;
        // Las rotaciones se sacan para medir la caja sin girar y se reponen como <g transform="rotate(…)">.
        let rot = 0;
        if (cs.transform && cs.transform !== 'none') {
            const m = cs.transform.match(/matrix\(([^)]+)\)/);
            if (m) { const v = m[1].split(',').map(Number); rot = Math.atan2(v[1], v[0]) * 180 / Math.PI; }
            destransformados.push([el, el.style.transform]); el.style.transform = 'none';
        }
        const r = el.getBoundingClientRect(), x = r.left, y = r.top, w = r.width, h = r.height, op = parseFloat(cs.opacity);
        const nombre = (typeof el.className === 'string' && el.className.trim().split(/\s+/)[0]) || tag;
        const abre = [`id="${esc(nombre)}-${++uid}"`];
        if (rot && Math.abs(rot) > 0.01) abre.push(`transform="rotate(${num(rot)} ${num(x + w / 2)} ${num(y + h / 2)})"`);
        if (op < 1) abre.push(`opacity="${num(op)}"`);
        out.push(`<g ${abre.join(' ')}>`);
        if (tag === 'svg') {
            const c = el.cloneNode(true); c.setAttribute('x', num(x)); c.setAttribute('y', num(y)); c.setAttribute('width', num(w)); c.setAttribute('height', num(h)); c.removeAttribute('style'); c.removeAttribute('class');
            out.push(new XMLSerializer().serializeToString(c)); out.push('</g>'); return;
        }
        const rad = radios(cs, w, h), bt = parseFloat(cs.borderTopWidth) || 0, br = parseFloat(cs.borderRightWidth) || 0, bb = parseFloat(cs.borderBottomWidth) || 0, bl = parseFloat(cs.borderLeftWidth) || 0;
        // Sombra dura (sin desenfoque): la misma forma desplazada, detrás.
        const sm = String(cs.boxShadow).match(/(rgba?\([^)]+\))\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+([\d.]+)px/);
        if (sm && parseFloat(sm[4]) === 0) out.push(`<path d="${camino(x + parseFloat(sm[2]), y + parseFloat(sm[3]), w, h, rad)}" ${relleno(sm[1])}/>`);
        const ruta = camino(x, y, w, h, rad);
        if (color(cs.backgroundColor)) out.push(`<path d="${ruta}" ${relleno(cs.backgroundColor)}/>`);
        const bi = String(cs.backgroundImage);
        const grad = bi.match(/linear-gradient\((-?[\d.]+)deg,(.*)\)$/);
        if (grad) {
            const ang = parseFloat(grad[1]) * Math.PI / 180, dx = Math.sin(ang), dy = -Math.cos(ang), L = Math.abs(w * dx) + Math.abs(h * dy), cx = x + w / 2, cy = y + h / 2, id = 'g' + (++uid);
            const paradas = [...grad[2].matchAll(/(rgba?\([^)]+\))\s*([\d.]+)%/g)].map(p => { const k = color(p[1]) || { hex: '#000000', a: 0 }; return `<stop offset="${p[2]}%" stop-color="${k.hex}" stop-opacity="${num(k.a)}"/>`; });
            defs.push(`<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${num(cx - dx * L / 2)}" y1="${num(cy - dy * L / 2)}" x2="${num(cx + dx * L / 2)}" y2="${num(cy + dy * L / 2)}">${paradas.join('')}</linearGradient>`);
            out.push(`<path d="${ruta}" fill="url(#${id})"/>`);
        }
        const url = bi.match(/url\(["']?(.*?)["']?\)$/);
        if (url) {
            const im = await cargarImg(url[1]);
            if (im) {
                const cover = cs.backgroundSize === 'cover', k = cover ? Math.max(w / im.naturalWidth, h / im.naturalHeight) : 1, iw = im.naturalWidth * k, ih = im.naturalHeight * k;
                const pos = String(cs.backgroundPosition).split(' ').map(p => p.endsWith('%') ? parseFloat(p) / 100 : 0.5), id = 'c' + (++uid);
                defs.push(`<clipPath id="${id}"><path d="${ruta}"/></clipPath>`);
                out.push(`<g clip-path="url(#${id})"><image x="${num(x + (w - iw) * pos[0])}" y="${num(y + (h - ih) * (pos[1] === undefined ? 0.5 : pos[1]))}" width="${num(iw)}" height="${num(ih)}" preserveAspectRatio="none" href="${esc(url[1])}" xlink:href="${esc(url[1])}"/></g>`);
            }
        }
        // Bordes: uniformes como trazo hacia adentro; si no, un rectángulo por lado.
        if (bt || br || bb || bl) {
            if (bt === br && br === bb && bb === bl && cs.borderTopStyle === 'solid') {
                const k = bt / 2; out.push(`<path d="${camino(x + k, y + k, w - bt, h - bt, crece(rad, -k))}" fill="none" ${relleno(cs.borderTopColor, 'stroke')} stroke-width="${num(bt)}"/>`);
            } else {
                if (bt) out.push(`<rect x="${num(x)}" y="${num(y)}" width="${num(w)}" height="${num(bt)}" ${relleno(cs.borderTopColor)}/>`);
                if (bb) out.push(`<rect x="${num(x)}" y="${num(y + h - bb)}" width="${num(w)}" height="${num(bb)}" ${relleno(cs.borderBottomColor)}/>`);
                if (bl) out.push(`<rect x="${num(x)}" y="${num(y)}" width="${num(bl)}" height="${num(h)}" ${relleno(cs.borderLeftColor)}/>`);
                if (br) out.push(`<rect x="${num(x + w - br)}" y="${num(y)}" width="${num(br)}" height="${num(h)}" ${relleno(cs.borderRightColor)}/>`);
            }
        }
        const ow = parseFloat(cs.outlineWidth) || 0;
        if (ow && cs.outlineStyle === 'solid') {
            const off = (parseFloat(cs.outlineOffset) || 0) + ow / 2;
            out.push(`<path d="${camino(x - off, y - off, w + 2 * off, h + 2 * off, crece(rad, off))}" fill="none" ${relleno(cs.outlineColor, 'stroke')} stroke-width="${num(ow)}"/>`);
        }
        if (tag === 'img') {
            out.push(`<image x="${num(x + bl)}" y="${num(y + bt)}" width="${num(w - bl - br)}" height="${num(h - bt - bb)}" preserveAspectRatio="none" href="${esc(el.currentSrc || el.src)}" xlink:href="${esc(el.currentSrc || el.src)}"/>`);
        }
        const recorta = cs.overflowX !== 'visible' || cs.overflowY !== 'visible';
        if (recorta) {
            const id = 'k' + (++uid);
            defs.push(`<clipPath id="${id}"><path d="${camino(x + bl, y + bt, w - bl - br, h - bt - bb, crece(rad, -Math.max(bt, bl)))}"/></clipPath>`);
            out.push(`<g clip-path="url(#${id})">`);
        }
        for (const n of el.childNodes) {
            if (n.nodeType === 3) emitirTexto(n, cs); else if (n.nodeType === 1) await pintar(n);
        }
        if (recorta) out.push('</g>');
        out.push('</g>');
    }

    await document.fonts.ready;
    const fondo = [getComputedStyle(document.body).backgroundColor, getComputedStyle(document.documentElement).backgroundColor].find(c => color(c)) || 'rgb(14, 14, 16)';
    out.push(`<rect id="fondo" width="${W}" height="${H}" ${relleno(fondo)}/>`);
    await pintar(document.body);
    destransformados.forEach(([e, t]) => { e.style.transform = t; });
    return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">` + (defs.length ? `<defs>${defs.join('')}</defs>` : '') + out.join('') + '</svg>';
}

/** SVG editable de la página abierta en `b` (un cliente de tests/e2e/cdp.js) con la medida W×H. */
async function svgDePagina(b, W, H) {
    // El SVG puede pesar varios MB (las capturas van incrustadas): se guarda en la página y se trae por trozos, porque un mensaje
    // gigante por el protocolo de Chrome se vuelve lentísimo o no llega.
    const largo = await b.evaluate(`(${recorrer.toString()})(${W}, ${H}).then(s => { window.__svgVectorial = s; return s.length; })`);
    let svg = ''; const TROZO = 400000;
    for (let i = 0; i < largo; i += TROZO) svg += await b.evaluate(`window.__svgVectorial.slice(${i}, ${i + TROZO})`);
    await b.evaluate('delete window.__svgVectorial');
    // Fuentes de la marca por red: los navegadores las cargan solas; en Figma, Illustrator o Inkscape hay que tener instaladas Inter y JetBrains Mono.
    return svg.replace(/^(<svg[^>]*>)/, '$1<style>@import url("https://fonts.googleapis.com/css2?family=Inter:wght@500;800&amp;family=JetBrains+Mono:wght@700&amp;display=swap");</style>');
}
/** Imprime a PDF y trae el archivo por trozos (por el mismo motivo que el SVG: un mensaje enorme no llega). */
async function imprimir(b, opciones) {
    const r = await b.send('Page.printToPDF', Object.assign({ printBackground: true, transferMode: 'ReturnAsStream' }, opciones));
    const trozos = [];
    for (;;) {
        const t = await b.send('IO.read', { handle: r.stream, size: 300000 });
        trozos.push(Buffer.from(t.data, t.base64Encoded ? 'base64' : 'utf8'));
        if (t.eof) break;
    }
    await b.send('IO.close', { handle: r.stream });
    return Buffer.concat(trozos);
}
/** PDF vectorial de una página de W×H píxeles. Devuelve un Buffer. */
async function pdfDePagina(b, W, H) {
    return imprimir(b, { paperWidth: W / 96, paperHeight: H / 96, marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0, pageRanges: '1', preferCSSPageSize: false });
}
/** Un solo PDF con una página por archivo HTML (carrusel completo). */
async function pdfCombinado(cdp, archivosHtml, W, H, tmpDir) {
    const u = (p) => 'file:///' + p.split(path.sep).join('/');
    const marcos = archivosHtml.map(f => `<iframe src="${u(f)}" style="display:block;width:${W}px;height:${H}px;border:0;page-break-after:always;break-after:page"></iframe>`).join('');
    const doc = path.join(tmpDir, '_combinado.html');
    fs.writeFileSync(doc, `<meta charset="utf-8"><style>@page{size:${W}px ${H}px;margin:0}*{margin:0}html,body{background:#0e0e10}</style><body>${marcos}</body>`);
    const b = await cdp.launch({ width: W + 16, height: H + 140 });
    try {
        await b.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
        await b.send('Page.navigate', { url: u(doc) });
        await b.sleep(5000 + archivosHtml.length * 700);
        return await imprimir(b, { preferCSSPageSize: true });
    } finally { b.close(); fs.rmSync(doc, { force: true }); }
}
module.exports = { svgDePagina, pdfDePagina, pdfCombinado };
