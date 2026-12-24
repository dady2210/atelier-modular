'use strict';

// Prueba E2E: fuente RSS/Atom del Director de Arte → elegir notas → antología → revista con cada página rotulada por su nota.
const { launch, APP_URL } = require('./cdp.js');

let pass = 0, fail = 0;
const check = (n, c, x = '') => { (c ? pass++ : fail++); console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  → ' + x)); };

(async () => {
  const b = await launch({ width: 1600, height: 1000 });
  const J = async (x) => JSON.parse(await b.evaluate(`(async () => JSON.stringify(await (${x})))()`));
  try {
    await b.goto(APP_URL);
    await b.sleep(900);

    const setup = await J(`(async () => {
      const wait = (ms) => new Promise(r => setTimeout(r, ms));
      openArtDirectionModal();
      document.getElementById('ad-feed').open = true;
      const W = ['alerta', 'drenaje', 'cosecha', 'marea', 'sequía', 'puerto', 'glaciar', 'cuenca', 'caudal', 'delta', 'oleaje', 'cordillera'];
      const para = (i, n) => '<p>En la nota ' + i + ' el apartado ' + n + ' describe ' + W[(i * 5 + n) % 12] + ' y ' + W[(i * 3 + n * 7) % 12] + ' de la región ' + i + n + ', con datos propios de la sección ' + n + ' sobre la cuenca ' + W[(i + n) % 12] + i + '. Cada afirmación del apartado ' + n + ' de la nota ' + i + ' se apoya en mediciones distintas y en la experiencia de los equipos locales.</p>';
      const titles = ['Por qué llueve más en la costa', 'Qué es la corriente de Humboldt', 'Alerta temprana: cómo funciona'];
      const items = titles.map((t, i) => '<item><title>' + t + '</title><link>https://x.example/' + i + '</link><guid>g' + i + '</guid><pubDate>Tue, 1' + i + ' Mar 2026 09:00:00 GMT</pubDate><dc:creator>Autor ' + (i + 1) + '</dc:creator><content:encoded><![CDATA[' + [1, 2, 3, 4, 5, 6, 7].map(k => para(i + 1, k)).join('') + ']]></content:encoded></item>').join('');
      const short = '<item><title>Nota corta</title><link>https://x.example/s</link><guid>gs</guid><pubDate>Mon, 09 Mar 2026 10:00:00 GMT</pubDate><description>Solo el comienzo de la nota, que se corta &amp;#8230; Continue reading</description></item>';
      const xml = '<rss version="2.0" xmlns:content="x" xmlns:dc="y"><channel><title>Ciencia Abierta</title><copyright>CC BY 4.0</copyright>' + items + short + '</channel></rss>';
      document.getElementById('ad-feed-xml').value = xml;
      feedReadPasted(); await wait(200);
      return {
        rows: document.querySelectorAll('#ad-feed-list input[type=checkbox]').length,
        toolsVisible: !document.getElementById('ad-feed-tools').classList.contains('hidden'),
        status: document.getElementById('ad-feed-status').textContent,
        summaryTag: /solo resumen/.test(document.getElementById('ad-feed-list').textContent)
      };
    })()`);
    check('el XML pegado se lee y lista las 4 notas', setup.rows === 4 && setup.toolsVisible, JSON.stringify(setup));
    check('se muestra el medio, el formato y la licencia declarada', /Ciencia Abierta/.test(setup.status) && /RSS/.test(setup.status) && /CC BY 4\.0/.test(setup.status), setup.status);
    check('la nota con solo resumen se avisa', setup.summaryTag && /solo un resumen/.test(setup.status));

    const filt = await J(`(async () => {
      const q = document.getElementById('ad-feed-query'); q.value = 'humboldt'; feedRender();
      const one = document.querySelectorAll('#ad-feed-list input[type=checkbox]').length;
      q.value = ''; document.getElementById('ad-feed-hide-summary').checked = true; feedRender();
      const noShort = document.querySelectorAll('#ad-feed-list input[type=checkbox]').length;
      document.getElementById('ad-feed-hide-summary').checked = false; feedRender();
      return { one, noShort };
    })()`);
    check('el filtro por palabra y «ocultar solo resumen» funcionan', filt.one === 1 && filt.noShort === 3, JSON.stringify(filt));

    const built = await J(`(async () => {
      const wait = (ms) => new Promise(r => setTimeout(r, ms));
      feedUseSelected(); await wait(100);
      const none = document.getElementById('ad-feed-status').textContent;
      feedSelectAll(true);
      document.getElementById('ad-feed-title').value = 'Ciencia de la semana';
      document.getElementById('ad-mode').value = 'magazine'; document.getElementById('ad-pages').value = '8';
      feedUseSelected(); await wait(500);
      const a = adState.analysis;
      return { none, title: document.getElementById('ad-title').value, rawHasIndex: /En este número/.test(document.getElementById('ad-raw-text').value), anth: a.anthology && a.anthology.items.length, sub: a.subtitle };
    })()`);
    check('sin notas marcadas avisa y no hace nada', /al menos una nota/.test(built.none), built.none);
    check('«Armar» rellena título y texto con la antología y la analiza', built.title === 'Ciencia de la semana' && built.rawHasIndex && built.anth === 4, JSON.stringify(built));

    const pubs = await J(`(async () => {
      const wait = (ms) => new Promise(r => setTimeout(r, ms));
      selectArtDirectionProposal(0); await wait(300);
      applySelectedArtDirectionToEditor(); await wait(1500);
      const keys = magazinePageKeys();
      const heads = [];
      for (let i = 0; i <= Math.ceil(keys.length / 2); i++) {
        magazineGotoSpread(i); await wait(350);
        document.querySelectorAll('.module-cell').forEach(c => { const f = c.querySelector('[data-fit-role="headline"]') || (c.dataset.type === 'headline' ? c : null); if (f) heads.push(f.textContent.trim()); });
      }
      const colo = [...document.querySelectorAll('.module-cell')].map(c => c.textContent).join(' ');
      return { pages: keys.length, heads, hasFuentes: /FUENTES/.test(colo) || /Ciencia Abierta/.test(colo) };
    })()`);
    const titles = ['POR QUÉ LLUEVE MÁS EN LA COSTA', 'QUÉ ES LA CORRIENTE DE HUMBOLDT', 'ALERTA TEMPRANA: CÓMO FUNCIONA'];
    const norm = (h) => h.replace(/­/g, '').replace(/\s+/g, ' ').toUpperCase();
    const seen = titles.filter(t => pubs.heads.some(h => norm(h).includes(t)));
    check('la revista se aplica con varias páginas', pubs.pages >= 6, JSON.stringify(pubs));
    check('al menos dos notas rotulan sus páginas con su título', seen.length >= 2, JSON.stringify(pubs.heads));

    const edit = await J(`(async () => {
      const raw = document.getElementById('ad-raw-text'); raw.value += ' extra'; raw.dispatchEvent(new Event('input', { bubbles: true }));
      return { cleared: adState.anthology === null, msg: document.getElementById('ad-feed-status').textContent };
    })()`);
    check('editar el texto a mano suelta la antología y lo dice', edit.cleared && /editó a mano/.test(edit.msg), JSON.stringify(edit));

    const bad = await J(`(async () => {
      feedClear();
      document.getElementById('ad-feed-xml').value = '<!DOCTYPE html><html><body>no soy un feed</body></html>';
      feedReadPasted();
      const html = document.getElementById('ad-feed-status').textContent;
      document.getElementById('ad-feed-xml').value = 'texto cualquiera'; feedReadPasted();
      return { html, rows: document.querySelectorAll('#ad-feed-list input').length, hidden: document.getElementById('ad-feed-tools').classList.contains('hidden') };
    })()`);
    check('una página web o texto suelto da un error claro y no deja filas', /página web/.test(bad.html) && bad.rows === 0 && bad.hidden, JSON.stringify(bad));

    const url = await J(`(async () => {
      document.getElementById('ad-feed-url').value = 'ftp://no.valido'; await feedReadUrl();
      return document.getElementById('ad-feed-status').textContent;
    })()`);
    check('un enlace que no es http(s) se rechaza', /http/.test(url), url);
    check('sin errores de consola', b.errors().length === 0, JSON.stringify(b.errors()));
  } catch (e) {
    check('la prueba terminó sin excepción', false, e.stack || e.message);
  } finally {
    b.close();
  }
  console.log(`RESULTADO: ${pass} ok, ${fail} fallos`);
  process.exit(fail ? 1 : 0);
})();
