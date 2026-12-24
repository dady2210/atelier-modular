'use strict';

// Prueba E2E visual: las fotos SE VEN en pantalla (no solo "están en el DOM").
//   Captura la página como la ve el usuario y mide, por cada marco de foto, la luminosidad y el contraste de sus píxeles
//   frente a los de la foto original. Detecta capas que la tapan (Riso sobre papel negro, texturas, filtros) y lo repite
//   tras unos segundos, porque las capas asíncronas llegan después del primer pintado.
const { launch, APP_URL } = require('./cdp.js');

let pass = 0, fail = 0;
const check = (n, c, x = '') => { (c ? pass++ : fail++); console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  → ' + x)); };

(async () => {
  const b = await launch({ width: 1600, height: 1000 });
  const ev = (x) => b.evaluate(x);
  const J = async (x) => JSON.parse(await ev(`(async () => JSON.stringify(await (${x})))()`));

  // Captura real y lectura de sus píxeles dentro de cada marco de foto visible.
  const measure = async () => {
    const shot = await b.send('Page.captureScreenshot', { format: 'png' });
    return J(`(async () => {
      const img = new Image();
      img.src = 'data:image/png;base64,${shot.data}';
      await img.decode();
      const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
      const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(img, 0, 0);
      const stats = (data) => { let s = 0, s2 = 0, n = data.length / 4; for (let i = 0; i < data.length; i += 4) { const l = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]; s += l; s2 += l * l; } const m = s / n; return { mean: m, sd: Math.sqrt(Math.max(0, s2 / n - m * m)) }; };
      const out = [];
      document.querySelectorAll('.img-frame').forEach(fr => {
        const el = fr.querySelector('img:not(.riso-sim-overlay)'); if (!el || !el.naturalWidth) return;
        const r = fr.getBoundingClientRect();
        const x0 = Math.max(0, Math.ceil(r.left + 2)), y0 = Math.max(0, Math.ceil(r.top + 2));
        const x1 = Math.min(cv.width, Math.floor(r.right - 2)), y1 = Math.min(cv.height, Math.floor(r.bottom - 2));
        if (x1 - x0 < 24 || y1 - y0 < 24 || (x1 - x0) * (y1 - y0) < 0.6 * r.width * r.height) return; // recortado por la pantalla: no se mide
        const scr = stats(cx.getImageData(x0, y0, x1 - x0, y1 - y0).data);
        const sc = document.createElement('canvas'); sc.width = 32; sc.height = 32;
        const sx = sc.getContext('2d', { willReadFrequently: true }); sx.drawImage(el, 0, 0, 32, 32);
        const src = stats(sx.getImageData(0, 0, 32, 32).data);
        out.push({ screen: scr, src, w: Math.round(r.width), h: Math.round(r.height) });
      });
      return out;
    })()`);
  };
  // Una foto se ve si lo que hay en pantalla no es mucho más oscuro que la original ni queda plano.
  const visible = (m) => m.screen.mean >= Math.min(35, 0.55 * m.src.mean) && (m.screen.sd >= 6 || m.src.sd < 8);
  const describe = (ms) => JSON.stringify(ms.map(m => [Math.round(m.src.mean), Math.round(m.screen.mean), Math.round(m.screen.sd)]));

  const scenario = async (name, setup, { minPhotos = 1 } = {}) => {
    await ev(setup);
    await b.sleep(400);
    const early = await measure();
    await b.sleep(3500);
    const late = await measure();
    check(`${name}: hay fotos medibles en pantalla`, late.length >= minPhotos, 'medidas=' + late.length);
    check(`${name}: las fotos se ven al pintar`, early.every(visible), describe(early));
    check(`${name}: y siguen viéndose segundos después`, late.every(visible), describe(late));
  };

  try {
    await b.goto(APP_URL);
    await b.sleep(900);
    check('carga sin errores', b.errors().length === 0, JSON.stringify(b.errors()));

    const reset = `(() => { if (state.riso) state.riso.enabled = false; document.body.classList.remove('editor-tex-on'); setPaperTone('paper'); setImageFilter('normal'); renderA4Page(); })()`;
    const SPREAD = `(() => { state.viewMode = 'spread'; applyAllFromState(); renderA4Page(); })()`;
    const RISO = `(() => { if (!state.riso) state.riso = defaultRisoState(); state.riso.enabled = true; syncRisoUI(); renderA4Page(); })()`;

    await scenario('hoja con papel claro', reset + ';' + SPREAD);
    await scenario('papel negro + B/N', `(() => { ${reset}; setPaperTone('black'); setImageFilter('bw'); })()`);
    await scenario('papel negro + duotono', `(() => { setImageFilter('duotone'); })()`);
    await scenario('Riso + papel negro (el caso que ennegrecía las fotos)', `(() => { setImageFilter('bw'); setPaperTone('black'); ${RISO} })()`);
    await scenario('Riso + papel claro', `(() => { setPaperTone('paper'); renderA4Page(); })()`);
    await scenario('Riso + papel negro + grano', `(() => { setPaperTone('black'); state.riso.grain = true; state.riso.opacity = 1; renderA4Page(); })()`);
    await scenario('texturas de imprenta + papel negro', `(() => { state.riso.enabled = false; syncRisoUI(); setPaperTone('black'); toggleEditorTexturePreview(true); })()`);

    // Publicaciones completas con papel negro y Riso
    await scenario('revista con Riso y papel negro', `(() => { ${reset}; enterMagazine(8); setPaperTone('black'); ${RISO} })()`);
    await ev(`(() => { state.riso.enabled = false; magazineGotoSpread(1); })()`);
    await scenario('revista, pliego 2-3 con Riso y papel negro', `(() => { ${RISO} })()`);
    await scenario('fanzine con Riso y papel negro', `(() => { state.riso.enabled = false; if (magazineActive()) toggleMagazineMode(); setPaperTone('black'); zineEnter(); ${RISO} })()`);
    await scenario('redes con Riso y papel negro', `(() => { state.riso.enabled = false; zineExit(); enterSocial('carousel'); setPaperTone('black'); ${RISO} })()`);
    check('sin errores de consola durante todas las pruebas', b.errors().length === 0, JSON.stringify(b.errors()));
  } catch (e) {
    check('la prueba terminó sin excepción', false, e.stack || e.message);
  } finally {
    b.close();
  }
  console.log(`RESULTADO: ${pass} ok, ${fail} fallos`);
  process.exit(fail ? 1 : 0);
})();
