// ARM Portfolio Web : structure de la page, navigation, réglages, connexion
import { LANG, setLang, tr, translatePage, startObserver } from './i18n.js?v=32';
import { store, init, setView, loadLive, signIn, signOut, upsert } from './data.js?v=32';
import * as C from './calc.js?v=32';
import { $, $$, S, compute, toast, esc, fmt, pct, tone, frDate, frDateTime, lastSession } from './ui.js?v=32';
import { clearCharts, mode } from './charts.js?v=32';
import { viewDashboard, viewReplay, viewPositions, viewTitle, stopReplay } from './views1.js?v=32';
import { viewRisk, viewStress, viewOptions, viewHistory, viewMandate } from './views2.js?v=32';
import { viewOrder, viewAssumptions } from './views3.js?v=32';

// ---------- Navigation ----------
const ROUTES = [
  ['', 'Tableau de bord', viewDashboard], ['rejouer', 'Rejouer le projet', viewReplay], ['positions', 'Positions', viewPositions], ['risque', 'Risque et VaR', viewRisk], ['stress', 'Stress tests', viewStress],
  ['options', 'Options', viewOptions], ['historique', 'Historique', viewHistory], ['mandat', 'Mandat et alertes', viewMandate], ['ordre', 'Passer un ordre', viewOrder], ['hypotheses', 'Hypothèses', viewAssumptions], ['titre', 'Fiche titre', viewTitle, true],
];
const route = () => location.hash.replace(/^#\/?/, '').split('?')[0];
export const params = () => new URLSearchParams(location.hash.split('?')[1] || '');

const lastPx = new Map();
function renderTicker() {
  const el = $('#ticker'); if (!el || !S.data) return;
  const held = new Set([...S.val.stocks.map(s => s.ticker), 'SX5E', 'SXXP', 'EURUSD']);
  const list = S.data.instruments.filter(i => (S.live ? i.selected !== false : held.has(i.ticker)) && S.mkt.spot(i.ticker)).sort((a, b) => (b.kind === 'index') - (a.kind === 'index') || a.ticker.localeCompare(b.ticker));
  const items = list.map(i => { const p = S.mkt.spot(i.ticker), pc = S.mkt.prevClose(i.ticker), ch = pc ? p / pc - 1 : null; const label = i.kind === 'index' || i.kind === 'fx' ? i.name.replace(' (ETF EXSA)', '') : i.ticker;
    const k = store.view + i.ticker, old = lastPx.get(k); lastPx.set(k, p); const fl = old != null && p !== old ? (p > old ? ' flash-up' : ' flash-down') : '';
    return `<a class="tk-item${fl}" href="#/titre?tk=${encodeURIComponent(i.ticker)}" tabindex="-1"><b>${esc(label)}</b><span class="num">${fmt(p, p < 10 ? 3 : 2)}</span><span class="num ${tone(ch)}">${pct(ch, 2, true)}</span></a>`; }).join('');
  el.innerHTML = `<div class="tk-track" style="animation-duration:${Math.max(40, list.length * 4)}s">${items}${items}</div>`;
}

// heure des cours : celle des actions, pas celle du bitcoin qui cote la nuit
function quoteTime() { const all = S.data.quotes || []; const day = all.filter(q => !/-(EUR|USD)$/i.test(S.mkt.inst.get(q.ticker)?.yahoo || '')); return (day.length ? day : all).reduce((m, q) => q.updated_at > m ? q.updated_at : m, ''); }
function renderNav() {
  const r = route() === 'titre' ? 'positions' : route(); const link = ([k, l]) => `<a href="#/${k}" class="${k === r ? 'on' : ''}" ${k === r ? 'aria-current="page"' : ''}>${l}</a>`; const nav = ROUTES.filter(x => !x[3]).map(link).join('');
  $('#menu').innerHTML = nav; $('#mnav').innerHTML = nav; { const on = $('#mnav .on'), box = $('#mnav'); if (on) box.scrollLeft = on.offsetLeft - (box.clientWidth - on.offsetWidth) / 2; }
  renderTicker(); const u = store.user; const name = store.memberName || (u ? u.email.split('@')[0] : '');
  const qt = S.live ? quoteTime() : ''; const fresh = qt && Date.now() - Date.parse(qt) < 45 * 6e4;
  $('#bar').innerHTML = `<button class="find" id="find" type="button"><span>Rechercher un titre ou une page</span><kbd data-notr>/</kbd></button>
    <div class="vsw" role="group" aria-label="Portefeuille affiché"><button type="button" data-v="final" class="${S.live ? '' : 'on'}" aria-pressed="${!S.live}">Projet rendu</button><button type="button" data-v="live" class="${S.live ? 'on' : ''}" aria-pressed="${!!S.live}">En direct</button></div>
    <span class="pill st ${fresh ? 'ok live' : ''}">${S.live ? `<span class="dot"></span>${store.mode === 'demo' ? 'Mode démo' : `Cours du ${frDateTime(qt)}`}` : `Arrêté au ${frDate(S.asOf)}`}</span><button class="btn sm mset" id="prefs2" type="button">Réglages</button>`;
  $('#foot').innerHTML = `${store.mode === 'demo' && S.live ? '<span class="pill warn">Mode démo</span>' : u && S.live ? `<div class="me"><span class="avatar" data-notr>${esc(name.slice(0, 1).toUpperCase())}</span><span><b data-notr>${esc(name)}</b><span>${store.isMember ? 'Membre du groupe' : 'Lecture seule'}</span></span></div>` : ''}
    ${S.live && store.mode === 'demo' ? '' : u && S.live ? '<button class="btn sm" id="logout" type="button">Se déconnecter</button>' : '<button class="btn sm" id="login" type="button">Connexion du groupe</button>'}<button class="btn sm" id="prefs" type="button">Réglages</button>`;
  $('#login')?.addEventListener('click', loginModal); $('#logout')?.addEventListener('click', async () => { await signOut(); toast('Déconnecté'); });
  $('#prefs').onclick = $('#prefs2').onclick = prefsModal; $('#find').onclick = finder; $$('.vsw button').forEach(b => b.onclick = () => switchView(b.dataset.v));
}
export async function switchView(v) {
  if (v === store.view) return; const box = $('.vsw'); box?.classList.add('wait');
  try { await setView(v); compute(); render(); if (v === 'live' && store.mode === 'demo') toast('Base injoignable : démonstration, rien n\'est enregistré'); } catch (e) { box?.classList.remove('wait'); toast('Erreur : ' + e.message); }
}
export const header = (title, sub = '', tools = '') => `<div class="top"><div><h1>${title}</h1>${sub ? `<div class="sub">${sub}</div>` : ''}</div>${tools ? `<div class="tools">${tools}</div>` : ''}</div>`;

let viewDirty = false, lastRoute = null;
export const rerender = () => { mode.still = true; render(true); mode.still = false; };
function render(keep) {
  viewDirty = false; stopReplay(); clearCharts(); renderNav(); const r = ROUTES.find(x => x[0] === route()) || ROUTES[0]; const el = $('#view'); const y = window.scrollY;
  document.title = `${tr(r[1])} · ARM Portfolio`; el.classList.toggle('in', !keep);
  try { r[2](el); } catch (e) { console.error(e); el.innerHTML = `<div class="banner">Erreur d'affichage : ${esc(e.message)}</div>`; }
  if (keep) window.scrollTo(0, y); else if (lastRoute !== null && lastRoute !== location.hash) window.scrollTo(0, 0); lastRoute = location.hash;
}

// ---------- Fenêtres ----------
export function openModal(html) {
  const back = document.activeElement; const m = document.createElement('div'); m.className = 'modal'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.innerHTML = html; document.body.appendChild(m);
  const rm = m.remove.bind(m); m.remove = () => { rm(); back?.focus?.(); }; m.addEventListener('pointerdown', e => { if (e.target === m) m.remove(); });
  m.addEventListener('keydown', e => { if (e.key !== 'Tab') return; const f = $$('button, input, select, textarea, a[href]', m).filter(x => !x.disabled); if (!f.length) return; const a = f[0], b = f[f.length - 1]; if (e.shiftKey && document.activeElement === a) { b.focus(); e.preventDefault(); } else if (!e.shiftKey && document.activeElement === b) { a.focus(); e.preventDefault(); } });
  setTimeout(() => ($('[autofocus]', m) || $('input, select, textarea, button', m))?.focus(), 0); return m;
}
// recherche : pages et titres, au clavier (touche /)
function finder() {
  const items = [...ROUTES.filter(x => !x[3]).map(([k, l]) => ({ h: '#/' + k, a: tr(l), b: '' })), ...S.data.instruments.map(i => ({ h: '#/titre?tk=' + encodeURIComponent(i.ticker), a: i.name, b: i.ticker }))];
  const m = openModal('<div class="box finder"><input type="search" id="fq" autofocus autocomplete="off" spellcheck="false" placeholder="Titre, code ou page…" aria-label="Rechercher"><div id="fr" role="listbox"></div></div>'); let k = 0, res = [];
  const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); const q = $('#fq', m);
  const draw = () => { const t = norm(q.value.trim()); res = items.filter(i => !t || norm(i.a).includes(t) || norm(i.b).startsWith(t)).slice(0, 9); k = Math.min(k, Math.max(0, res.length - 1)); $('#fr', m).innerHTML = res.length ? res.map((i, j) => `<a href="${esc(i.h)}" role="option" class="${j === k ? 'on' : ''}" aria-selected="${j === k}" data-notr><span>${esc(i.a)}</span><small>${esc(i.b)}</small></a>`).join('') : '<div class="empty">Aucun résultat.</div>'; $$('#fr a', m).forEach(a => a.onclick = () => m.remove()); };
  q.oninput = () => { k = 0; draw(); }; q.onkeydown = e => { if (e.key === 'ArrowDown') k = Math.min(k + 1, res.length - 1); else if (e.key === 'ArrowUp') k = Math.max(k - 1, 0); else if (e.key === 'Enter') { if (res[k]) { m.remove(); location.hash = res[k].h.slice(1); } return; } else return; e.preventDefault(); draw(); }; draw();
}
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { $$('.modal').pop()?.remove(); return; }
  if ((e.key === '/' || (e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey))) && S.data && !$('.modal') && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)) { e.preventDefault(); finder(); }
});

function prefsModal() {
  const theme = document.documentElement.dataset.theme || 'auto'; const opt = (name, v, label, cur) => `<label class="choice"><input type="radio" name="${name}" value="${v}" ${v === cur ? 'checked' : ''}><span>${label}</span></label>`;
  const m = openModal(`<div class="box"><h2>Réglages</h2>
    <div class="prefs"><div class="l">Langue</div><div class="choices">${opt('lang', 'fr', 'Français', LANG)}${opt('lang', 'en', 'English', LANG)}</div><div class="l">Thème</div><div class="choices">${opt('theme', 'light', 'Clair', theme)}${opt('theme', 'dark', 'Sombre', theme)}${opt('theme', 'auto', 'Automatique', theme)}</div></div>
    <p class="hint">Ces réglages sont propres à ce navigateur.</p>
    <div class="qrbox"><div id="qr" aria-label="QR code du site"></div><div><b>Ouvrir sur un téléphone</b><p class="hint">Scanner ce code avec l'appareil photo. Il ouvre le site dans la langue choisie ici.</p><p class="hint url" data-notr>${esc(location.origin + location.pathname)}</p></div></div>
    <div class="actions">${store.user && S.live ? '' : '<button class="btn" id="plog" type="button">Connexion du groupe</button>'}<button class="btn primary" id="px" type="button">Fermer</button></div></div>`);
  import('https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/+esm').then(({ default: qrcode }) => { const q = qrcode(0, 'M'); q.addData(location.origin + location.pathname + '?lang=' + LANG); q.make(); const box = $('#qr', m); if (box) box.innerHTML = q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); }).catch(() => { $('#qr', m)?.remove(); });
  $('#px', m).onclick = () => m.remove(); const pl = $('#plog', m); if (pl) pl.onclick = () => { m.remove(); loginModal(); };
  $$('input[name=theme]', m).forEach(i => i.onchange = () => { if (i.value === 'auto') { delete document.documentElement.dataset.theme; try { localStorage.removeItem('arm-theme'); } catch (e) { } } else { document.documentElement.dataset.theme = i.value; try { localStorage.setItem('arm-theme', i.value); } catch (e) { } } });
  $$('input[name=lang]', m).forEach(i => i.onchange = () => { if (i.value === LANG) return; setLang(i.value); const u = new URL(location.href); if (u.searchParams.has('lang')) { u.searchParams.delete('lang'); history.replaceState(null, '', u); } location.reload(); });
}
function loginModal() {
  const m = openModal(`<div class="box"><h2>Connexion du groupe</h2><p class="hint">Réservée aux membres, pour le suivi en direct. La consultation ne demande pas de compte.</p>
  <form id="lf" class="form"><label class="f full">E-mail<input name="e" type="email" required autocomplete="username"></label><label class="f full">Mot de passe<input name="p" type="password" required autocomplete="current-password"></label><button type="submit" hidden></button></form>
  <div class="actions"><button class="btn" id="lx" type="button">Annuler</button><button class="btn primary" id="lo" type="button">Se connecter</button></div></div>`);
  $('#lx', m).onclick = () => m.remove();
  const go = async () => { const b = $('#lo', m); b.disabled = true; try { await loadLive(); await signIn($('[name=e]', m).value.trim(), $('[name=p]', m).value); m.remove(); toast('Connecté'); if (store.view !== 'live') await switchView('live'); } catch (e) { b.disabled = false; toast('Connexion refusée : ' + e.message); } };
  $('#lo', m).onclick = go; $('#lf', m).onsubmit = e => { e.preventDefault(); go(); };
}

// ---------- Démarrage ----------
(async function start() {
  setLang(LANG); startObserver(); translatePage();
  try { await init(); } catch (e) { $('#view').innerHTML = `<div class="banner">Impossible de charger les données : ${esc(e.message)}</div>`; return; }
  compute(); render(); window.addEventListener('hashchange', () => render());
  document.addEventListener('input', e => { if (e.target.closest?.('#view form, #view .note-edit, #view .setin, #view [data-stop]')) viewDirty = true; });
  store.onChange(what => {
    if (store.view !== 'live') { if (what === 'auth') renderNav(); return; }
    const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName); compute();
    // ne jamais effacer une saisie en cours : tant qu'un champ de la page a été modifié, seuls les bandeaux se mettent à jour
    if (typing || viewDirty || $('.modal') || (route() === 'rejouer' && what === 'quotes')) { renderNav(); return; } rerender();
  });
  // photo quotidienne, comme Workbook_Open dans l'Excel
  if (store.mode === 'live' && store.member) { const day = new Date().getDay(); const row = C.snapshotRow(S.data, S.mkt, S.val, S.risk); const done = (S.data.history || []).some(h => h.d === row.d); if (day > 0 && day < 6 && !done && lastSession(S.mkt) === row.d) upsert('history', row).catch(e => console.warn('Photo du jour non enregistrée', e)); }
})();
