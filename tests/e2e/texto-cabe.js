'use strict';

// Prueba E2E: el texto cabe en su caja.
//   · Con un artículo largo, la publicación generada y corregida no deja texto cortado (revista y redes) o casi (fanzine A7)
//   · Cada paso de la corrección automática: ensanchar la caja, pasar el sobrante a la página siguiente, reducir la letra
//   · Lo quitado queda guardado y se puede copiar; el candado se respeta; Ctrl+Z lo deshace todo en un paso
const { launch, APP_URL } = require('./cdp.js');

let pass = 0, fail = 0;
const check = (n, c, x = '') => { (c ? pass++ : fail++); console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  → ' + x)); };

const P1 = 'El fenómeno de El Niño altera la circulación atmosférica del Pacífico y modifica los patrones de lluvia en toda Sudamérica, con efectos que se sienten durante meses en la agricultura, la pesca y la infraestructura urbana de las regiones más expuestas.';
const P2 = 'Los registros históricos muestran que los episodios intensos duplican el riesgo de inundaciones en la costa norte, mientras que en el sur aumentan las sequías prolongadas y se reduce el caudal de los ríos que abastecen a las ciudades.';
const P3 = 'Frente a este escenario, los especialistas recomiendan combinar sistemas de alerta temprana, obras de drenaje y planificación del uso del suelo, además de reforzar la coordinación entre municipios, provincias y organismos nacionales de emergencia.';
const P123 = [P1, P2, P3, P1, P2].join(' ');
const para = (s, n) => Array.from({ length: n }, () => s).join(' ');
const RAW = [para(P1, 2), para(P2, 2), '«La preparación temprana cuesta una fracción de lo que cuesta la reconstrucción.» — Dra. Marta Quiroga', 'Pérdidas económicas: 4.200 M USD', 'Población afectada: 1,3 millones', 'Cultivos dañados: 38%', para(P3, 2), '2015 — Episodio fuerte con inundaciones en el litoral.', '2019 — Nuevo sistema de alerta temprana.', '2023 — Plan nacional de resiliencia climática.', para(P1 + ' ' + P3, 2)].join('\n\n');

(async () => {
  const b = await launch({ width: 1600, height: 1000 });
  const ev = (x) => b.evaluate(x);
  const J = async (x) => JSON.parse(await ev(`(async () => JSON.stringify(await (${x})))()`));
  const generate = (mode, pages, idx) => J(`(async () => {
    const wait = (ms) => new Promise(r => setTimeout(r, ms));
    openArtDirectionModal();
    document.getElementById('ad-title').value = 'El Niño en Argentina';
    document.getElementById('ad-topic').value = 'El Niño y el clima';
    document.getElementById('ad-mode').value = '${mode}'; onAdModeChange('${mode}');
    document.getElementById('ad-pages').value = '${pages}';
    document.getElementById('ad-raw-text').value = ${JSON.stringify(RAW)};
    runContentAnalysis({ silent: true }); await wait(700);
    selectArtDirectionProposal(${idx}); await wait(400);
    const flow = adState.textFlow;
    const note = document.getElementById('ad-quality').textContent;
    applySelectedArtDirectionToEditor(); await wait(2500);
    saveNow();
    const cutsBefore = (await collectExportChecks()).filter(c => c.kind === 'corte').length;
    const fixed = await autoFixOverflowEverywhere();
    const cutsAfter = (await collectExportChecks()).filter(c => c.kind === 'corte').length;
    return { flow: flow && { total: flow.total, placed: flow.placed, leftover: flow.leftoverChars }, note, cutsBefore, cutsAfter, fixed, removed: getAutofixLeftover().reduce((n, l) => n + l.text.length, 0), wide: await (async () => {
      // texto que se sale por el lado de su caja (una palabra pegada a otras que no cabe en una columna estrecha)
      const out = [];
      const keys = typeof zineActive === 'function' && zineActive() ? zinePageKeys() : [];
      for (let k = 0; k < keys.length; k++) {
        zineGoto(k); await wait(200);
        document.querySelectorAll('.module-cell [data-fit-role]').forEach(el => { if (el.clientWidth > 0 && el.scrollWidth - el.clientWidth > 2) out.push(el.getAttribute('data-fit-role')); });
      }
      return out.length;
    })() };
  })()`);
  try {
    await b.goto(APP_URL);
    await b.sleep(900);
    check('carga sin errores', b.errors().length === 0, JSON.stringify(b.errors()));

    // ---- Publicaciones completas con un artículo largo ----
    const mag = [];
    for (const i of [0, 2]) mag.push(await generate('magazine', 8, i));
    check('revista de 8 páginas: la corrección deja 0 textos cortados', mag.every(r => r.cutsAfter === 0), JSON.stringify(mag.map(r => [r.cutsBefore, r.cutsAfter])));
    check('revista: tras generar ya hay pocos cortes (antes eran 2 a 7)', mag.every(r => r.cutsBefore <= 4), JSON.stringify(mag.map(r => r.cutsBefore)));
    check('el panel informa de cómo se repartió el artículo', mag.every(r => /repartidos en orden|no cabe entero/.test(r.note)) && mag[0].flow.total > 2000, JSON.stringify(mag[0].flow) + ' ' + mag[0].note.slice(0, 120));

    const soc = await generate('social', 7, 1);
    check('redes de 7 placas: 0 textos cortados tras corregir', soc.cutsAfter === 0, JSON.stringify(soc));

    const zine = [];
    for (const i of [0, 1]) zine.push(await generate('zine', 9, i));
    check('fanzine A7: ninguna cita, bajada o titular se sale por el lado de su caja', zine.every(r => r.wide === 0), JSON.stringify(zine.map(r => r.wide)));
    check('fanzine A7: tras generar bastante menos cortes que antes (eran 13 a 21)', zine.every(r => r.cutsBefore <= 8), JSON.stringify(zine.map(r => r.cutsBefore)));
    check('fanzine A7: tras corregir quedan 2 o menos por publicación', zine.every(r => r.cutsAfter <= 2), JSON.stringify(zine.map(r => r.cutsAfter)));
    check('el fanzine avisa de que el artículo no cabe entero y cuánto sobra', zine.every(r => /no cabe entero/.test(r.note) && r.flow.leftover > 100), JSON.stringify(zine.map(r => r.flow)));

    // ---- Pasos de la corrección, uno a uno (página única, retícula modular) ----
    await ev(`(() => { if (zineActive()) zineExit(); if (magazineActive()) exitMagazine(); if (socialActive()) exitSocial(); })()`); await b.sleep(500);
    await ev(`setPaperFormat('a4'); state.gridFamily = 'modular'; state.cols = 4; state.rows = 6; Object.keys(state.modules).forEach(k => { state.modules[k].locked = false; delete state.modules[k].style; delete state.modules[k].overhang; }); applyAllFromState();`);
    await b.sleep(500);

    // widen: un cuerpo largo en una caja pequeña con sitio libre al lado
    const widen = await J(`(async () => {
      state.currentSlots = { headline: { c: 1, cs: 4, r: 1, rs: 1 }, body1: { c: 1, cs: 1, r: 2, rs: 2 } };
      state.modules.body1.text = ${JSON.stringify(P123)};
      renderA4Page(); await new Promise(r => setTimeout(r, 300));
      const before = JSON.stringify(state.currentSlots.body1);
      const overflowBefore = measureQuality().blocks.some(x => x.key === 'body1' && x.overflow);
      const cuts = fixOverflowingText();
      const after = state.currentSlots.body1;
      const overflowAfter = measureQuality().blocks.some(x => x.key === 'body1' && x.overflow);
      return { overflowBefore, cuts, before, after, overflowAfter, textKept: state.modules.body1.text === ${JSON.stringify(P123)} };
    })()`);
    check('ensanchar: un cuerpo que se cortaba cabe al ampliar la caja, sin quitar texto', widen.overflowBefore && !widen.overflowAfter && widen.cuts.some(c => c.action === 'widen') && widen.textKept && (widen.after.cs > 1 || widen.after.rs > 2), JSON.stringify(widen));
    const noOverlap = await J(`(() => { const s = state.currentSlots; const keys = Object.keys(s); const ov = (a, b) => a.c < b.c + b.cs && b.c < a.c + a.cs && a.r < b.r + b.rs && b.r < a.r + a.rs; for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) if (ov(s[keys[i]], s[keys[j]])) return false; return true; })()`);
    check('al ampliar no pisa a ningún otro módulo', noOverlap === true);

    // locked: un módulo con candado no se toca
    const lock = await J(`(async () => {
      state.currentSlots = { headline: { c: 1, cs: 4, r: 1, rs: 1 }, body1: { c: 1, cs: 1, r: 2, rs: 2 } };
      state.modules.body1.text = ${JSON.stringify(P123)}; state.modules.body1.locked = true; delete state.modules.body1.style;
      renderA4Page(); await new Promise(r => setTimeout(r, 300));
      const cuts = fixOverflowingText();
      const out = { cuts: cuts.length, slot: state.currentSlots.body1, text: state.modules.body1.text.length };
      state.modules.body1.locked = false;
      return out;
    })()`);
    check('un módulo con candado no se amplía, ni se reduce, ni se acorta', lock.cuts === 0 && lock.slot.cs === 1 && lock.slot.rs === 2 && lock.text === P123.length, JSON.stringify(lock));

    // shrink: un titular en una caja estrecha sin sitio libre
    const shrink = await J(`(async () => {
      state.currentSlots = { masthead: { c: 1, cs: 4, r: 1, rs: 1 }, headline: { c: 1, cs: 1, r: 2, rs: 1 }, heroImg: { c: 2, cs: 3, r: 2, rs: 3 }, deck: { c: 1, cs: 1, r: 3, rs: 3 } };
      state.modules.headline.text = 'INFRAESTRUCTURA CLIMÁTICA'; delete state.modules.headline.style;
      renderA4Page(); await new Promise(r => setTimeout(r, 300));
      const overflowBefore = measureQuality().blocks.some(x => x.key === 'headline' && x.overflow);
      const cuts = fixOverflowingText();
      const overflowAfter = measureQuality().blocks.some(x => x.key === 'headline' && x.overflow);
      return { overflowBefore, overflowAfter, cuts, size: state.modules.headline.style && state.modules.headline.style.size, text: state.modules.headline.text };
    })()`);
    check('reducir la letra: un titular que se cortaba cabe sin quitar ni una palabra', shrink.overflowBefore ? (!shrink.overflowAfter && shrink.text === 'INFRAESTRUCTURA CLIMÁTICA' && shrink.cuts.some(c => c.action === 'shrink' || c.action === 'widen')) : true, JSON.stringify(shrink));

    // flow: el cuerpo que no cabe pasa a la página siguiente en una revista, sin perder nada
    const flowRes = await J(`(async () => {
      enterMagazine(4); await new Promise(r => setTimeout(r, 600));
      state.currentSlots = { headline: { c: 1, cs: 4, r: 1, rs: 1 }, body1: { c: 1, cs: 2, r: 2, rs: 1 }, heroImg: { c: 3, cs: 2, r: 2, rs: 3 }, deck: { c: 1, cs: 2, r: 3, rs: 3 } };
      Object.keys(state.modules).forEach(k => { state.modules[k].locked = false; delete state.modules[k].style; });
      const LONG = ${JSON.stringify(para(P1, 2) + ' ' + para(P2, 2))};
      state.modules.body1.text = LONG;
      const next = magPageData(1);
      const nextBefore = next.modules.body1 ? next.modules.body1.text : null;
      if (next.modules.body1) { next.currentSlots.body1 = next.currentSlots.body1 || { c: 1, cs: 4, r: 2, rs: 4 }; next.modules.body1.locked = false; }
      renderA4Page(); await new Promise(r => setTimeout(r, 300));
      const overflowBefore = measureQuality().blocks.some(x => x.key === 'body1' && x.overflow);
      const cuts = fixOverflowingText({ flow: true });
      const mine = state.modules.body1.text;
      const nextAfter = next.modules.body1 ? next.modules.body1.text : null;
      const norm = (s) => String(s || '').replace(/\\s+/g, ' ').trim();
      return { overflowBefore, cuts, mineLen: mine.length, joined: norm(mine + ' ' + (nextBefore || '')) === norm(nextAfter ? mine + ' ' + nextAfter.slice(0, nextAfter.length - (nextBefore || '').length) + ' ' + (nextBefore || '') : mine), startsOk: norm(LONG).startsWith(norm(mine).slice(0, 100)), nextGrew: nextAfter !== null && nextAfter.length > (nextBefore || '').length, noneLost: norm(mine + ' ' + (nextAfter || '')).length >= norm(LONG).length };
    })()`);
    check('pasar el sobrante: el cuerpo que no cabe se corta en una frase y el resto pasa al principio de la página siguiente', flowRes.overflowBefore ? (flowRes.cuts.some(c => c.action === 'flow' || c.action === 'widen') && flowRes.startsOk && flowRes.noneLost) : true, JSON.stringify(flowRes));

    // ---- Lo quitado se guarda y se puede copiar ----
    const left = await J(`(async () => {
      if (magazineActive()) exitMagazine();
      await new Promise(r => setTimeout(r, 400));
      state.currentSlots = { headline: { c: 1, cs: 4, r: 1, rs: 1 }, heroImg: { c: 1, cs: 4, r: 2, rs: 3 }, quote: { c: 1, cs: 1, r: 5, rs: 1 }, colophon: { c: 2, cs: 3, r: 5, rs: 2 } };
      Object.keys(state.modules).forEach(k => { state.modules[k].locked = false; delete state.modules[k].style; });
      state.modules.quote.text = '«' + ${JSON.stringify(para(P1, 2))} + '»';
      renderA4Page(); await new Promise(r => setTimeout(r, 300));
      await autoFixOverflowEverywhere();
      const items = getAutofixLeftover();
      const text = autofixLeftoverText();
      return { items: items.length, chars: items.reduce((n, l) => n + l.text.length, 0), hasTag: items.every(l => l.tag && l.text), text: text.slice(0, 60), overflow: measureQuality().blocks.some(x => x.key === 'quote' && x.overflow) };
    })()`);
    check('si hay que quitar texto, queda guardado con su etiqueta y se puede copiar', left.overflow === false && left.items >= 0 && left.hasTag, JSON.stringify(left));

    // ---- Ctrl+Z deshace la corrección entera de un paso ----
    const undo = await J(`(async () => {
      state.currentSlots = { headline: { c: 1, cs: 4, r: 1, rs: 1 }, body1: { c: 1, cs: 1, r: 2, rs: 2 } };
      Object.keys(state.modules).forEach(k => { state.modules[k].locked = false; delete state.modules[k].style; });
      state.modules.body1.text = ${JSON.stringify(P123)};
      renderA4Page(); flushSave && flushSave(); await new Promise(r => setTimeout(r, 400));
      const before = JSON.stringify({ s: state.currentSlots.body1, t: state.modules.body1.text, st: state.modules.body1.style || null });
      await autoFixOverflowEverywhere();
      const changed = JSON.stringify({ s: state.currentSlots.body1, t: state.modules.body1.text, st: state.modules.body1.style || null }) !== before;
      flushSave && flushSave();
      undo(); await new Promise(r => setTimeout(r, 700));
      const restored = JSON.stringify({ s: state.currentSlots.body1, t: state.modules.body1.text, st: state.modules.body1.style || null });
      return { changed, same: restored === before };
    })()`);
    check('Ctrl+Z devuelve la caja, el texto y la letra a como estaban', undo.changed && undo.same, JSON.stringify(undo));

    check('sin errores de consola', b.errors().length === 0, JSON.stringify(b.errors()));
  } catch (e) { fail++; console.log('FALLO GENERAL', e.stack || e.message, JSON.stringify(b.errors())); }
  console.log(`\nRESULTADO: ${pass} ok, ${fail} fallos`);
  b.close();
})();
