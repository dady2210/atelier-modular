// Mini cliente CDP para probar la app en Chrome headless.
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

// Chrome/Chromium: variable de entorno CHROME_PATH, o las rutas habituales de Windows, macOS y Linux.
const CANDIDATES = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'
].filter(Boolean);
const CHROME = CANDIDATES.find(p => fs.existsSync(p));
if (!CHROME) throw new Error('No se encontró Chrome: define CHROME_PATH');

const APP_URL = require('node:url').pathToFileURL(path.join(__dirname, '..', '..', 'Grilla.html')).href;
const OUT = path.join(os.tmpdir(), 'atelier-e2e'); // capturas y ficheros generados
fs.mkdirSync(OUT, { recursive: true });

async function launch({ port = 9300 + Math.floor(Math.random() * 600), width = 1440, height = 900 } = {}) {
    const userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-'));
    const proc = spawn(CHROME, [
        '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${userDir}`,
        `--window-size=${width},${height}`, '--no-first-run', ...(process.env.CDP_GPU ? [] : ['--disable-gpu']), '--hide-scrollbars', 'about:blank'
    ], { stdio: 'ignore' });

    let targets;
    for (let i = 0; i < 50; i++) {
        try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); if (targets.length) break; } catch (e) { /* aún no */ }
        await new Promise(r => setTimeout(r, 200));
    }
    const page = targets.find(t => t.type === 'page');
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise(r => ws.addEventListener('open', r));

    let id = 0;
    const pending = new Map();
    const events = [];
    ws.addEventListener('message', (m) => {
        const msg = JSON.parse(m.data);
        if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
        else if (msg.method) events.push(msg);
    });
    const send = (method, params = {}) => new Promise((resolve, reject) => {
        const myId = ++id;
        pending.set(myId, (msg) => msg.error ? reject(new Error(method + ': ' + JSON.stringify(msg.error))) : resolve(msg.result));
        ws.send(JSON.stringify({ id: myId, method, params }));
    });
    await send('Runtime.enable'); await send('Page.enable'); await send('Log.enable');

    const evaluate = async (expression) => {
        const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
        if (r.exceptionDetails) throw new Error('JS: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
        return r.result.value;
    };
    const sleep = (ms) => new Promise(r => setTimeout(r, ms));
    const screenshot = async (file, clip) => {
        const r = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) });
        fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
    };
    const errors = () => events.filter(e =>
        e.method === 'Runtime.exceptionThrown' ||
        (e.method === 'Runtime.consoleAPICalled' && ['error'].includes(e.params.type)) ||
        (e.method === 'Log.entryAdded' && e.params.entry.level === 'error')
    ).map(e => e.method === 'Runtime.exceptionThrown'
        ? 'EXC ' + (e.params.exceptionDetails.exception?.description || e.params.exceptionDetails.text)
        : e.method === 'Runtime.consoleAPICalled'
            ? 'console.error ' + e.params.args.map(a => a.value ?? a.description).join(' ')
            : 'log ' + e.params.entry.text + ' ' + (e.params.entry.url || ''));
    // Navega y espera a que la aplicación esté lista (scripts cargados, fuentes listas y hoja dibujada).
    const goto = async (url, { timeout = 90000, settle = 900 } = {}) => {
        await send('Page.navigate', { url });
        const t0 = Date.now();
        for (;;) {
            try {
                const ok = await evaluate("typeof applyAllFromState === 'function' && typeof state !== 'undefined' && document.readyState === 'complete' && document.fonts.status === 'loaded' && document.querySelectorAll('#editorial-grid .module-cell').length > 0");
                if (ok) break;
            } catch (e) { /* la página aún se está cargando */ }
            if (Date.now() - t0 > timeout) throw new Error('La aplicación no terminó de cargar en ' + timeout + ' ms');
            await sleep(250);
        }
        await sleep(settle);
    };
    const close = () => { try { ws.close(); } catch (e) {} proc.kill(); };
    return { send, evaluate, sleep, screenshot, errors, events, close, goto };
}

module.exports = { launch, APP_URL, OUT };
