// Fuente RSS / Atom del Director de Arte: lee un feed (enlace, archivo o XML pegado), deja elegir las notas y las entrega al
// análisis como una antología. El análisis del XML vive en js/lib/feed.js; aquí solo hay interfaz.

const feedState = { items: [], selected: new Set(), feeds: [] };

function feedStatus(html) {
    const el = document.getElementById('ad-feed-status');
    if (el) el.innerHTML = html || '';
}

function feedAddResult(res, label) {
    if (!res.ok) {
        feedStatus(`<div class="text-rose-300">${escapeHtml(label ? label + ': ' : '')}${escapeHtml(res.error)}</div>`);
        return false;
    }
    feedState.feeds.push({ title: res.title, format: res.format, license: res.license, count: res.items.length });
    feedState.items = Feed.mergeItems([feedState.items, res.items]);
    feedRender();
    const full = res.items.filter(i => !i.summaryOnly).length;
    feedStatus(
        feedState.feeds.map(f => `<div><span class="text-emerald-400">${escapeHtml(f.title)}</span> · ${f.format.toUpperCase()} · ${f.count} notas${f.license ? ' · licencia: ' + escapeHtml(f.license) : ' · <span class="text-amber-300">sin licencia declarada</span>'}</div>`).join('') +
        (full < res.items.length ? `<div class="text-amber-300">${res.items.length - full} de ${res.items.length} notas traen solo un resumen: aportan poco texto (se marcan en la lista).</div>` : '')
    );
    return true;
}

function feedReadPasted() {
    const xml = document.getElementById('ad-feed-xml')?.value || '';
    feedAddResult(Feed.parseFeed(xml));
}

async function feedReadFiles(files) {
    for (const file of Array.from(files || [])) {
        try { feedAddResult(Feed.parseFeed(await file.text()), file.name); }
        catch (e) { feedStatus(`<div class="text-rose-300">No se pudo leer ${escapeHtml(file.name)}.</div>`); }
    }
}

async function feedReadUrl() {
    const url = (document.getElementById('ad-feed-url')?.value || '').trim();
    if (!/^https?:\/\//i.test(url)) { feedStatus('<div class="text-rose-300">Escribe un enlace que empiece por http:// o https://</div>'); return; }
    feedStatus('<div>Leyendo…</div>');
    try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 15000);
        const res = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml' } });
        clearTimeout(timer);
        if (!res.ok) { feedStatus(`<div class="text-rose-300">El sitio respondió ${res.status}.</div>`); return; }
        feedAddResult(Feed.parseFeed(await res.text()), url);
    } catch (e) {
        feedStatus('<div class="text-rose-300">El navegador no pudo leer ese enlace: muchos sitios no permiten que otra página lea su feed (CORS). Ábrelo en otra pestaña, copia el XML y pégalo en «Pegar el XML», o guárdalo como archivo y súbelo.</div>');
    }
}

function feedVisibleItems() {
    return Feed.filterItems(feedState.items, {
        query: document.getElementById('ad-feed-query')?.value || '',
        hideSummaryOnly: !!document.getElementById('ad-feed-hide-summary')?.checked
    });
}

function feedRender() {
    const tools = document.getElementById('ad-feed-tools');
    const list = document.getElementById('ad-feed-list');
    if (tools) tools.classList.toggle('hidden', !feedState.items.length);
    if (!list) return;
    const visible = feedVisibleItems();
    list.innerHTML = visible.map(it => {
        const on = feedState.selected.has(it.id);
        const meta = [it.source, it.dateLabel, it.author].filter(Boolean).map(escapeHtml).join(' · ');
        const size = it.summaryOnly
            ? '<span class="text-amber-300">solo resumen</span>'
            : `${Math.max(1, Math.round(it.chars / 1000 * 10) / 10)} k caracteres`;
        return `<label class="flex items-start gap-2 rounded border ${on ? 'border-emerald-500/60 bg-emerald-500/10' : 'border-zinc-800 bg-zinc-900/60'} p-1.5 cursor-pointer">` +
            `<input type="checkbox" data-feed-id="${escapeHtml(it.id)}" ${on ? 'checked' : ''} onchange="feedToggle(this.dataset.feedId, this.checked)" class="mt-0.5 w-3 h-3 accent-emerald-500">` +
            `<span class="min-w-0 flex-1"><span class="block text-[11px] font-semibold text-zinc-100 leading-snug">${escapeHtml(it.title)}</span>` +
            `<span class="block text-[9.5px] text-zinc-400">${meta} · ${size}</span></span></label>`;
    }).join('') || '<div class="text-[10px] text-zinc-500">Ninguna nota coincide con el filtro.</div>';
    const btn = document.getElementById('ad-feed-use');
    if (btn) btn.textContent = `Armar con ${feedState.selected.size} ${feedState.selected.size === 1 ? 'nota marcada' : 'notas marcadas'}`;
}

function feedToggle(id, on) {
    if (on) feedState.selected.add(id); else feedState.selected.delete(id);
    feedRender();
}

function feedSelectAll(on) {
    feedVisibleItems().forEach(it => { if (on) feedState.selected.add(it.id); else feedState.selected.delete(it.id); });
    feedRender();
}

function feedClear() {
    feedState.items = [];
    feedState.selected.clear();
    feedState.feeds = [];
    feedStatus('');
    feedRender();
}

/** Las notas marcadas pasan a «Contenido y formato» y se analizan como una antología. */
function feedUseSelected() {
    const picked = feedState.items.filter(it => feedState.selected.has(it.id));
    if (!picked.length) { feedStatus('<div class="text-amber-300">Marca al menos una nota.</div>'); return; }
    const ant = Feed.buildAnthology(picked, { title: (document.getElementById('ad-feed-title')?.value || '').trim() || undefined });
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
    set('ad-topic', ant.title);
    set('ad-title', ant.title);
    set('ad-raw-text', ant.rawText);
    adState.anthology = ant.anthology;
    adState.formatTouched = adState.formatTouched || false;
    runContentAnalysis({ silent: true });
    const a = adState.analysis;
    if (typeof showToast === 'function') showToast(`Antología lista: ${picked.length} ${picked.length === 1 ? 'nota' : 'notas'}, ${a.wordCount} palabras`);
    const full = picked.filter(p => p.summaryOnly).length;
    feedStatus(`<div class="text-emerald-400">Se armó la antología con ${picked.length} notas (${a.wordCount} palabras)${full ? `. ${full} traen solo resumen.` : '.'} Sigue en «Contenido y formato»: elige modo y formato, y usa las propuestas.</div>`);
}

/** Prompt para que una IA redacte divulgación original con las notas marcadas como fuentes. */
function feedCopyWritePrompt() {
    const picked = feedState.items.filter(it => feedState.selected.has(it.id));
    if (!picked.length) { feedStatus('<div class="text-amber-300">Marca primero las notas que servirán de fuente.</div>'); return null; }
    const prompt = Feed.buildWritePrompt(picked, {
        format: document.getElementById('ad-feed-write-format')?.value,
        topic: document.getElementById('ad-feed-write-topic')?.value
    });
    const out = document.getElementById('ad-feed-write-prompt');
    if (out) out.value = prompt;
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(prompt).catch(() => {});
    if (typeof showToast === 'function') showToast('Prompt de redacción copiado: pégalo en tu IA y trae su texto');
    return prompt;
}

const FEED_WRITE_MODES = { carousel: { mode: 'social', pages: 8 }, article: { mode: 'magazine', pages: 4 }, zine: { mode: 'zine', pages: 9 } };

/** El texto de la IA pasa a «Contenido y formato»; el modo se ajusta al formato pedido (carrusel → Redes, 8 placas). */
function feedUseAiReply() {
    const reply = (document.getElementById('ad-feed-write-reply')?.value || '').trim();
    if (!reply) { feedStatus('<div class="text-amber-300">Pega primero el texto que redactó la IA.</div>'); return; }
    const cfg = FEED_WRITE_MODES[document.getElementById('ad-feed-write-format')?.value] || FEED_WRITE_MODES.article;
    const modeEl = document.getElementById('ad-mode');
    if (modeEl) { modeEl.value = cfg.mode; syncAdFormatToMode(cfg.mode); }
    const pagesEl = document.getElementById('ad-pages');
    if (pagesEl && cfg.mode !== 'zine') pagesEl.value = String(cfg.pages);
    const raw = document.getElementById('ad-raw-text');
    if (raw) raw.value = reply;
    adState.anthology = null;
    const first = reply.split('\n').find(l => l.trim()) || '';
    const title = document.getElementById('ad-title');
    if (title) title.value = first.trim().slice(0, 120);
    runContentAnalysis({ silent: true });
    const a = adState.analysis;
    const srcs = a.cleanup && a.cleanup.sources && a.cleanup.sources.length ? ` · fuentes citadas: ${escapeHtml(a.cleanup.sources.join('; '))}` : ' · <span class="text-amber-300">la IA no citó fuentes</span>';
    feedStatus(`<div class="text-emerald-400">Texto de la IA listo (${a.wordCount} palabras, ${a.metrics.length} cifras, ${a.quotes.length} citas${srcs}). Modo: ${escapeHtml(cfg.mode)}.</div>`);
}

// Si el texto se edita a mano, la antología deja de corresponder a él: se suelta para no rotular páginas con notas equivocadas.
document.addEventListener('DOMContentLoaded', () => {
    const raw = document.getElementById('ad-raw-text');
    if (raw) raw.addEventListener('input', () => { if (adState.anthology) { adState.anthology = null; feedStatus('<div class="text-zinc-400">El texto se editó a mano: se dejó de rotular las páginas con las notas del feed.</div>'); } });
});
