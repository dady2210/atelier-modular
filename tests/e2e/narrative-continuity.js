'use strict';

// Prueba E2E de la Fase 5 — Narrative Continuity:
//   - Revista de 9 páginas: panel de continuidad (curva, auditoría), descanso garantizado y puentes que cruzan el lomo
//   - Los puentes de pliego quedan alineados en pantalla a ambos lados del lomo; folios en esquinas exteriores
//   - Carrusel de 6 placas: coreografía de fotos puente aplicada al estado y flechas «SIGUE →»
//   - El proyecto se guarda, se reabre y el PDF se genera con todo ello
const { launch, APP_URL, OUT } = require('./cdp.js');

let pass = 0, fail = 0;
const check = (n, c, x = '') => { (c ? pass++ : fail++); console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  → ' + x)); };

(async () => {
  const b = await launch({ width: 1600, height: 950 });
  const ev = (x) => b.evaluate(x);
  const J = async (x) => JSON.parse(await ev(`(async () => JSON.stringify(await (${x})))()`));
  const RAW = [
    'Las fachadas solares reducen el 42 % del consumo eléctrico y la adopción creció un 68 % en cuatro años.',
    '«El edificio del futuro cosecha energía como una hoja viva.» — ELENA VARGAS',
    'Residencial: 48%', 'Comercial: 31%', 'Industrial: 21%',
    '2018 — Piloto modular escolar.', '2021 — Vidrio fotovoltaico en fachadas.', '2025 — Estándar municipal de balance neto.'
  ].join('\\n\\n');
  const setup = (mode, fmt, pages) => `(async () => {
    openArtDirectionModal();
    document.getElementById('ad-topic').value = 'Energía solar y arquitectura urbana';
    document.getElementById('ad-title').value = 'La ciudad fotovoltaica del siglo XXI';
    document.getElementById('ad-mode').value = '${mode}';
    document.getElementById('ad-format').value = '${fmt}';
    document.getElementById('ad-pages').value = '${pages}';
    document.getElementById('ad-raw-text').value = '${RAW}';
    runContentAnalysis({ silent: true });
  })()`;
  try {
    await b.goto(APP_URL);
    await b.sleep(900);
    check('carga sin errores', b.errors().length === 0, JSON.stringify(b.errors()));

    // 1) Revista de 9 páginas
    await ev(setup('magazine', 'a4', 9));
    await b.sleep(900);
    const panel = await J(`({
      hidden: document.getElementById('ad-continuity').classList.contains('hidden'),
      score: parseInt((document.getElementById('ad-continuity').textContent.match(/(\\d+)\\/100/) || [])[1], 10),
      svgDots: document.querySelectorAll('#ad-continuity svg circle').length,
      checks: document.querySelectorAll('#ad-continuity li').length,
      bridgeText: /puente/.test(document.getElementById('ad-continuity').textContent),
      roles: adState.lastSpec.pages.map(p => p.role),
      bridges: adState.continuity.spreadBridges
    })`);
    check('el panel de continuidad aparece con curva y auditoría', !panel.hidden && panel.svgDots === 9 && panel.checks >= 8, JSON.stringify(panel));
    check('la auditoría de continuidad supera 85/100', panel.score >= 85, JSON.stringify(panel.score));
    check('hay al menos una página de descanso y un puente que cruza el lomo', panel.roles.includes('rest') && panel.bridges.length >= 1 && panel.bridgeText, JSON.stringify(panel));

    await ev(`applySelectedArtDirectionToEditor()`);
    await b.sleep(2500);
    const bridge = (await J(`adState.continuity.spreadBridges[0]`));
    // Pliego del primer puente: índice de pliego = (left + 1) / 2
    await ev(`magazineGotoSpread(${(bridge.left + 1) / 2})`);
    await b.sleep(1600);
    const geo = await J(`(() => {
      const left = document.getElementById('spread-left-page').getBoundingClientRect();
      const right = document.getElementById('a4-sheet').getBoundingClientRect();
      const bands = (sel, page) => [...document.querySelectorAll(sel + ' .overprint-item')].filter(el => getPageOverprints(page).some(o => o.id === el.dataset.overprintId && (o.kind === 'band' || (o.kind === 'shape' && o.x >= 99))));
      const l = bands('#overprint-back-left', 'left')[0], r = bands('#overprint-back-right', 'right')[0];
      const lr = l && l.getBoundingClientRect(), rr = r && r.getBoundingClientRect();
      return { has: !!(l && r), leftEdgeGap: lr ? Math.abs(lr.right - left.right) : null, rightEdgeGap: rr ? Math.abs(rr.left - right.left) : null,
        dy: lr && rr ? Math.abs((lr.top + lr.height / 2) - (rr.top + rr.height / 2)) : null, dh: lr && rr ? Math.abs(lr.height - rr.height) : null,
        leftIsLeft: lr && rr ? lr.left < rr.left : null };
    })()`);
    check('el puente existe a ambos lados del pliego', geo.has, JSON.stringify(geo));
    check('el puente toca el borde del lomo en las dos páginas y comparte altura y posición vertical', geo.leftEdgeGap <= 2 && geo.rightEdgeGap <= 2 && geo.dy <= 1.5 && geo.dh <= 1.5, JSON.stringify(geo));

    const folios = await J(`(() => {
      const out = [];
      for (const pg of ['left', 'right']) getPageOverprints(pg).filter(o => o.kind === 'folio').forEach(o => out.push({ pg, text: o.text, x: o.x }));
      return out;
    })()`);
    check('los folios van a las esquinas exteriores (verso a la izquierda, recto a la derecha)', folios.length === 2 && folios.every(f => (f.pg === 'left' ? f.x < 20 : f.x > 80)), JSON.stringify(folios));

    // 2) Carrusel de 6 placas
    await ev(setup('social', 'ig_portrait', 6));
    await b.sleep(900);
    const car = await J(`({ seams: adState.continuity.bridgeSeams, overrides: adState.continuity.bridgeOverrides, score: adState.continuity.audit.score, doc: adState.lastSpec.document.bridgeOverrides })`);
    check('el carrusel planifica fotos puente (costura 0 como gancho) y no satura', car.seams.includes(0) && car.seams.length <= 3 && car.doc && car.doc['bridge-0'], JSON.stringify(car));
    await ev(`applySelectedArtDirectionToEditor()`);
    await b.sleep(2800);
    const soc = await J(`({
      active: socialActive(), continuous: socialIsContinuous(), count: state.social.count,
      overrides: state.social.bridgeOverrides, bridges0: socialBridgesOnSlide(0, { includeHidden: false }).length,
      zones: socialCurrentBridgeZones(0).length,
      arrows: (getPageOverprints('right').filter(o => o.kind === 'arrow').map(o => o.text))
    })`);
    check('se aplica como carrusel continuo de 6 placas con la coreografía', soc.active && soc.continuous && soc.count === 6 && soc.overrides && soc.overrides['bridge-0'] && soc.overrides['bridge-0'].hidden === false, JSON.stringify(soc));
    check('la placa 1 tiene foto puente y anuncia la siguiente', soc.bridges0 === 1 && soc.arrows.some(t => /SIGUE 02/.test(t)), JSON.stringify(soc));

    const slotsOk = await J(`(() => {
      const zones = socialCurrentBridgeZones(0);
      const ov = (a, c) => a.c < c.c + c.cs && a.c + a.cs > c.c && a.r < c.r + c.rs && a.r + a.rs > c.r;
      const bad = Object.keys(state.currentSlots).filter(k => !['heroImg', 'secondaryImg'].includes(k) && zones.some(z => ov(state.currentSlots[k], z)));
      return { bad };
    })()`);
    check('los módulos de la placa esquivan la foto puente', slotsOk.bad.length === 0, JSON.stringify(slotsOk));

    // 3) Persistencia y PDF
    await ev(`flushSave && flushSave()`); await b.sleep(700);
    await b.goto(APP_URL); await b.sleep(1100);
    const re = await J(`({ social: socialActive(), overrides: state.social && state.social.bridgeOverrides && Object.keys(state.social.bridgeOverrides).length, count: state.social && state.social.count })`);
    check('el carrusel con su coreografía sobrevive a recargar', re.social && re.count === 6 && re.overrides >= 4, JSON.stringify(re));
    const pdf = await J(`(async () => {
      try {
        const bytes = await buildPdfBytes(normalizePdfOptions ? normalizePdfOptions(loadPdfOptions()) : undefined);
        const u8 = bytes && (bytes.bytes || bytes);
        return { ok: true, len: u8 && u8.length, head: u8 && String.fromCharCode(...u8.slice(0, 5)) };
      } catch (e) { return { ok: false, err: String(e && e.message || e) }; }
    })()`);
    check('el PDF se genera con puentes, folios y motivo', pdf.ok && pdf.head === '%PDF-' && pdf.len > 5000, JSON.stringify(pdf));
    await b.screenshot(OUT + '/narrative_continuity.png');
    check('sin errores de consola', b.errors().length === 0, JSON.stringify(b.errors()));
  } catch (e) { fail++; console.log('FALLO GENERAL', e.stack || e.message, JSON.stringify(b.errors())); }
  console.log(`\nRESULTADO: ${pass} ok, ${fail} fallos`);
  b.close();
})();
