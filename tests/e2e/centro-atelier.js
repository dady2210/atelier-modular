'use strict';

// Prueba E2E del botón «Editar en Atelier» del Centro de marca: el Centro (servido por http) abre Atelier en otra ventana, le entrega el
// proyecto de la pieza y Atelier lo carga tras la confirmación. Usa los resultados reales de salida-atelier/ (si faltan, se omite).
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createStaticServer } = require('../../scripts/serve.js');

let pass = 0, fail = 0;
const check = (n, c, x = '') => { (c ? pass++ : fail++); console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  → ' + x)); };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const CANDIDATES = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].filter(Boolean);
const CHROME = CANDIDATES.find(p => fs.existsSync(p));
const CLAVE = 'visual-2-collage/herramienta-ventana';

(async () => {
    if (!fs.existsSync(path.join(__dirname, '..', '..', 'salida-atelier', ...CLAVE.split('/'), 'proyecto.json'))) { console.log('SKIP: faltan los resultados de ' + CLAVE); process.exit(0); }
    const atelier = createStaticServer();
    await new Promise(r => atelier.listen(0, '127.0.0.1', r));
    process.env.ATELIER_URL = `http://127.0.0.1:${atelier.address().port}/Grilla.html`;
    const centro = require('../../kit-marca/centro.js');
    centro.generar();
    const puertoCentro = 4300 + Math.floor(Math.random() * 500);
    const srv = centro.servir({ puerto: puertoCentro });
    await sleep(400);
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'centro-'));
    let proc;
    try {
        const port = 9300 + Math.floor(Math.random() * 600);
        proc = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${fs.mkdtempSync(path.join(tmp, 'cr-'))}`, '--window-size=1440,900', '--no-first-run', '--disable-gpu', 'about:blank'], { stdio: 'ignore' });
        let version;
        for (let i = 0; i < 50 && !version; i++) { try { version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); } catch (e) { await sleep(200); } }
        const ws = new WebSocket(version.webSocketDebuggerUrl);
        await new Promise(r => ws.addEventListener('open', r));
        let id = 0; const pending = new Map(); const events = [];
        ws.addEventListener('message', (m) => { const msg = JSON.parse(m.data); if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); } else if (msg.method) events.push(msg); });
        const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => { const i = ++id; pending.set(i, (msg) => msg.error ? reject(new Error(method + ': ' + JSON.stringify(msg.error))) : resolve(msg.result)); ws.send(JSON.stringify(Object.assign({ id: i, method, params }, sessionId ? { sessionId } : {}))); });
        const evalIn = async (sessionId, expression, userGesture = false) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture }, sessionId); if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' ' + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || '')); return r.result.value; };

        await send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
        const sessions = [], seen = new Set(); let stop = false;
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
        const pagina = sessions[0];
        await send('Page.navigate', { url: `http://127.0.0.1:${puertoCentro}/` }, pagina);
        for (let i = 0; i < 100; i++) { try { if (await evalIn(pagina, "document.readyState === 'complete' && !!document.querySelector('[data-atelier]')")) break; } catch (e) { /* cargando */ } await sleep(100); }
        await sleep(600);
        const botones = await evalIn(pagina, "JSON.stringify([].map.call(document.querySelectorAll('#inicio [data-atelier]'), b => ({ clave: b.dataset.atelier, visible: getComputedStyle(b).display !== 'none' })))");
        check('la sugerencia de Inicio ofrece «Editar en Atelier» (visible en la PC con el servidor local)', JSON.parse(botones).some(b => b.visible), botones);
        check('la sugerencia ofrece también «Agendar» y «Ver calendario»', await evalIn(pagina, "!!document.querySelector('#inicio [data-agendar]') && !!document.querySelector('#inicio a[href=\"#calendario\"]')"));

        let popup = null;
        await evalIn(pagina, "document.querySelector('#inicio [data-atelier]').click()", true);
        for (let i = 0; i < 100 && !popup; i++) {
            for (const sid of sessions.slice(1)) { if (/abrir=revision/.test(await evalIn(sid, 'location.href').catch(() => ''))) popup = sid; }
            if (!popup) await sleep(100);
        }
        stop = true; await attachLoop;
        check('al pulsar el botón se abre Atelier en una ventana nueva', !!popup);
        let cargado = null;
        for (let i = 0; i < 240 && popup; i++) {
            try { cargado = await evalIn(popup, "JSON.stringify({ n: (window.__confirms || []).length, msg: (window.__confirms || [])[0] || '', redes: typeof socialActive === 'function' && socialActive(), count: state.social && state.social.count })"); if (JSON.parse(cargado).n === 1 && JSON.parse(cargado).redes) break; } catch (e) { /* cargando */ }
            await sleep(250);
        }
        const c = cargado ? JSON.parse(cargado) : {};
        check('Atelier pide confirmar antes de reemplazar el trabajo abierto', c.n === 1 && /herramienta-ventana/.test(c.msg), cargado);
        check('el proyecto de la pieza queda cargado en el editor (modo Redes, 4 placas)', c.redes === true && c.count === 4, cargado);
        ws.close();
    } catch (e) {
        check('la prueba terminó sin excepción', false, e.stack || e.message);
    } finally {
        if (proc) proc.kill();
        srv.close(); atelier.close();
        delete process.env.ATELIER_URL; try { centro.generar(); } catch (e) { /* la página se regenera con la dirección normal */ }
        try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* ya no existe */ }
    }
    console.log(`RESULTADO: ${pass} ok, ${fail} fallos`);
    process.exit(fail ? 1 : 0);
})();
