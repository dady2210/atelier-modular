// Parte del navegador del Centro de marca: pestañas, copiar, visor de placas, traspaso a Atelier y calendario.
// Se incrusta en centro-kron/index.html (no usa módulos). Los datos llegan en window.CENTRO y el código de seguridad en window.CENTRO_TOKEN.
(function () {
    var D = window.CENTRO || { piezas: {}, calendario: {}, registro: [], plantillas: {} };
    var TOKEN = window.CENTRO_TOKEN || '';
    var APP = D.atelier || 'http://127.0.0.1:4173/Grilla.html', APP_ORIGEN = 'http://127.0.0.1:4173';
    try { APP_ORIGEN = new URL(APP).origin; } catch (e) { /* se usa el origen por defecto */ }
    var EN_PC = /^(127[.]0[.]0[.]1|localhost)$/.test(location.hostname);
    var SERVIDO = location.protocol === 'http:';
    var estadoSrv = { local: false, atelier: false };
    var PILAR_DIA = { 1: 'herramienta', 3: 'obra', 5: 'proceso' };
    var NOMBRE_LARGO = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
    var NOMBRE_DIA = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
    var MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
    var $ = function (s, r) { return (r || document).querySelector(s); };
    var $$ = function (s, r) { return [].slice.call((r || document).querySelectorAll(s)); };
    var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };

    // ---- Pestañas ----
    var tabs = $$('.tab'), links = $$('nav a');
    function ir() {
        var id = (location.hash || '#inicio').slice(1).split('?')[0];
        if (!document.getElementById(id)) id = 'inicio';
        tabs.forEach(function (t) { t.classList.toggle('on', t.id === id); });
        links.forEach(function (a) { a.classList.toggle('on', a.getAttribute('href') === '#' + id); });
        window.scrollTo(0, 0);
    }
    window.addEventListener('hashchange', ir);

    // ---- Avisos ----
    var av = $('#aviso');
    function avisar(t, ms) { av.textContent = t; av.style.display = 'block'; clearTimeout(av._t); av._t = setTimeout(function () { av.style.display = 'none'; }, ms || 1800); }
    function copiar(t) {
        (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { avisar('Copiado'); }, function () {
            var x = document.createElement('textarea'); x.value = t; document.body.appendChild(x); x.select();
            try { document.execCommand('copy'); avisar('Copiado'); } catch (_) { avisar('No se pudo copiar'); } x.remove();
        });
    }

    // ---- Servidor local: estado, Atelier y calendario ----
    function api(ruta, cuerpo) {
        return fetch(ruta, cuerpo ? { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Centro-Token': TOKEN }, body: JSON.stringify(cuerpo) } : { headers: { 'X-Centro-Token': TOKEN } }).then(function (r) { return r.json(); });
    }
    function cargarEstado() {
        if (!SERVIDO) return Promise.resolve(estadoSrv);
        return api('/api/estado').then(function (e) { estadoSrv = e; return e; }).catch(function () { return estadoSrv; });
    }

    // Abre Atelier y le entrega el proyecto de la pieza (mismo traspaso que la hoja de revisión; Atelier pide confirmar antes de reemplazar).
    function editarEnAtelier(clave) {
        var p = D.piezas[clave];
        if (!p || !p.proyecto) { avisar('Esta pieza no tiene proyecto de Atelier'); return; }
        if (!SERVIDO) { avisar('Abrí el Centro con: node kit-marca/centro.js --servir', 4200); return; }
        if (!EN_PC) { avisar('Editar en Atelier solo funciona desde la PC', 3000); return; }
        var w = window.open('about:blank', 'atelier'); // se abre ya, dentro del clic, para que el navegador no la bloquee
        if (!w) { avisar('Permití las ventanas emergentes para el Centro', 3500); return; }
        fetch(p.proyecto).then(function (r) { return r.json(); }).then(function (proyecto) {
            return cargarEstado().then(function (e) {
                if (e.atelier) return;
                avisar('Iniciando Atelier…', 5000);
                return api('/api/atelier', {});
            }).then(function () { return proyecto; });
        }).then(function (proyecto) {
            function alRecibir(ev) {
                if (ev.source !== w || ev.origin !== APP_ORIGEN || !ev.data || ev.data.type !== 'atelier-listo') return;
                window.removeEventListener('message', alRecibir);
                w.postMessage({ type: 'atelier-proyecto', nombre: clave.split('/')[1], proyecto: proyecto }, APP_ORIGEN);
            }
            window.addEventListener('message', alRecibir);
            w.location.href = APP + '?abrir=revision';
        }).catch(function () { try { w.close(); } catch (e) { /* nada */ } avisar('No se pudo abrir Atelier. ¿Está en marcha (npm start)?', 4000); });
    }

    // ---- Visor de placas ----
    function abrirVisor(lista) {
        var v = $('#vista');
        $('.pas', v).innerHTML = lista.map(function (s) { return '<img src="' + esc(s) + '" alt="">'; }).join('');
        $('.tot', v).textContent = lista.length + ' placas';
        v.classList.add('on');
    }

    // ---- Calendario ----
    var hoy = new Date(); hoy = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
    var mes = new Date(hoy.getFullYear(), hoy.getMonth(), 1);
    var iso = function (d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); };
    function pubDe(f) {
        var r = (D.registro || []).filter(function (x) { return x.fecha === f; })[0]; if (r) return r;
        var e = D.calendario[f]; // publicado desde el Centro y aún sin pasar al registro
        if (e && e.pieza && e.publicado) { var t = e.pieza.split('/'); return { fecha: f, titulo: t[1] || e.pieza, formato: formatoDe(e.pieza), pilar: '', carpeta: t[0], pieza: t[1] || '', permalink: /^http/.test(e.publicado) ? e.publicado : '' }; }
        return null;
    }
    function claveDe(r) { return r.carpeta + '/' + r.pieza; }
    function miniatura(clave) { var p = D.piezas[clave]; return p && p.placas[0] ? '<img loading="lazy" src="' + esc(p.placas[0]) + '" alt="">' : ''; }
    function horarioDe(dow) { var h = D.horarios, p = PILAR_DIA[dow]; return h && p && h[p] ? h[p] : null; }
    function ritmoDe(dow) { var r = D.ritmo, p = PILAR_DIA[dow]; return r && p && r[p] ? r[p] : null; }
    function formatoDe(clave) { var p = D.piezas[clave]; return p && p.placas.length > 1 ? 'Carrusel · ' + p.placas.length : 'Post'; }
    function reelDe(id) { return (D.reels || []).filter(function (r) { return r.id === id; })[0]; }
    function conjuntoHist(id) { return (D.historias || []).filter(function (h) { return h.id === id; })[0]; }
    function nHistorias(id) { var c = conjuntoHist(id); return c ? c.imagenes.length : 0; }
    var ETIQ = { borrador: 'Borrador', listo: 'Listo', saltado: 'Saltado', publicado: 'Publicado' };

    function dibujarCalendario() {
        var cont = $('#cal'); if (!cont) return;
        var primero = new Date(mes.getFullYear(), mes.getMonth(), 1), desfase = (primero.getDay() + 6) % 7;
        var dias = new Date(mes.getFullYear(), mes.getMonth() + 1, 0).getDate(), celdas = '';
        for (var i = 0; i < desfase; i++) celdas += '<div class="dia vacio"></div>';
        for (var d = 1; d <= dias; d++) {
            var f = new Date(mes.getFullYear(), mes.getMonth(), d), k = iso(f), dow = f.getDay(), slot = PILAR_DIA[dow];
            var pub = pubDe(k), ent = D.calendario[k], cls = 'dia', cuerpo = '';
            if (pub) { cls += ' d-pub'; cuerpo = '<div class="mini">' + miniatura(claveDe(pub)) + '</div><span class="et ok">Publicado</span><b>' + esc(pub.titulo) + '</b>'; }
            else if (ent && ent.pieza) { cls += ' plan e-' + ent.estado; var h2 = horarioDe(dow); var cl = ent.pieza, tit = D.piezas[cl] ? cl.split('/')[1] : cl; cuerpo = '<div class="mini">' + miniatura(cl) + '</div><span class="et">' + (ent.programar ? '⏱ Programado ' + esc(ent.hora) : (ETIQ[ent.estado] || ent.estado) + (ent.hora ? ' · ' + esc(ent.hora) : (h2 ? ' · ' + h2.hora : ''))) + (ent.errorProg ? ' ⚠' : '') + '</span><span class="chip">' + formatoDe(cl) + '</span><b>' + esc(tit) + '</b>'; }
            else if (ent && (ent.reel || ent.historias)) { var solo = ent.reel || ent.historias; cls += ' plan e-' + (solo.estado === 'publicado' ? 'publicado' : ent.estado); var h3 = horarioDe(dow); cuerpo = (h3 && solo.estado !== 'publicado' ? '<span class="et">' + h3.hora + '</span>' : ''); }
            else if (slot) { cls += ' sug'; var hh = horarioDe(dow), rt = ritmoDe(dow); cuerpo = '<span class="et">' + slot + (hh ? ' · ' + hh.hora : '') + '</span>' + (rt ? '<span class="chip sug-f">' + esc(rt.formato) + '</span>' : '') + '<span class="mas">+ agendar</span>'; }
            if (ent && ent.reel) cuerpo += '<span class="chip f-reel' + (ent.reel.estado === 'publicado' ? ' hecho' : '') + '">▶ Reel' + (ent.reel.estado === 'publicado' ? ' ✔ subido' : ent.reel.programar ? ' · ⏱ ' + esc(ent.reel.hora) : ' · ' + (ETIQ[ent.reel.estado] || ent.reel.estado)) + (ent.reel.errorProg ? ' ⚠' : '') + '</span><small class="nr">' + esc(ent.reel.id) + '</small>';
            if (ent && ent.historias) { var hh_ = ent.historias; cuerpo += '<span class="chip f-reel' + (hh_.estado === 'publicado' ? ' hecho' : '') + '">◉ Historias ×' + nHistorias(hh_.set) + (hh_.estado === 'publicado' ? ' ✔ subidas' : hh_.programar ? ' · ⏱ ' + esc(hh_.hora) : ' · ' + (ETIQ[hh_.estado] || hh_.estado)) + (hh_.errorProg ? ' ⚠' : '') + '</span>'; }
            if (iso(f) === iso(hoy)) cls += ' hoy';
            if (f < hoy && !pub && !ent) cls += ' pasado';
            if (!pub && !ent && !slot) cls += ' libre'; // en el celular solo se listan los días con algo
            celdas += '<button class="' + cls + '" data-dia="' + k + '"><span class="num">' + d + '<small>' + NOMBRE_DIA[dow] + '</small></span>' + cuerpo + '</button>';
        }
        cont.innerHTML = '<div class="cab-cal"><button class="btn sec" data-mes="-1">←</button><h3>' + MESES[mes.getMonth()] + ' ' + mes.getFullYear() + '</h3><button class="btn sec" data-mes="1">→</button><button class="btn sec" data-mes="0">Hoy</button></div>' +
            '<div class="sem">' + ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'].map(function (n) { return '<span>' + n + '</span>'; }).join('') + '</div><div class="cuadro">' + celdas + '</div>' +
            '<p class="suave leyenda-cal"><span class="dot" style="background:var(--cian)"></span> publicado &nbsp; <span class="dot" style="background:var(--naranja)"></span> agendado &nbsp; <span class="dot" style="background:none;border:1px dashed var(--suave)"></span> hueco del ritmo con lo que toca subir (lunes herramienta: carrusel + reel · miércoles obra: post o carrusel · viernes proceso: reel). El chip «▶ Reel» marca el día del reel.</p>';
        dibujarHoy();
    }
    // Bloque «Hoy» de Inicio: lo agendado para hoy, arriba de la siguiente publicación sugerida.
    function dibujarHoy() {
        var cont = $('#hoy-inicio'); if (!cont) return;
        var k = iso(hoy), pub = pubDe(k), ent = D.calendario[k], dow = hoy.getDay(), items = [];
        if (pub) items.push('<li><span class="et ok">Publicado</span> <b>' + esc(pub.titulo) + '</b> <small class="suave">' + esc(pub.formato || '') + '</small>' + (pub.permalink ? ' <a href="' + esc(pub.permalink) + '" target="_blank" rel="noopener">Ver en Instagram ↗</a>' : '') + '</li>');
        if (ent && ent.pieza && !pub) {
            var tit = D.piezas[ent.pieza] ? ent.pieza.split('/')[1] : ent.pieza;
            items.push('<li><span class="et">' + (ent.programar ? '⏱ Programado ' + esc(ent.hora) : (ETIQ[ent.estado] || ent.estado) + (ent.hora ? ' · ' + esc(ent.hora) : '')) + '</span> <b>' + esc(tit) + '</b> <span class="chip">' + formatoDe(ent.pieza) + '</span>' + (ent.programar ? '' : ' <small class="suave">no sale sola: subila a mano</small>') + '</li>');
        }
        if (ent && ent.reel) items.push('<li><span class="et">' + (ent.reel.estado === 'publicado' ? 'Publicado' : ent.reel.programar ? '⏱ Programado ' + esc(ent.reel.hora) : (ETIQ[ent.reel.estado] || ent.reel.estado)) + '</span> <b>▶ Reel · ' + esc(ent.reel.id) + '</b></li>');
        if (ent && ent.historias) items.push('<li><span class="et">' + (ent.historias.estado === 'publicado' ? 'Publicado' : ent.historias.programar ? '⏱ Programado ' + esc(ent.historias.hora) : (ETIQ[ent.historias.estado] || ent.historias.estado)) + '</span> <b>◉ ' + nHistorias(ent.historias.set) + ' historias</b> <small class="suave">' + esc(ent.historias.set) + '</small></li>');
        var nota = ent && ent.nota ? '<p class="suave">' + esc(ent.nota) + '</p>' : '';
        cont.innerHTML = '<div class="caja destaca"><span class="mono suave">PARA HOY · ' + NOMBRE_DIA[dow] + ' ' + hoy.getDate() + '/' + (hoy.getMonth() + 1) + '</span>' +
            (items.length ? '<ul class="hoy-lista">' + items.join('') + '</ul>' + nota : '<h3>Nada agendado para hoy</h3><p class="suave">Mirá la sugerencia de abajo o agendá algo en el calendario.</p>') +
            '<p class="acc"><button class="btn sec" data-hoy="' + k + '">Abrir el día</button></p></div>';
    }
    function opcionesPiezas(sel) {
        var grupos = {};
        Object.keys(D.piezas).forEach(function (k) { var p = D.piezas[k]; (grupos[p.lote] = grupos[p.lote] || { orden: p.orden, items: [] }).items.push(k); });
        return Object.keys(grupos).sort(function (a, b) { return grupos[a].orden - grupos[b].orden; }).map(function (g) {
            return '<optgroup label="' + esc(g) + '">' + grupos[g].items.map(function (k) { return '<option value="' + esc(k) + '"' + (k === sel ? ' selected' : '') + '>' + esc(k.split('/')[1]) + '</option>'; }).join('') + '</optgroup>';
        }).join('');
    }
    function abrirDia(k) {
        var f = new Date(k + 'T12:00:00'), dow = f.getDay(), slot = PILAR_DIA[dow], pub = pubDe(k), ent = D.calendario[k] || null;
        var pl = slot && D.plantillas[slot] ? D.plantillas[slot].clave : '';
        var clave = pub ? claveDe(pub) : (ent ? (ent.pieza || '') : pl), p = D.piezas[clave];
        var editable = estadoSrv.local && !pub, edReel = estadoSrv.local, rl = ent && ent.reel ? ent.reel : null, hs = ent && ent.historias ? ent.historias : null, m = $('#dia-modal');
        var leyenda = ent && ent.leyenda ? ent.leyenda : (p ? p.leyenda : '');
        m.innerHTML = '<div class="panel"><header><div><span class="mono suave">' + k + ' · ' + NOMBRE_DIA[dow] + (slot ? ' · ' + slot : '') + '</span><h3>' + (pub ? esc(pub.titulo) : (ent ? 'Publicación agendada' : 'Agendar publicación')) + '</h3></div><button class="btn sec x2">Cerrar ✕</button></header>' +
            (pub ? '<p><span class="et ok">Publicado</span> <a href="' + esc(pub.permalink) + '" target="_blank" rel="noopener">Ver en Instagram ↗</a></p>' : '') +
            '<label>Pieza<select id="d-pieza"' + (editable ? '' : ' disabled') + '>' + (pub ? '' : '<option value="">— sin pieza —</option>') + opcionesPiezas(clave) + '</select></label>' +
            (pub ? '' : '<label>Estado<select id="d-estado"' + (editable ? '' : ' disabled') + '>' + ['borrador', 'listo', 'saltado'].map(function (e) { return '<option value="' + e + '"' + ((ent ? ent.estado : 'borrador') === e ? ' selected' : '') + '>' + ETIQ[e] + '</option>'; }).join('') + '</select></label>') +
            (!pub && horarioDe(dow) ? '<p class="horario"><b>Horario sugerido: ' + NOMBRE_LARGO[dow] + ' ' + esc(horarioDe(dow).hora) + '</b> <span class="suave">(' + esc(D.horarios.zona) + ')</span><br><span class="suave" style="font-size:12px">' + esc(horarioDe(dow).motivo) + ' ' + esc(D.horarios.nota) + '</span></p>' : '') + '<div id="d-prev"></div>' +
            '<label>Leyenda<textarea id="d-ley" rows="8"' + (editable ? '' : ' disabled') + '>' + esc(leyenda) + '</textarea></label>' +
            (pub ? '' : '<label>Nota<input id="d-nota" type="text" maxlength="400" value="' + esc(ent ? ent.nota : '') + '"' + (editable ? '' : ' disabled') + '></label>') +
            (pub || (ent && ent.publicado) ? '' : '<div class="caja"><h4>⏱ Publicación automática</h4>' +
                (ent && ent.errorProg ? '<p class="suave" style="color:var(--naranja)">⚠ ' + esc(ent.errorProg) + '</p>' : '') +
                '<label>Hora (reloj de esta PC)<input id="d-hora" type="time" value="' + esc(ent && ent.hora ? ent.hora : (horarioDe(dow) ? horarioDe(dow).hora : '12:30')) + '"' + (editable ? '' : ' disabled') + '></label>' +
                '<label style="flex-direction:row;gap:8px;align-items:center"><input id="d-prog" type="checkbox"' + (ent && ent.programar ? ' checked' : '') + (editable ? '' : ' disabled') + '> Publicar sola a esa hora (estado «Listo» y leyenda completa)</label>' +
                '<p class="suave" style="font-size:12px">' + (estadoSrv.programador ? 'Se publica solo si este Centro sigue abierto en la PC a esa hora (si no, no sale y te lo marca). Antes de publicar hace siempre el ensayo.' : 'El programador solo corre con el Centro abierto en la PC (node kit-marca/centro.js --servir).') + '</p></div>') +
            '<div class="caja reel-dia"><h4>▶ Reel de este día</h4><label>Reel<select id="d-reel"' + (edReel ? '' : ' disabled') + '><option value="">— sin reel —</option>' + (D.reels || []).map(function (r) { return '<option value="' + esc(r.id) + '"' + (rl && rl.id === r.id ? ' selected' : '') + '>' + esc(r.id) + '</option>'; }).join('') + '</select></label>' +
            '<label>Estado del reel<select id="d-reel-estado"' + (edReel ? '' : ' disabled') + '>' + ['borrador', 'listo', 'publicado'].map(function (e) { return '<option value="' + e + '"' + ((rl ? rl.estado : 'borrador') === e ? ' selected' : '') + '>' + (e === 'publicado' ? 'Ya lo subí' : ETIQ[e]) + '</option>'; }).join('') + '</select></label>' +
            '<div id="d-reel-prev"></div><label>Leyenda del reel<textarea id="d-reel-ley" rows="6"' + (edReel ? '' : ' disabled') + '>' + esc(rl && rl.leyenda ? rl.leyenda : '') + '</textarea></label><p class="acc"><button class="btn sec" id="d-reel-copiar">Copiar leyenda del reel</button></p>' +
            (rl && rl.publicado ? '' : '<label>Hora del reel (reloj de esta PC)<input id="d-reel-hora" type="time" value="' + esc(rl && rl.hora ? rl.hora : '18:00') + '"' + (edReel ? '' : ' disabled') + '></label>' +
                '<label style="flex-direction:row;gap:8px;align-items:center"><input id="d-reel-prog" type="checkbox"' + (rl && rl.programar ? ' checked' : '') + (edReel ? '' : ' disabled') + '> Publicar el reel solo a esa hora (estado «Listo» y leyenda completa)</label>' +
                (rl && rl.errorProg ? '<p class="suave" style="color:var(--naranja)">⚠ ' + esc(rl.errorProg) + '</p>' : '')) +
            '<p class="suave" style="font-size:12px">El reel se aloja un momento en Cloudinary, usa la portada que elegiste en la pestaña Reels y se publica por la API oficial (tarda unos minutos en procesarse). Si preferís subirlo vos desde el celular, copiá la leyenda y marcalo «Ya lo subí».</p></div>' +
            '<div class="caja hist-dia"><h4>◉ Historias de este día</h4><label>Conjunto de historias<select id="d-hist"' + (edReel ? '' : ' disabled') + '><option value="">— sin historias —</option>' + (D.historias || []).map(function (h) { return '<option value="' + esc(h.id) + '"' + (hs && hs.set === h.id ? ' selected' : '') + '>' + esc(h.titulo) + ' (' + h.imagenes.length + ') · ' + esc(h.id) + '</option>'; }).join('') + '</select></label>' +
            '<label>Estado de las historias<select id="d-hist-estado"' + (edReel ? '' : ' disabled') + '>' + ['borrador', 'listo', 'publicado'].map(function (e) { return '<option value="' + e + '"' + ((hs ? hs.estado : 'borrador') === e ? ' selected' : '') + '>' + (e === 'publicado' ? 'Ya las subí' : ETIQ[e]) + '</option>'; }).join('') + '</select></label>' +
            '<div id="d-hist-prev"></div>' +
            (hs && hs.publicado ? '' : '<label>Hora de las historias (reloj de esta PC)<input id="d-hist-hora" type="time" value="' + esc(hs && hs.hora ? hs.hora : '19:00') + '"' + (edReel ? '' : ' disabled') + '></label>' +
                '<label style="flex-direction:row;gap:8px;align-items:center"><input id="d-hist-prog" type="checkbox"' + (hs && hs.programar ? ' checked' : '') + (edReel ? '' : ' disabled') + '> Publicar las historias solas a esa hora (estado «Listo»)</label>' +
                (hs && hs.errorProg ? '<p class="suave" style="color:var(--naranja)">⚠ ' + esc(hs.errorProg) + '</p>' : '')) +
            '<p class="suave" style="font-size:12px">Se suben en orden, una historia por imagen, sin leyenda (los stickers de enlace, ubicación o menciones no los admite la API: agregalos a mano en la app). Si preferís subirlas vos, bajá las imágenes y marcá «Ya las subí».</p></div>' +
            '<p class="acc"><button class="btn" id="d-atelier">Editar en Atelier</button><button class="btn sec" id="d-copiar">Copiar leyenda</button><a class="btn sec" id="d-rev" target="_blank" style="display:none">Hoja de revisión</a>' +
            (edReel ? '<button class="btn" id="d-guardar">Guardar</button>' + (ent ? '<button class="btn sec" id="d-quitar">Quitar del calendario</button>' : '') : '') + '</p>' +
            (editable ? '' : '<p class="suave mono" style="font-size:12px">' + (pub ? 'Ya publicado: solo lectura.' : (SERVIDO ? 'Edición solo desde la PC (node kit-marca/centro.js --servir).' : 'Para editar el calendario abrí el Centro con: node kit-marca/centro.js --servir')) + '</p>') + '</div>';
        m.classList.add('on');
        function previa() {
            var c = $('#d-pieza').value, q = D.piezas[c], cont = $('#d-prev');
            cont.innerHTML = q ? '<div class="tira">' + q.placas.map(function (s, i) { return '<button class="th chico2" data-placas-idx="' + i + '"><img src="' + esc(s) + '" alt=""></button>'; }).join('') + '</div>' : '<p class="suave">Elegí una pieza para ver sus placas.</p>';
            $('#d-atelier').style.display = q && q.proyecto ? '' : 'none';
            var rev = $('#d-rev'); if (q && q.revision) { rev.href = q.revision; rev.style.display = ''; } else rev.style.display = 'none';
            cont.onclick = function (e) { if (e.target.closest('.th')) abrirVisor(q.placas); };
        }
        previa(); $('#d-pieza').onchange = function () { var q = D.piezas[this.value]; if (q) $('#d-ley').value = q.leyenda || ''; previa(); };
        $('.x2', m).onclick = function () { m.classList.remove('on'); };
        $('#d-atelier').onclick = function () { editarEnAtelier($('#d-pieza').value); };
        $('#d-copiar').onclick = function () { copiar($('#d-ley').value); };
        function previaReel() {
            var r = reelDe($('#d-reel').value), c = $('#d-reel-prev');
            c.innerHTML = r ? '<video controls preload="metadata" playsinline src="' + esc(r.video) + '" style="max-width:180px;border-radius:8px"></video>' : '';
            $('#d-reel-copiar').style.display = r ? '' : 'none';
        }
        previaReel();
        $('#d-reel').onchange = function () { var r = reelDe(this.value); if (r && !$('#d-reel-ley').value) $('#d-reel-ley').value = r.leyenda || ''; previaReel(); };
        $('#d-reel-copiar').onclick = function () { copiar($('#d-reel-ley').value); };
        function previaHist() {
            var c = conjuntoHist($('#d-hist').value), cont = $('#d-hist-prev');
            cont.innerHTML = c ? '<div class="tira">' + c.imagenes.map(function (s, i) { return '<button class="th chico2" data-hist-idx="' + i + '"><img src="' + esc(s) + '" alt=""></button>'; }).join('') + '</div><p class="acc"><a class="btn sec" href="' + esc(c.imagenes[0]) + '" download>Descargar la primera</a></p>' : '';
            cont.onclick = function (e) { if (c && e.target.closest('.th')) abrirVisor(c.imagenes); };
        }
        previaHist(); $('#d-hist').onchange = previaHist;
        if (edReel && ent && hs && hs.estado === 'listo' && !hs.publicado) {
            var hb = document.createElement('button'); hb.className = 'btn'; hb.id = 'd-publicar-hist'; hb.textContent = 'Publicar historias ahora…';
            $('.acc', m).appendChild(hb);
            hb.onclick = function () {
                hb.disabled = true; hb.textContent = 'Revisando…';
                api('/api/publicar', { fecha: k, tipo: 'historias' }).then(function (r) {
                    if (!r.ok) throw new Error(r.error);
                    var x = r.resultado;
                    if (!x.listoParaPublicar) throw new Error('El ensayo no está listo' + (x.faltan && x.faltan.length ? ' (falta: ' + x.faltan.join(', ') + ')' : '') + '.');
                    if (!confirm('ENSAYO CORRECTO: ' + x.historias + ' historia(s), ' + (x.bytes / 1048576).toFixed(1) + ' MB.\n\n¿Publicar AHORA en @kronstudio.ar? Quedan 24 h y no se pueden deshacer desde acá.')) { hb.disabled = false; hb.textContent = 'Publicar historias ahora…'; return; }
                    hb.textContent = 'Publicando…';
                    return api('/api/publicar', { fecha: k, tipo: 'historias', confirmar: true }).then(function (r2) {
                        if (!r2.ok) throw new Error(r2.error);
                        D.calendario[k].historias.estado = 'publicado'; D.calendario[k].historias.publicado = 'publicado'; avisar('Historias publicadas ✔', 4000); m.classList.remove('on'); dibujarCalendario();
                    });
                }).catch(function (e) { avisar(e.message, 5000); hb.disabled = false; hb.textContent = 'Publicar historias ahora…'; });
            };
        }
        if (editable && ent && ent.pieza && ent.estado === 'listo' && !ent.publicado) {
            var pb = document.createElement('button'); pb.className = 'btn'; pb.id = 'd-publicar'; pb.textContent = 'Publicar en Instagram…';
            $('.acc', m).appendChild(pb);
            pb.onclick = function () {
                pb.disabled = true; pb.textContent = 'Revisando…';
                api('/api/publicar', { fecha: k }).then(function (r) {
                    if (!r.ok) throw new Error(r.error);
                    var x = r.resultado;
                    if (!confirm('ENSAYO CORRECTO: ' + x.placas + ' placa(s), ' + (x.modo === 'carousel' ? 'carrusel' : 'imagen') + ', leyenda de ' + x.caracteresLeyenda + ' caracteres.\n\n¿Publicar AHORA en @kronstudio.ar? No se puede deshacer desde acá.')) { pb.disabled = false; pb.textContent = 'Publicar en Instagram…'; return; }
                    pb.textContent = 'Publicando…';
                    return api('/api/publicar', { fecha: k, confirmar: true }).then(function (r2) {
                        if (!r2.ok) throw new Error(r2.error);
                        D.calendario[k].publicado = r2.resultado.permalink || 'publicado'; avisar('Publicado ✔', 4000); m.classList.remove('on'); dibujarCalendario();
                    });
                }).catch(function (e) { avisar(e.message, 4500); pb.disabled = false; pb.textContent = 'Publicar en Instagram…'; });
            };
        }
        if (edReel && ent && rl && rl.estado === 'listo' && !rl.publicado) {
            var rb = document.createElement('button'); rb.className = 'btn'; rb.id = 'd-publicar-reel'; rb.textContent = 'Publicar reel ahora…';
            $('.acc', m).appendChild(rb);
            rb.onclick = function () {
                rb.disabled = true; rb.textContent = 'Revisando…';
                api('/api/publicar', { fecha: k, tipo: 'reel' }).then(function (r) {
                    if (!r.ok) throw new Error(r.error);
                    var x = r.resultado;
                    if (!x.listoParaPublicar) throw new Error('El ensayo no está listo' + (x.faltan && x.faltan.length ? ' (falta: ' + x.faltan.join(', ') + ')' : '') + '.');
                    if (!confirm('ENSAYO CORRECTO: reel de ' + (x.bytes / 1048576).toFixed(1) + ' MB, ' + (x.portada ? 'con portada' : 'sin portada elegida') + ', leyenda de ' + x.caracteresLeyenda + ' caracteres.\n\n¿Publicar AHORA en @kronstudio.ar? Instagram tarda unos minutos en procesarlo y no se puede deshacer desde acá.')) { rb.disabled = false; rb.textContent = 'Publicar reel ahora…'; return; }
                    rb.textContent = 'Publicando (puede tardar varios minutos)…';
                    return api('/api/publicar', { fecha: k, tipo: 'reel', confirmar: true }).then(function (r2) {
                        if (!r2.ok) throw new Error(r2.error);
                        D.calendario[k].reel.estado = 'publicado'; D.calendario[k].reel.publicado = r2.resultado.permalink || 'publicado'; avisar('Reel publicado ✔', 4000); m.classList.remove('on'); dibujarCalendario();
                    });
                }).catch(function (e) { avisar(e.message, 5000); rb.disabled = false; rb.textContent = 'Publicar reel ahora…'; });
            };
        }
        if (edReel) {
            $('#d-guardar').onclick = function () {
                var c = pub ? '' : $('#d-pieza').value, idr = $('#d-reel').value, idh = $('#d-hist').value; if (!c && !idr && !idh) { avisar(pub ? 'Elegí un reel o historias' : 'Elegí una pieza, un reel o historias'); return; }
                var entrada = { estado: pub ? 'borrador' : $('#d-estado').value, leyenda: pub ? '' : $('#d-ley').value, nota: pub ? '' : $('#d-nota').value };
                if (c) entrada.pieza = c;
                if ($('#d-hora')) { entrada.hora = $('#d-hora').value; entrada.programar = !!$('#d-prog').checked; }
                if (entrada.programar && !confirm('Se publicará SOLA en @kronstudio.ar el ' + k + ' a las ' + entrada.hora + ' (si este Centro está abierto en la PC). ¿Programar?')) return;
                if (idr) {
                    entrada.reel = { id: idr, estado: $('#d-reel-estado').value, leyenda: $('#d-reel-ley').value };
                    if ($('#d-reel-hora')) { entrada.reel.hora = $('#d-reel-hora').value; entrada.reel.programar = !!$('#d-reel-prog').checked; }
                    if (entrada.reel.programar && !confirm('El REEL se publicará SOLO en @kronstudio.ar el ' + k + ' a las ' + entrada.reel.hora + ' (si este Centro está abierto en la PC). ¿Programar?')) return;
                }
                if (idh) {
                    entrada.historias = { set: idh, estado: $('#d-hist-estado').value };
                    if ($('#d-hist-hora')) { entrada.historias.hora = $('#d-hist-hora').value; entrada.historias.programar = !!$('#d-hist-prog').checked; }
                    if (entrada.historias.programar && !confirm('Las HISTORIAS se publicarán SOLAS en @kronstudio.ar el ' + k + ' a las ' + entrada.historias.hora + ' (si este Centro está abierto en la PC). ¿Programar?')) return;
                }
                api('/api/calendario', { fecha: k, entrada: entrada }).then(function (r) { if (!r.ok) throw new Error(r.error); D.calendario[k] = r.entrada; avisar('Guardado'); m.classList.remove('on'); dibujarCalendario(); }).catch(function (e) { avisar('No se pudo guardar: ' + e.message, 3500); });
            };
            var q = $('#d-quitar'); if (q) q.onclick = function () {
                api('/api/calendario', { fecha: k, entrada: null }).then(function () { delete D.calendario[k]; avisar('Quitado'); m.classList.remove('on'); dibujarCalendario(); });
            };
        }
    }
    // Siguiente fecha cuyo día de la semana coincide con el ritmo del pilar.
    function proximaFecha(pilar) {
        var dow = { herramienta: 1, obra: 3, proceso: 5 }[pilar], d = new Date(hoy);
        for (var i = 0; i < 21; i++) { var k = iso(d); if (d.getDay() === dow && !pubDe(k) && !D.calendario[k] && d >= hoy) return k; d.setDate(d.getDate() + 1); }
        return iso(hoy);
    }

    // ---- Resultados ----
    var num = function (n) { return n == null ? '–' : Number(n).toLocaleString('es-AR'); };
    function audienciaHtml(R) {
        var A = R.audiencia, H = D.horarios; if (!A || !A.horas) return '';
        var max = Math.max.apply(null, A.horas), barras = A.horas.map(function (v, i) { return '<div class="barra" title="' + i + ' h: ' + v + ' seguidores"><i style="height:' + Math.round(v / max * 100) + '%"></i><small>' + (i % 3 === 0 ? i : '') + '</small></div>'; }).join('');
        var pais = (A.paises || []).map(function (p) { return p.pais + ' ' + p.pct + ' %'; }).join(' · ');
        return '<div class="caja"><h3 class="gt">¿Cuándo están conectados tus seguidores?</h3><div class="barras">' + barras + '</div><p class="suave">Promedio de ' + A.dias + ' días según Instagram. Audiencia: ' + esc(pais) + '. La curva es casi plana entre las 7 y las 21: el horario pesa poco en tu cuenta. Ojo: Instagram no documenta en qué zona horaria vienen estas horas, así que usala solo para ver la forma, no para fijar un horario exacto.</p>' + (H ? '<p class="suave"><b>Horarios sugeridos en el calendario:</b> lunes ' + esc(H.herramienta.hora) + ', miércoles ' + esc(H.obra.hora) + ', viernes ' + esc(H.proceso.hora) + ' (' + esc(H.zona) + '). ' + esc(H.nota) + '</p>' : '') + '</div>';
    }
    // Panel semanal: semáforos contra metas, últimas semanas, formatos, qué hacer y enlace con medición. Cálculo en kpis.js (compartido con las pruebas).
    var ETQ_SEM = { bien: 'En meta', regular: 'Cerca', mal: 'Lejos', 'sin-datos': 'Sin datos' };
    function ddmm(iso) { return iso.slice(8, 10) + '/' + iso.slice(5, 7); }
    function panelKpis(R) {
        if (!window.KPIS) return '';
        var K = window.KPIS.calcular(R, { hoy: iso(hoy), metas: D.metas || undefined });
        if (!K) return '';
        var s = K.semaforos, v = function (x, suf) { return x == null ? '–' : x + (suf || ''); };
        var tarjeta = function (clave, titulo, suf) { var q = s[clave]; return '<div class="kpi ' + q.estado + '"><span>' + titulo + '</span><b>' + v(q.valor, suf) + '</b><small>Meta ' + q.meta + (suf || '') + ' · ' + ETQ_SEM[q.estado] + '</small></div>'; };
        var seg = K.seguidores, dSeg = seg.delta == null ? 'sin comparación todavía' : (seg.delta > 0 ? '+' : '') + seg.delta + ' desde ' + ddmm(seg.desde);
        var filas = K.semanas.slice().reverse().map(function (w) {
            return '<tr><td class="mono">' + ddmm(w.inicio) + '–' + ddmm(w.fin) + '</td><td>' + w.publicaciones + '</td><td>' + v(w.alcanceMedio) + '</td><td>' + v(w.pctSeguidores, ' %') + '</td><td>' + v(w.interaccionesPct, ' %') + '</td><td>' + v(w.guardCompPorPost) + '</td><td>' + (w.mejor ? esc((w.mejor.titulo || '').slice(0, 46)) : '–') + '</td></tr>';
        }).join('');
        var forms = K.formatos.length ? '<table class="tabla"><thead><tr><th>Formato (8 semanas)</th><th>Publicaciones</th><th>Alcance medio</th><th>Guard.+compart. por post</th></tr></thead><tbody>' + K.formatos.map(function (f) { return '<tr><td>' + esc(f.nombre) + (f.pocos ? ' <span class="suave">· pocos datos</span>' : '') + '</td><td>' + f.n + '</td><td>' + f.alcanceMedio + '</td><td>' + f.guardCompPorPost + '</td></tr>'; }).join('') + '</tbody></table>' : '';
        var enCurso = K.semanas[K.semanas.length - 1].inicio === s.semana;
        return '<h3 class="gt">Panel semanal · semana del ' + ddmm(s.semana) + (enCurso ? '' : ' <span class="suave" style="font-size:13px;font-weight:500">(la semana en curso todavía no tiene publicaciones)</span>') + '</h3>' +
            '<div class="kpi-sem">' + tarjeta('publicaciones', 'Publicaciones', '') + tarjeta('alcance', 'Alcance por publicación (% de seguidores)', ' %') + tarjeta('interacciones', 'Interacciones por cada 100 alcanzadas', ' %') + tarjeta('guardComp', 'Guardados + compartidos por publicación', '') + '</div>' +
            '<p class="suave">Seguidores: <b>' + num(seg.actual) + '</b> (' + dSeg + ') · seguís a ' + num(seg.siguiendo) + ' (' + v(seg.relacion) + ' a 1). Las metas son hipótesis de partida: se ajustan en <code>kit-marca/centro-config.json</code> → «metas».</p>' +
            '<table class="tabla"><thead><tr><th>Semana</th><th>Publ.</th><th>Alcance medio</th><th>% seguidores</th><th>Interacc. por 100</th><th>Guard.+compart.</th><th>Lo de más alcance</th></tr></thead><tbody>' + filas + '</tbody></table>' + forms +
            (K.recomendaciones.length ? '<div class="caja"><h4>Qué haría esta semana</h4><ul class="kpi-rec">' + K.recomendaciones.map(function (r) { return '<li><b>' + esc(r.tema) + '.</b> ' + esc(r.texto) + '</li>'; }).join('') + '</ul></div>' : '') +
            '<div class="caja"><h4>Enlace con medición</h4><p class="suave">Para saber qué publicación te trae visitas, usá un enlace distinto en cada una (parámetros de campaña). Copialo y pegalo en la bio, la historia o el comentario; después lo mirás en las estadísticas de tu sitio.</p>' +
            '<div class="enlace-med"><label>Dirección<input id="em-base" type="text" value="https://dady2210.github.io/atelier-modular/links.html"></label><label>Campaña<input id="em-camp" type="text" value="hub"></label><label>Dónde lo vas a poner<select id="em-medio"><option value="bio">Bio</option><option value="reel">Reel</option><option value="carrusel">Carrusel</option><option value="historia">Historia</option><option value="post">Post</option></select></label></div>' +
            '<p class="acc"><input id="em-url" type="text" readonly style="flex:1;min-width:240px"><button class="btn" id="em-copiar">Copiar enlace</button></p></div>';
    }
    function enlazarMedicion() {
        var base = $('#em-base'); if (!base || !window.KPIS) return;
        function act() { $('#em-url').value = window.KPIS.enlaceMedido($('#em-base').value, $('#em-camp').value, $('#em-medio').value) || 'Escribí una dirección que empiece con https://'; }
        ['#em-base', '#em-camp', '#em-medio'].forEach(function (q) { $(q).oninput = act; $(q).onchange = act; });
        $('#em-copiar').onclick = function () { act(); copiar($('#em-url').value); };
        act();
    }
    function dibujarResultados() {
        var c = $('#res'); if (!c) return;
        var R = D.resultados, btn = estadoSrv.local && EN_PC ? '<button class="btn" id="res-act">Actualizar desde Instagram</button>' : '<span class="suave mono">Para actualizar abrí el Centro con: node kit-marca/centro.js --servir</span>';
        if (!R) { c.innerHTML = '<div class="caja"><p>Todavía no hay datos guardados.</p><p class="acc">' + btn + '</p></div>'; }
        else {
            var seg = R.cuenta.seguidores || 1, ult = R.posts.slice(0, 8), con = R.posts.filter(function (p) { return p.alcance != null; });
            var med = con.length ? con.map(function (p) { return p.alcance; }).sort(function (a, b) { return a - b; })[Math.floor(con.length / 2)] : null;
            c.innerHTML = '<div class="caja"><p><b>@' + esc(R.cuenta.usuario) + '</b> · ' + num(R.cuenta.seguidores) + ' seguidores · ' + num(R.cuenta.publicaciones) + ' publicaciones · alcance mediano de las últimas ' + con.length + ': <b>' + num(med) + '</b> (' + (med ? Math.round(med / seg * 100) : 0) + ' % de los seguidores)</p>' +
                '<p class="suave mono">Actualizado ' + esc(String(R.actualizado).slice(0, 16).replace('T', ' ')) + '</p><p class="acc">' + btn + '</p></div>' +
                '<table class="tabla"><thead><tr><th>Fecha</th><th>Hora</th><th>Publicación</th><th>Alcance</th><th>% seg.</th><th>Vistas</th><th>Me gusta</th><th>Guardados</th><th>Compart.</th></tr></thead><tbody>' +
                ult.map(function (p) { return '<tr><td class="mono">' + esc(p.fecha) + '</td><td class="mono">' + esc(p.hora || '–') + '</td><td><a href="' + esc(p.permalink) + '" target="_blank" rel="noopener">' + esc(p.titulo || '(sin título)') + '</a></td><td>' + num(p.alcance) + '</td><td>' + (p.alcance ? Math.round(p.alcance / seg * 100) + ' %' : '–') + '</td><td>' + num(p.vistas) + '</td><td>' + num(p.likes) + '</td><td>' + num(p.guardados) + '</td><td>' + num(p.compartidos) + '</td></tr>'; }).join('') + '</tbody></table>' + audienciaHtml(R);
        }
        if (R) { c.insertAdjacentHTML('afterbegin', panelKpis(R)); enlazarMedicion(); }
        var b = $('#res-act'); if (b) b.onclick = function () {
            b.disabled = true; b.textContent = 'Consultando Instagram…';
            api('/api/resultados').then(function (r) {
                if (!r.ok) throw new Error(r.error);
                D.resultados = r.resultados; if (r.nuevosEnRegistro) avisar(r.nuevosEnRegistro + ' publicación(es) nueva(s) anotada(s) en el registro; regenerá el Centro para verlas en el calendario', 4500); else avisar('Datos actualizados');
                dibujarResultados();
            }).catch(function (e) { avisar(e.message, 4000); b.disabled = false; b.textContent = 'Actualizar desde Instagram'; });
        };
    }

    // ---- Nueva pieza ----
    var elegidas = [];
    /** Numera las imágenes elegidas (orden = placa) y avisa cuántas placas saldrán. */
    function marcarElegidas() {
        $$('#n-bib .th').forEach(function (b) {
            var i = elegidas.indexOf(b.dataset.img), viejo = $('.n', b); if (viejo) viejo.remove();
            b.classList.toggle('sel', i >= 0);
            if (i >= 0) { var n = document.createElement('span'); n.className = 'n'; n.textContent = i + 1; b.appendChild(n); }
        });
        var t = $('#n-cuenta'), p = $('#n-pla');
        if (!elegidas.length) t.textContent = 'Ninguna elegida: la pieza será solo de texto. Si elegís imágenes, la pieza es «visual primero».';
        else { var q = Math.min(parseInt(p.value, 10) || elegidas.length, elegidas.length); t.textContent = elegidas.length + ' elegida(s): la pieza tendrá ' + q + ' placa(s), una por imagen, en el orden numerado. Tocá otra vez para quitarla.'; }
    }
    function dibujarNueva() {
        var c = $('#nueva'); if (!c || c.dataset.listo) return; c.dataset.listo = '1';
        c.innerHTML = '<div class="caja"><h3>Cómo funciona</h3><ol class="pasos"><li><b>Escribí</b> un título y el texto de la publicación (una idea, párrafos o una lista).</li>' +
            '<li><b>Elegí</b> el pilar y cuántas placas querés. Si no elegís imágenes, el motor arma las placas solo con texto.</li>' +
            '<li><b>Opcional:</b> tocá imágenes de tu biblioteca. Quedan numeradas en el orden en que las tocás: una imagen por placa.</li>' +
            '<li><b>Crear pieza.</b> Tarda 1 o 2 minutos. Después aparece en <b>Piezas</b>, carpeta «nuevas-centro», y la podés agendar en el Calendario.</li></ol></div>' +
            '<div class="caja"><label>Título<input id="n-tit" type="text" maxlength="100" placeholder="Ej.: Cómo armo un lettering"></label>' +
            '<label>Texto <span class="suave" style="text-transform:none;letter-spacing:0">(mínimo 30 caracteres)</span><textarea id="n-txt" rows="7" placeholder="Pegá o escribí el contenido: una idea, varios párrafos o una lista."></textarea></label>' +
            '<div class="dos"><label>Pilar<select id="n-pil"><option value="proceso">Proceso (boceto → resultado)</option><option value="obra">Obra (lettering terminado)</option><option value="herramienta">Herramienta (Atelier)</option></select></label>' +
            '<label>Placas (1 a 10)<input id="n-pla" type="number" min="1" max="10" value="4"></label></div>' +
            '<label>Imágenes de tu biblioteca <span class="suave" style="text-transform:none;letter-spacing:0">(opcional)</span></label><p class="ayuda" id="n-cuenta">Ninguna elegida: la pieza será solo de texto. Si elegís imágenes, la pieza es «visual primero».</p><div class="tira" id="n-bib"><span class="suave">Cargando…</span></div>' +
            '<p class="acc"><button class="btn" id="n-crear">Crear pieza</button></p><p class="suave mono" id="n-est"></p></div>';
        $('#n-pla').oninput = marcarElegidas;
        api('/api/biblioteca').then(function (r) {
            var cont = $('#n-bib'); cont.innerHTML = '';
            (r.publicaciones || []).forEach(function (p) { (p.archivos || []).slice(0, 3).forEach(function (a) {
                var b = document.createElement('button'); b.className = 'th chico2'; b.title = p.titulo; b.dataset.img = a; cont.appendChild(b);
                fetch('/api/biblioteca/img?f=' + encodeURIComponent(a), { headers: { 'X-Centro-Token': TOKEN } }).then(function (x) { return x.blob(); }).then(function (bl) { b.innerHTML = '<img alt="" src="' + URL.createObjectURL(bl) + '">'; });
                b.onclick = function () { var i = elegidas.indexOf(a); if (i < 0) elegidas.push(a); else elegidas.splice(i, 1); marcarElegidas(); };
            }); });
        });
        $('#n-crear').onclick = function () {
            var btn = this, est = $('#n-est'); btn.disabled = true; est.textContent = 'Creando (1 a 2 minutos)…';
            api('/api/pieza', { titulo: $('#n-tit').value, texto: $('#n-txt').value, pilar: $('#n-pil').value, placas: parseInt($('#n-pla').value, 10), imagenes: elegidas }).then(function (r) {
                if (!r.ok) throw new Error(r.error);
                (function sondear() { api('/api/trabajo?id=' + r.trabajo).then(function (j) {
                    if (j.estado === 'trabajando') return setTimeout(sondear, 3000);
                    if (j.estado !== 'listo') throw new Error(j.error || 'falló');
                    est.textContent = 'Lista ✔ Recargá la página: aparece en Piezas, en la carpeta «nuevas-centro».'; btn.disabled = false;
                }).catch(function (e) { est.textContent = 'Error: ' + e.message; btn.disabled = false; }); })();
            }).catch(function (e) { est.textContent = 'Error: ' + e.message; btn.disabled = false; });
        };
    }

    // ---- Comunidad: rutina diaria, a quién comentar y quién ya te comenta ----
    var RUTINA = [
        ['resp', 'Responder los comentarios de tus últimas publicaciones'],
        ['coment', 'Dejar 5 comentarios con contenido en cuentas de la lista'],
        ['guardar', 'Guardar 3 publicaciones de colegas que te inspiren'],
        ['historia', 'Subir o responder una historia (boceto, avance o encuesta)'],
        ['mensajes', 'Contestar los mensajes directos pendientes']
    ];
    var com = { hashtags: [], cuentas: [] }, rutinaHoy = {}, EDITA = false;
    function claveRutina(f) { return 'kron_rutina_' + f; }
    function leerRutina(f) { try { return JSON.parse(localStorage.getItem(claveRutina(f)) || '{}'); } catch (e) { return {}; } }
    function guardarRutina(f, o) { try { localStorage.setItem(claveRutina(f), JSON.stringify(o)); } catch (e) { /* sin almacenamiento: la rutina funciona igual, pero no se recuerda */ } }
    function rachaRutina() {
        var n = 0, d = new Date(hoy);
        if (!todaRutina(leerRutina(iso(d)))) d.setDate(d.getDate() - 1); // hoy todavía puede estar en curso
        while (todaRutina(leerRutina(iso(d)))) { n++; d.setDate(d.getDate() - 1); }
        return n;
    }
    function todaRutina(o) { return RUTINA.every(function (r) { return o[r[0]]; }); }
    function guardarComunidad() {
        return api('/api/comunidad', { cuentas: com.cuentas, hashtags: com.hashtags }).then(function (r) { if (!r.ok) throw new Error(r.error); com = r.comunidad; });
    }
    function haceDias(f) { if (!f) return 'nunca'; var n = Math.round((new Date(iso(hoy) + 'T12:00:00') - new Date(f + 'T12:00:00')) / 864e5); return n <= 0 ? 'hoy' : n === 1 ? 'ayer' : 'hace ' + n + ' días'; }
    function dibujarComunidad() {
        var c = $('#comunidad'); if (!c) return;
        var hoyK = iso(hoy); rutinaHoy = leerRutina(hoyK);
        var hechas = RUTINA.filter(function (r) { return rutinaHoy[r[0]]; }).length, racha = rachaRutina();
        var orden = com.cuentas.slice().sort(function (a, b) { return (a.ultimo || '').localeCompare(b.ultimo || ''); }), toca = orden.slice(0, 5);
        function fila(x, conBoton) {
            return '<div class="fila"><div class="quien"><b>@' + esc(x.usuario) + '</b><small>' + esc(x.grupo) + (x.nota ? ' · ' + esc(x.nota) : '') + ' · último comentario: ' + haceDias(x.ultimo) + '</small></div>' +
                '<a class="btn sec" target="_blank" rel="noopener" href="https://www.instagram.com/' + encodeURIComponent(x.usuario) + '/">Abrir perfil ↗</a>' +
                (EDITA ? '<button class="btn" data-com-hecho="' + esc(x.usuario) + '">Ya comenté</button><button class="btn sec" data-com-quitar="' + esc(x.usuario) + '" aria-label="Quitar @' + esc(x.usuario) + '">✕</button>' : '') + '</div>';
        }
        c.innerHTML = '<div class="caja"><h3>Rutina de hoy · 15 minutos</h3>' +
            RUTINA.map(function (r) { return '<label class="rut' + (rutinaHoy[r[0]] ? ' hecho' : '') + '"><input type="checkbox" data-rut="' + r[0] + '"' + (rutinaHoy[r[0]] ? ' checked' : '') + '><span>' + esc(r[1]) + '</span></label>'; }).join('') +
            '<div class="prog" role="progressbar" aria-valuemin="0" aria-valuemax="' + RUTINA.length + '" aria-valuenow="' + hechas + '"><i style="width:' + Math.round(hechas / RUTINA.length * 100) + '%"></i></div>' +
            '<p class="ayuda">' + hechas + ' de ' + RUTINA.length + ' hechas hoy · racha: ' + racha + (racha === 1 ? ' día' : ' días') + ' seguidos con la rutina completa. Se guarda en este navegador.</p>' +
            '<p class="com">Un buen comentario nombra algo concreto de la pieza (el trazo, el contraste, una decisión), no «🔥🔥». Cinco así por día valen más que cincuenta genéricos.</p></div>' +
            '<div class="caja"><h3>A quién comentar hoy</h3>' +
            (toca.length ? '<p class="ayuda">Van primero las cuentas que hace más tiempo no comentás, así rotás y no repetís.</p>' + toca.map(function (x) { return fila(x); }).join('') : '<p class="suave">Todavía no cargaste cuentas. Sumá 15 o 20 de tu nicho: diseñadores y letristas de Argentina y Latinoamérica, estudios locales, colegas con tu mismo nivel y algunas más grandes. Podés encontrarlas en los hashtags de abajo y en quienes ya te comentan.</p>') + '</div>' +
            (EDITA ? '<div class="caja"><h3>Agregar una cuenta</h3><div class="nuevo"><label>Usuario<input type="text" id="com-u" maxlength="31" placeholder="usuario (sin @)"></label><label>Grupo<select id="com-g">' + ['diseñadores', 'lettering', 'local', 'marcas'].map(function (g) { return '<option>' + g + '</option>'; }).join('') + '</select></label><label>Por qué la seguís<input type="text" id="com-n" maxlength="120" placeholder="Ej.: calligraffiti, publica proceso"></label><button class="btn" id="com-add">Agregar</button></div></div>' : '') +
            (orden.length > 5 ? '<div class="caja"><h3>Todas tus cuentas (' + orden.length + ')</h3>' + orden.map(function (x) { return fila(x); }).join('') + '</div>' : '') +
            '<div class="caja"><h3>Dónde buscar gente nueva</h3><p class="ayuda">Abrí un hashtag, mirá las publicaciones más recientes y comentá las que te gusten. Anotá las cuentas que valgan la pena.</p><div class="tags">' +
            com.hashtags.map(function (h) { return '<a target="_blank" rel="noopener" href="https://www.instagram.com/explore/tags/' + encodeURIComponent(h) + '/">#' + esc(h) + '</a>'; }).join('') + '</div>' +
            (EDITA ? '<label>Agregar hashtag<input type="text" id="com-h" maxlength="40" placeholder="Ej.: letteringargentino"></label><p class="acc"><button class="btn sec" id="com-h-add">Agregar hashtag</button></p>' : '') + '</div>' +
            '<div class="caja"><h3>Quién ya te comenta</h3><p class="ayuda">Los comentarios de tus últimas publicaciones. Contestalos y, si te interesa, visitá su perfil.</p>' +
            (EDITA ? '<p class="acc"><button class="btn" id="com-cargar">Cargar comentarios recientes</button></p>' : '<p class="suave mono" style="font-size:12px">Disponible con el servidor local en la PC.</p>') + '<div id="com-lista"></div></div>';
        if (!c.dataset.on) {
            c.dataset.on = '1';
            c.addEventListener('change', function (e) {
                var r = e.target.closest('[data-rut]'); if (!r) return;
                var o = leerRutina(iso(hoy)); o[r.getAttribute('data-rut')] = r.checked; guardarRutina(iso(hoy), o); dibujarComunidad();
            });
            c.addEventListener('click', function (e) {
                var h = e.target.closest('[data-com-hecho]'), q = e.target.closest('[data-com-quitar]'), t = e.target.id;
                if (h) { com.cuentas.forEach(function (x) { if (x.usuario === h.getAttribute('data-com-hecho')) x.ultimo = iso(hoy); }); guardarComunidad().then(dibujarComunidad).catch(function (er) { avisar(er.message, 3500); }); }
                else if (q) { if (!confirm('¿Quitar a @' + q.getAttribute('data-com-quitar') + ' de la lista?')) return; com.cuentas = com.cuentas.filter(function (x) { return x.usuario !== q.getAttribute('data-com-quitar'); }); guardarComunidad().then(dibujarComunidad).catch(function (er) { avisar(er.message, 3500); }); }
                else if (t === 'com-add') {
                    var u = $('#com-u').value.trim().replace(/^@/, ''); if (!u) { avisar('Escribí el usuario'); return; }
                    com.cuentas.push({ usuario: u, grupo: $('#com-g').value, nota: $('#com-n').value, ultimo: '' });
                    guardarComunidad().then(function () { avisar('Cuenta agregada'); dibujarComunidad(); }).catch(function (er) { com.cuentas.pop(); avisar(er.message, 3500); });
                }
                else if (t === 'com-h-add') {
                    var tag = $('#com-h').value.trim().replace(/^#/, ''); if (!tag) return;
                    com.hashtags.push(tag); guardarComunidad().then(dibujarComunidad).catch(function (er) { com.hashtags.pop(); avisar(er.message, 3500); });
                }
                else if (t === 'com-cargar') {
                    var b = e.target; b.disabled = true; b.textContent = 'Cargando…';
                    api('/api/comentarios').then(function (r) {
                        if (!r.ok) throw new Error(r.error);
                        var l = $('#com-lista');
                        l.innerHTML = r.comentarios.length ? r.comentarios.map(function (m) {
                            var ya = com.cuentas.some(function (x) { return x.usuario.toLowerCase() === m.usuario.toLowerCase(); });
                            return '<div class="fila"><div class="quien"><b>@' + esc(m.usuario) + '</b><small>' + esc(m.texto) + '</small><small>en «' + esc(m.post) + '» · ' + esc(m.fecha.slice(0, 10)) + '</small></div>' +
                                (m.permalink ? '<a class="btn sec" target="_blank" rel="noopener" href="' + esc(m.permalink) + '">Responder ↗</a>' : '') +
                                '<a class="btn sec" target="_blank" rel="noopener" href="https://www.instagram.com/' + encodeURIComponent(m.usuario) + '/">Perfil ↗</a>' +
                                (ya ? '' : '<button class="btn" data-com-sumar="' + esc(m.usuario) + '">Sumar a mi lista</button>') + '</div>';
                        }).join('') : '<p class="suave">Todavía no hay comentarios en tus últimas publicaciones.</p>';
                    }).catch(function (er) { $('#com-lista').innerHTML = '<p class="suave" style="color:var(--naranja)">' + esc(er.message) + '</p>'; }).then(function () { b.disabled = false; b.textContent = 'Cargar comentarios recientes'; });
                }
                else { var s = e.target.closest('[data-com-sumar]'); if (s) {
                    com.cuentas.push({ usuario: s.getAttribute('data-com-sumar'), grupo: 'diseñadores', nota: 'Me comentó', ultimo: '' });
                    guardarComunidad().then(function () { s.remove(); avisar('Sumada a tu lista'); }).catch(function (er) { com.cuentas.pop(); avisar(er.message, 3500); });
                } }
            });
        }
    }

    // ---- Reels: portada y voz ----
    var grab = { mr: null, trozos: [], blob: null };
    function vozEstado(art, t) { var n = $('[data-voz-estado]', art); if (n) n.textContent = t; }
    function alternarGrabacion(btn) {
        var art = btn.closest('article'), mez = $('[data-mezclar]', art);
        if (grab.mr && grab.mr.state === 'recording') { grab.mr.stop(); return; }
        if (!navigator.mediaDevices) { avisar('Este navegador no permite grabar'); return; }
        navigator.mediaDevices.getUserMedia({ audio: true }).then(function (s) {
            grab.trozos = []; grab.mr = new MediaRecorder(s);
            grab.mr.ondataavailable = function (ev) { if (ev.data.size) grab.trozos.push(ev.data); };
            grab.mr.onstop = function () { s.getTracks().forEach(function (t) { t.stop(); }); grab.blob = new Blob(grab.trozos, { type: grab.mr.mimeType }); btn.textContent = '● Grabar de nuevo'; mez.disabled = false; vozEstado(art, 'Grabado (' + Math.round(grab.blob.size / 1024) + ' KB). Escuchala y mezclala.'); var a = $('audio', art) || document.createElement('audio'); a.controls = true; a.src = URL.createObjectURL(grab.blob); if (!a.parentNode) btn.parentNode.parentNode.appendChild(a); };
            grab.mr.start(); btn.textContent = '■ Parar'; vozEstado(art, 'Grabando… leé el texto de arriba al ritmo de los tiempos.');
        }).catch(function () { avisar('No pude usar el micrófono (permiso denegado)', 3500); });
    }
    function mezclarVoz(btn) {
        var art = btn.closest('article'), reel = btn.getAttribute('data-mezclar');
        var lector = new FileReader(); btn.disabled = true;
        lector.onload = function () {
            vozEstado(art, 'Grabando de nuevo el reel con tu voz (1 minuto aprox.)…');
            api('/api/voz', { reel: reel, audio: String(lector.result).slice(String(lector.result).lastIndexOf(',') + 1), t: 1 }).then(function (r) {
                if (!r.ok) throw new Error(r.error);
                (function sondear() { api('/api/trabajo?id=' + r.trabajo).then(function (j) {
                    if (j.estado === 'trabajando') return setTimeout(sondear, 3000);
                    if (j.estado === 'listo') { vozEstado(art, 'Listo ✔ La versión sin voz se guardó como ' + reel + '-sin-voz.mp4'); var v = $('video', art); v.src = v.src.split('?')[0] + '?r=' + Date.now(); btn.disabled = false; }
                    else throw new Error(j.error || 'falló');
                }).catch(function (e) { vozEstado(art, 'Error: ' + e.message); btn.disabled = false; }); })();
            }).catch(function (e) { vozEstado(art, 'Error: ' + e.message); btn.disabled = false; });
        };
        lector.readAsDataURL(grab.blob);
    }

    // ---- Eventos ----
    document.addEventListener('click', function (e) {
        var pt = e.target.closest('[data-portada]'); if (pt) {
            var pp = pt.getAttribute('data-portada').split('|');
            api('/api/portada', { reel: pp[0], n: parseInt(pp[1], 10) }).then(function (r) { if (!r.ok) throw new Error(r.error); $$('[data-portada]', pt.parentNode).forEach(function (x) { x.style.outline = ''; }); pt.style.outline = '3px solid var(--naranja)'; var vid = $('video', pt.closest('article')); if (vid) vid.poster = pt.querySelector('img').src; avisar('Portada elegida'); }).catch(function (er) { avisar(er.message, 3500); });
            return;
        }
        var gb = e.target.closest('[data-grabar]'); if (gb) { alternarGrabacion(gb); return; }
        var mz = e.target.closest('[data-mezclar]'); if (mz && !mz.disabled) { mezclarVoz(mz); return; }
        var c = e.target.closest('[data-copy]'); if (c) { copiar(c.getAttribute('data-copy')); return; }
        var a = e.target.closest('[data-atelier]'); if (a) { editarEnAtelier(a.getAttribute('data-atelier')); return; }
        var hy = e.target.closest('[data-hoy]'); if (hy) { var fh = hy.getAttribute('data-hoy'); mes = new Date(hoy.getFullYear(), hoy.getMonth(), 1); location.hash = '#calendario'; dibujarCalendario(); abrirDia(fh); return; }
        var ag = e.target.closest('[data-agendar]'); if (ag) {
            var pil = ag.getAttribute('data-agendar'), f = proximaFecha(pil); mes = new Date(f.slice(0, 4), parseInt(f.slice(5, 7), 10) - 1, 1);
            location.hash = '#calendario'; dibujarCalendario(); abrirDia(f); return;
        }
        var p = e.target.closest('[data-placas]'); if (p) { abrirVisor(JSON.parse(p.getAttribute('data-placas'))); return; }
        var dm = e.target.closest('[data-mes]'); if (dm) { var n = parseInt(dm.getAttribute('data-mes'), 10); mes = n === 0 ? new Date(hoy.getFullYear(), hoy.getMonth(), 1) : new Date(mes.getFullYear(), mes.getMonth() + n, 1); dibujarCalendario(); return; }
        var dd = e.target.closest('[data-dia]'); if (dd) { abrirDia(dd.getAttribute('data-dia')); return; }
        if (e.target.closest('#vista .x') || e.target.id === 'vista') $('#vista').classList.remove('on');
        if (e.target.id === 'dia-modal') e.target.classList.remove('on');
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { $('#vista').classList.remove('on'); $('#dia-modal').classList.remove('on'); } });

    ir(); dibujarCalendario(); dibujarHoy(); dibujarResultados();
    com = D.comunidad || com; dibujarComunidad();
    cargarEstado().then(function (e) {
        dibujarResultados();
        EDITA = !!(e.local && EN_PC); dibujarComunidad();
        if (e.local && EN_PC) { dibujarNueva(); var na = $('#nueva-aviso'); if (na) na.style.display = 'none'; }
        $$('[data-solo-pc]').forEach(function (n) { n.style.display = e.local && EN_PC ? '' : 'none'; });
        var s = $('#estado-srv'); if (s) s.textContent = !SERVIDO ? 'Vista de archivo: calendario y edición en Atelier desactivados. Abrilo con node kit-marca/centro.js --servir' : (e.local ? 'Edición activa (solo en esta PC) · Atelier ' + (e.atelier ? 'en marcha' : 'apagado: se inicia solo al editar') : 'Solo lectura (modo red)');
    });
})();
