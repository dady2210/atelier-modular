'use strict';
// Servicios del Centro KRON que hablan con Instagram o crean cosas: resultados (métricas), registro automático de lo publicado,
// publicación del calendario, biblioteca de imágenes, creación de piezas y reels. El servidor (centro.js) los expone solo en modo
// local y con código de seguridad. El cliente de Instagram se puede inyectar: así las pruebas nunca tocan tu cuenta.
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..');
const SAL_ = () => process.env.CENTRO_SALIDA || path.join(RAIZ, 'salida-atelier');
const BIB = path.join(RAIZ, 'biblioteca-kron');
const DATOS = () => process.env.CENTRO_DATOS || __dirname; // las pruebas apuntan a una carpeta temporal
const leerJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return d; } };
const escribirJson = (f, o) => fs.writeFileSync(f, JSON.stringify(o, null, 2) + '\n');
const hoyISO = () => new Date().toISOString().slice(0, 10);
const primeraLinea = (t, n = 80) => String(t || '').split('\n').map(s => s.trim()).find(Boolean || (() => true))?.slice(0, n) || '';

/** Cliente real de Instagram (el del .env). Las pruebas pasan uno falso con la misma forma: { cfg, lib }. */
function clienteInstagram() {
    const env = require('../mcp-instagram/lib/env.js'); env.loadEnvFile();
    return { cfg: env.getConfig(), lib: require('../mcp-instagram/lib/instagram.js') };
}

// ---- Resultados ------------------------------------------------------------------------------------------------------
const METRICAS = ['reach', 'saved', 'shares', 'total_interactions', 'views'];
async function metricasDe(cli, id) {
    const { cfg, lib } = cli, base = lib.resolveApiBase(cfg), out = {};
    try {
        const d = await lib.graphJson(`${base}/${id}/insights?metric=${METRICAS.join(',')}`, { token: cfg.igAccessToken });
        d.data.forEach(m => { out[m.name] = ((m.values || [{}])[0] || {}).value; });
    } catch (e) { // alguna métrica no existe para este tipo de publicación: se piden de a una
        for (const k of METRICAS) { try { const d = await lib.graphJson(`${base}/${id}/insights?metric=${k}`, { token: cfg.igAccessToken }); out[k] = ((d.data[0].values || [{}])[0] || {}).value; } catch (e2) { out[k] = null; } }
    }
    return out;
}
const horaAR = (ts) => { const d = new Date(ts); if (isNaN(d)) return ''; return new Date(d.getTime() - 3 * 3600 * 1000).toISOString().slice(11, 16); };
/** Seguidores conectados por hora (promedio de los días que devuelve Meta) y país. Meta no documenta la zona horaria de las horas: se devuelven tal cual. */
async function audiencia(cli) {
    const { cfg, lib } = cli, base = lib.resolveApiBase(cfg), out = { horas: null, dias: 0, paises: [] };
    try {
        const ahora = Math.floor(Date.now() / 1000);
        const d = await lib.graphJson(base + '/' + cfg.igUserId + '/insights?metric=online_followers&period=lifetime&since=' + (ahora - 6 * 86400) + '&until=' + ahora, { token: cfg.igAccessToken });
        const dias = ((d.data[0] || {}).values || []).map(v => v.value).filter(v => v && Object.keys(v).length);
        if (dias.length) { out.dias = dias.length; out.horas = Array.from({ length: 24 }, (_, h) => Math.round(dias.reduce((t, v) => t + (v[h] || 0), 0) / dias.length)); }
    } catch (e) { /* sin datos de horarios */ }
    try {
        const d = await lib.graphJson(base + '/' + cfg.igUserId + '/insights?metric=follower_demographics&period=lifetime&metric_type=total_value&breakdown=country', { token: cfg.igAccessToken });
        const r = d.data[0].total_value.breakdowns[0].results.map(x => ({ pais: x.dimension_values[0], n: x.value })).sort((a, b) => b.n - a.n), tot = r.reduce((t, x) => t + x.n, 0);
        out.paises = r.slice(0, 4).map(x => ({ pais: x.pais, pct: Math.round(x.n / tot * 100) }));
    } catch (e) { /* sin demografía */ }
    return out;
}
/** Lee la cuenta y las últimas publicaciones con sus métricas, guarda una foto del día y devuelve todo. */
async function leerResultados(cli, { limite = 12 } = {}) {
    const { cfg, lib } = cli, base = lib.resolveApiBase(cfg);
    const cuenta = await lib.graphJson(`${base}/${cfg.igUserId}?fields=username,followers_count,follows_count,media_count`, { token: cfg.igAccessToken });
    const medios = await lib.listMedia(cfg, { limit: limite });
    const posts = [];
    for (let i = 0; i < medios.length; i += 4) {
        const lote = await Promise.all(medios.slice(i, i + 4).map(async (m) => {
            const met = await metricasDe(cli, m.id), hijos = (m.children && m.children.data || []).length;
            return { id: m.id, fecha: String(m.timestamp).slice(0, 10), hora: horaAR(m.timestamp), tipo: m.media_type, placas: hijos || 1, titulo: primeraLinea(m.caption), permalink: m.permalink, likes: m.like_count ?? null, comentarios: m.comments_count ?? null, alcance: met.reach ?? null, vistas: met.views ?? null, guardados: met.saved ?? null, compartidos: met.shares ?? null, interacciones: met.total_interactions ?? null };
        }));
        posts.push(...lote);
    }
    const prev = leerJson(path.join(DATOS(), 'resultados.json'), { historial: [] });
    const historial = (prev.historial || []).filter(h => h.fecha !== hoyISO());
    historial.push({ fecha: hoyISO(), seguidores: cuenta.followers_count, siguiendo: cuenta.follows_count });
    const res = { actualizado: new Date().toISOString(), cuenta: { usuario: cuenta.username, seguidores: cuenta.followers_count, siguiendo: cuenta.follows_count, publicaciones: cuenta.media_count }, posts, audiencia: await audiencia(cli), historial: historial.slice(-120) };
    escribirJson(path.join(DATOS(), 'resultados.json'), res);
    return res;
}

/** Anota en el registro las publicaciones de la cuenta desde `desde` que todavía no están (por enlace). Devuelve cuántas agregó. */
function sincronizarRegistro(posts, desde = '2026-12-01') {
    const reg = leerJson(path.join(DATOS(), 'registro-publicaciones.json'), []), conocidos = new Set(reg.map(r => r.permalink));
    let nuevos = 0;
    posts.filter(p => p.fecha >= desde && p.permalink && !conocidos.has(p.permalink)).forEach(p => {
        reg.push({ fecha: p.fecha, titulo: p.titulo || '(sin título)', formato: (p.tipo === 'CAROUSEL_ALBUM' ? 'Carrusel · ' + p.placas + ' placas' : p.tipo === 'VIDEO' ? 'Reel / video' : 'Imagen'), pilar: '', carpeta: '', pieza: '', permalink: p.permalink, auto: true });
        nuevos++;
    });
    if (nuevos) escribirJson(path.join(DATOS(), 'registro-publicaciones.json'), reg);
    return nuevos;
}

// ---- Historias: conjuntos de imágenes 9:16 y su publicación ----
const IMG_HISTORIA = /^(historia-[0-9]+|[0-9]{2}-.+|bluebird-[0-9]-.+)[.]jpe?g$/i;
const SET_HISTORIA = /^[A-Za-z0-9_.-]+([/][A-Za-z0-9_.-]+)?$/;
const natural = (a, b) => a.localeCompare(b, undefined, { numeric: true });
/** Imágenes (rutas absolutas) de un conjunto de historias: «<carpeta>/historias» o «historias» dentro de la salida. */
function archivosHistorias(set) {
    if (!SET_HISTORIA.test(String(set)) || String(set).includes('..')) throw new Error('Conjunto de historias inválido.');
    const dir = path.join(SAL_(), ...String(set).split('/'));
    let nombres = []; try { nombres = fs.readdirSync(dir); } catch (x) { /* no existe */ }
    return nombres.filter(n => IMG_HISTORIA.test(n)).sort(natural).map(n => path.join(dir, n));
}
/**
 * Publica (o ensaya) las historias agendadas un día: una historia por imagen, en orden, sin leyenda. Solo en estado «listo» y una vez.
 * Instagram no devuelve enlace de una historia: se guarda «publicado».
 */
async function publicarHistorias(fecha, { ensayo = true, cli, publicador } = {}) {
    const cal = leerJson(path.join(DATOS(), 'calendario.json'), {}), e = cal[fecha], h = e && e.historias;
    if (!h || !h.set) throw new Error('No hay historias agendadas ese día.');
    if (h.publicado || h.estado === 'publicado') throw new Error('Estas historias ya se publicaron.');
    if (h.estado !== 'listo') throw new Error('Solo se publican las historias en estado «Listo».');
    const archivos = archivosHistorias(h.set);
    if (!archivos.length) throw new Error('El conjunto no tiene imágenes de historia.');
    if (archivos.length > 10) throw new Error('Instagram admite hasta 10 historias por tanda.');
    const slides = archivos.map((f, i) => ({ buffer: fs.readFileSync(f), name: path.basename(f), altText: ('Historia ' + (i + 1) + ' de ' + archivos.length).slice(0, 400) }));
    const r = await publicador({ slides, caption: '', mode: 'story', dryRun: !!ensayo, cfg: cli.cfg });
    if (ensayo) return { ensayo: true, tipo: 'historias', historias: slides.length, bytes: r.totalBytes, listoParaPublicar: r.readyToPublish !== false, faltan: r.missing || [] };
    const cal2 = leerJson(path.join(DATOS(), 'calendario.json'), {});
    cal2[fecha].historias.estado = 'publicado'; cal2[fecha].historias.publicado = 'publicado'; cal2[fecha].historias.programar = false;
    escribirJson(path.join(DATOS(), 'calendario.json'), cal2);
    return { ensayo: false, tipo: 'historias', publicado: true, historias: slides.length };
}

// ---- Publicar una entrada del calendario ------------------------------------------------------------------------------
function placasDe(carpeta, pieza) {
    const dir = path.join(SAL_(), carpeta, pieza);
    return fs.readdirSync(dir).filter(f => /^[0-9]{2}-.+[.]jpg$/i.test(f)).sort().map(f => path.join(dir, f));
}
/**
 * Publica (o ensaya) lo agendado un día. Solo se publica lo que está en estado «listo» y una sola vez por entrada.
 * `publicador` es publishToInstagram o, en las pruebas, un doble que no toca la red.
 */
async function publicarEntrada(fecha, { ensayo = true, cli, publicador } = {}) {
    const cal = leerJson(path.join(DATOS(), 'calendario.json'), {}), e = cal[fecha];
    if (!e) throw new Error('No hay nada agendado ese día.');
    if (e.publicado) throw new Error('Esta entrada ya se publicó: ' + e.publicado);
    if (e.estado !== 'listo') throw new Error('Solo se publica lo que está en estado «Listo».');
    if (!e.pieza) throw new Error('Este día solo tiene un reel: se publica con publicarReel.');
    const [carpeta, pieza] = e.pieza.split('/'), archivos = placasDe(carpeta, pieza);
    if (!archivos.length) throw new Error('La pieza no tiene placas JPG exportadas.');
    let leyenda = String(e.leyenda || '').trim();
    if (!leyenda) { try { leyenda = fs.readFileSync(path.join(SAL_(), carpeta, pieza, 'leyenda.txt'), 'utf8').trim(); } catch (x) { /* sin leyenda */ } }
    const titulo = primeraLinea(leyenda) || pieza;
    const slides = archivos.map((f, i) => ({ buffer: fs.readFileSync(f), name: path.basename(f), altText: `Placa ${i + 1} de ${archivos.length}: ${titulo}`.slice(0, 400) }));
    const modo = slides.length === 1 ? 'single' : 'carousel';
    const r = await publicador({ slides, caption: leyenda, mode: modo, dryRun: !!ensayo, cfg: cli.cfg });
    if (ensayo) return { ensayo: true, placas: slides.length, modo, bytes: r.totalBytes, caracteresLeyenda: leyenda.length, listoParaPublicar: r.readyToPublish !== false };
    const permalink = r.permalink || '';
    const reg = leerJson(path.join(DATOS(), 'registro-publicaciones.json'), []);
    reg.push({ fecha: hoyISO(), titulo, formato: modo === 'carousel' ? 'Carrusel · ' + slides.length + ' placas' : 'Imagen', pilar: '', carpeta, pieza, permalink: permalink || ('(sin enlace aún) ' + (r.mediaId || '')), auto: false });
    escribirJson(path.join(DATOS(), 'registro-publicaciones.json'), reg);
    cal[fecha].publicado = permalink || 'publicado';
    escribirJson(path.join(DATOS(), 'calendario.json'), cal);
    return { ensayo: false, publicado: true, permalink, placas: slides.length };
}

/**
 * Comentarios recientes en tus últimas publicaciones (solo lectura): quién te comenta, para devolverle la conversación.
 * Deja afuera tus propios comentarios. Si ninguna lectura funciona (p. ej. el token no tiene permiso de comentarios), lanza el error.
 */
async function leerComentarios(cli, { posts = 6, maximo = 40 } = {}) {
    const { cfg, lib } = cli, base = lib.resolveApiBase(cfg);
    const yo = await lib.graphJson(`${base}/${encodeURIComponent(cfg.igUserId)}?fields=username`, { token: cfg.igAccessToken }).then(d => String(d.username || '').toLowerCase(), () => '');
    const medias = await lib.listMedia(cfg, { limit: posts });
    const out = []; let errores = 0, primero = null;
    for (const m of medias) {
        try {
            const r = await lib.graphJson(`${base}/${encodeURIComponent(m.id)}/comments?fields=id,text,username,timestamp&limit=25`, { token: cfg.igAccessToken });
            for (const c of (r.data || [])) {
                const usuario = String(c.username || '');
                if (!usuario || usuario.toLowerCase() === yo) continue;
                out.push({ id: c.id, usuario, texto: String(c.text || '').slice(0, 280), fecha: String(c.timestamp || ''), post: primeraLinea(m.caption) || '(sin título)', permalink: m.permalink || '' });
            }
        } catch (e) { errores++; primero = primero || e; }
    }
    if (errores && errores === medias.length) throw primero;
    return out.sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, maximo);
}

/** Traduce los errores de la API de Instagram a algo accionable (código 190 = token, 4/17/32/613 = límite de uso, etc.). */
function explicarError(msg) {
    const m = String(msg || '');
    if (/código 190|OAuthException|access token/i.test(m)) return m + ' → El token de Instagram venció o no es válido: generá uno nuevo en mcp-instagram/.env.';
    if (/código (4|17|32|613)\b|rate limit|too many/i.test(m)) return m + ' → Instagram pidió bajar el ritmo: esperá unos minutos antes de reintentar.';
    if (/código 9007|no está listo|not ready/i.test(m)) return m + ' → El video todavía se procesaba: volvé a intentarlo en unos minutos.';
    if (/Tiempo de espera agotado/i.test(m)) return m + ' → Instagram tardó demasiado en procesar el video: reintentá o revisá el formato (MP4, H.264, 9:16).';
    return m;
}

// ---- Publicar el reel de un día --------------------------------------------------------------------------------------
const reelMp4 = (id) => path.join(SAL_(), 'reels', id + '.mp4');
/**
 * Publica (o ensaya) el reel agendado un día. Solo si el reel está «listo» y no se publicó; hospeda el MP4 de forma temporal
 * en Cloudinary, usa la portada elegida (`<id>-portada.jpg`) si existe y la leyenda del reel (o `<id>-leyenda.txt`).
 */
async function publicarReel(fecha, { ensayo = true, cli, publicador } = {}) {
    const cal = leerJson(path.join(DATOS(), 'calendario.json'), {}), e = cal[fecha], r = e && e.reel;
    if (!r || !r.id) throw new Error('No hay ningún reel agendado ese día.');
    if (r.publicado || r.estado === 'publicado') throw new Error('Este reel ya se publicó' + (r.publicado ? ': ' + r.publicado : '.'));
    if (r.estado !== 'listo') throw new Error('Solo se publica el reel en estado «Listo».');
    if (!NOMBRE_REEL.test(String(r.id)) || !fs.existsSync(reelMp4(r.id))) throw new Error('No encuentro el video del reel (' + r.id + '.mp4).');
    let leyenda = String(r.leyenda || '').trim();
    if (!leyenda) { try { leyenda = fs.readFileSync(path.join(SAL_(), 'reels', r.id + '-leyenda.txt'), 'utf8').trim(); } catch (x) { /* sin leyenda */ } }
    if (!leyenda) throw new Error('El reel no tiene leyenda.');
    const video = { buffer: fs.readFileSync(reelMp4(r.id)), name: r.id + '.mp4' };
    const portada = path.join(SAL_(), 'reels', r.id + '-portada.jpg');
    const cover = fs.existsSync(portada) ? { buffer: fs.readFileSync(portada), name: r.id + '-portada.jpg' } : undefined;
    const res = await publicador({ video, cover, caption: leyenda, shareToFeed: true, dryRun: !!ensayo, cfg: cli.cfg });
    if (ensayo) return { ensayo: true, tipo: 'reel', bytes: res.totalBytes, caracteresLeyenda: leyenda.length, portada: !!cover, listoParaPublicar: res.readyToPublish !== false, faltan: res.missing || [] };
    const permalink = res.permalink || '';
    const reg = leerJson(path.join(DATOS(), 'registro-publicaciones.json'), []);
    reg.push({ fecha: hoyISO(), titulo: primeraLinea(leyenda) || r.id, formato: 'Reel', pilar: '', carpeta: 'reels', pieza: r.id, permalink: permalink || ('(sin enlace aún) ' + (res.postId || '')), auto: false });
    escribirJson(path.join(DATOS(), 'registro-publicaciones.json'), reg);
    const cal2 = leerJson(path.join(DATOS(), 'calendario.json'), {});
    cal2[fecha].reel.estado = 'publicado'; cal2[fecha].reel.publicado = permalink || 'publicado'; cal2[fecha].reel.programar = false;
    escribirJson(path.join(DATOS(), 'calendario.json'), cal2);
    return { ensayo: false, tipo: 'reel', publicado: true, permalink };
}

/**
 * Programador: publica lo que quedó armado («programar» + «hora»), carruseles/posts y reels, cuando llega su momento.
 * Seguridad: se desarma ANTES de publicar (nunca se publica dos veces), siempre ensaya primero, no reintenta si falla
 * (deja el motivo en `errorProg`) y no publica si la hora quedó atrás por más de `toleranciaMin` minutos.
 * La hora es la del reloj de esta PC.
 */
async function tickProgramador({ ahora = new Date(), cli, publicador, publicadorReel, toleranciaMin = 180 } = {}) {
    const archivo = path.join(DATOS(), 'calendario.json'), hechos = [];
    const marcar = (fecha, tipo, cambios) => { const c = leerJson(archivo, {}); const o = c[fecha] && (tipo === 'reel' ? c[fecha].reel : tipo === 'historias' ? c[fecha].historias : c[fecha]); if (o) { Object.assign(o, cambios); escribirJson(archivo, c); } };
    for (const fecha of Object.keys(leerJson(archivo, {})).sort()) {
        for (const tipo of ['pieza', 'reel', 'historias']) {
            const e = leerJson(archivo, {})[fecha], o = e && (tipo === 'reel' ? e.reel : tipo === 'historias' ? e.historias : e);
            if (!o || o.programar !== true || o.publicado || !o.hora) continue;
            const cuando = new Date(fecha + 'T' + o.hora + ':00');
            if (cuando > ahora) continue;
            marcar(fecha, tipo, { programar: false });
            if (ahora - cuando > toleranciaMin * 60000) { marcar(fecha, tipo, { errorProg: 'Se pasó la hora (' + fecha + ' ' + o.hora + ') con el Centro apagado. No se publicó; reprogramalo.' }); hechos.push({ fecha, tipo, ok: false, motivo: 'tarde' }); continue; }
            try {
                if (typeof cli === 'function') cli = cli(); // el cliente de Instagram se arma solo si hay algo que publicar
                const hacer = tipo === 'reel' ? publicarReel : tipo === 'historias' ? publicarHistorias : publicarEntrada, pub = tipo === 'reel' ? publicadorReel : publicador;
                if (!pub) throw new Error('No hay publicador configurado para ' + (tipo === 'reel' ? 'reels' : tipo === 'historias' ? 'historias' : 'posts') + '.');
                const ens = await hacer(fecha, { ensayo: true, cli, publicador: pub });
                if (ens.listoParaPublicar === false) throw new Error('El ensayo no quedó listo para publicar' + (ens.faltan && ens.faltan.length ? ' (falta: ' + ens.faltan.join(', ') + ')' : '') + '.');
                const r = await hacer(fecha, { ensayo: false, cli, publicador: pub });
                hechos.push({ fecha, tipo, ok: true, permalink: r.permalink });
            } catch (x) {
                marcar(fecha, tipo, { errorProg: 'No se pudo publicar a las ' + o.hora + ': ' + explicarError(x.message) });
                hechos.push({ fecha, tipo, ok: false, motivo: x.message });
            }
        }
    }
    return hechos;
}

// ---- Reels: portada elegida y narración con tu voz ---------------------------------------------------------------------
const NOMBRE_REEL = /^[A-Za-z0-9_-]{1,60}$/;
const dirReels = () => path.join(SAL_(), 'reels');
function elegirPortada(reel, n) {
    if (!NOMBRE_REEL.test(String(reel)) || !Number.isInteger(n) || n < 1 || n > 6) throw new Error('Pedido inválido');
    const o = path.join(dirReels(), reel + '-portada-' + n + '.jpg');
    if (!fs.existsSync(o)) throw new Error('Esa portada no existe');
    fs.copyFileSync(o, path.join(dirReels(), reel + '-portada.jpg'));
    return { portada: reel + '-portada.jpg' };
}
const trabajos = new Map();
/** Vuelve a grabar el reel con la voz del navegador (audio en base64) mezclada. Devuelve el id del trabajo; se consulta con estadoTrabajo. */
function reelConVoz(reel, b64, t, renderizar) {
    if (!NOMBRE_REEL.test(String(reel))) throw new Error('Reel inválido');
    const guion = path.join(__dirname, 'reels', reel + '.json');
    if (!fs.existsSync(guion)) throw new Error('No encuentro el guion de ese reel (kit-marca/reels/' + reel + '.json)');
    if (typeof b64 !== 'string' || b64.length < 1000 || !/^[A-Za-z0-9+/=]+$/.test(b64)) throw new Error('El audio no llegó bien');
    const salida = path.join(dirReels(), reel + '.mp4'), sinVoz = path.join(dirReels(), reel + '-sin-voz.mp4');
    if (!fs.existsSync(sinVoz) && fs.existsSync(salida)) fs.copyFileSync(salida, sinVoz); // la versión muda se conserva
    fs.mkdirSync(dirReels(), { recursive: true });
    fs.writeFileSync(path.join(dirReels(), reel + '-voz.webm'), Buffer.from(b64, 'base64'));
    const id = 'j' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    trabajos.set(id, { estado: 'trabajando' });
    renderizar(JSON.parse(fs.readFileSync(guion, 'utf8')), salida, { narracion: { b64, t: Math.max(0, Math.min(10, Number(t) || 1)) } })
        .then(() => trabajos.set(id, { estado: 'listo' }), (e) => trabajos.set(id, { estado: 'error', error: e.message }));
    return id;
}
// ---- Nueva pieza desde el Centro ---------------------------------------------------------------------------------------
const bibDir = () => process.env.CENTRO_BIBLIOTECA || BIB;
/** Publicaciones de tu cuenta ya descargadas (biblioteca-kron/indice.json): solo nombres y títulos, las imágenes se piden de a una. */
function bibliotecaLista(limite = 24) {
    return leerJson(path.join(bibDir(), 'indice.json'), []).slice(0, limite).map(p => ({ id: p.id, fecha: p.fecha, titulo: primeraLinea(p.texto, 60), archivos: (p.archivos || []).filter(a => /^[A-Za-z0-9_.-]+[.]jpe?g$/i.test(a)).slice(0, 10) }));
}
/** Ruta de una imagen de la biblioteca por nombre (sin carpetas ni «..»), o null. */
function bibliotecaImagen(nombre) {
    if (!/^[A-Za-z0-9_.-]+[.]jpe?g$/i.test(String(nombre)) || String(nombre).includes('..')) return null;
    const f = path.join(bibDir(), nombre);
    return fs.existsSync(f) ? f : null;
}
function crearPiezaDesdeCentro(b, crear, despues) {
    const texto = String(b.texto || '').trim(), titulo = String(b.titulo || '').trim().slice(0, 100);
    if (titulo.length < 3) throw new Error('Poné un título.');
    if (texto.length < 30) throw new Error('El texto necesita al menos 30 caracteres.');
    const placas = Math.max(1, Math.min(10, parseInt(b.placas, 10) || 4));
    const imagenes = (Array.isArray(b.imagenes) ? b.imagenes : []).slice(0, 10).map(n => { const f = bibliotecaImagen(n); if (!f) throw new Error('Imagen inválida: ' + n); return f; });
    const pilar = ['obra', 'herramienta', 'proceso'].includes(b.pilar) ? b.pilar : 'proceso';
    const pieza = { titulo, texto, placas, pilar, formato: 'ig_portrait' };
    if (imagenes.length) { pieza.imagenes = imagenes; pieza.visual = true; pieza.placas = Math.min(placas, imagenes.length); }
    const id = 'j' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    trabajos.set(id, { estado: 'trabajando' });
    Promise.resolve().then(() => crear({ piezas: [pieza], carpeta: 'nuevas-centro', salida: 'ambos' }))
        .then((r) => { if (despues) despues(); trabajos.set(id, { estado: 'listo', resultado: { placas: pieza.placas } }); }, (e) => trabajos.set(id, { estado: 'error', error: e.message }));
    return id;
}
const estadoTrabajo =(id) => trabajos.get(String(id)) || { estado: 'desconocido' };

module.exports = { elegirPortada, reelConVoz, estadoTrabajo, bibliotecaLista, bibliotecaImagen, crearPiezaDesdeCentro, clienteInstagram, leerResultados, sincronizarRegistro, publicarEntrada, publicarReel, publicarHistorias, archivosHistorias, tickProgramador, explicarError, leerComentarios, placasDe, primeraLinea, RAIZ, BIB, leerJson, escribirJson, hoyISO };
