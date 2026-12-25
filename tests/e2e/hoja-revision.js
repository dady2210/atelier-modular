'use strict';

// Prueba E2E del botón «Abrir en Atelier» de la hoja de revisión del MCP: la hoja (file://) abre la aplicación servida por http,
// le entrega el proyecto y la aplicación lo carga en el editor tras la confirmación.
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createStaticServer } = require('../../scripts/serve.js');
const { renderReviewHtml } = require('../../mcp-atelier/lib/verify.js');

let pass = 0, fail = 0;
const check = (n, c, x = '') => { (c ? pass++ : fail++); console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  → ' + x)); };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const CANDIDATES = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].filter(Boolean);
const CHROME = CANDIDATES.find(p => fs.existsSync(p));

(async () => {
    const server = createStaticServer();
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    const appUrl = `http://127.0.0.1:${server.address().port}/Grilla.html`;
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hoja-'));
    let proc;
    try {
        // Un proyecto real de Redes de 2 placas con un titular reconocible.
        const { crearPiezas } = require('../../mcp-atelier/lib/render-pieces.js');
        const made = await crearPiezas({ carpeta: 'hoja-prueba', piezas: [{ id: 'pz', titulo: 'Titular de prueba', texto: 'Titular de prueba ÚNICO\nUna bajada de prueba para la hoja de revisión.\n\nPrimer párrafo con contenido suficiente para dos placas.\n\nSegundo párrafo con más contenido para la segunda placa.', placas: 2 }] }, { outBase: tmp });
        check('el MCP genera la hoja con el botón y el proyecto embebido', made.ok && fs.existsSync(made.hojaDeRevision), JSON.stringify(made).slice(0, 300));
        const html = fs.readFileSync(made.hojaDeRevision, 'utf8').replace(/http:\/\/127\.0\.0\.1:4173\/Grilla\.html/g, appUrl);
        check('la hoja lleva «Abrir en Atelier» y un bloque JSON con el proyecto', /data-open="0"/.test(html) && /id="proy-0"/.test(html) && /proyecto\.json/.test(html));
        const hojaFile = path.join(tmp, 'revision.html');
        fs.writeFileSync(hojaFile, html);

        const port = 9300 + Math.floor(Math.random() * 600);
        proc = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${fs.mkdtempSync(path.join(tmp, 'cr-'))}`, '--window-size=1440,900', '--no-first-run', '--disable-gpu', 'about:blank'], { stdio: 'ignore' });
        let version;
        for (let i = 0; i < 50 && !version; i++) { try { version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); } catch (e) { await sleep(200); } }
        const ws = new WebSocket(version.webSocketDebuggerUrl);
        await new Promise(r => ws.addEventListener('open', r));
        let id = 0; const pending = new Map(); const events = [];
        ws.addEventListener('message', (m) => { const msg = JSON.parse(m.data); if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); } else if (msg.method) events.push(msg); });
        const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => { const i = ++id; pending.set(i, (msg) => msg.error ? reject(new Error(method + ': ' + JSON.stringify(msg.error))) : resolve(msg.result)); ws.send(JSON.stringify(Object.assign({ id: i, method, params }, sessionId ? { sessionId } : {}))); });
        const evalIn = async (sessionId, expression, userGesture = false) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture }, sessionId); if (r.exceptionDetails) throw new Error('JS: ' + (r.exceptionDetails.exception && r.exceptionDetails.exception.description)); return r.result.value; };

        // Se abre la hoja y se pide que las ventanas nuevas arranquen en pausa para fijar el «sí» del cuadro de confirmación antes de que cargue.
        // Toda ventana nueva arranca en pausa: así el «sí» del cuadro de confirmación queda fijado antes de que cargue la página.
        await send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
        const sessions = [];
        const seen = new Set();
        let stop = false;
        const attachLoop = (async () => {
            while (!stop) {
                for (const e of events) {
                    if (e.method === 'Target.attachedToTarget' && e.params.targetInfo.type === 'page' && !seen.has(e.params.sessionId)) {
                        seen.add(e.params.sessionId);
                        const sid = e.params.sessionId;
                        await send('Page.enable', {}, sid); await send('Runtime.enable', {}, sid);
                        await send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__confirms = []; window.confirm = (m) => { window.__confirms.push(m); return true; };' }, sid);
                        await send('Runtime.runIfWaitingForDebugger', {}, sid);
                        sessions.push(sid);
                    }
                }
                await sleep(30);
            }
        })();
        await send('Target.createTarget', { url: 'about:blank' });
        for (let i = 0; i < 100 && !sessions.length; i++) await sleep(50);
        const hoja = sessions[0];
        let popup = null;
        await send('Page.navigate', { url: require('node:url').pathToFileURL(hojaFile).href }, hoja);
        for (let i = 0; i < 100; i++) { try { if (await evalIn(hoja, "document.readyState === 'complete' && !!document.querySelector('button[data-open]')")) break; } catch (e) { /* cargando */ } await sleep(100); }
        await evalIn(hoja, "document.querySelector('button[data-open]').click()", true);
        for (let i = 0; i < 100 && !popup; i++) {
            for (const sid of sessions.slice(1)) { if (/abrir=revision/.test(await evalIn(sid, 'location.href').catch(() => ''))) popup = sid; }
            if (!popup) await sleep(100);
        }
         stop = true; await attachLoop;
        check('al pulsar el botón se abre Atelier en una ventana nueva', !!popup);
        let cargado = null;
        for (let i = 0; i < 200 && popup; i++) {
            try { cargado = await evalIn(popup, "JSON.stringify({ n: (window.__confirms || []).length, msg: (window.__confirms || [])[0] || '', json: JSON.stringify(state).toLowerCase().includes('titular de prueba') && !!state.social && state.social.active !== false })"); if (JSON.parse(cargado).json) break; } catch (e) { /* cargando */ }
            await sleep(250);
        }
        const c = cargado ? JSON.parse(cargado) : {};
        check('Atelier pide confirmar antes de reemplazar el trabajo abierto', c.n === 1 && /Titular de prueba/.test(c.msg), cargado);
        check('el proyecto de la hoja queda cargado en el editor (modo Redes, con su texto)', c.json === true, cargado);
        const modo = popup ? await evalIn(popup, "JSON.stringify({ redes: typeof socialActive === 'function' && socialActive(), count: state.social && state.social.count })") : '{}';
        check('el carrusel de 2 placas se reabre en modo Redes', JSON.parse(modo).redes === true && JSON.parse(modo).count === 2, modo);

        // Un mensaje de una ventana que no es la que abrió Atelier se ignora.
        const { targetId: t2 } = await send('Target.createTarget', { url: appUrl });
        const { sessionId: s2 } = await send('Target.attachToTarget', { targetId: t2, flatten: true });
        await send('Runtime.enable', {}, s2);
        await sleep(3500);
        await evalIn(s2, "window.__confirms = []; window.confirm = (m) => { window.__confirms.push(m); return true; }; window.postMessage({ type: 'atelier-proyecto', nombre: 'x', proyecto: {} }, '*'); 1");
        await sleep(500);
        check('sin ventana de origen no se acepta ningún proyecto', (await evalIn(s2, 'window.__confirms.length')) === 0);
        ws.close();
    } catch (e) {
        check('la prueba terminó sin excepción', false, e.stack || e.message);
    } finally {
        if (proc) proc.kill();
        server.close();
        try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* ya no existe */ }
    }
    console.log(`RESULTADO: ${pass} ok, ${fail} fallos`);
    process.exit(fail ? 1 : 0);
})();
