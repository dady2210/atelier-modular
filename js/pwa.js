// Registro de Service Worker (PWA) e instalación como aplicación de escritorio/móvil.
// Solo se registra sobre http(s)://localhost, 127.0.0.1 o https:// (nunca en file://).

const pwaState = {
    deferredPrompt: null,
    installed: false,
    swReady: false
};

function isPwaSupportedOrigin() {
    if (typeof location === 'undefined') return false;
    return location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
}

function syncPwaUI() {
    const installBtns = [document.getElementById('btn-pwa-install'), document.getElementById('btn-pwa-install-menu')].filter(Boolean);
    const canInstall = !!pwaState.deferredPrompt && !pwaState.installed;
    installBtns.forEach(btn => {
        btn.classList.toggle('hidden', !canInstall);
    });
    const badge = document.getElementById('pwa-status-badge');
    if (badge) {
        if (pwaState.installed) {
            badge.textContent = 'App instalada · Offline listo';
            badge.className = 'text-[9.5px] font-mono text-emerald-400';
        } else if (pwaState.swReady) {
            badge.textContent = 'PWA activa · Offline listo';
            badge.className = 'text-[9.5px] font-mono text-emerald-400';
        } else if (!isPwaSupportedOrigin()) {
            badge.textContent = 'Modo archivo local · usa npm start para PWA';
            badge.className = 'text-[9.5px] font-mono text-zinc-500';
        } else {
            badge.textContent = 'Preparando caché offline…';
            badge.className = 'text-[9.5px] font-mono text-zinc-400';
        }
    }
}

async function promptInstallPwa() {
    const promptEv = pwaState.deferredPrompt;
    if (!promptEv) {
        if (typeof showToast === 'function') showToast('Abre el menú del navegador → «Instalar Atelier Modular»');
        return false;
    }
    try {
        promptEv.prompt();
        const choice = await promptEv.userChoice;
        pwaState.deferredPrompt = null;
        if (choice && choice.outcome === 'accepted') {
            pwaState.installed = true;
            if (typeof showToast === 'function') showToast('Atelier Modular instalado');
        }
        syncPwaUI();
        return !!(choice && choice.outcome === 'accepted');
    } catch (err) {
        pwaState.deferredPrompt = null;
        syncPwaUI();
        return false;
    }
}

function setupPwa() {
    if (typeof window === 'undefined') return;
    if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) {
        pwaState.installed = true;
    }
    window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        pwaState.deferredPrompt = e;
        syncPwaUI();
    });
    window.addEventListener('appinstalled', () => {
        pwaState.installed = true;
        pwaState.deferredPrompt = null;
        syncPwaUI();
    });
    if (isPwaSupportedOrigin() && 'serviceWorker' in navigator) {
        navigator.serviceWorker.register('./sw.js', { scope: './' })
            .then(() => navigator.serviceWorker.ready)
            .then(() => {
                pwaState.swReady = true;
                syncPwaUI();
            })
            .catch((err) => {
                console.warn('Service Worker no registrado:', err);
                syncPwaUI();
            });
    }
    syncPwaUI();
}

document.addEventListener('DOMContentLoaded', setupPwa);
