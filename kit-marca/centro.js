'use strict';
// Centro de marca KRON: una sola página que reúne las piezas (con sus hojas de revisión), las historias y stickers, el logo, los
// elementos, el sonido, las guías y las herramientas. Genera centro-kron/index.html (enlaces relativos) y puede servirlo.
//   node kit-marca/centro.js                      → genera la página
//   node kit-marca/centro.js --servir             → la genera y la sirve en http://127.0.0.1:4190/
//   node kit-marca/centro.js --servir --red       → igual, pero visible desde el celular en tu Wi-Fi (se apaga solo; --minutos N)
//   node kit-marca/centro.js --registrar <enlace> "<titulo>" <pilar> <carpeta> <pieza> [formato]   → anota un post publicado
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..');
const SAL = path.join(RAIZ, 'salida-atelier');
const OUT = path.join(RAIZ, 'centro-kron');
const leerJson = (f, defecto) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return defecto; } };
const CFG = leerJson(path.join(__dirname, 'centro-config.json'), { carpetas: {}, plantillas: {}, etiquetas: {} });
const REG_FILE = path.join(__dirname, 'registro-publicaciones.json');
const CAL_FILE = path.join(__dirname, 'calendario.json');
const ESTADOS_ENTRADA = ['borrador', 'listo', 'saltado'];
const ESTADOS_REEL = ['borrador', 'listo', 'publicado'];
const leerCalendario = () => leerJson(CAL_FILE, {});
/** Limpia una entrada del calendario recibida del navegador: solo campos conocidos, pieza existente, textos acotados. */
function validarEntrada(fecha, e, ahora = new Date()) {
    if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(String(fecha))) throw new Error('Fecha inválida.');
    if (e === null) return null;
    if (!e || typeof e !== 'object') throw new Error('Entrada inválida.');
    const pieza = String(e.pieza || ''), conReel = !!(e.reel && typeof e.reel === 'object' && e.reel.id), conHist = !!(e.historias && typeof e.historias === 'object' && e.historias.set);
    if (pieza || (!conReel && !conHist)) {
        if (!/^[A-Za-z0-9_.-]+[/][A-Za-z0-9_.-]+$/.test(pieza) || pieza.includes('..') || !esDir(path.join(SAL, ...pieza.split('/')))) throw new Error('La pieza no existe.');
    }
    const estado = ESTADOS_ENTRADA.includes(e.estado) ? e.estado : 'borrador';
    const sal = {};
    if (pieza) sal.pieza = pieza;
    sal.estado = estado; sal.leyenda = String(e.leyenda || '').slice(0, 2200); sal.nota = String(e.nota || '').slice(0, 400);
    const hora = /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(String(e.hora || '')) ? String(e.hora) : '';
    if (hora) sal.hora = hora;
    if (e.programar === true) {
        // Armar la publicación automática: solo una pieza «Lista», con leyenda y una hora futura.
        if (!pieza) throw new Error('Solo se programan carruseles o posts; los reels se suben desde el celular.');
        if (estado !== 'listo') throw new Error('Para programar, el estado tiene que ser «Listo».');
        if (!hora) throw new Error('Elegí la hora de publicación.');
        const [carpeta, nombre] = pieza.split('/');
        let ley = sal.leyenda.trim();
        if (!ley) { try { ley = fs.readFileSync(path.join(SAL, carpeta, nombre, 'leyenda.txt'), 'utf8').trim(); } catch (x) { /* sin leyenda */ } }
        if (!ley) throw new Error('Para programar, la leyenda no puede estar vacía.');
        if (new Date(fecha + 'T' + hora + ':00') <= ahora) throw new Error('Esa fecha y hora ya pasaron.');
        sal.programar = true;
    }
    if (conReel) {
        const id = String(e.reel.id);
        if (!/^[A-Za-z0-9_-]{1,60}$/.test(id) || !fs.existsSync(path.join(SAL, 'reels', id + '.mp4'))) throw new Error('El reel no existe.');
        sal.reel = { id, estado: ESTADOS_REEL.includes(e.reel.estado) ? e.reel.estado : 'borrador', leyenda: String(e.reel.leyenda || '').slice(0, 2200) };
        const horaR = /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(String(e.reel.hora || '')) ? String(e.reel.hora) : '';
        if (horaR) sal.reel.hora = horaR;
        if (e.reel.programar === true) {
            if (sal.reel.estado !== 'listo') throw new Error('Para programar el reel, su estado tiene que ser «Listo».');
            if (!horaR) throw new Error('Elegí la hora de publicación del reel.');
            let leyR = sal.reel.leyenda.trim();
            if (!leyR) { try { leyR = fs.readFileSync(path.join(SAL, 'reels', id + '-leyenda.txt'), 'utf8').trim(); } catch (x) { /* sin leyenda */ } }
            if (!leyR) throw new Error('Para programar el reel, la leyenda no puede estar vacía.');
            if (new Date(fecha + 'T' + horaR + ':00') <= ahora) throw new Error('Esa fecha y hora del reel ya pasaron.');
            sal.reel.programar = true;
        }
    }
    if (conHist) {
        const set = String(e.historias.set), imgs = require('./centro-api.js').archivosHistorias(set); // lanza si el nombre no es válido
        if (!imgs.length) throw new Error('El conjunto de historias no existe o no tiene imágenes.');
        const estadoH = ESTADOS_REEL.includes(e.historias.estado) ? e.historias.estado : 'borrador';
        sal.historias = { set, estado: estadoH };
        const horaH = /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(String(e.historias.hora || '')) ? String(e.historias.hora) : '';
        if (horaH) sal.historias.hora = horaH;
        if (e.historias.programar === true) {
            if (estadoH !== 'listo') throw new Error('Para programar las historias, su estado tiene que ser «Listo».');
            if (!horaH) throw new Error('Elegí la hora de publicación de las historias.');
            if (imgs.length > 10) throw new Error('Instagram admite hasta 10 historias por tanda.');
            if (new Date(fecha + 'T' + horaH + ':00') <= ahora) throw new Error('Esa fecha y hora de las historias ya pasaron.');
            sal.historias.programar = true;
        }
    }
    return sal;
}
// ---- Comunidad: cuentas a las que comentar y hashtags donde buscar (se llena a mano; no se inventa ninguna cuenta) ------------
const COM_FILE = path.join(__dirname, 'comunidad.json');
const GRUPOS_COM = ['diseñadores', 'lettering', 'local', 'marcas'];
const COM_BASE = { hashtags: ['lettering', 'calligraffiti', 'handlettering', 'tipografia', 'diseñografico'], cuentas: [] };
function leerComunidad() {
    const c = leerJson(COM_FILE, COM_BASE);
    return { hashtags: Array.isArray(c.hashtags) ? c.hashtags : COM_BASE.hashtags, cuentas: Array.isArray(c.cuentas) ? c.cuentas : [] };
}
/** Limpia lo que llega del navegador: usuarios válidos sin repetir, grupo conocido, notas acotadas, hashtags simples. */
function validarComunidad(c) {
    if (!c || typeof c !== 'object') throw new Error('Datos inválidos.');
    const vistos = new Set(), cuentas = [];
    for (const x of (Array.isArray(c.cuentas) ? c.cuentas : []).slice(0, 200)) {
        const usuario = String(x && x.usuario || '').trim().replace(/^@/, '');
        if (!/^[A-Za-z0-9._]{1,30}$/.test(usuario)) throw new Error('Usuario inválido: ' + usuario.slice(0, 40));
        if (vistos.has(usuario.toLowerCase())) continue;
        vistos.add(usuario.toLowerCase());
        cuentas.push({ usuario, grupo: GRUPOS_COM.includes(x.grupo) ? x.grupo : 'diseñadores', nota: String(x.nota || '').slice(0, 120), ultimo: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(String(x.ultimo || '')) ? x.ultimo : '' });
    }
    const hashtags = [...new Set((Array.isArray(c.hashtags) ? c.hashtags : []).map(h => String(h).trim().replace(/^#/, '').toLowerCase()).filter(h => /^[\p{L}\p{N}_]{2,40}$/u.test(h)))].slice(0, 12);
    return { hashtags, cuentas };
}
function guardarComunidad(c) {
    const limpio = validarComunidad(c);
    fs.writeFileSync(COM_FILE, JSON.stringify(limpio, null, 2) + '\n');
    return limpio;
}
function guardarEntrada(fecha, e) {
    const entrada = validarEntrada(fecha, e), cal = leerCalendario(), previa = cal[fecha];
    if (entrada && previa) { // lo que escribe el publicador no viaja por el navegador: se conserva
        if (previa.publicado) entrada.publicado = previa.publicado;
        if (previa.errorProg && !entrada.programar) entrada.errorProg = previa.errorProg;
        if (entrada.historias && previa.historias && previa.historias.set === entrada.historias.set) {
            if (previa.historias.publicado) entrada.historias.publicado = previa.historias.publicado;
            if (previa.historias.errorProg && !entrada.historias.programar) entrada.historias.errorProg = previa.historias.errorProg;
        }
        if (entrada.reel && previa.reel && previa.reel.id === entrada.reel.id) {
            if (previa.reel.publicado) entrada.reel.publicado = previa.reel.publicado;
            if (previa.reel.errorProg && !entrada.reel.programar) entrada.reel.errorProg = previa.reel.errorProg;
        }
    }
    if (entrada === null) delete cal[fecha]; else cal[fecha] = entrada;
    const ordenado = {}; Object.keys(cal).sort().forEach(k => { ordenado[k] = cal[k]; });
    fs.writeFileSync(CAL_FILE, JSON.stringify(ordenado, null, 2) + '\n');
    return entrada;
}
const COL = { negro: '#0e0e10', papel: '#f1eee6', naranja: '#f26a21', dorado: '#e0a526', cian: '#21a08a' };

const esc = (s) => String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ls = (d) => { try { return fs.readdirSync(d); } catch (e) { return []; } };
const esDir = (d) => { try { return fs.statSync(d).isDirectory(); } catch (e) { return false; } };
const url = (...partes) => '../' + partes.map(p => String(p).split('/').map(encodeURIComponent).join('/')).join('/');
const kb = (f) => { try { const n = fs.statSync(f).size; return n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : n >= 1024 ? Math.round(n / 1024) + ' KB' : n + ' B'; } catch (e) { return ''; } };
const fechaDe = (d) => { try { return fs.statSync(d).mtime.toISOString().slice(0, 10); } catch (e) { return ''; } };

const ESTADOS = [
    { id: 'publicado', nombre: 'Publicado', color: COL.cian, desc: 'Ya está en @kronstudio.ar.' },
    { id: 'adaptar', nombre: 'Para adaptar', color: COL.naranja, desc: 'Plantillas listas: cambia el texto y las imágenes.' },
    { id: 'prueba', nombre: 'Pruebas', color: COL.dorado, desc: 'Experimentos de estilo. Sirven de referencia.' },
    { id: 'archivo', nombre: 'Archivo', color: '#8a867c', desc: 'Versiones anteriores o superadas.' }
];

// ---- Inventario ------------------------------------------------------------------------------------------------------
function piezasDe(carpeta) {
    const base = path.join(SAL, carpeta);
    return ls(base).filter(n => esDir(path.join(base, n))).map(id => {
        const d = path.join(base, id);
        const placas = ls(d).filter(f => /^[0-9]{2}-.+[.]jpg$/i.test(f)).sort();
        if (!placas.length) return null;
        let leyenda = ''; try { leyenda = fs.readFileSync(path.join(d, 'leyenda.txt'), 'utf8').trim(); } catch (e) { /* sin leyenda */ }
        return { id, placas: placas.map(f => url('salida-atelier', carpeta, id, f)), leyenda };
    }).filter(Boolean);
}
/** Conjuntos de historias disponibles para el calendario: «<carpeta>/historias» y la carpeta general «historias». */
function conjuntosHistorias() {
    const api = require('./centro-api.js'), ids = ['historias', ...ls(SAL).filter(n => esDir(path.join(SAL, n, 'historias'))).map(n => n + '/historias')];
    return ids.map(id => { const arch = api.archivosHistorias(id); return arch.length ? { id, titulo: id === 'historias' ? 'Historias generales' : ((CFG.carpetas[id.split('/')[0]] || {}).titulo || id.split('/')[0]), imagenes: arch.map(a => url('salida-atelier', ...id.split('/'), path.basename(a))) } : null; }).filter(Boolean);
}
function lotes() {
    const conocidas = Object.keys(CFG.carpetas);
    const reales = ls(SAL).filter(n => esDir(path.join(SAL, n)) && n !== 'historias');
    return [...new Set([...conocidas, ...reales])].filter(n => esDir(path.join(SAL, n))).map(carpeta => {
        const c = CFG.carpetas[carpeta] || {};
        return {
            carpeta, titulo: c.titulo || carpeta, estado: c.estado || 'prueba', pilar: c.pilar || '', nota: c.nota || 'Carpeta sin clasificar: añádela a kit-marca/centro-config.json.',
            fecha: fechaDe(path.join(SAL, carpeta)), revision: fs.existsSync(path.join(SAL, carpeta, 'revision.html')) ? url('salida-atelier', carpeta, 'revision.html') : '',
            piezas: piezasDe(carpeta)
        };
    });
}
const registro = () => leerJson(REG_FILE, []).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));

/** Datos del Centro para el navegador: todas las piezas (con sus placas, leyenda y proyecto), el calendario y el registro. */
function datosCliente(ls_, pub) {
    const piezas = {};
    ls_.forEach((l, i) => l.piezas.forEach(p => {
        piezas[l.carpeta + '/' + p.id] = { lote: l.titulo, orden: ESTADOS.findIndex(e => e.id === l.estado) * 100 + i, placas: p.placas, leyenda: p.leyenda,
            proyecto: fs.existsSync(path.join(SAL, l.carpeta, p.id, 'proyecto.json')) ? url('salida-atelier', l.carpeta, p.id, 'proyecto.json') : '', revision: l.revision };
    }));
    const plantillas = {};
    Object.keys(CFG.plantillas).forEach(k => { plantillas[k] = { clave: CFG.plantillas[k].carpeta + '/' + CFG.plantillas[k].pieza }; });
    const reels = ls(path.join(SAL, 'reels')).filter(f => /[.]mp4$/i.test(f) && !/-sin-voz[.]mp4$/i.test(f)).sort().map(f => {
        const id = f.replace(/[.]mp4$/i, ''); let leyenda = ''; try { leyenda = fs.readFileSync(path.join(SAL, 'reels', id + '-leyenda.txt'), 'utf8').trim(); } catch (e) { /* sin leyenda */ }
        return { id, video: url('salida-atelier', 'reels', f), leyenda };
    });
    return { piezas, reels, historias: conjuntosHistorias(), metas: CFG.metas || null, ritmo: CFG.ritmo || null, comunidad: leerComunidad(), calendario: leerCalendario(), registro: pub, horarios: CFG.horarios || null, resultados: leerJson(path.join(__dirname, 'resultados.json'), null), plantillas, atelier: process.env.ATELIER_URL || 'http://127.0.0.1:4173/Grilla.html' };
}

// ---- Piezas HTML -----------------------------------------------------------------------------------------------------
function tarjetaLote(l, pub) {
    const est = ESTADOS.find(e => e.id === l.estado) || ESTADOS[2];
    const piezas = l.piezas.map(p => {
        const publicada = pub.find(r => r.carpeta === l.carpeta && r.pieza === p.id);
        return `<figure class="pieza"><button class="th" data-placas="${esc(JSON.stringify(p.placas))}" title="Ver las ${p.placas.length} placas"><img loading="lazy" src="${esc(p.placas[0])}" alt=""><span class="n">${p.placas.length}</span>${publicada ? '<span class="pub">PUBLICADO</span>' : ''}</button>
<figcaption><b>${esc(p.id)}</b> <button class="btn chico" data-solo-pc style="display:none" data-atelier="${esc(l.carpeta + '/' + p.id)}">Atelier</button>${publicada ? ` · <a href="${esc(publicada.permalink)}" target="_blank" rel="noopener">ver en Instagram ↗</a>` : ''}${p.leyenda ? `<details><summary>Leyenda</summary><pre>${esc(p.leyenda)}</pre></details>` : ''}</figcaption></figure>`;
    }).join('');
    return `<article class="lote"><header><span class="badge" style="--c:${est.color}">${esc(est.nombre)}</span><h3>${esc(l.titulo)}</h3><span class="suave mono">${esc(l.fecha)}${l.pilar ? ' · ' + esc(l.pilar) : ''}</span></header>
<p class="suave">${esc(l.nota)}</p><div class="tira">${piezas || '<p class="suave">Sin placas exportadas.</p>'}</div>
<p class="acc">${l.revision ? `<a class="btn" href="${esc(l.revision)}" target="_blank">Hoja de revisión</a>` : '<span class="suave mono">sin hoja de revisión</span>'}<a class="btn sec" href="${esc(url('salida-atelier', l.carpeta) + '/')}" target="_blank">Carpeta</a></p></article>`;
}
function seccionPiezas(ls_, pub) {
    return ESTADOS.map(e => {
        const items = ls_.filter(l => l.estado === e.id).sort((a, b) => b.fecha.localeCompare(a.fecha));
        if (!items.length) return '';
        return `<div class="grupo"><h3 class="gt"><span class="dot" style="background:${e.color}"></span>${esc(e.nombre)} <span class="suave">· ${esc(e.desc)}</span></h3>${items.map(l => tarjetaLote(l, pub)).join('')}</div>`;
    }).join('');
}

// ---- Marcos genéricos (kit-marca/marcos.js) ----
function seccionMarcos() {
    const dir = path.join(SAL, 'marcos'), todos = ls(dir).filter(n => /^marco-[a-z]+-[a-z]+-(historia|post)[.]png$/.test(n));
    if (!todos.length) return '<div class="caja"><p>Todavía no hay marcos. Generalos con <code>node kit-marca/marcos.js</code>.</p></div>';
    const { PLANTILLAS, PALETAS } = require('./marcos.js');
    const grupos = Object.keys(PLANTILLAS).map(pl => {
        const items = todos.filter(n => n.startsWith('marco-' + pl + '-')).sort();
        const tile = (n) => { const m = /^marco-[a-z]+-([a-z]+)-(historia|post)/.exec(n), pa = PALETAS[m[1]] || { nombre: m[1] }, u = esc(url('salida-atelier', 'marcos', n)); return '<figure class="tile"><div class="ck' + (m[2] === 'post' ? '' : '') + '"><img loading="lazy" src="' + u + '" alt=""></div><figcaption><b>' + esc(pa.nombre) + '</b><span class="suave mono">' + (m[2] === 'historia' ? 'Historia 1080×1920' : 'Post 1080×1350') + ' · ' + kb(path.join(dir, n)) + '</span><a class="btn" href="' + u + '" download>Descargar</a></figcaption></figure>'; };
        return '<details class="grupo"><summary class="gt">' + esc(PLANTILLAS[pl].nombre) + ' <span class="suave">· ' + esc(PLANTILLAS[pl].d) + '</span></summary><div class="rejilla chica">' + items.map(tile).join('') + '</div></details>';
    }).join('');
    return '<div class="caja"><h3 class="gt">Marcos genéricos</h3><p class="suave">Seis diseños en las cinco paletas de la marca (noche, naranja, papel, herramienta = cian, obra = dorado), en historia y en post 4:5. Son PNG con la ventana transparente: ponelos como sticker sobre tu foto. Elegí la paleta según el pilar: <b>herramienta</b> cian, <b>obra</b> dorado, <b>proceso</b> naranja.</p></div>' + grupos;
}

// ---- Historias y stickers --------------------------------------------------------------------------------------------
function seccionHistorias() {
    const dir = path.join(SAL, 'historias');
    const archivos = ls(dir).filter(f => /[.](png|jpe?g|wav)$/i.test(f)).sort();
    const grupos = [
        { t: 'Marco completo (una sola imagen)', d: 'PNG con ventana transparente para el sticker del post. Va como sticker de foto a pantalla completa.', f: (n) => /^marco-completo[.]png$/.test(n) || /^marco-completo-vista/.test(n) },
        { t: 'Stickers sueltos', d: 'Fondo transparente: ponelos arriba y abajo del post sin taparlo. Las cuatro esquinas rodean la tarjeta.', f: (n) => /^sticker-[1-5]/.test(n) },
        { t: 'Fondos y guía', d: 'Fondos con hueco para el post y la guía de dónde va cada cosa.', f: (n) => /^sticker-fondo|^sticker-vista|^guia-colocacion/.test(n) },
        { t: 'Historias para publicar por API', d: 'Historias 9:16 completas (sin sticker del post).', f: (n) => /^bluebird-[12]/.test(n) }
    ];
    const tile = (n) => `<figure class="tile"><div class="ck"><img loading="lazy" src="${esc(url('salida-atelier', 'historias', n))}" alt=""></div><figcaption><b>${esc(CFG.etiquetas[n] || n)}</b><span class="suave mono">${esc(n)} · ${kb(path.join(dir, n))}</span><a class="btn" href="${esc(url('salida-atelier', 'historias', n))}" download>Descargar</a></figcaption></figure>`;
    const usados = new Set();
    const html = grupos.map(g => { const fs_ = archivos.filter(n => !/[.]wav$/i.test(n) && g.f(n) && !usados.has(n)); fs_.forEach(n => usados.add(n)); return fs_.length ? `<div class="grupo"><h3 class="gt">${esc(g.t)}</h3><p class="suave">${esc(g.d)}</p><div class="rejilla">${fs_.map(tile).join('')}</div></div>` : ''; }).join('');
    const dirP = path.join(SAL, 'presentacion-andres'), hP = ls(path.join(dirP, 'historias')).filter(f => /^historia-\d[.]jpe?g$/i.test(f)).sort();
    const nomP = { 1: 'Hola, soy Andrés', 2: 'Cómo empecé (boceto y pieza)', 3: 'Qué hago', 4: 'Trabajemos' };
    const tileP = (sub, n, et) => { const u = esc(url('salida-atelier', 'presentacion-andres', sub, n)); return `<figure class="tile"><div class="ck"><img loading="lazy" src="${u}" alt=""></div><figcaption><b>${esc(et)}</b><span class="suave mono">${esc(n)} · ${kb(path.join(dirP, sub, n))}</span><a class="btn" href="${u}" download>Descargar</a></figcaption></figure>`; };
    const presentacion = hP.length ? `<div class="grupo"><h3 class="gt">Presentación «KRON, por Andrés»: destacada «KRON»</h3><p class="suave">Las 4 historias, en este orden. Subilas como historia y agregalas a una destacada nueva llamada «KRON»; la portada es la última imagen.</p><div class="rejilla">${hP.map((n, i) => tileP('historias', n, (i + 1) + '. ' + (nomP[i + 1] || n))).join('')}${fs.existsSync(path.join(dirP, 'portadas', 'portada-kron.jpg')) ? tileP('portadas', 'portada-kron.jpg', 'Portada de la destacada') : ''}</div></div>` : '';
    return seccionMarcos() + presentacion + `<div class="caja"><h3 class="gt">Cómo poner el post en una historia</h3><ol><li>Abrí el post en el celular y tocá el <b>avión de papel</b> → «Añadir a tu historia».</li><li>Tres puntos → <b>Dibujar</b> → elegí negro y mantené apretada la pantalla para pintar el fondo.</li><li>Stickers → <b>galería</b>: agregá el marco completo (o los stickers sueltos) y ubicalos sin tapar el post.</li><li>Probala primero en <b>Mejores amigos</b> y verificá que el post se pueda tocar.</li></ol></div>${html}`;
}

// ---- Marca, elementos, sonido ---------------------------------------------------------------------------------------
function seccionMarca() {
    const orden = ['principal', 'herramienta', 'horizontal', 'ornamental'];
    const logos = ls(path.join(__dirname, 'logo')).filter(f => /^(principal|herramienta|ornamental|horizontal)-.+[.]svg$/.test(f)).sort((a, b) => orden.indexOf(a.split('-')[0]) - orden.indexOf(b.split('-')[0]) || a.localeCompare(b));
    const avatares = ls(path.join(__dirname, 'logo')).filter(f => /^avatar-.+[.]png$/.test(f));
    const fondoDe = (n) => /papel/.test(n) && !/horizontal/.test(n) ? COL.negro : /naranja/.test(n) ? COL.negro : /negro/.test(n) ? COL.papel : COL.negro;
    const lg = logos.map(n => `<figure class="tile"><div class="ck" style="background:${/papel|naranja/.test(n) ? COL.negro : COL.papel}"><img src="${esc(url('kit-marca', 'logo', n))}" alt=""></div><figcaption><b>${esc(n.replace('.svg', ''))}</b><a class="btn" href="${esc(url('kit-marca', 'logo', n))}" download>SVG</a></figcaption></figure>`).join('');
    const av = avatares.map(n => `<figure class="tile"><div class="ck"><img loading="lazy" src="${esc(url('kit-marca', 'logo', n))}" alt="" style="border-radius:50%"></div><figcaption><b>${esc(n.replace('.png', ''))}</b><span class="suave mono">1080 px · listo para el recorte circular</span><a class="btn" href="${esc(url('kit-marca', 'logo', n))}" download>Descargar</a></figcaption></figure>`).join('');
    const colores = [['Negro tinta', COL.negro, 'base', COL.papel], ['Papel', COL.papel, 'base clara', COL.negro], ['Naranja KRON', COL.naranja, 'acento', COL.negro], ['Dorado', COL.dorado, 'apoyo de obra', COL.negro], ['Cian', COL.cian, 'apoyo de herramientas', COL.negro]]
        .map(([n, h, u, t]) => `<button class="sw" data-copy="${h}" style="background:${h};color:${t}"><b>${n}</b><span class="mono">${h}</span><small>${u}</small></button>`).join('');
    return `<div class="grupo"><h3 class="gt">Logo</h3><p class="suave">Versión principal para todo; «herramienta» (con cursor) solo en piezas de herramientas; «ornamental» solo grande.</p><div class="rejilla">${lg}</div></div>
<div class="grupo"><h3 class="gt">Avatar de Instagram</h3><div class="rejilla">${av}</div></div>
<div class="grupo"><h3 class="gt">Color <span class="suave">· tocá un color para copiar su código</span></h3><div class="paleta">${colores}</div><p class="suave">Regla 60/30/10: 60 % base (negro o papel), 30 % naranja, 10 % dorado o cian. Obra → dorado; herramientas → cian; proceso → solo naranja.</p></div>
<div class="grupo"><h3 class="gt">Tipografía</h3><div class="caja"><p><b style="font:800 22px Inter,Helvetica,sans-serif">Inter ExtraBold</b> · titulares en MAYÚSCULAS, interlínea .95, tracking −0,02 em, máximo 8 palabras.</p><p><b class="mono">JetBrains Mono Bold</b> · marco, contador, @usuario y etiquetas, en mayúsculas.</p><p>La gótica es solo tu lettering y la K del logo: no se usan fuentes góticas de catálogo.</p></div></div>
<p class="acc"><a class="btn" href="${esc(url('kit-marca', 'guia-de-marca.html'))}" target="_blank">Guía de marca completa</a><a class="btn sec" href="${esc(url('kit-marca', 'logo', 'comparativa.html'))}" target="_blank">Propuestas de logo</a></p>`;
}
function seccionElementos() {
    const els = ls(path.join(__dirname, 'elementos')).filter(f => /[.]svg$/.test(f)).sort();
    const CATS = [
        ['Manchas y texturas', /^(mancha|salpicadura|gota|puntos-semitono|cuadricula-puntos|rejilla|diagonales|garabato|onda)/],
        ['Formas', /^(circulo-(?!a-mano)|aro|semicirculo|arco-ventana|cruz|rombo|triangulo|destello|rayos|zigzag|espiral|asterisco|barras|cursor)/],
        ['Trazos a mano y señales', /^(circulo-a-mano|subrayado|flecha|tilde|corchetes-texto|burbuja|etiqueta|cinta|registro|esquinas)/],
        ['Interfaz y herramientas de diseño', /^(regla|lapiz|punta-pluma|puntero|ventana-ui|guias|slider|boton|paleta)/]
    ];
    const usados = new Set();
    const bloques = CATS.map(([t, re]) => { const g = els.filter(n => re.test(n) && !usados.has(n)); g.forEach(n => usados.add(n)); return [t, g]; });
    const otros = els.filter(n => !usados.has(n)); if (otros.length) bloques.push(['Otros', otros]);
    const tile = (n) => '<figure class="tile"><div class="ck oscuro"><img loading="lazy" src="' + esc(url('kit-marca', 'elementos', n)) + '" alt=""></div><figcaption><b>' + esc(n.replace('.svg', '')) + '</b><a class="btn" href="' + esc(url('kit-marca', 'elementos', n)) + '" download>SVG</a></figcaption></figure>';
    return '<p class="suave">' + els.length + ' vectores SVG en los colores de la marca (naranja, dorado, cian, papel y negro). Máximo tres por placa; si la imagen ya está llena, uno solo.</p>' +
        bloques.map(([t, g]) => '<div class="grupo"><h3 class="gt">' + esc(t) + ' <span class="suave">· ' + g.length + '</span></h3><div class="rejilla chica">' + g.map(tile).join('') + '</div></div>').join('');
}
function seccionSonido() {
    const wavs = ls(path.join(__dirname, 'sonido')).filter(f => /[.]wav$/.test(f));
    const desc = { 'kron-firma-sonora.wav': 'Firma sonora (3,4 s): rasgueo de lápiz, clic de tecla y campanilla. Para el inicio o el cierre de un video.', 'kron-pista-15s.wav': 'Pista de 15 s: la firma y un lo-fi de 80 BPM con vinilo. Dura lo mismo que una historia larga.' };
    return `<div class="caja"><p>Sonido sintetizado desde cero: <b>sin problemas de derechos</b>. Una historia de imagen no admite audio propio; se usa en <b>reels y videos</b> (time-lapse del trazo, grabación de pantalla de Atelier) y en historias en video.</p></div>${wavs.map(n => `<div class="caja"><b>${esc(n)}</b> <span class="suave mono">${kb(path.join(__dirname, 'sonido', n))}</span><p class="suave">${esc(desc[n] || '')}</p><audio controls preload="none" src="${esc(url('kit-marca', 'sonido', n))}"></audio><p class="acc"><a class="btn" href="${esc(url('kit-marca', 'sonido', n))}" download>Descargar</a></p></div>`).join('')}`;
}
function seccionReels() {
    const dir = path.join(SAL, 'reels');
    const videos = ls(dir).filter(f => /[.]mp4$/i.test(f) && !/-sin-voz[.]mp4$/i.test(f)).sort();
    if (!videos.length) return '<div class="caja"><p>Todavía no hay reels. Crealos con <code>node kit-marca/reel.js kit-marca/reels/bluebird-proceso.json salida-atelier/reels/mi-reel.mp4</code>.</p></div>';
    return videos.map(n => {
        const base = n.replace(/[.]mp4$/i, ''), loc = path.join(dir, base + '-locucion.txt');
        let texto = ''; try { texto = fs.readFileSync(loc, 'utf8'); } catch (e) { /* sin locución */ }
        const v = esc(url('salida-atelier', 'reels', n)), portadas = ls(dir).filter(f => new RegExp('^' + base.replace(/[^A-Za-z0-9_-]/g, '') + '-portada-[0-9][.]jpg$').test(f)).sort();
        return `<article class="lote"><header><span class="badge" style="--c:${COL.naranja}">Reel</span><h3>${esc(base)}</h3><span class="suave mono">${kb(path.join(dir, n))} · 1080×1920 · MP4</span></header>
<div class="reel"><video controls preload="metadata" playsinline src="${v}"${fs.existsSync(path.join(dir, base + '-portada.jpg')) ? ` poster="${esc(url('salida-atelier', 'reels', base + '-portada.jpg'))}"` : ''}></video><div><p class="suave">Texto de narración con tiempos (la música baja mientras hablás):</p>${texto ? '<pre>' + esc(texto) + '</pre>' : ''}<p class="acc"><a class="btn" href="${v}" download>Descargar MP4</a></p>
${portadas.length ? `<h4>Portada del reel</h4><div class="tira">${portadas.map((p, i) => `<button class="th chico2" data-portada="${esc(base)}|${i + 1}" title="Usar como portada"><img loading="lazy" src="${esc(url('salida-atelier', 'reels', p))}" alt=""></button>`).join('')}</div><p class="suave mono" style="font-size:12px">Tocá una para elegirla; se guarda como ${esc(base)}-portada.jpg. Al subir el reel desde el celular, elegila como portada.</p>` : ''}
<div data-solo-pc style="display:none"><h4>Tu voz</h4><p class="acc"><button class="btn sec" data-grabar="${esc(base)}">● Grabar mi voz</button><button class="btn" data-mezclar="${esc(base)}" disabled>Mezclar en el reel</button></p><p class="suave mono" style="font-size:12px" data-voz-estado></p></div></div></div></article>`;
    }).join('');
}
function seccionHerramientas() {
    const cmds = [
        ['Abrir Atelier (el editor)', 'npm start', 'Después abrí http://127.0.0.1:4173/Grilla.html'],
        ['Servir este centro en tu red (para el celular)', 'node kit-marca/centro.js --servir --red', 'Se apaga solo; --minutos N cambia el tiempo.'],
        ['Anotar un post publicado', 'node kit-marca/centro.js --registrar <enlace> "<título>" <pilar> <carpeta> <pieza>', 'Lo muestra en «Inicio» y marca la pieza como publicada.'],
        ['Historia de anuncio y antes/después', 'node kit-marca/historia.js salida-atelier/historias/mi-post "Título" imagen.png antes.jpg', 'Respeta las zonas seguras de Instagram.'],
        ['Fondos de historia con hueco para el post', 'node kit-marca/historia.js --fondo salida-atelier/historias/sticker "Título" portada.jpg', ''],
        ['Crear un reel animado', 'node kit-marca/reel.js kit-marca/reels/bluebird-proceso.json salida-atelier/reels/mi-reel.mp4', 'Edita el guion JSON (escenas, textos, imágenes). Con --narracion voz.wav mezcla tu voz.'],
        ['Regenerar sonido', 'node kit-marca/sonido.js', ''],
        ['Regenerar logo, elementos y guía', 'node kit-marca/generar.js && node kit-marca/elementos.js && node kit-marca/guia.js', ''],
        ['Bajar tus publicaciones (API de Instagram)', 'node mcp-instagram/descargar-biblioteca.js --cantidad 60', 'Solo lectura; las deja en biblioteca-kron/.']
    ];
    return `<div class="caja"><p>Para producir piezas, el MCP de Atelier (<code>crear_piezas</code>) usa tu marca guardada en <code>marca.json</code>: <code>visual</code>, <code>collage</code>, <code>pilar</code> y <code>marco</code> eligen el estilo.</p></div>${cmds.map(([t, c, n]) => `<div class="cmd"><b>${esc(t)}</b><button class="copy mono" data-copy="${esc(c)}">${esc(c)}<span>copiar</span></button>${n ? `<small class="suave">${esc(n)}</small>` : ''}</div>`).join('')}`;
}

// ---- Inicio ----------------------------------------------------------------------------------------------------------
function seccionInicio(ls_, pub) {
    const ORDEN = ['herramienta', 'obra', 'proceso'], DIA = { herramienta: 'Lunes', obra: 'Miércoles', proceso: 'Viernes' };
    const ultimo = pub[0], sig = ORDEN[(ORDEN.indexOf(ultimo ? ultimo.pilar : 'proceso') + 1) % 3];
    const pl = CFG.plantillas[sig] || {}, lote = ls_.find(l => l.carpeta === pl.carpeta), pieza = lote && lote.piezas.find(p => p.id === pl.pieza);
    const cuenta = (e) => ls_.filter(l => l.estado === e).reduce((a, l) => a + l.piezas.length, 0);
    return `<div id="hoy-inicio"></div><div class="stats"><div class="st"><b>${pub.length}</b><span>publicados</span></div><div class="st"><b>${cuenta('adaptar')}</b><span>piezas para adaptar</span></div><div class="st"><b>${cuenta('prueba')}</b><span>de prueba</span></div><div class="st"><b>${cuenta('archivo')}</b><span>en archivo</span></div></div>
<div class="caja destaca"><span class="mono suave">SIGUIENTE PUBLICACIÓN SUGERIDA</span><h3>${DIA[sig]} · ${esc(sig)}</h3><p class="suave">Siguiendo el ritmo semanal (lunes herramienta, miércoles obra, viernes proceso).${pl.nota ? ' ' + esc(pl.nota) : ''}</p>${pieza ? `<p class="acc"><button class="th chico" data-placas="${esc(JSON.stringify(pieza.placas))}"><img src="${esc(pieza.placas[0])}" alt=""></button><span>Plantilla: <b>${esc(pl.pieza)}</b> en «${esc(lote.titulo)}».</span></p><p class="acc"><button class="btn" data-solo-pc style="display:none" data-atelier="${esc(pl.carpeta + '/' + pl.pieza)}">Editar en Atelier</button><button class="btn sec" data-agendar="${esc(sig)}">Agendar en el calendario</button><a class="btn sec" href="#calendario">Ver calendario</a></p>` : ''}</div>
<h3 class="gt">Publicado en Instagram</h3>${pub.length ? `<div class="linea">${pub.map(r => `<a class="hito" href="${esc(r.permalink)}" target="_blank" rel="noopener"><span class="mono">${esc(r.fecha)}</span><b>${esc(r.titulo)}</b><small class="suave">${esc(r.formato || '')} · ${esc(r.pilar || '')}</small></a>`).join('')}</div>` : '<p class="suave">Todavía no hay posts anotados.</p>'}
<h3 class="gt">Atajos</h3><div class="rejilla chica"><a class="atajo" href="${esc(url('kit-marca', 'guia-de-marca.html'))}" target="_blank"><b>Guía de marca</b><span class="suave">logo, color, tipografía y reglas</span></a><a class="atajo" href="${esc(url('plan-instagram', 'rumbo-kronstudio.html'))}" target="_blank"><b>Plan de rumbo</b><span class="suave">pilares, calendario y 90 días</span></a><a class="atajo" href="http://127.0.0.1:4173/Grilla.html" target="_blank"><b>Atelier</b><span class="suave">el editor (necesita npm start)</span></a><a class="atajo" href="https://www.instagram.com/kronstudio.ar/" target="_blank" rel="noopener"><b>@kronstudio.ar</b><span class="suave">tu perfil</span></a></div>`;
}

// ---- Página ----------------------------------------------------------------------------------------------------------
const CSS = `:root{--negro:${COL.negro};--papel:${COL.papel};--naranja:${COL.naranja};--dorado:${COL.dorado};--cian:${COL.cian};--gris:#1a1a1e;--linea:#2c2c31;--suave:#a9a59a}
*{box-sizing:border-box}body{margin:0;background:var(--negro);color:var(--papel);font:16px/1.55 Inter,Helvetica,Arial,sans-serif}
a{color:var(--naranja)}.mono{font-family:'JetBrains Mono',ui-monospace,monospace}.suave{color:var(--suave)}
header.top{position:sticky;top:0;z-index:5;background:rgba(14,14,16,.94);backdrop-filter:blur(8px);border-bottom:1px solid var(--linea)}
.bar{max-width:1100px;margin:0 auto;padding:12px 18px;display:flex;gap:16px;align-items:center;flex-wrap:wrap}
.marca{display:flex;gap:10px;align-items:center;font:800 15px Inter,sans-serif;letter-spacing:.02em}.marca small{font:700 11px 'JetBrains Mono',monospace;color:var(--naranja);letter-spacing:.12em}
nav{display:flex;gap:6px;overflow-x:auto;padding-bottom:2px}nav a{white-space:nowrap;text-decoration:none;color:var(--suave);padding:6px 12px;border-radius:999px;font:700 12px 'JetBrains Mono',monospace;letter-spacing:.06em;text-transform:uppercase;border:1px solid transparent}
nav a.on{color:var(--negro);background:var(--naranja)}nav a:hover:not(.on){border-color:var(--linea);color:var(--papel)}
main{max-width:1100px;margin:0 auto;padding:26px 18px 90px}.tab{display:none}.tab.on{display:block}
h1{font-size:clamp(28px,5vw,44px);letter-spacing:-.03em;margin:0 0 6px}h2{margin:0 0 4px;font-size:26px;letter-spacing:-.02em}h3{margin:0}.gt{font-size:18px;margin:30px 0 8px;display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.lead{color:var(--suave);max-width:700px;margin:0 0 18px}.dot{width:12px;height:12px;border-radius:50%;display:inline-block}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;margin:8px 0 16px}.st{background:var(--gris);border-radius:14px;padding:14px 16px}.st b{display:block;font-size:34px;letter-spacing:-.03em}.st span{color:var(--suave);font-size:13px}
.caja{background:var(--gris);border-radius:14px;padding:16px 18px;margin:10px 0}.destaca{border:1px solid var(--naranja)}.caja h3{margin:4px 0}ol{margin:6px 0;padding-left:22px}li{margin:4px 0}
.rejilla{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:12px}.rejilla.chica{grid-template-columns:repeat(auto-fill,minmax(150px,1fr))}
.tile{margin:0;background:var(--gris);border-radius:14px;overflow:hidden;display:flex;flex-direction:column}.tile figcaption{padding:10px 12px;display:flex;flex-direction:column;gap:5px;font-size:13px}
.ck{background:repeating-conic-gradient(#26262b 0 25%,#1b1b1f 0 50%) 50%/22px 22px;display:grid;place-items:center;padding:12px;height:230px}.ck.oscuro{height:130px;background:#17171a}.ck{overflow:hidden}.ck img{max-width:100%;max-height:206px;width:auto;height:auto;object-fit:contain}.ck.oscuro img{max-height:106px}
.btn{display:inline-block;text-decoration:none;background:var(--naranja);color:var(--negro);font:700 12px 'JetBrains Mono',monospace;text-transform:uppercase;letter-spacing:.06em;padding:7px 12px;border-radius:8px;border:0;cursor:pointer;align-self:flex-start}.btn.sec{background:transparent;color:var(--papel);border:1px solid var(--linea)}
.acc{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:10px 0 0}
.badge{font:700 11px 'JetBrains Mono',monospace;text-transform:uppercase;letter-spacing:.08em;border:1px solid var(--c);color:var(--c);padding:3px 9px;border-radius:999px}
.lote{background:var(--gris);border-radius:16px;padding:16px 18px;margin:12px 0}.lote header{display:flex;gap:12px;align-items:center;flex-wrap:wrap}.lote h3{font-size:19px}.lote p{margin:8px 0}
.tira{display:flex;gap:12px;overflow-x:auto;padding:6px 0 10px}.pieza{margin:0;min-width:150px;max-width:170px;font-size:12.5px}.pieza figcaption{margin-top:6px;word-break:break-word}
.th{position:relative;display:block;padding:0;border:0;background:none;cursor:zoom-in;border-radius:10px;overflow:hidden}.th img{display:block;width:100%;aspect-ratio:4/5;object-fit:cover;border-radius:10px;background:#000}.th.chico{width:70px}
.n{position:absolute;right:6px;bottom:6px;background:rgba(0,0,0,.75);font:700 11px 'JetBrains Mono',monospace;padding:2px 7px;border-radius:6px}.pub{position:absolute;left:6px;top:6px;background:var(--cian);color:var(--negro);font:700 10px 'JetBrains Mono',monospace;padding:2px 7px;border-radius:6px}
details summary{cursor:pointer;color:var(--suave);margin-top:4px}pre{white-space:pre-wrap;background:#121215;padding:10px;border-radius:8px;font:12.5px/1.45 'JetBrains Mono',monospace;margin:6px 0}
.paleta{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}.sw{border:0;border-radius:14px;padding:46px 14px 12px;text-align:left;cursor:pointer;display:flex;flex-direction:column;font-size:13px}.sw b{font:800 16px Inter,sans-serif}.sw:active{transform:scale(.98)}
.cmd{background:var(--gris);border-radius:12px;padding:12px 14px;margin:8px 0;display:flex;flex-direction:column;gap:6px}.copy{display:flex;justify-content:space-between;gap:12px;text-align:left;background:#121215;color:var(--papel);border:1px solid var(--linea);padding:9px 12px;border-radius:8px;font-size:12.5px;cursor:pointer;word-break:break-all}.copy span{color:var(--naranja);white-space:nowrap}
code{background:#26262b;padding:1px 6px;border-radius:5px;font-size:14px}audio{width:100%;max-width:480px;margin-top:6px}
.linea{display:grid;gap:8px}.hito{display:flex;flex-direction:column;background:var(--gris);border-radius:12px;padding:12px 16px;text-decoration:none;color:var(--papel);border-left:4px solid var(--cian)}.hito b{font-size:17px}
.atajo{display:flex;flex-direction:column;gap:4px;background:var(--gris);border-radius:14px;padding:16px;text-decoration:none;color:var(--papel);border:1px solid transparent}.atajo:hover{border-color:var(--naranja)}.atajo span{font-size:13px}
#vista{position:fixed;inset:0;background:rgba(0,0,0,.92);z-index:20;display:none;flex-direction:column}#vista.on{display:flex}#vista .cab{display:flex;justify-content:space-between;padding:12px 18px;font:700 12px 'JetBrains Mono',monospace;color:var(--suave)}#vista .cab button{background:none;border:1px solid var(--linea);color:var(--papel);border-radius:8px;padding:6px 14px;cursor:pointer;font:inherit}
#vista .pas{flex:1;display:flex;gap:16px;overflow-x:auto;scroll-snap-type:x mandatory;padding:0 18px 18px;align-items:center}#vista img{height:min(86vh,100%);max-width:92vw;object-fit:contain;scroll-snap-align:center;border-radius:12px;flex:none}
#aviso{position:fixed;left:50%;bottom:22px;transform:translateX(-50%);background:var(--naranja);color:var(--negro);padding:8px 16px;border-radius:999px;font:700 12px 'JetBrains Mono',monospace;display:none;z-index:30}
.btn.chico{padding:3px 8px;font-size:10px;margin-left:4px}
.cab-cal{display:flex;gap:10px;align-items:center;margin:8px 0}.cab-cal h3{flex:1;text-align:center;font-size:20px}.sem{display:grid;grid-template-columns:repeat(7,1fr);gap:6px;margin-top:6px;color:var(--suave);font:700 11px 'JetBrains Mono',monospace;text-transform:uppercase;text-align:center}
.cuadro{display:grid;grid-template-columns:repeat(7,1fr);gap:6px;margin-top:6px}.dia{min-height:118px;background:var(--gris);border:1px solid transparent;border-radius:12px;padding:7px 8px;text-align:left;color:var(--papel);cursor:pointer;display:flex;flex-direction:column;gap:4px;font:inherit;overflow:hidden}
.dia.vacio{background:none;border:0;cursor:default;min-height:0}.dia:hover:not(.vacio){border-color:var(--naranja)}.dia .num{font:800 15px Inter,sans-serif}.dia .num small{font:700 9px 'JetBrains Mono',monospace;color:var(--suave);margin-left:6px;text-transform:uppercase}
.dia.hoy{outline:2px solid var(--papel)}.dia.pasado{opacity:.55}.dia.sug{border:1px dashed #4a4a52;background:transparent}.dia.sug .mas{color:var(--naranja);font:700 11px 'JetBrains Mono',monospace}.dia.d-pub{border-left:4px solid var(--cian)}.dia.plan{border-left:4px solid var(--naranja)}.dia.e-saltado{opacity:.5}
.dia b{font-size:11.5px;line-height:1.25;word-break:break-word}.dia .mini{width:34px;height:42px;border-radius:5px;overflow:hidden;background:#000}.dia .mini img{width:100%;height:100%;object-fit:cover;display:block}
.chip{display:inline-block;align-self:flex-start;font:700 9.5px 'JetBrains Mono',monospace;letter-spacing:.04em;border:1px solid var(--naranja);color:var(--naranja);border-radius:20px;padding:1px 7px;margin:2px 0}.chip.sug-f{border-style:dashed;border-color:#6a6a72;color:var(--papel)}.chip.f-reel{background:var(--naranja);color:var(--negro);border-color:var(--naranja)}.chip.f-reel.hecho{background:var(--cian);border-color:var(--cian)}.dia .nr{display:block;font:600 8.5px 'JetBrains Mono',monospace;color:var(--suave);word-break:break-all}.reel-dia{margin:10px 0}.reel-dia h4{margin:0 0 6px}@media(max-width:700px){.dia .nr{display:none}.chip{font-size:8px;padding:0 5px}}
.et{font:700 9.5px 'JetBrains Mono',monospace;text-transform:uppercase;letter-spacing:.06em;color:var(--naranja)}.et.ok{color:var(--cian)}.leyenda-cal{margin-top:12px;font-size:13px}
#dia-modal{position:fixed;inset:0;background:rgba(0,0,0,.78);z-index:25;display:none;align-items:flex-start;justify-content:center;overflow-y:auto;padding:30px 14px}#dia-modal.on{display:flex}
#dia-modal .panel{background:var(--negro);border:1px solid var(--linea);border-radius:16px;padding:20px;width:100%;max-width:640px}#dia-modal header{display:flex;justify-content:space-between;gap:12px;margin-bottom:10px}
#dia-modal label,#nueva label,#comunidad label{display:block;margin:12px 0 4px;color:var(--suave);font:700 11px 'JetBrains Mono',monospace;text-transform:uppercase;letter-spacing:.06em}
#dia-modal select,#dia-modal textarea,#dia-modal input,#nueva select,#nueva textarea,#nueva input,#comunidad select,#comunidad input[type=text]{width:100%;margin-top:4px;background:#17171a;color:var(--papel);border:1px solid var(--linea);border-radius:8px;padding:9px 10px;font:14px/1.45 Inter,sans-serif;box-sizing:border-box}#dia-modal textarea,#nueva textarea{resize:vertical}
#nueva .pasos{margin:0 0 6px;padding-left:20px;color:var(--suave);font-size:14px;line-height:1.6}#nueva .pasos b{color:var(--papel)}
#nueva .dos{display:grid;grid-template-columns:1fr 1fr;gap:14px}@media(max-width:700px){#nueva .dos{grid-template-columns:1fr}}
#nueva .th{border:2px solid transparent}#nueva .th.sel{border-color:var(--naranja)}#nueva .th .n{position:absolute;top:4px;left:4px;background:var(--naranja);color:#000;font:700 12px 'JetBrains Mono',monospace;border-radius:50%;width:22px;height:22px;display:grid;place-items:center}
#nueva .ayuda{font-size:12.5px;color:var(--suave);margin:4px 0 0}
#comunidad .rut{display:flex;align-items:center;gap:12px;padding:11px 2px;border-bottom:1px solid var(--linea);font-size:15px;cursor:pointer}#comunidad .rut:last-of-type{border-bottom:0}
#comunidad .rut input{width:20px;height:20px;accent-color:var(--naranja);flex:none}#comunidad .rut.hecho span{color:var(--suave);text-decoration:line-through}
#comunidad .prog{height:8px;border-radius:6px;background:#2a2a30;overflow:hidden;margin:10px 0 4px}#comunidad .prog i{display:block;height:100%;background:var(--naranja);transition:width .25s}
#comunidad .fila{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;padding:10px 0;border-bottom:1px solid var(--linea)}#comunidad .fila:last-child{border-bottom:0}
#comunidad .fila .quien{flex:1 1 200px;min-width:0}#comunidad .fila .quien b{display:block;font-size:15px}#comunidad .fila .quien small{color:var(--suave);font-size:12.5px;display:block;word-break:break-word}
#comunidad .fila .btn{padding:7px 12px;font-size:13px}#comunidad .nuevo{display:grid;grid-template-columns:1.2fr 1fr 2fr auto;gap:10px;align-items:end}
#comunidad .tags{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}#comunidad .tags a{padding:6px 12px;border:1px solid var(--linea);border-radius:999px;text-decoration:none;color:var(--papel);font-size:14px}#comunidad .tags a:hover{border-color:var(--naranja)}
#comunidad .ayuda{font-size:12.5px;color:var(--suave);margin:4px 0 0}#comunidad .com{color:var(--suave);font-size:13.5px;margin:2px 0 0}
@media(max-width:700px){#comunidad .nuevo{grid-template-columns:1fr}}
.reel{display:grid;grid-template-columns:260px 1fr;gap:18px;align-items:start;margin-top:10px}.reel>div{min-width:0}.reel pre{white-space:pre-wrap;overflow-wrap:anywhere}.reel video{width:100%;border-radius:14px;background:#000;aspect-ratio:9/16}@media(max-width:700px){.reel{grid-template-columns:1fr}.reel video{max-width:300px}}
.kpi-sem{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;margin:10px 0}.kpi{background:var(--gris);border-radius:14px;padding:14px 16px;border:1px solid var(--linea)}.kpi b{display:block;font-size:30px;letter-spacing:-.03em}.kpi span{color:var(--suave);font-size:13px}.kpi small{display:block;margin-top:4px;font-size:12px}.kpi.bien{border-color:var(--cian);background:rgba(33,160,138,.1)}.kpi.regular{border-color:var(--dorado);background:rgba(224,165,38,.1)}.kpi.mal{border-color:#e5484d;background:rgba(229,72,77,.1)}.kpi-rec li{margin:8px 0}.kpi-rec b{color:var(--naranja)}.enlace-med{display:grid;gap:8px;grid-template-columns:repeat(auto-fit,minmax(180px,1fr))}.enlace-med input,.enlace-med select{width:100%}.tabla{width:100%;border-collapse:collapse;margin-top:14px;font-size:14px}.tabla th,.tabla td{padding:8px 10px;border-bottom:1px solid var(--linea,#333);text-align:left}.tabla th{font-family:'JetBrains Mono',monospace;font-size:11px;text-transform:uppercase;opacity:.7}@media(max-width:700px){.tabla{display:block;overflow-x:auto}}
.barras{display:flex;gap:3px;align-items:flex-end;height:110px;margin:10px 0 18px}.barra{flex:1;height:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:center}.barra i{display:block;width:100%;background:var(--naranja);border-radius:2px 2px 0 0}.barra small{font:10px 'JetBrains Mono',monospace;opacity:.6;height:12px}.horario{background:rgba(242,106,33,.12);border-left:3px solid var(--naranja);padding:8px 12px;margin:8px 0}
details.grupo>summary{cursor:pointer;list-style:none;margin:14px 0 8px}details.grupo>summary::-webkit-details-marker{display:none}details.grupo>summary::before{content:'▸ '}details.grupo[open]>summary::before{content:'▾ '}
.th.chico2{width:74px;flex:none}.th.chico2 img{aspect-ratio:4/5}@media(max-width:700px){
.sem,.dia.vacio,.dia.libre{display:none}
.cuadro{display:flex;flex-direction:column;gap:8px}
.dia{min-height:0;padding:10px 12px;flex-direction:row;flex-wrap:wrap;align-items:center;gap:6px 10px}
.dia .num{flex:0 0 76px;font-size:17px}.dia .num small{display:block;margin:2px 0 0}
.dia .mini{display:block;flex:0 0 auto;width:30px;height:38px}
.dia .et{flex:1 1 auto}.dia b{display:block;flex:1 1 100%;font-size:13px}
.dia .mas{margin-left:auto}.dia .nr{flex:1 1 100%}
.cab-cal h3{font-size:17px}
}
footer{max-width:1100px;margin:0 auto;padding:0 18px 40px;color:var(--suave);font:12px 'JetBrains Mono',monospace}`;

const JS = fs.readFileSync(path.join(__dirname, 'kpis.js'), 'utf8') + String.fromCharCode(10) + fs.readFileSync(path.join(__dirname, 'centro-cliente.js'), 'utf8');

function pagina() {
    const l = lotes(), pub = registro();
    const logoA = (() => { try { const { PROPUESTAS, esquemas } = require('./generar.js'); return `<svg viewBox="0 0 400 400" width="34" height="34">${PROPUESTAS.A(esquemas.papel)}</svg>`; } catch (e) { return ''; } })();
    const secs = [
        ['inicio', 'Inicio', 'Centro de marca', 'Todo lo de KRON en un solo lugar: tus piezas, historias, logo, elementos y herramientas.', seccionInicio(l, pub)],
        ['calendario', 'Calendario', 'Calendario de publicaciones', 'Lunes herramienta, miércoles obra, viernes proceso. Tocá un día para ver, editar la leyenda o abrir la pieza en Atelier.', '<p class="suave mono" id="estado-srv" style="font-size:12px"></p><div id="cal"></div>'],
        ['piezas', 'Piezas', 'Piezas y revisiones', 'Cada tanda con su hoja de revisión, ordenada por estado. Tocá una miniatura para ver todas las placas.', seccionPiezas(l, pub)],
        ['historias', 'Historias', 'Historias y stickers', 'Todo lo necesario para poner un post en una historia con el estilo KRON.', seccionHistorias()],
        ['marca', 'Marca', 'Identidad', 'Logo, avatar, color y tipografía.', seccionMarca()],
        ['elementos', 'Elementos', 'Elementos gráficos', 'La biblioteca de vectores de la marca.', seccionElementos()],
        ['sonido', 'Sonido', 'Sonido', 'La firma sonora y la pista de KRON.', seccionSonido()],
        ['nueva', 'Nueva pieza', 'Nueva pieza', 'Armá una publicación desde acá: título, texto y, si querés, imágenes de tu biblioteca. Se crea con la marca KRON y aparece en Piezas.', '<div id="nueva" data-solo-pc style="display:none"></div><p class="suave mono" id="nueva-aviso">Disponible con el servidor local en la PC (node kit-marca/centro.js --servir).</p>'],
        ['resultados', 'Resultados', 'Resultados', 'Cómo le fue a cada publicación (datos de Instagram). Guardados y compartidos pesan más que los me gusta.', '<div id="res"></div>'],
        ['comunidad', 'Comunidad', 'Comunidad', 'Publicar no alcanza: el reconocimiento se arma conversando. 15 minutos por día con esta rutina, a quién comentar y quién ya te comenta.', '<div id="comunidad"></div>'],
        ['reels', 'Reels', 'Reels animados', 'Videos 9:16 con tu estilo, sonido propio y efectos. Probalos acá y bajalos para subirlos desde el celular.', seccionReels()],
        ['herramientas', 'Herramientas', 'Herramientas', 'Comandos para producir y mantener todo esto.', seccionHerramientas()]
    ];
    return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Centro KRON</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Inter:wght@500;800&family=JetBrains+Mono:wght@700&display=swap" rel="stylesheet"><style>${CSS}</style></head><body>
<header class="top"><div class="bar"><div class="marca">${logoA}<div>KRON<br><small>CENTRO DE MARCA</small></div></div><nav>${secs.map(s => `<a href="#${s[0]}">${s[1]}</a>`).join('')}</nav></div></header>
<main>${secs.map(s => `<section class="tab" id="${s[0]}"><h1>${esc(s[2])}</h1><p class="lead">${esc(s[3])}</p>${s[4]}</section>`).join('')}</main>
<footer>Generado el ${new Date().toISOString().slice(0, 16).replace('T', ' ')} · node kit-marca/centro.js para actualizar</footer>
<div id="vista"><div class="cab"><span class="tot"></span><button class="x">Cerrar ✕</button></div><div class="pas"></div></div><div id="aviso"></div><div id="dia-modal"></div><script>window.CENTRO=${JSON.stringify(datosCliente(l, pub)).split('<').join('\\u003c')};window.CENTRO_TOKEN="__CENTRO_TOKEN__";</script><script>${JS}</script></body></html>`;
}
function generar() {
    fs.mkdirSync(OUT, { recursive: true });
    const f = path.join(OUT, 'index.html');
    fs.writeFileSync(f, pagina());
    return f;
}

// ---- Servidor (solo lectura, solo estas carpetas) --------------------------------------------------------------------
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.wav': 'audio/wav', '.mp4': 'video/mp4', '.mp3': 'audio/mpeg', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8' };
const PERMITIDAS = ['centro-kron', 'kit-marca', 'salida-atelier', 'plan-instagram'];
/** Ruta del disco para una URL, o null si sale de las carpetas permitidas (sin «..», sin archivos ocultos, solo lectura). */
function rutaSegura(urlPath) {
    let p; try { p = decodeURIComponent(String(urlPath || '/').split('?')[0]); } catch (e) { return null; }
    if (p === '/' || p === '') p = '/centro-kron/index.html';
    const partes = p.split('/').filter(Boolean);
    if (!partes.length || !PERMITIDAS.includes(partes[0]) || partes.some(s => s === '..' || s === '.' || s.startsWith('.'))) return null;
    const f = path.resolve(RAIZ, ...partes);
    return f.startsWith(path.join(RAIZ, partes[0]) + path.sep) || f === path.join(RAIZ, partes[0]) ? f : null;
}
const net = require('node:net');
const puertoAbierto = (puerto) => new Promise((ok) => {
    const s = net.connect({ port: puerto, host: '127.0.0.1' }); s.setTimeout(700);
    s.on('connect', () => { s.destroy(); ok(true); }); s.on('timeout', () => { s.destroy(); ok(false); }); s.on('error', () => ok(false));
});
const ATELIER_URL = () => process.env.ATELIER_URL || 'http://127.0.0.1:4173/Grilla.html';
const ATELIER_PUERTO = () => { try { return parseInt(new URL(ATELIER_URL()).port, 10) || 4173; } catch (e) { return 4173; } };
/**
 * Las acciones que escriben o lanzan procesos (guardar el calendario, iniciar Atelier) solo se aceptan en modo local, desde nuestra
 * propia página (código de seguridad por arranque), con Host y Origin de localhost: así otra web abierta en tu navegador no puede usarlas.
 */
function autorizado(req, token, local) {
    if (!local || req.headers['x-centro-token'] !== token) return false;
    const host = String(req.headers.host || '').split(':')[0];
    if (host !== '127.0.0.1' && host !== 'localhost') return false;
    const origen = req.headers.origin;
    return !origen || /^http:\/\/(127[.]0[.]0[.]1|localhost):[0-9]+$/.test(origen);
}
function leerCuerpo(req, max = 200000) {
    return new Promise((ok, ko) => {
        let n = 0; const trozos = [];
        req.on('data', (c) => { n += c.length; if (n > max) { ko(new Error('Cuerpo demasiado grande')); req.destroy(); } else trozos.push(c); });
        req.on('end', () => { try { ok(JSON.parse(Buffer.concat(trozos).toString('utf8') || '{}')); } catch (e) { ko(new Error('JSON inválido')); } });
    });
}
function servir({ red = false, puerto = 4190, minutos = 60, cliente, publicador, publicadorReel, renderizador, creador, programador = !red, intervaloProgramador = 30000 } = {}) {
    const http = require('node:http'), os = require('node:os'), crypto = require('node:crypto'), api = require('./centro-api.js');
    const instagram = () => cliente || api.clienteInstagram();
    const publicar = (a) => (publicador || require('../mcp-instagram/lib/instagram.js').publishToInstagram)(a);
    const publicarReel = (a) => (publicadorReel || require('../mcp-instagram/lib/instagram.js').publishReelToInstagram)(a);
    const token = crypto.randomBytes(16).toString('hex'), local = !red;
    const json = (res, codigo, obj) => { res.writeHead(codigo, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); };
    const srv = http.createServer(async (req, res) => {
        const ruta = String(req.url || '/').split('?')[0];
        if (req.method === 'GET' && ruta === '/api/estado') return json(res, 200, { local, programador: !!programador, atelier: await puertoAbierto(ATELIER_PUERTO()) });
        if (req.method === 'POST' && ruta === '/api/calendario') {
            if (!autorizado(req, token, local)) return json(res, 403, { ok: false, error: 'No autorizado' });
            try { const b = await leerCuerpo(req); return json(res, 200, { ok: true, entrada: guardarEntrada(b.fecha, b.entrada === undefined ? null : b.entrada) }); }
            catch (e) { return json(res, 400, { ok: false, error: e.message }); }
        }
        if (req.method === 'POST' && ruta === '/api/comunidad') {
            if (!autorizado(req, token, local)) return json(res, 403, { ok: false, error: 'No autorizado' });
            try { const b = await leerCuerpo(req); return json(res, 200, { ok: true, comunidad: guardarComunidad(b) }); }
            catch (e) { return json(res, 400, { ok: false, error: e.message }); }
        }
        if (req.method === 'GET' && ruta === '/api/comentarios') {
            if (!autorizado(req, token, local)) return json(res, 403, { ok: false, error: 'No autorizado' });
            try { return json(res, 200, { ok: true, comentarios: await api.leerComentarios(instagram()) }); }
            catch (e) { return json(res, 502, { ok: false, error: 'No pude leer los comentarios: ' + api.explicarError(e.message) }); }
        }
        if (req.method === 'GET' && ruta === '/api/resultados') {
            if (!autorizado(req, token, local)) return json(res, 403, { ok: false, error: 'No autorizado' });
            try { const r = await api.leerResultados(instagram()); return json(res, 200, { ok: true, resultados: r, nuevosEnRegistro: api.sincronizarRegistro(r.posts) }); }
            catch (e) { return json(res, 502, { ok: false, error: 'No pude leer Instagram: ' + e.message }); }
        }
        if (req.method === 'POST' && ruta === '/api/publicar') {
            if (!autorizado(req, token, local)) return json(res, 403, { ok: false, error: 'No autorizado' });
            try {
                const b = await leerCuerpo(req);
                if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(String(b.fecha))) throw new Error('Fecha inválida');
                if (b.tipo === 'historias') return json(res, 200, { ok: true, resultado: await api.publicarHistorias(b.fecha, { ensayo: b.confirmar !== true, cli: instagram(), publicador: publicar }) });
                if (b.tipo === 'reel') return json(res, 200, { ok: true, resultado: await api.publicarReel(b.fecha, { ensayo: b.confirmar !== true, cli: instagram(), publicador: publicarReel }) });
                return json(res, 200, { ok: true, resultado: await api.publicarEntrada(b.fecha, { ensayo: b.confirmar !== true, cli: instagram(), publicador: publicar }) });
            } catch (e) { return json(res, 400, { ok: false, error: e.message }); }
        }
        if (req.method === 'GET' && ruta === '/api/biblioteca') {
            if (!autorizado(req, token, local)) return json(res, 403, { ok: false, error: 'No autorizado' });
            return json(res, 200, { ok: true, publicaciones: api.bibliotecaLista(24) });
        }
        if (req.method === 'GET' && ruta === '/api/biblioteca/img') {
            if (!autorizado(req, token, local)) return json(res, 403, { ok: false, error: 'No autorizado' });
            const f = api.bibliotecaImagen(new URL(req.url, 'http://x').searchParams.get('f'));
            if (!f) { res.writeHead(404); return res.end(); }
            res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store' }); return fs.createReadStream(f).pipe(res);
        }
        if (req.method === 'POST' && ruta === '/api/pieza') {
            if (!autorizado(req, token, local)) return json(res, 403, { ok: false, error: 'No autorizado' });
            try { const b = await leerCuerpo(req); return json(res, 200, { ok: true, trabajo: api.crearPiezaDesdeCentro(b, creador || require('../mcp-atelier/lib/render-pieces.js').crearPiezas, () => { try { generar(); } catch (e) { /* la página se regenera a mano */ } }) }); } catch (e) { return json(res, 400, { ok: false, error: e.message }); }
        }
        if (req.method === 'POST' && ruta === '/api/portada') {
            if (!autorizado(req, token, local)) return json(res, 403, { ok: false, error: 'No autorizado' });
            try { const b = await leerCuerpo(req); return json(res, 200, Object.assign({ ok: true }, api.elegirPortada(b.reel, b.n))); } catch (e) { return json(res, 400, { ok: false, error: e.message }); }
        }
        if (req.method === 'POST' && ruta === '/api/voz') {
            if (!autorizado(req, token, local)) return json(res, 403, { ok: false, error: 'No autorizado' });
            try { const b = await leerCuerpo(req, 12000000); return json(res, 200, { ok: true, trabajo: api.reelConVoz(b.reel, b.audio, b.t, renderizador || require('./reel.js').crear) }); } catch (e) { return json(res, 400, { ok: false, error: e.message }); }
        }
        if (req.method === 'GET' && ruta === '/api/trabajo') {
            if (!autorizado(req, token, local)) return json(res, 403, { ok: false, error: 'No autorizado' });
            return json(res, 200, Object.assign({ ok: true }, api.estadoTrabajo(new URL(req.url, 'http://x').searchParams.get('id'))));
        }
        if (req.method === 'POST' && ruta === '/api/atelier') {
            if (!autorizado(req, token, local)) return json(res, 403, { ok: false, error: 'No autorizado' });
            if (!(await puertoAbierto(ATELIER_PUERTO()))) {
                const hijo = require('node:child_process').spawn(process.execPath, [path.join(RAIZ, 'scripts', 'serve.js')], { cwd: RAIZ, detached: true, stdio: 'ignore', env: Object.assign({}, process.env, { PORT: String(ATELIER_PUERTO()) }) });
                hijo.unref();
                for (let i = 0; i < 20 && !(await puertoAbierto(ATELIER_PUERTO())); i++) await new Promise(r => setTimeout(r, 250));
            }
            return json(res, 200, { ok: true, atelier: await puertoAbierto(ATELIER_PUERTO()) });
        }
        if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
        let f = rutaSegura(req.url);
        try { if (f && esDir(f)) f = path.join(f, 'index.html'); } catch (e) { f = null; }
        if (!f || !fs.existsSync(f)) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('No encontrado'); }
        const tipo = MIME[path.extname(f).toLowerCase()] || 'application/octet-stream', tam = fs.statSync(f).size;
        const rango = /^bytes=([0-9]*)-([0-9]*)$/.exec(String(req.headers.range || ''));
        if (rango && (rango[1] || rango[2])) {
            const ini = rango[1] === '' ? Math.max(0, tam - parseInt(rango[2], 10)) : parseInt(rango[1], 10);
            const fin = rango[1] === '' || rango[2] === '' ? tam - 1 : Math.min(tam - 1, parseInt(rango[2], 10));
            if (ini >= tam || ini > fin) { res.writeHead(416, { 'Content-Range': 'bytes */' + tam }); return res.end(); }
            res.writeHead(206, { 'Content-Type': tipo, 'Content-Range': 'bytes ' + ini + '-' + fin + '/' + tam, 'Content-Length': fin - ini + 1, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' });
            return fs.createReadStream(f, { start: ini, end: fin }).pipe(res);
        }
        res.writeHead(200, { 'Content-Type': tipo, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' });
        if (f === path.join(OUT, 'index.html')) return res.end(fs.readFileSync(f, 'utf8').split('__CENTRO_TOKEN__').join(token)); // el código solo viaja en la página servida
        fs.createReadStream(f).pipe(res);
    });
    srv.listen(puerto, red ? '0.0.0.0' : '127.0.0.1', () => {
        const ips = red ? Object.values(os.networkInterfaces()).flat().filter(i => i.family === 'IPv4' && !i.internal).map(i => i.address) : ['127.0.0.1'];
        console.log('Centro KRON en ' + ips.map(ip => `http://${ip}:${puerto}/`).join('   ') + (red ? `   (solo lectura en la red; se apaga a los ${minutos} min)` : '   (edición activa solo en esta PC)'));
    });
    if (red) setTimeout(() => { console.log('Apagado por tiempo.'); process.exit(0); }, minutos * 60 * 1000);
    if (programador) { // solo en el modo local (con edición): el modo --red es de lectura y no publica
        let ocupado = false;
        const vuelta = async () => {
            if (ocupado) return; ocupado = true;
            try { for (const h of await api.tickProgramador({ cli: instagram, publicador: publicar, publicadorReel: publicarReel })) console.log(h.ok ? 'Publicado a su hora: ' + h.fecha + ' ' + (h.permalink || '') : 'No se publicó ' + h.fecha + ': ' + h.motivo); }
            catch (e) { console.log('Programador: ' + e.message); }
            ocupado = false;
        };
        const reloj = setInterval(vuelta, intervaloProgramador); reloj.unref();
        srv.on('close', () => clearInterval(reloj));
        setTimeout(vuelta, 2000).unref();
        console.log('Programador activo: publica lo programado mientras este Centro esté abierto.');
    }
    return srv;
}
function registrar(args) {
    const [permalink, titulo, pilar, carpeta, pieza, formato] = args;
    if (!/^https:\/\/www[.]instagram[.]com\//.test(permalink || '') || !titulo) throw new Error('Uso: --registrar <enlace de instagram> "<título>" <pilar> <carpeta> <pieza> [formato]');
    const reg = leerJson(REG_FILE, []);
    reg.push({ fecha: new Date().toISOString().slice(0, 10), titulo, formato: formato || 'Carrusel', pilar: pilar || '', carpeta: carpeta || '', pieza: pieza || '', permalink });
    fs.writeFileSync(REG_FILE, JSON.stringify(reg, null, 2) + '\n');
}

module.exports = { rutaSegura, lotes, registro, pagina, generar, servir, ESTADOS, PERMITIDAS, validarEntrada, guardarEntrada, leerCalendario, autorizado, validarComunidad, leerComunidad };

if (require.main === module) {
    const a = process.argv.slice(2);
    if (a[0] === '--registrar') { registrar(a.slice(1)); console.log('Anotado.'); }
    const f = generar();
    console.log('Centro generado:', f);
    if (a.includes('--servir')) {
        const num = (k, d) => { const i = a.indexOf(k); return i >= 0 ? parseInt(a[i + 1], 10) || d : d; };
        servir({ red: a.includes('--red'), puerto: num('--puerto', 4190), minutos: num('--minutos', 60) });
    }
}
