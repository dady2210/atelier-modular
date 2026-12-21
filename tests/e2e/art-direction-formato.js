'use strict';

// Prueba E2E: el formato de papel del modal de Dirección de Arte sigue al modo (fanzine → A7, redes → Instagram 4:5…),
// respeta lo elegido a mano cuando sigue siendo válido, y no pierde las propuestas importadas de una IA externa.
const { launch, APP_URL } = require('./cdp.js');

let pass = 0, fail = 0;
const check = (n, c, x = '') => { (c ? pass++ : fail++); console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  → ' + x)); };

(async () => {
  const b = await launch({ width: 1600, height: 950 });
  const ev = (x) => b.evaluate(x);
  const J = async (x) => JSON.parse(await ev(`(async () => JSON.stringify(await (${x})))()`));
  // Cambia un selector como lo haría el usuario: valor + evento change (dispara el onchange de la página)
  const choose = (id, value) => ev(`(() => { const s = document.getElementById('${id}'); s.value = '${value}'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  const fmt = () => ev(`document.getElementById('ad-format').value`);
  try {
    await b.goto(APP_URL);
    await b.sleep(900);
    check('carga sin errores', b.errors().length === 0, JSON.stringify(b.errors()));
    await ev(`openArtDirectionModal()`); await b.sleep(600);

    check('revista: A4', (await fmt()) === 'a4');
    await choose('ad-mode', 'zine'); await b.sleep(200);
    check('fanzine: pasa solo a A7', (await fmt()) === 'a7', await fmt());
    await choose('ad-mode', 'social'); await b.sleep(200);
    check('redes: pasa solo a Instagram 4:5', (await fmt()) === 'ig_portrait', await fmt());
    await choose('ad-mode', 'editorial'); await b.sleep(200);
    check('editorial: vuelve a A4', (await fmt()) === 'a4', await fmt());
    await choose('ad-mode', 'infographic'); await b.sleep(200);
    check('infografía: A4', (await fmt()) === 'a4', await fmt());

    // Lo elegido a mano se respeta si sigue siendo válido
    await choose('ad-mode', 'magazine'); await b.sleep(150);
    await choose('ad-format', 'a3'); await b.sleep(200);
    await choose('ad-mode', 'editorial'); await b.sleep(200);
    check('A3 elegido a mano se conserva en editorial', (await fmt()) === 'a3', await fmt());
    await choose('ad-mode', 'zine'); await b.sleep(200);
    check('pero A3 no vale para un fanzine: pasa a A7', (await fmt()) === 'a7', await fmt());
    await choose('ad-mode', 'social'); await b.sleep(200);
    await choose('ad-format', 'ig_story'); await b.sleep(200);
    await choose('ad-mode', 'social'); await b.sleep(200);
    check('Historia 9:16 elegida a mano se conserva en redes', (await fmt()) === 'ig_story', await fmt());
    await choose('ad-mode', 'magazine'); await b.sleep(200);
    check('y en revista vuelve a A4', (await fmt()) === 'a4', await fmt());

    // Caso real: propuestas de una IA externa + fanzine
    const RAW = 'Las fachadas solares reducen el 42 % del consumo eléctrico.\\n\\n«El edificio del futuro cosecha energía.» — ELENA VARGAS\\n\\nResidencial: 48%\\n\\nComercial: 31%\\n\\n2018 — Piloto.\\n\\n2021 — Vidrio.';
    await ev(`(async () => {
      document.getElementById('ad-title').value = 'La interfaz cuántica del mañana';
      document.getElementById('ad-raw-text').value = '${RAW}';
      onAdAdapterChange('prompt_json');
    })()`);
    await choose('ad-mode', 'zine'); await b.sleep(300);
    const prompt = await J(`(() => { copyArtDirectionPrompt(); return document.getElementById('ad-prompt-output').value; })()`);
    check('el prompt de un fanzine sale con formato A7', /Modo: zine/.test(prompt) && /Formato: a7/.test(prompt), prompt.split('\n')[1]);
    const imp = await J(`(async () => {
      document.getElementById('ad-json-input').value = JSON.stringify({ proposals: [
        { name: 'Swiss', gridFamily: 'brockmann', fontPair: 'swiss', paperTheme: 'white', accentColor: '#2563eb', density: 'balanced' },
        { name: 'Brutal', gridFamily: 'modular', fontPair: 'brutalist_exp', paperTheme: 'cream', accentColor: '#a3e635', density: 'dense' },
        { name: 'Atlas', gridFamily: 'vandegraaf', fontPair: 'editorial', paperTheme: 'cream', accentColor: '#c2410c', density: 'airy' }] });
      const ok = importArtDirectionJsonReply();
      await new Promise(r => setTimeout(r, 400));
      return { ok, ids: adState.proposals.map(p => p.id) };
    })()`);
    check('se importan las tres propuestas externas', imp.ok && imp.ids.join() === 'ext_1,ext_2,ext_3', JSON.stringify(imp));
    await choose('ad-mode', 'social'); await b.sleep(300);
    await choose('ad-mode', 'zine'); await b.sleep(400);
    const keep = await J(`({ ids: adState.proposals.map(p => p.id), fmt: document.getElementById('ad-format').value, spec: adState.lastSpec && adState.lastSpec.document.mode })`);
    check('cambiar de modo no borra las propuestas importadas', keep.ids.join() === 'ext_1,ext_2,ext_3' && keep.fmt === 'a7' && keep.spec === 'zine', JSON.stringify(keep));
    await ev(`selectArtDirectionProposal(1)`); await b.sleep(300);
    await ev(`applySelectedArtDirectionToEditor()`); await b.sleep(2500);
    const applied = await J(`({ zine: zineActive(), fmt: state.paperFormat, grid: state.gridFamily, accent: state.accentColor, pages: state.zine && 9 })`);
    check('al aplicar, el fanzine queda en A7 con la propuesta elegida', applied.zine && applied.fmt === 'a7' && applied.grid === 'modular' && /^#[0-9a-f]{6}$/i.test(applied.accent), JSON.stringify(applied));

    check('sin errores de consola', b.errors().length === 0, JSON.stringify(b.errors()));
  } catch (e) { fail++; console.log('FALLO GENERAL', e.stack || e.message, JSON.stringify(b.errors())); }
  console.log(`\nRESULTADO: ${pass} ok, ${fail} fallos`);
  b.close();
})();
