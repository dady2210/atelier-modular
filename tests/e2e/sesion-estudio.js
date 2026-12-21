'use strict';

// Prueba E2E: sesión de estudio con una IA externa en «Investigación visual».
//   prompt de estudio → respuesta de la IA (con ruido y valores no permitidos) → principios pendientes → aprobación manual
//   → solo lo aprobado influye en el Director de Arte → persiste al recargar → exportar/importar la biblioteca
const { launch, APP_URL } = require('./cdp.js');

let pass = 0, fail = 0;
const check = (n, c, x = '') => { (c ? pass++ : fail++); console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  → ' + x)); };

(async () => {
  const b = await launch({ width: 1600, height: 1000 });
  const ev = (x) => b.evaluate(x);
  const J = async (x) => JSON.parse(await ev(`(async () => JSON.stringify(await (${x})))()`));
  const REPLY = 'Claro, aquí tienes tres principios:\n```json\n' + JSON.stringify({
    topic: 'Bauhaus y Nueva Tipografía',
    patterns: [
      { name: 'Geometría constructiva', summary: 'Bloques y diagonales organizan la lectura.', tradition: 'Bauhaus', gridFamily: 'constructivist', columns: 3, density: 'dense', whitespace: 0.2, hierarchy: 'single_dominant', photoShare: 0.3, asymmetry: 0.3, imageTreatment: 'duotone', composeTags: { prefer: ['bold', 'asym'], avoid: ['classic'] }, typographyHint: 'Sans gruesa en mayúsculas', rules: ['La forma organiza la lectura'], confidence: 'high', caveats: '' },
      { name: 'Tipografía como imagen', summary: 'La letra es la ilustración.', tradition: 'Nueva Tipografía', gridFamily: 'hexagonal_magica', columns: 12, density: 'monumental', whitespace: 0.5, hierarchy: 'single_dominant', composeTags: { prefer: ['giant', 'mágico'], avoid: [] }, confidence: 'low', caveats: 'No estoy seguro del periodo exacto' },
      { name: 'Asimetría activa', summary: 'El peso se desplaza del centro.', tradition: 'Nueva Tipografía', gridFamily: 'asymmetric_column', columns: 4, density: 'balanced', whitespace: 0.4, hierarchy: 'two_tier', composeTags: { prefer: ['asym', 'type'], avoid: ['overlay'] }, confidence: 'medium' }
    ]
  }) + '\n```\nEspero que te sirva.';
  const refCards = () => J(`Array.from(document.querySelectorAll('#ad-ref-list [data-ad-ref^="study_"]')).map(c => ({ id: c.getAttribute('data-ad-ref'), text: c.textContent, on: c.className.includes('border-cyan-500') }))`);
  try {
    await b.goto(APP_URL);
    await b.sleep(900);
    check('carga sin errores', b.errors().length === 0, JSON.stringify(b.errors()));

    await ev(`openArtDirectionModal()`); await b.sleep(900);
    const form = await J(`({ details: !!document.getElementById('ad-study'), topics: document.querySelectorAll('#ad-study-topics option').length, types: document.querySelectorAll('#ad-study-type option').length })`);
    check('la sesión de estudio está en el modal, con temas sugeridos y tipos de publicación', form.details && form.topics >= 10 && form.types >= 10, JSON.stringify(form));

    // ---- Prompt ----
    const empty = await J(`(() => { const r = copyStudyPrompt(); return { r, toast: document.getElementById('toast-msg').innerText }; })()`);
    check('sin tema no genera prompt y lo explica', empty.r === null && /Escribe o elige/.test(empty.toast), JSON.stringify(empty));
    const pr = await J(`(() => { document.getElementById('ad-study-topic').value = 'Bauhaus y Nueva Tipografía'; copyStudyPrompt(); return document.getElementById('ad-study-prompt').value; })()`);
    check('el prompt de estudio nombra la tradición y pide JSON con valores permitidos', /Tema de estudio: "Bauhaus y Nueva Tipografía"/.test(pr) && /gridFamily: modular \|/.test(pr) && /no cites obras/i.test(pr), pr.slice(0, 160));

    // ---- Importar ----
    const imp = await J(`(async () => {
      document.getElementById('ad-study-reply').value = ${JSON.stringify(REPLY)};
      const ok = await importStudyReply();
      await new Promise(r => setTimeout(r, 400));
      return { ok, status: document.getElementById('ad-study-status').textContent, approveAll: !document.getElementById('ad-study-approve-all').classList.contains('hidden') };
    })()`);
    check('se importan tres principios y se explican las correcciones', imp.ok && /3 principios importados/.test(imp.status) && /Se corrigieron \d+ valor/.test(imp.status) && /hexagonal_magica/.test(imp.status), imp.status.slice(0, 300));
    check('aparece el botón «Aprobar todos»', imp.approveAll);
    const cards = await refCards();
    check('las tarjetas salen como «estudio · pendiente» con su confianza y botones', cards.length === 3 && cards.every(c => /estudio · pendiente/.test(c.text) && /Aprobar/.test(c.text) && /Descartar/.test(c.text)) && cards.some(c => /Confianza de la IA: baja/.test(c.text) && /No estoy seguro/.test(c.text)), JSON.stringify(cards.map(c => c.text.slice(0, 80))));
    check('una tarjeta corregida lo indica', cards.some(c => /valor\(es\) corregido/.test(c.text)));

    // ---- Pendientes no influyen ----
    const pend = await J(`(() => { toggleAdReference('${cards[0].id}'); return { sel: Array.from(adResearch.selected), toast: document.getElementById('toast-msg').innerText, patterns: adSelectedPatterns().length }; })()`);
    check('un principio pendiente no se puede activar', !pend.sel.includes(cards[0].id) && /Aprueba el principio/.test(pend.toast) && pend.patterns === 0, JSON.stringify(pend));
    const inv = await J(`(() => { runContentAnalysis({ silent: true }); investigateAdReferences(); return { selected: Array.from(adResearch.selected), refPatterns: adState.analysis.referencePatterns.length }; })()`);
    check('«Investigar según mi contenido» tampoco los elige', !inv.selected.some(id => id.startsWith('study_')), JSON.stringify(inv));

    // ---- Aprobar uno ----
    const idA = cards.find(c => /Geometría/.test(c.text)).id;
    const appr = await J(`(async () => {
      adResearch.selected = new Set();
      await approveStudyRef('${idA}');
      await new Promise(r => setTimeout(r, 500));
      const pats = adSelectedPatterns();
      return { sel: Array.from(adResearch.selected), pats: pats.map(p => ({ name: p.name, grid: p.gridFamily })), analysisPats: adState.analysis.referencePatterns.map(p => p.name) };
    })()`);
    check('al aprobar, el principio queda activo y llega al Director de Arte', appr.sel.join() === idA && appr.pats.length === 1 && appr.pats[0].grid === 'constructivist' && appr.analysisPats.includes('Geometría constructiva'), JSON.stringify(appr));
    const cards2 = await refCards();
    check('la tarjeta aprobada se marca y los otros siguen pendientes', /estudio · aprobado/.test(cards2.find(c => c.id === idA).text) && cards2.filter(c => /pendiente/.test(c.text)).length === 2, JSON.stringify(cards2.map(c => c.text.slice(0, 60))));
    const prompt = await J(`(() => { copyArtDirectionPrompt(); return document.getElementById('ad-prompt-output').value; })()`);
    check('el prompt de Dirección de Arte cita el patrón aprobado y no los pendientes', /Geometría constructiva/.test(prompt) && !/Tipografía como imagen/.test(prompt), prompt.slice(0, 400));

    // ---- Persistencia ----
    await b.goto(APP_URL); await b.sleep(1100);
    await ev(`openArtDirectionModal()`); await b.sleep(1100);
    const re = await refCards();
    check('al recargar siguen las tres referencias con su estado', re.length === 3 && /aprobado/.test(re.find(c => /Geometría/.test(c.text)).text) && re.filter(c => /pendiente/.test(c.text)).length === 2, JSON.stringify(re.map(c => c.text.slice(0, 50))));

    // ---- Reimportar no duplica ----
    const again = await J(`(async () => {
      document.getElementById('ad-study-topic').value = 'Bauhaus y Nueva Tipografía';
      document.getElementById('ad-study-reply').value = ${JSON.stringify(REPLY)};
      await importStudyReply();
      await new Promise(r => setTimeout(r, 300));
      return { n: adResearch.user.filter(r => r.id.startsWith('study_')).length, status: document.getElementById('ad-study-status').textContent };
    })()`);
    check('reimportar la misma respuesta reemplaza en vez de duplicar', again.n === 3 && /reemplaza/.test(again.status), JSON.stringify(again));

    // ---- Descartar y aprobar todos ----
    const idB = (await refCards()).find(c => /Tipografía como imagen/.test(c.text)).id;
    const disc = await J(`(async () => { await deleteAdReference('${idB}'); await new Promise(r => setTimeout(r, 300)); return adResearch.user.filter(r => r.id.startsWith('study_')).length; })()`);
    check('«Descartar» quita el principio', disc === 2, disc);
    const all = await J(`(async () => { await approveAllStudyRefs(); await new Promise(r => setTimeout(r, 500)); return { pending: adResearch.user.filter(r => r.study && r.study.status !== 'approved').length, active: adSelectedPatterns().length }; })()`);
    check('«Aprobar todos» aprueba los pendientes que quedan', all.pending === 0 && all.active >= 2, JSON.stringify(all));

    // ---- Respuestas malas ----
    const bad = await J(`(async () => {
      const out = {};
      for (const [k, v] of Object.entries({ vacia: '', noJson: 'No puedo ayudarte', sinPatrones: '{"foo":1}' })) {
        document.getElementById('ad-study-reply').value = v;
        const before = adResearch.user.length;
        out[k] = { r: await importStudyReply(), unchanged: adResearch.user.length === before, status: document.getElementById('ad-study-status').textContent };
      }
      return out;
    })()`);
    check('respuestas inválidas se rechazan con aviso y sin cambiar la biblioteca', Object.values(bad).every(x => x.r === false && x.unchanged && x.status.length > 5), JSON.stringify(bad));

    // ---- Exportar / importar biblioteca ----
    const exp = await J(`(async () => {
      const payload = { kind: 'atelier-references', version: 1, references: adResearch.user };
      const text = JSON.stringify(payload);
      const study = payload.references.filter(r => r.study);
      adResearch.user = adResearch.user.filter(r => !r.study);
      for (const r of study) await idbDeleteReference(r.id);
      await importAdReferences([new File([text], 'lib.json', { type: 'application/json' })]);
      await new Promise(r => setTimeout(r, 500));
      const back = adResearch.user.filter(r => r.study);
      return { before: study.length, back: back.length, allApproved: back.every(r => r.study.status === 'approved') };
    })()`);
    check('la biblioteca exportada conserva los principios de estudio y su estado', exp.before >= 2 && exp.back === exp.before && exp.allApproved, JSON.stringify(exp));

    check('sin errores de consola', b.errors().length === 0, JSON.stringify(b.errors()));
  } catch (e) { fail++; console.log('FALLO GENERAL', e.stack || e.message, JSON.stringify(b.errors())); }
  console.log(`\nRESULTADO: ${pass} ok, ${fail} fallos`);
  b.close();
})();
