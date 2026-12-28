// KPIs semanales de @kronstudio.ar a partir de resultados.json (datos de la API de Instagram). Un solo archivo para Node (pruebas) y para
// el navegador (el Centro lo incrusta). Sin dependencias; escrito en ES5 a propósito para que corra igual en los dos lados.
//   KPIS.calcular(resultados, { hoy: 'AAAA-MM-DD', metas, semanas: 4 }) → { semanas, seguidores, formatos, semaforos, mejor, recomendaciones, metas }
// Las METAS por defecto son hipótesis de partida, no verdades: se ajustan en kit-marca/centro-config.json → "metas".
(function (root) {
    var METAS = {
        publicacionesSemana: 3,   // el ritmo del plan: lunes, miércoles y viernes
        alcancePctSeguidores: 15, // alcance medio por publicación, en % de tus seguidores
        interaccionesPct: 3,      // interacciones por cada 100 cuentas alcanzadas
        guardCompPorPost: 3       // guardados + compartidos por publicación: la señal que más pesa en el algoritmo
    };
    var NOMBRE_FORMATO = { CAROUSEL_ALBUM: 'Carrusel', VIDEO: 'Reel / video', IMAGE: 'Imagen' };

    function aFecha(iso) { return new Date(iso + 'T12:00:00'); }
    function aISO(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
    function sumarDias(iso, n) { var d = aFecha(iso); d.setDate(d.getDate() + n); return aISO(d); }
    /** Lunes de la semana de una fecha (la semana va de lunes a domingo). */
    function lunesDe(iso) { var d = aFecha(iso), dow = (d.getDay() + 6) % 7; d.setDate(d.getDate() - dow); return aISO(d); }
    function suma(a, k) { var t = 0; for (var i = 0; i < a.length; i++) t += (a[i][k] || 0); return t; }
    function redondeo(n, d) { var f = Math.pow(10, d == null ? 1 : d); return Math.round(n * f) / f; }
    function guardComp(p) { return (p.guardados || 0) + (p.compartidos || 0); }

    function resumirSemana(inicio, posts, seguidores) {
        var n = posts.length, alc = suma(posts, 'alcance'), inter = suma(posts, 'interacciones');
        return {
            inicio: inicio, fin: sumarDias(inicio, 6), publicaciones: n,
            alcance: alc, alcanceMedio: n ? Math.round(alc / n) : null,
            pctSeguidores: n && seguidores ? redondeo(alc / n / seguidores * 100) : null,
            vistas: suma(posts, 'vistas'), interacciones: inter,
            interaccionesPct: alc ? redondeo(inter / alc * 100) : null,
            guardados: suma(posts, 'guardados'), compartidos: suma(posts, 'compartidos'),
            guardCompPorPost: n ? redondeo((suma(posts, 'guardados') + suma(posts, 'compartidos')) / n) : null,
            mejor: posts.slice().sort(function (a, b) { return (b.alcance || 0) - (a.alcance || 0); })[0] || null
        };
    }
    function estadoMeta(valor, meta) {
        if (valor == null) return 'sin-datos';
        if (valor >= meta) return 'bien';
        return valor >= meta * 0.6 ? 'regular' : 'mal';
    }

    function calcular(R, opciones) {
        var o = opciones || {}, metas = {}, k;
        for (k in METAS) metas[k] = (o.metas && o.metas[k] != null) ? o.metas[k] : METAS[k];
        if (!R || !R.posts) return null;
        var hoy = o.hoy || aISO(new Date()), nSem = o.semanas || 4, seg = R.cuenta && R.cuenta.seguidores || 0;
        var lunesActual = lunesDe(hoy), semanas = [];
        for (var i = 0; i < nSem; i++) {
            var ini = sumarDias(lunesActual, -7 * i), fin = sumarDias(ini, 6);
            semanas.push(resumirSemana(ini, R.posts.filter(function (p) { return p.fecha >= ini && p.fecha <= fin; }), seg));
        }
        semanas.reverse(); // de la más vieja a la actual
        // Seguidores: la foto de hoy contra la más cercana de hace ~7 días (o la más vieja que haya).
        var hist = (R.historial || []).slice().sort(function (a, b) { return a.fecha < b.fecha ? -1 : 1; }), previo = null;
        for (var h = 0; h < hist.length; h++) if (hist[h].fecha <= sumarDias(hoy, -7)) previo = hist[h];
        if (!previo && hist.length > 1) previo = hist[0];
        var ultimo = hist.length ? hist[hist.length - 1] : null;
        var seguidores = {
            actual: seg, siguiendo: R.cuenta && R.cuenta.siguiendo || 0,
            desde: previo && ultimo && previo.fecha !== ultimo.fecha ? previo.fecha : null,
            delta: previo && ultimo && previo.fecha !== ultimo.fecha ? ultimo.seguidores - previo.seguidores : null,
            relacion: seg ? redondeo((R.cuenta.siguiendo || 0) / seg, 1) : null
        };
        // Por formato: últimas 8 semanas, con el tamaño de la muestra para no sacar conclusiones de un solo post.
        var desde = sumarDias(lunesActual, -49), porTipo = {};
        R.posts.filter(function (p) { return p.fecha >= desde && p.alcance != null; }).forEach(function (p) { (porTipo[p.tipo] = porTipo[p.tipo] || []).push(p); });
        var formatos = Object.keys(porTipo).map(function (t) {
            var a = porTipo[t];
            return { tipo: t, nombre: NOMBRE_FORMATO[t] || t, n: a.length, alcanceMedio: Math.round(suma(a, 'alcance') / a.length), guardCompPorPost: redondeo((suma(a, 'guardados') + suma(a, 'compartidos')) / a.length), pocos: a.length < 3 };
        }).sort(function (a, b) { return b.alcanceMedio - a.alcanceMedio; });
        // Semáforos: la semana actual si ya tiene publicaciones; si no, la anterior.
        var ref = semanas[semanas.length - 1].publicaciones ? semanas[semanas.length - 1] : semanas[semanas.length - 2] || semanas[semanas.length - 1];
        var semaforos = {
            semana: ref.inicio,
            publicaciones: { valor: ref.publicaciones, meta: metas.publicacionesSemana, estado: estadoMeta(ref.publicaciones, metas.publicacionesSemana) },
            alcance: { valor: ref.pctSeguidores, meta: metas.alcancePctSeguidores, estado: estadoMeta(ref.pctSeguidores, metas.alcancePctSeguidores) },
            interacciones: { valor: ref.interaccionesPct, meta: metas.interaccionesPct, estado: estadoMeta(ref.interaccionesPct, metas.interaccionesPct) },
            guardComp: { valor: ref.guardCompPorPost, meta: metas.guardCompPorPost, estado: estadoMeta(ref.guardCompPorPost, metas.guardCompPorPost) }
        };
        var reciente = R.posts.filter(function (p) { return p.fecha >= sumarDias(lunesActual, -21); }).sort(function (a, b) { return (b.alcance || 0) - (a.alcance || 0); });
        var rec = [];
        if (ref.publicaciones === 0) rec.push({ tema: 'Constancia', texto: 'No hay publicaciones en la semana de referencia. La constancia es lo primero que mira el algoritmo: sostené el ritmo de lunes, miércoles y viernes antes de optimizar nada.' });
        else if (ref.publicaciones < metas.publicacionesSemana) rec.push({ tema: 'Constancia', texto: 'Publicaste ' + ref.publicaciones + ' de ' + metas.publicacionesSemana + ' en la semana. Con 5 h semanales, mejor adaptar una pieza buena a dos formatos que crear una nueva cada día.' });
        if (semaforos.guardComp.estado === 'mal' || semaforos.guardComp.estado === 'regular') rec.push({ tema: 'Guardados y compartidos', texto: 'Casi nadie guarda ni comparte (' + (ref.guardCompPorPost == null ? '–' : ref.guardCompPorPost) + ' por publicación, meta ' + metas.guardCompPorPost + '). Es la señal que más empuja el alcance. Hacé al menos un carrusel de «cómo hacer» por semana y cerralo con una frase que invite a guardarlo.' });
        if (semaforos.alcance.estado === 'mal' || semaforos.alcance.estado === 'regular') rec.push({ tema: 'Alcance', texto: 'Cada publicación llega al ' + (ref.pctSeguidores == null ? '–' : ref.pctSeguidores) + ' % de tus seguidores (meta ' + metas.alcancePctSeguidores + ' %). Probá un gancho en la primera placa o en los primeros 3 segundos del reel, y usá el reel como puerta de entrada a gente nueva.' });
        if (seguidores.relacion && seguidores.relacion > 2) rec.push({ tema: 'Calidad de la audiencia', texto: 'Seguís a ' + seguidores.siguiendo + ' cuentas y te siguen ' + seguidores.actual + ' (' + seguidores.relacion + ' a 1). Esa proporción diluye el alcance: ordená de a poco la lista de seguidos y priorizá seguidores que sí interactúan (diseñadores, estudiantes, locales de San Juan).' });
        var buenFormato = formatos.filter(function (f) { return !f.pocos; })[0];
        if (buenFormato) rec.push({ tema: 'Formato', texto: 'En las últimas 8 semanas «' + buenFormato.nombre + '» es el que más alcance medio da (' + buenFormato.alcanceMedio + ', sobre ' + buenFormato.n + ' publicaciones). Dale prioridad.' });
        else if (formatos.length) rec.push({ tema: 'Formato', texto: 'Todavía hay muy pocas publicaciones por formato (menos de 3) para decidir cuál rinde más. Sostené la mezcla de carrusel y reel unas semanas más antes de elegir.' });
        if (reciente[0]) rec.push({ tema: 'Lo que mejor funcionó', texto: '«' + (reciente[0].titulo || 'sin título') + '» (' + reciente[0].fecha + ') fue lo de mayor alcance en 3 semanas: ' + reciente[0].alcance + '. Repetí su fórmula antes de inventar otra.' });
        return { hoy: hoy, semanas: semanas, seguidores: seguidores, formatos: formatos, semaforos: semaforos, mejor: reciente[0] || null, recomendaciones: rec, metas: metas };
    }

    /** Enlace con parámetros de campaña (UTM) para saber de dónde llega cada visita. */
    function enlaceMedido(base, campana, medio) {
        var limpio = function (s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9_-]+/g, '_').replace(/^_+|_+$/g, ''); };
        var u = String(base || '').trim(); if (!/^https?:[/][/]/.test(u)) return '';
        var q = 'utm_source=instagram&utm_medium=' + (limpio(medio) || 'bio') + '&utm_campaign=' + (limpio(campana) || 'kron');
        return u + (u.indexOf('?') >= 0 ? '&' : '?') + q;
    }

    var API = { calcular: calcular, enlaceMedido: enlaceMedido, lunesDe: lunesDe, METAS: METAS };
    if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.KPIS = API;
})(typeof window !== 'undefined' ? window : this);
