'use strict';

// Prueba E2E: un PDF se acepta como referencia visual. Se crea un PDF real de 3 páginas con pdf-lib dentro de la página, se
// importa por el formulario de Investigación visual y se comprueba que cada página analizada es una referencia con su patrón
// (y que de la imagen solo queda la miniatura y los números). Necesita red: pdf.js se carga desde cdnjs al elegir un PDF.
const { launch, APP_URL } = require('./cdp.js');

let pass = 0, fail = 0;
const check = (n, c, x = '') => { (c ? pass++ : fail++); console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  → ' + x)); };

(async () => {
  const b = await launch({ width: 1600, height: 1000 });
  const J = async (x) => JSON.parse(await b.evaluate(`(async () => JSON.stringify(await (${x})))()`));
  try {
    await b.goto(APP_URL);
    await b.sleep(900);
    const hasLibs = await b.evaluate(`typeof PDFLib !== 'undefined'`);
    check('pdf-lib disponible para generar el PDF de prueba', hasLibs === true);
    if (!hasLibs) throw new Error('sin pdf-lib (¿sin conexión?)');

    const r = await J(`(async () => {
      const { PDFDocument, rgb } = PDFLib;
      const doc = await PDFDocument.create();
      for (let i = 0; i < 3; i++) {
        const page = doc.addPage([420, 595]);
        page.drawRectangle({ x: 30, y: 300, width: 360, height: 240, color: rgb(0.1 + i * 0.2, 0.2, 0.5) }); // «foto»
        page.drawRectangle({ x: 30, y: 60, width: 170, height: 200, color: rgb(0.85, 0.85, 0.85) });          // columna 1
        page.drawRectangle({ x: 220, y: 60, width: 170, height: 200, color: rgb(0.85, 0.85, 0.85) });         // columna 2
      }
      const bytes = await doc.save();
      const file = new File([bytes], 'revista-prueba.pdf', { type: 'application/pdf' });
      openArtDirectionModal();
      const dt = new DataTransfer(); dt.items.add(file);
      const input = document.getElementById('ad-ref-file'); input.files = dt.files;
      const before = adResearch.user.length;
      await addAdReferenceFromForm();
      const added = adResearch.user.slice(before);
      return { accept: input.getAttribute('accept'), isPdf: adIsPdf(file), n: added.length, titles: added.map(x => x.title), thumbs: added.every(x => /^data:image\\/jpeg/.test(x.thumb || '')), hasPattern: added.every(x => x.pattern && x.pattern.columns >= 1 && x.pattern.gridFamily), noPixels: added.every(x => !x.image && !x.pixels && JSON.stringify(x).length < 20000), selected: added.every(x => adResearch.selected.has(x.id)) };
    })()`);
    check('el campo de referencias acepta PDF', /pdf/.test(r.accept) && r.isPdf === true, JSON.stringify(r));
    check('un PDF de 3 páginas genera 3 referencias con su número de página', r.n === 3 && /pág\. 1/.test(r.titles[0]) && /pág\. 3/.test(r.titles[2]), JSON.stringify(r));
    check('cada una trae patrón y miniatura, y no se guardan los píxeles', r.thumbs && r.hasPattern && r.noPixels, JSON.stringify(r));
    check('quedan seleccionadas para el Director de Arte', r.selected === true);

    const bad = await J(`(async () => {
      const file = new File([new Uint8Array([1, 2, 3, 4])], 'roto.pdf', { type: 'application/pdf' });
      const dt = new DataTransfer(); dt.items.add(file);
      document.getElementById('ad-ref-file').files = dt.files;
      const before = adResearch.user.length;
      await addAdReferenceFromForm();
      return { added: adResearch.user.length - before, toast: (document.getElementById('toast') || {}).textContent || '' };
    })()`);
    check('un PDF dañado no rompe nada y se avisa', bad.added === 0, JSON.stringify(bad));
    check('sin errores de consola inesperados', b.errors().filter(e => !/pdf|PDF|Invalid|worker/i.test(JSON.stringify(e))).length === 0, JSON.stringify(b.errors()));
  } catch (e) {
    check('la prueba terminó sin excepción', false, e.stack || e.message);
  } finally {
    b.close();
  }
  console.log(`RESULTADO: ${pass} ok, ${fail} fallos`);
  process.exit(fail ? 1 : 0);
})();
