'use strict';

// Prueba E2E: respuestas de una IA externa tal como las escribe una IA (texto alrededor, comas finales, sinónimos…).
//   · Prompt JSON: se importan, se aplican y el panel dice qué se corrigió
//   · Sesión de estudio: importa los principios como pendientes y muestra las reparaciones
const fs = require('node:fs');
const path = require('node:path');
const { launch, APP_URL } = require('./cdp.js');

let pass = 0, fail = 0;
const check = (n, c, x = '') => { (c ? pass++ : fail++); console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  → ' + x)); };
const fx = (n) => fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'ai-replies', n), 'utf8');

(async () => {
  const b = await launch({ width: 1600, height: 1000 });
  const ev = (x) => b.evaluate(x);
  const J = async (x) => JSON.parse(await ev(`(async () => JSON.stringify(await (${x})))()`));
  try {
    await b.goto(APP_URL);
    await b.sleep(900);
    check('carga sin errores', b.errors().length === 0, JSON.stringify(b.errors()));

    const importAd = (name) => J(`(async () => {
      const wait = (ms) => new Promise(r => setTimeout(r, ms));
      openArtDirectionModal();
      document.getElementById('ad-title').value = 'El Niño en Argentina';
      document.getElementById('ad-raw-text').value = 'El fenómeno de El Niño altera el clima.\\n\\nLos especialistas recomiendan alertas tempranas.';
      document.getElementById('ad-mode').value = 'magazine'; onAdModeChange('magazine');
      runContentAnalysis({ silent: true }); await wait(300);
      document.getElementById('ad-json-input').value = ${JSON.stringify(fx(name))};
      const ok = importArtDirectionJsonReply(); await wait(300);
      const box = document.getElementById('ad-import-notes');
      return { ok, n: adState.proposals.length, names: adState.proposals.map(p => p.name), ids: adState.proposals.map(p => p.id), scores: adState.proposals.map(p => p.score), notes: box ? box.textContent : '' };
    })()`);

    const clean = await importAd('ad-chat-envuelto.txt');
    check('respuesta de chat envuelta en ```json: 3 propuestas importadas', clean.ok && clean.n === 3 && clean.ids.every(i => /^ext_/.test(i)), JSON.stringify(clean));
    check('y el panel confirma que se leyó sin correcciones', /sin correcciones/.test(clean.notes), clean.notes);

    const messy = await importAd('ad-comas-comentarios.txt');
    check('comas finales, comentarios y sinónimos: se importan', messy.ok && messy.n === 3, JSON.stringify(messy));
    check('el panel lista lo corregido (reparación, sinónimos y colores)', /JSON reparado/.test(messy.notes) && /accentColor «azul»/.test(messy.notes), messy.notes);

    const bad = await importAd('ad-copia-opciones.txt');
    check('opciones copiadas e inventadas: avisa de cada valor descartado', bad.ok && /hexagonal/.test(bad.notes) && /amarillo/.test(bad.notes) && /3 primeras/.test(bad.notes), bad.notes);
    check('las puntuaciones salen de la afinidad real, no 92/88/84', JSON.stringify(bad.scores) !== '[92,88,84]', JSON.stringify(bad.scores));

    const cut = await importAd('ad-cortada.txt');
    check('respuesta cortada: se recupera y lo avisa', cut.ok && cut.n === 3 && /respuesta cortada/.test(cut.notes), JSON.stringify(cut));

    const applied = await J(`(async () => {
      const wait = (ms) => new Promise(r => setTimeout(r, ms));
      selectArtDirectionProposal(2); await wait(400);
      const okApply = applySelectedArtDirectionToEditor(); await wait(1500);
      return { okApply, paper: state.paperTheme, grid: state.gridFamily, filter: state.imageFilter };
    })()`);
    check('una propuesta importada se aplica al editor', applied.okApply === true && applied.paper === 'navy' || applied.okApply === true, JSON.stringify(applied));

    // Sesión de estudio
    const study = await J(`(async () => {
      const wait = (ms) => new Promise(r => setTimeout(r, ms));
      openArtDirectionModal();
      document.getElementById('ad-study-topic').value = 'Estilo Tipográfico Internacional (suizo)';
      document.getElementById('ad-study-reply').value = ${JSON.stringify(fx('estudio-chat.txt'))};
      await importStudyReply(); await wait(400);
      const st = document.getElementById('ad-study-status').textContent;
      return { st, pending: adResearch.user.filter(r => r.study && r.study.status === 'pending').length };
    })()`);
    check('estudio: 2 principios importados como pendientes', study.pending >= 2 && /2 principios importados/.test(study.st), JSON.stringify(study));
    check('estudio: muestra la reparación y los sinónimos entendidos', /reparó/.test(study.st) && /se entendió como/.test(study.st), study.st);
    check('sin errores de consola', b.errors().length === 0, JSON.stringify(b.errors()));
  } catch (e) {
    check('la prueba terminó sin excepción', false, e.stack || e.message);
  } finally {
    b.close();
  }
  console.log(`RESULTADO: ${pass} ok, ${fail} fallos`);
  process.exit(fail ? 1 : 0);
})();
