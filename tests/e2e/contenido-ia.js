// Contenido con IA: prompt para copiar, lectura de la respuesta con etiquetas y aplicación a páginas, pliego y fanzine.
const { launch, APP_URL, OUT } = require('./cdp.js');
const path = require('node:path');

let pass = 0, fail = 0;
const check = (n, c, x = '') => { (c ? pass++ : fail++); console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  → ' + x)); };

(async () => {
    const b = await launch({ width: 1500, height: 950 });
    const ev = (x) => b.evaluate(x);
    const J = async (x) => JSON.parse(await ev(`JSON.stringify(${x})`));
    const setValue = (id, v) => ev(`(() => { const el = document.getElementById('${id}'); el.value = ${JSON.stringify(v)}; el.dispatchEvent(new Event('input')); })()`);

    try {
        await b.goto(APP_URL);
        check('carga sin errores', b.errors().length === 0, JSON.stringify(b.errors()));

        // ---- Diálogo y prompt (página simple) ----
        await ev('openAiDialog()'); await b.sleep(300);
        check('el diálogo se abre', (await ev("!document.getElementById('ai-modal').classList.contains('hidden')")) === true);
        await setValue('ai-topic', 'Historia del jazz en Nueva Orleans');
        const prompt1 = await ev("document.getElementById('ai-prompt').value");
        check('el prompt incluye el tema, las reglas y los campos de la página con su máximo', /Historia del jazz/.test(prompt1) && /\[PÁGINA 1\]/.test(prompt1) && /\[TITULAR\].*máx\. \d+ caracteres/.test(prompt1) && /\[CUERPO\].*máx\. \d+/.test(prompt1) && /\[FOTO\]/.test(prompt1) && /Sin markdown/.test(prompt1), prompt1.slice(0, 600));
        check('ofrece las 5 temáticas', /Arquitectura \/ Moda \/ Música \/ Tecnología \/ Arte/.test(prompt1), prompt1.slice(0, 400));
        await b.screenshot(path.join(OUT, 'ia_dialogo.png'));

        // ---- Respuesta con ruido típico de chat ----
        const reply = [
            'Claro, aquí tienes el contenido:', '```', '[TEMA]', 'Música', '[PÁGINA 1]', '**[TITULAR]**', 'Jazz en vinilo', '[BAJADA]',
            'Guitarra, piano y concierto en la noche de Nueva Orleans.', '[CUERPO]', 'El jazz nació en el piano, la guitarra y el vinilo de un concierto.', 'Segunda frase del cuerpo.',
            '[CITA]', '«La música es libertad»', '[AUTOR]', 'UN MÚSICO', '[FOTO]', 'jazz guitarra concierto piano', '```'
        ].join('\n');
        await setValue('ai-reply', reply);
        await ev('aiUnderstandReply()'); await b.sleep(300);
        const prev = await J(`({ html: document.getElementById('ai-preview').innerText, apply: !document.getElementById('ai-apply-btn').disabled })`);
        check('la vista previa muestra la temática y los campos entendidos', /Música/.test(prev.html) && /TITULAR/.test(prev.html) && /Jazz en vinilo/.test(prev.html) && /CUERPO/.test(prev.html) && prev.apply, JSON.stringify(prev));

        const before = await J('({ colophon: state.modules.colophon.text, theme: state.currentTheme })');
        await ev('aiApplyReply()'); await b.sleep(2500);
        const after = await J(`({ h: state.modules.headline.text, d: state.modules.deck.text, body: state.modules.body1.text, q: state.modules.quote.text, a: state.modules.quote.author, colophon: state.modules.colophon.text, theme: state.currentTheme, hero: bankImageOf(state.modules.heroImg) && bankImageOf(state.modules.heroImg).theme, modal: !document.getElementById('ai-modal').classList.contains('hidden'), dom: document.querySelector('#editorial-grid [data-fit-role="headline"]').innerText })`);
        check('el texto de la respuesta llega a los módulos', after.h === 'Jazz en vinilo' && /piano, la guitarra/.test(after.body) && after.q === '«La música es libertad»' && after.a === 'UN MÚSICO' && /Nueva Orleans/.test(after.d), JSON.stringify(after));
        check('lo que la IA no mandó no se toca', after.colophon === before.colophon);
        check('la temática [TEMA] cambia a Música y las fotos acompañan al texto', after.theme === 'music' && after.hero === 'music', JSON.stringify(after));
        check('el diálogo se cierra y el titular se ve dibujado', !after.modal && /jazz/i.test(after.dom), JSON.stringify(after));
        await b.screenshot(path.join(OUT, 'ia_aplicado.png'));

        // ---- Deshacer ----
        await ev('flushSave(); undo()'); await b.sleep(800);
        check('deshacer devuelve el texto anterior', (await ev('state.modules.headline.text')) !== 'Jazz en vinilo');
        await ev('redo()'); await b.sleep(500);

        // ---- Módulo bloqueado y texto peligroso ----
        await ev(`state.modules.body1.locked = true; renderA4Page()`);
        await ev('openAiDialog()');
        await setValue('ai-reply', '[TITULAR]\n<img src=x onerror="window.__pwned=1"> Peligro\n[CUERPO]\nNo debería entrar');
        await ev('aiUnderstandReply()');
        check('la vista previa avisa del módulo bloqueado', /bloqueado/.test(await ev("document.getElementById('ai-preview').innerText")));
        await ev('aiApplyReply()'); await b.sleep(1500);
        check('un módulo bloqueado no se cambia', (await ev('state.modules.body1.text')) !== 'No debería entrar');
        check('el HTML de la respuesta se muestra como texto, no se ejecuta', (await ev('window.__pwned === undefined')) === true && (await ev("document.querySelectorAll('#editorial-grid img[onerror]').length")) === 0);
        await ev(`state.modules.body1.locked = false`);

        // ---- Respuesta sin formato ----
        await ev('openAiDialog()');
        await setValue('ai-reply', 'Hola, no sé qué hacer con tu petición.');
        await ev('aiUnderstandReply()');
        check('una respuesta sin etiquetas avisa y no permite aplicar', /etiqueta/i.test(await ev("document.getElementById('ai-preview').innerText")) && (await ev("document.getElementById('ai-apply-btn').disabled")) === true);
        await ev('closeAiDialog()');

        // ---- Doble pliego: dos páginas ----
        await ev('toggleSpreadView()'); await b.sleep(1000);
        await ev('openAiDialog()');
        const pPrompt = await ev("document.getElementById('ai-prompt').value");
        check('en pliego el prompt pide dos páginas', /de 2 páginas/.test(pPrompt) && /\[PÁGINA 1\] \(página izquierda\)/.test(pPrompt) && /\[PÁGINA 2\] \(página derecha\)/.test(pPrompt), pPrompt.slice(0, 300));
        await setValue('ai-reply', '[PÁGINA 1]\n[TITULAR]\nIzquierda\n[PÁGINA 2]\n[TITULAR]\nDerecha');
        await ev('aiUnderstandReply()'); await ev('aiApplyReply()'); await b.sleep(1500);
        check('la página 1 es la izquierda y la 2 la derecha', (await ev('state.left.modules.headline.text')) === 'Izquierda' && (await ev('state.modules.headline.text')) === 'Derecha');
        await ev('toggleSpreadView()'); await b.sleep(600);

        // ---- Fanzine: ocho páginas y reverso ----
        await ev('toggleZineMode()'); await b.sleep(2500);
        await ev('openAiDialog()');
        const zPrompt = await ev("document.getElementById('ai-prompt').value");
        check('en el fanzine el prompt pide 8 páginas y el reverso, con los campos de cada plantilla', /de 9 páginas|9 páginas/.test(zPrompt) && /\[PÁGINA 8\] \(contraportada\)/.test(zPrompt) && /\[REVERSO\]/.test(zPrompt) && /\[PÁGINA 1\] \(portada\)/.test(zPrompt), zPrompt.slice(0, 500));
        const caps = await J(`aiTargets().map(t => [t.number, t.fields.map(f => f.tag + ':' + f.max).join(',')])`);
        check('cada página pide los campos de todas las plantillas de su papel (portada, interior, contraportada), no solo los de la actual', caps[0][1].includes('CABECERA') && !caps[0][1].includes('CITA') && ['TITULAR', 'CUERPO', 'CITA', 'AUTOR'].every(t => caps[2][1].includes(t)) && caps[7][1].includes('COLOFON'), JSON.stringify(caps));
        const bodyMax = parseInt((caps[1][1].match(/CUERPO:(\d+)/) || [])[1], 10);
        check('el máximo de caracteres del cuerpo A7 es realista (150–700)', bodyMax >= 150 && bodyMax <= 700, JSON.stringify(caps[1]));
        const zr = ['[TEMA]\nTecnología'];
        for (let i = 1; i <= 8; i++) zr.push(`[PÁGINA ${i}]\n[TITULAR]\nTitular ${i}\n[CUERPO]\nCuerpo de la página ${i} sobre telescopios y cohetes espaciales.\n[FOTO]\ntelescopio cohete galaxia`);
        zr.push('[REVERSO]\n[TITULAR]\nCartel final\n[CUERPO]\nTexto del cartel.');
        await setValue('ai-reply', zr.join('\n'));
        await ev('aiUnderstandReply()');
        const zprev = await ev("document.getElementById('ai-preview').innerText");
        check('la vista previa lista las 8 páginas y el reverso', /Página 8/.test(zprev) && /Reverso/.test(zprev), zprev.slice(0, 300));
        await ev('aiApplyReply()'); await b.sleep(3500);
        const zres = await J(`zinePageKeys().map(k => [pageData(k).modules.headline.text, pageData(k).modules.body1.text.slice(0, 20)])`);
        check('cada panel recibe su propio texto', zres.slice(0, 8).every((r, i) => r[0] === 'Titular ' + (i + 1)) && zres[8][0] === 'Cartel final', JSON.stringify(zres));
        const ztheme = await J(`({ theme: state.currentTheme, imgs: zinePageKeys().flatMap(k => ['heroImg', 'secondaryImg'].map(p => bankImageOf(pageData(k).modules[p]) && bankImageOf(pageData(k).modules[p]).theme)) })`);
        check('la temática y las fotos siguen a las palabras clave (tecnología)', ztheme.theme === 'technology' && ztheme.imgs.filter(t => t === 'technology').length >= 14, JSON.stringify(ztheme));
        await ev('zineSelect(0)'); await b.sleep(600);
        await b.screenshot(path.join(OUT, 'ia_fanzine.png'));
        const over = await J(`document.querySelectorAll('#editorial-grid [data-fit-role="body-copy"]').length`);
        check('la portada sigue dibujada tras aplicar', over >= 0 && (await ev("document.querySelectorAll('#editorial-grid .module-cell').length")) >= 3);

        // ---- La respuesta no depende de la plantilla visible: lo que no se ve ahora se guarda y aparece al cambiar de plantilla ----
        await ev('openAiDialog()');
        const long = 'Frase uno bastante larga para el panel. Frase dos también larga y descriptiva. ' + 'Frase tres que ya no debería entrar en el espacio de una página pequeña de fanzine. '.repeat(8);
        await setValue('ai-reply', '[PÁGINA 2]\n[TITULAR]\nTitular dos\n[CITA]\n«Una cita que hoy no se ve»\n[AUTOR]\nALGUIEN\n[CUERPO]\n' + long + '\n[REVERSO]\n[CUERPO]\n' + long.repeat(3));
        await ev('aiUnderstandReply()');
        const prev2 = await ev("document.getElementById('ai-preview').innerText");
        check('la vista previa avisa del recorte por frases y de lo que no se ve en la plantilla actual', /recortado por frases/.test(prev2) && /se verá si cambia la plantilla|no se ve en la plantilla actual/.test(prev2), prev2.slice(0, 500));
        await ev('aiApplyReply()'); await b.sleep(2500);
        const cut = await J("({ body: pageData('z1').modules.body1.text, quote: pageData('z1').modules.quote.text, poster: pageData('z8').modules.body1.text.length, posterMax: aiTargets()[8].fields.find(f => f.tag === 'CUERPO').max, max: aiTargets()[1].fields.find(f => f.tag === 'CUERPO').max })");
        check('el cuerpo se recorta por frases completas y termina en punto', cut.body.length <= cut.max * 1.1 + 1 && /\.$/.test(cut.body) && /Frase dos/.test(cut.body), JSON.stringify(cut));
        check('la cita se guarda aunque la plantilla actual de esa página no la muestre', cut.quote === '«Una cita que hoy no se ve»');
        check('el cuerpo del reverso también se ajusta a su máximo', cut.poster <= cut.posterMax * 1.1 + 1, JSON.stringify(cut));
        for (let i = 0; i < 6; i++) { await ev('randomizeEditorialLayout()'); await b.sleep(300); }
        const roles = await J("zinePageKeys().map((k, i) => [i, pageData(k).currentTemplateIndex])");
        check('Aleatorio mantiene el papel de cada página (portada 0, interiores 1–2, contraportada 3)', roles[0][1] === 0 && roles[7][1] === 3 && roles.slice(1, 7).every(r => r[1] === 1 || r[1] === 2), JSON.stringify(roles));

        // ---- Persistencia ----
        await ev('flushSave()');
        await b.goto(APP_URL); await b.sleep(2000);
        check('al recargar se conserva el contenido aplicado', (await ev("zineActive() && state.zine.cur === 0 ? pageData('z3').modules.headline.text : ''")) === 'Titular 4');

        const errs = b.errors().filter(e => !e.includes('blob:null'));
        check('sin errores de consola', errs.length === 0, JSON.stringify(errs));
    } catch (e) { fail++; console.log('FALLO GENERAL', e.stack || e.message, JSON.stringify(b.errors())); }
    console.log(`\nRESULTADO: ${pass} ok, ${fail} fallos`);
    b.close();
})();
